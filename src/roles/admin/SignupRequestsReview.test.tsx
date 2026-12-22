import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter } from "react-router-dom";
import { platformStaffApi } from "../../api/platformStaff";
import { reviewDocumentsApi } from "../../api/registration";
import { ApiError } from "../../api/http/client";
import { useAppStore } from "../../store";
import EvidenceViewer from "../../components/registration/EvidenceViewer";
import SignupRequests, { CHECKLIST_ITEMS, checklistComplete } from "./SignupRequests";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const plan = { id: "basic-1", code: "BASIC", name: "Cơ bản", description: null, monthlyPrice: 300000, maxBranches: 2, maxAccounts: 10, isActive: true } as never;
const row = (status: string) => ({
  id: "app-1", applicationCode: "REG-1", businessName: "Quán A", taxCode: "0312345678", representativeName: "An", representativeEmail: "an@example.com", representativePhone: "0900",
  headquartersAddress: "1 Nguyễn Huệ", businessType: "ENTERPRISE", expectedBranchCount: 3, status, rejectionReason: null, createdAt: "2026-12-01T00:00:00Z",
  reviewedAt: null, reviewedByEmail: null, requestedPlan: plan, approvedPlan: null,
});
const detail = (status = "PENDING", extra = {}) => ({
  ...row(status), hasFirstPeriodInvoice: false, activationExpiresAt: null, supportActions: [], taxCodeMatches: { applications: [], businesses: [] }, approved: null,
  documents: [{ id: "doc-1", type: "ID_FRONT", version: 1, mimeType: "image/png", sizeBytes: 10, uploadedAt: "2026-12-01T00:00:00Z", deletedAt: null }],
  needsInfo: null, emailDeliveryStatus: null, ...extra,
}) as never;

async function open(status = "PENDING", extra = {}) {
  vi.spyOn(platformStaffApi, "listPlans").mockResolvedValue([plan]);
  vi.spyOn(platformStaffApi, "listRegistrations").mockResolvedValue({ items: [row(status)] as never, pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
  const getRegistration = vi.spyOn(platformStaffApi, "getRegistration").mockResolvedValue(detail(status, extra));
  render(<MemoryRouter><AntApp><SignupRequests /></AntApp></MemoryRouter>);
  fireEvent.click(await screen.findByText("Quán A"));
  await screen.findByText("Mã hồ sơ");
  return { getRegistration };
}

beforeEach(() => {
  useAppStore.setState({ currentUser: { id: "s", name: "Trần Staff", email: "staff@example.com", role: "platform-staff", tenantId: null, branchId: null } as never });
  vi.spyOn(platformStaffApi, "listAwaitingActivation").mockResolvedValue({ items: [], pagination: { page: 1, limit: 1, total: 0, totalPages: 1 } });
});

describe("checklist helpers", () => {
  it("có đúng 5 mục và chỉ đủ khi cả 5 đúng", () => {
    expect(CHECKLIST_ITEMS.map((item) => item.key)).toEqual(["mstActive", "businessNameMatches", "representativeMatchesId", "idCardValid", "noDuplicateConcern"]);
    const all = { mstActive: true, businessNameMatches: true, representativeMatchesId: true, idCardValid: true, noDuplicateConcern: true };
    expect(checklistComplete(all)).toBe(true);
    expect(checklistComplete({ ...all, idCardValid: false })).toBe(false);
  });
});

describe("Platform Staff reviews a registration", () => {
  it("BR-139: số điện thoại đã có tài khoản thì cảnh báo ngay khi mở hồ sơ, kèm lý do từ chối", async () => {
    await open("PENDING", { phoneInUse: true });
    const warning = screen.getByTestId("phone-duplicate");
    expect(warning.textContent).toContain("Số điện thoại đã thuộc về một tài khoản");
    expect(warning.textContent).toContain("vui lòng nộp hồ sơ mới với số khác");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("BR-139: số điện thoại chưa có tài khoản thì không cảnh báo", async () => {
    await open("PENDING", { phoneInUse: false });
    expect(screen.queryByTestId("phone-duplicate")).toBeNull();
  });

  it("hồ sơ chọn dùng thử: duyệt đúng gói dùng thử, không nhắc giá tháng", async () => {
    const trial = { ...(plan as object), id: "trial-1", code: "TRIAL", name: "Dùng thử 14 ngày", monthlyPrice: 0 };
    await open("PENDING", { requestedPlan: trial });
    const approve = vi.spyOn(platformStaffApi, "approveRegistration").mockResolvedValue(detail("APPROVED"));
    fireEvent.click(screen.getByRole("button", { name: /^Duyệt$/ }));
    expect(await screen.findByText(/link bắt đầu dùng thử, không cần thanh toán/)).toBeTruthy();
    screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
    fireEvent.click(screen.getByRole("button", { name: "Duyệt và gửi link kích hoạt" }));
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(approve.mock.calls[0])).toContain("trial-1");
  });

  it("Duyệt chỉ bật khi tick đủ 5 mục, rồi gửi checklist cho BE", async () => {
    await open();
    const approve = vi.spyOn(platformStaffApi, "approveRegistration").mockResolvedValue(detail("APPROVED"));
    fireEvent.click(screen.getByRole("button", { name: /^Duyệt$/ }));
    const submit = (await screen.findByRole("button", { name: "Duyệt và gửi link kích hoạt" })) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(5);
    boxes.slice(0, 4).forEach((box) => fireEvent.click(box));
    expect(submit.disabled).toBe(true);
    fireEvent.click(boxes[4]);
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(approve).toHaveBeenCalledWith("app-1", { planId: "basic-1", checklist: { mstActive: true, businessNameMatches: true, representativeMatchesId: true, idCardValid: true, noDuplicateConcern: true } }));
  });

  it("Từ chối cần lý do tối thiểu 3 ký tự, kiểm ngay ở FE", async () => {
    await open();
    const reject = vi.spyOn(platformStaffApi, "rejectRegistration").mockResolvedValue(detail("REJECTED"));
    fireEvent.click(screen.getByRole("button", { name: /Từ chối/ }));
    const submit = (await screen.findByRole("button", { name: "Từ chối hồ sơ" })) as HTMLButtonElement;
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "ab" } });
    expect(submit.disabled).toBe(true);
    expect(screen.getByText("Nhập ít nhất 3 ký tự")).toBeTruthy();
    fireEvent.change(box, { target: { value: "abc" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(reject).toHaveBeenCalledWith("app-1", "abc"));
  });

  it("Yêu cầu bổ sung: chọn loại minh chứng và ghi chú ≥ 3 ký tự", async () => {
    await open();
    const requestInfo = vi.spyOn(reviewDocumentsApi, "requestInfo").mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: /Yêu cầu bổ sung/ }));
    const send = (await screen.findByRole("button", { name: "Gửi yêu cầu bổ sung" })) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("CCCD mặt sau"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ab" } });
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ảnh bị mờ" } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(requestInfo).toHaveBeenCalledWith("/platform-staff", "app-1", ["ID_BACK"], "Ảnh bị mờ"));
  });

  it("hồ sơ cũ chưa có minh chứng: nói rõ và gợi ý yêu cầu bổ sung đủ 3 loại", async () => {
    await open("PENDING", { documents: [] });
    expect(screen.getByText(/chưa có minh chứng/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Yêu cầu bổ sung/ }));
    await screen.findByRole("button", { name: "Gửi yêu cầu bổ sung" });
    expect(screen.getByLabelText("Giấy chứng nhận đăng ký (có mã số thuế)")).toBeTruthy();
    expect(screen.getByLabelText("CCCD mặt trước")).toBeTruthy();
    expect(screen.getByLabelText("CCCD mặt sau")).toBeTruthy();
  });

  it("ALREADY_HANDLED: tải lại hồ sơ và báo ai đã xử lý", async () => {
    const { getRegistration } = await open();
    vi.spyOn(platformStaffApi, "approveRegistration").mockImplementation(async () => {
      throw new ApiError(409, "x", [], "ALREADY_HANDLED", { code: "ALREADY_HANDLED", handledBy: "lan@example.com", status: "REJECTED" });
    });
    fireEvent.click(screen.getByRole("button", { name: /^Duyệt$/ }));
    await screen.findByRole("button", { name: "Duyệt và gửi link kích hoạt" });
    screen.getAllByRole("checkbox").forEach((box) => fireEvent.click(box));
    fireEvent.click(screen.getByRole("button", { name: "Duyệt và gửi link kích hoạt" }));
    expect(await screen.findByText(/Đã được lan@example.com xử lý/)).toBeTruthy();
    await waitFor(() => expect(getRegistration.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it("email kích hoạt lỗi: hiện nhãn 'Chưa gửi được email' cạnh nút Gửi lại", async () => {
    await open("APPROVED", { emailDeliveryStatus: "FAILED", approvedPlan: plan });
    const resend = await screen.findByRole("button", { name: "Gửi lại link kích hoạt" });
    expect(within(resend.parentElement as HTMLElement).getByText("Chưa gửi được email")).toBeTruthy();
  });
});

describe("Xem minh chứng", () => {
  it("chỉ xin link khi bấm Xem, phủ tên người xem lên khung, và xin link mới ở mỗi lần mở", async () => {
    await open();
    const viewLink = vi.spyOn(reviewDocumentsApi, "viewLink").mockImplementation(async () => ({ url: "https://files.example/doc.png?sig=1", mimeType: "image/png", local: false, expiresAt: new Date(Date.now() + 5 * 60_000).toISOString() }));
    expect(viewLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Xem/ }));
    const image = await screen.findByAltText("CCCD mặt trước");
    expect(image.getAttribute("src")).toBe("https://files.example/doc.png?sig=1");
    expect(viewLink).toHaveBeenCalledWith("app-1", "doc-1");
    const mark = await screen.findByTestId("evidence-watermark");
    expect(mark.textContent).toContain("Trần Staff");
  });

  it("đóng rồi mở lại thì xin link mới, không dùng lại link cũ", async () => {
    const viewLink = vi.spyOn(reviewDocumentsApi, "viewLink").mockImplementation(async () => ({ url: "https://files.example/doc.png", mimeType: "image/png", local: false, expiresAt: new Date(Date.now() + 5 * 60_000).toISOString() }));
    const target = { applicationId: "app-1", documentId: "doc-1", title: "CCCD mặt trước" };
    const view = render(<AntApp><EvidenceViewer target={target} viewerName="Trần Staff" onClose={() => {}} /></AntApp>);
    await screen.findByAltText("CCCD mặt trước");
    view.rerender(<AntApp><EvidenceViewer target={null} viewerName="Trần Staff" onClose={() => {}} /></AntApp>);
    await waitFor(() => expect(screen.queryByAltText("CCCD mặt trước")).toBeNull());
    view.rerender(<AntApp><EvidenceViewer target={{ ...target }} viewerName="Trần Staff" onClose={() => {}} /></AntApp>);
    await screen.findByAltText("CCCD mặt trước");
    expect(viewLink).toHaveBeenCalledTimes(2);
  });

  it("link hết hạn thì gỡ khung xem và cho xin link mới", async () => {
    await open();
    vi.spyOn(reviewDocumentsApi, "viewLink").mockImplementation(async () => ({ url: "https://files.example/doc.png", mimeType: "image/png", local: false, expiresAt: new Date(Date.now() + 50).toISOString() }));
    fireEvent.click(screen.getByRole("button", { name: /Xem/ }));
    expect(await screen.findByText(/Liên kết xem đã hết hạn/)).toBeTruthy();
    expect(screen.queryByAltText("CCCD mặt trước")).toBeNull();
    expect(screen.getByRole("button", { name: "Xin liên kết mới" })).toBeTruthy();
  });
});
