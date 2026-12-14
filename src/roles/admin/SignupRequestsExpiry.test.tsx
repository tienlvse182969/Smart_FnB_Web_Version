import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter } from "react-router-dom";
import * as staffApi from "../../api/platformStaff";
import { platformStaffApi } from "../../api/platformStaff";
import { ApiError } from "../../api/http/client";
import { useAppStore } from "../../store";
import SignupRequests from "./SignupRequests";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const plan = { id: "basic-1", code: "BASIC", name: "Cơ bản", description: null, monthlyPrice: 300000, maxBranches: 2, maxAccounts: 10, isActive: true } as never;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const row = (status: string, extra = {}) => ({
  id: "app-1", applicationCode: "REG-1", businessName: "Quán A", taxCode: "0312345678", representativeName: "An", representativeEmail: "an@example.com", representativePhone: "0900",
  headquartersAddress: "1 Nguyễn Huệ", businessType: "ENTERPRISE", expectedBranchCount: 3, status, rejectionReason: null, createdAt: "2026-12-01T00:00:00Z",
  reviewedAt: null, reviewedByEmail: null, requestedPlan: plan, approvedPlan: plan, ...extra,
});
const detail = (status: string, extra = {}) => ({
  ...row(status), hasFirstPeriodInvoice: false, activationExpiresAt: day(-1), supportActions: [], taxCodeMatches: { applications: [], businesses: [] }, approved: null,
  documents: [], needsInfo: null, emailDeliveryStatus: null, ...extra,
}) as never;

async function open(status: string, extra = {}, listExtra = {}) {
  const list = vi.spyOn(platformStaffApi, "listRegistrations").mockResolvedValue({ items: [row(status, listExtra)] as never, pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
  const get = vi.spyOn(platformStaffApi, "getRegistration").mockResolvedValue(detail(status, extra));
  render(<MemoryRouter><AntApp><SignupRequests /></AntApp></MemoryRouter>);
  return { list, get };
}

beforeEach(() => {
  vi.spyOn(platformStaffApi, "listPlans").mockResolvedValue([plan]);
  useAppStore.setState({ currentUser: { id: "s", name: "Staff", email: "staff@example.com", role: "platform-staff", tenantId: null, branchId: null } as never });
  vi.spyOn(platformStaffApi, "listAwaitingActivation").mockResolvedValue({ items: [], pagination: { page: 1, limit: 1, total: 0, totalPages: 1 } });
});

describe("hồ sơ đã duyệt còn trong hạn duyệt", () => {
  it("nút Gửi lại chỉ bật khi ghi chú ≥ 3 ký tự, rồi gọi API với ghi chú", async () => {
    await open("APPROVED", { approvalExpiresAt: day(10) });
    fireEvent.click(await screen.findByText("Quán A"));
    const resend = (await screen.findByRole("button", { name: "Gửi lại link kích hoạt" })) as HTMLButtonElement;
    expect(resend.disabled).toBe(true);
    const call = vi.spyOn(staffApi, "resendActivation").mockResolvedValue(detail("APPROVED", { approvalExpiresAt: day(10) }));
    fireEvent.change(screen.getByPlaceholderText("Ghi chú hỗ trợ bắt buộc"), { target: { value: "ab" } });
    expect(resend.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Ghi chú hỗ trợ bắt buộc"), { target: { value: "Khách gọi điện" } });
    expect(resend.disabled).toBe(false);
    expect(screen.getByText("Hạn duyệt")).toBeTruthy();
    fireEvent.click(resend);
    await waitFor(() => expect(call).toHaveBeenCalledWith("/platform-staff", "app-1", "Khách gọi điện"));
  });
});

describe("hồ sơ đã quá hạn duyệt", () => {
  it("khoá Gửi lại và Đổi gói, nói rõ lý do", async () => {
    await open("APPROVED", { approvalExpiresAt: day(-1) });
    fireEvent.click(await screen.findByText("Quán A"));
    expect(await screen.findByText("Hồ sơ đã quá hạn duyệt")).toBeTruthy();
    expect(screen.getByText(/quá 30 ngày kể từ khi duyệt/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gửi lại link kích hoạt" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Đổi gói được duyệt" })).toBeNull();
    expect(screen.queryByPlaceholderText("Ghi chú hỗ trợ bắt buộc")).toBeNull();
  });

  it("BE từ chối với APPROVAL_EXPIRED (đồng hồ lệch): tải lại hồ sơ và báo, không báo lỗi chung", async () => {
    const { get } = await open("APPROVED", { approvalExpiresAt: day(0.001) });
    fireEvent.click(await screen.findByText("Quán A"));
    const resend = (await screen.findByRole("button", { name: "Gửi lại link kích hoạt" })) as HTMLButtonElement;
    vi.spyOn(staffApi, "resendActivation").mockRejectedValue(new ApiError(409, "x", [], "APPROVAL_EXPIRED"));
    get.mockResolvedValue(detail("APPROVED", { approvalExpiresAt: day(-1) }));
    fireEvent.change(screen.getByPlaceholderText("Ghi chú hỗ trợ bắt buộc"), { target: { value: "Khách gọi điện" } });
    fireEvent.click(resend);
    expect(await screen.findByText(/quá hạn duyệt \(30 ngày\)/)).toBeTruthy();
    expect(await screen.findByText("Hồ sơ đã quá hạn duyệt")).toBeTruthy();
  });
});

describe("link vừa được cấp lại", () => {
  it("LINK_ALREADY_RENEWED: báo giờ cấp link, tải lại hồ sơ, không báo lỗi chung", async () => {
    const { get } = await open("APPROVED", { approvalExpiresAt: day(10) });
    fireEvent.click(await screen.findByText("Quán A"));
    const resend = (await screen.findByRole("button", { name: "Gửi lại link kích hoạt" })) as HTMLButtonElement;
    const error = new ApiError(409, "x", [], "LINK_ALREADY_RENEWED");
    (error as { body: unknown }).body = { issuedAt: "2026-12-12T03:04:00.000Z" };
    vi.spyOn(staffApi, "resendActivation").mockRejectedValue(error);
    fireEvent.change(screen.getByPlaceholderText("Ghi chú hỗ trợ bắt buộc"), { target: { value: "Khách gọi điện" } });
    const before = get.mock.calls.length;
    fireEvent.click(resend);
    expect(await screen.findByText(/Vừa có liên kết mới lúc/)).toBeTruthy();
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(before));
  });
});

describe("hồ sơ hết hạn", () => {
  it("nhãn phân biệt hết hạn bổ sung và hết hạn duyệt", async () => {
    await open("EXPIRED", {}, { expiredReason: "APPROVAL_TIMEOUT" });
    expect((await screen.findAllByText("Hết hạn duyệt")).length).toBeGreaterThan(0);
    cleanup();
    await open("EXPIRED", {}, { expiredReason: "NEEDS_INFO_TIMEOUT" });
    expect((await screen.findAllByText("Hết hạn bổ sung")).length).toBeGreaterThan(0);
  });

  it("bộ lọc có hai lựa chọn hết hạn và gửi expiredReason tương ứng", async () => {
    const { list } = await open("PENDING");
    await screen.findByText("Quán A");
    fireEvent.mouseDown(screen.getAllByRole("combobox")[0]!);
    expect(await screen.findByText("Hết hạn bổ sung")).toBeTruthy();
    fireEvent.click(screen.getByText("Hết hạn duyệt"));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ status: "EXPIRED", expiredReason: "APPROVAL_TIMEOUT" })));
  });
});
