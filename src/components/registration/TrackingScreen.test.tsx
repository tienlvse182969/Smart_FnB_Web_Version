import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "../../api/http/client";

const api = vi.hoisted(() => ({ tracking: vi.fn(), supplement: vi.fn(), cancel: vi.fn() }));
vi.mock("../../api/registration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/registration")>()),
  registrationApi: { tracking: api.tracking, supplement: api.supplement, cancel: api.cancel },
}));

import TrackingScreen, { trackingStepIndex } from "./TrackingScreen";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
afterEach(cleanup);

const view = (extra = {}) => ({
  applicationCode: "REG-1", status: "PENDING", businessName: "Quán A", businessType: "ENTERPRISE", taxCode: "0312345678", representativeName: "An", representativeEmail: "a***@example.com",
  expectedBranchCount: 3, requestedPlan: { id: "p", code: "BASIC", name: "Cơ bản", monthlyPrice: "300000" }, submittedAt: "2026-12-01T00:00:00Z",
  documents: [{ type: "BUSINESS_CERT", version: 1, uploadedAt: "2026-12-01T00:00:00Z" }, { type: "ID_FRONT", version: 2, uploadedAt: "2026-12-02T00:00:00Z" }],
  needsInfo: null, canSupplement: false, canCancel: true, ...extra,
});
const renderTracking = (url = "/registration/track?token=abc") => render(<MemoryRouter initialEntries={[url]}><TrackingScreen /></MemoryRouter>);

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset());
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});

describe("TrackingScreen", () => {
  it("đặt meta referrer no-referrer khi mở và bỏ khi rời trang", async () => {
    api.tracking.mockResolvedValue(view());
    const { unmount } = renderTracking();
    await screen.findByText("Quán A");
    expect(document.head.querySelector('meta[name="referrer"]')?.getAttribute("content")).toBe("no-referrer");
    unmount();
    expect(document.head.querySelector('meta[name="referrer"]')).toBeNull();
  });

  it("hiện thông tin cơ bản và loại minh chứng đã nộp, không có tệp hay link tệp", async () => {
    api.tracking.mockResolvedValue(view());
    renderTracking();
    await screen.findByText("Quán A");
    expect(screen.getByText("Mã hồ sơ")).toBeTruthy();
    expect(screen.getByText(/CCCD mặt trước · bản 2/)).toBeTruthy();
    expect(screen.getByText(/CCCD mặt sau · chưa có/)).toBeTruthy();
    expect(document.querySelector("img, a[href*='registration-documents']")).toBeNull();
  });

  it("các bước theo trạng thái", () => {
    expect(trackingStepIndex("PENDING")).toBe(1);
    expect(trackingStepIndex("NEEDS_INFO")).toBe(1);
    expect(trackingStepIndex("APPROVED")).toBe(2);
    expect(trackingStepIndex("ACTIVATED")).toBe(3);
  });

  it("NEEDS_INFO: hiện ghi chú và hạn, chỉ cho tải đúng loại được yêu cầu", async () => {
    api.tracking.mockResolvedValue(view({ status: "NEEDS_INFO", canSupplement: true, needsInfo: { documentTypes: ["ID_BACK"], note: "Mặt sau bị mờ", expiresAt: "2026-12-09T00:00:00Z" } }));
    api.supplement.mockResolvedValue({ submitted: true, status: "PENDING" });
    renderTracking();
    expect(await screen.findByText("Mặt sau bị mờ")).toBeTruthy();
    expect(screen.getByText(/Hạn bổ sung/)).toBeTruthy();
    expect(document.getElementById("supplement-ID_BACK")).toBeTruthy();
    expect(document.getElementById("supplement-ID_FRONT")).toBeNull();
    const send = screen.getByRole("button", { name: "Gửi bổ sung" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(document.getElementById("supplement-ID_BACK") as HTMLInputElement, { target: { files: [new File(["x"], "back.png", { type: "image/png" })] } });
    expect(send.disabled).toBe(false);
    api.tracking.mockResolvedValue(view());
    fireEvent.click(send);
    await waitFor(() => expect(api.supplement).toHaveBeenCalledWith("abc", { ID_BACK: expect.any(File) }, expect.any(Function)));
    expect(await screen.findByText(/Đã nhận phần bổ sung/)).toBeTruthy();
  });

  it("kiểm tệp bổ sung như lúc nộp (sai định dạng bị chặn)", async () => {
    api.tracking.mockResolvedValue(view({ status: "NEEDS_INFO", canSupplement: true, needsInfo: { documentTypes: ["ID_BACK"], note: "x", expiresAt: "2026-12-09T00:00:00Z" } }));
    renderTracking();
    await screen.findByText("Gửi bổ sung");
    fireEvent.change(document.getElementById("supplement-ID_BACK") as HTMLInputElement, { target: { files: [new File(["x"], "a.zip", { type: "application/zip" })] } });
    expect(await screen.findByText("Chỉ nhận ảnh JPG, PNG hoặc tệp PDF.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Gửi bổ sung" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("hủy hồ sơ: hộp thoại xác nhận nói rõ không hoàn tác; hồ sơ đã duyệt báo link kích hoạt mất hiệu lực", async () => {
    api.tracking.mockResolvedValue(view({ status: "APPROVED" }));
    api.cancel.mockResolvedValue({ cancelled: true });
    renderTracking();
    fireEvent.click(await screen.findByRole("button", { name: "Hủy hồ sơ" }));
    expect(await screen.findByText(/không thể hoàn tác/)).toBeTruthy();
    expect(screen.getByText(/link kích hoạt trong email sẽ mất hiệu lực/)).toBeTruthy();
    expect(api.cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Hủy hồ sơ" }).at(-1) as HTMLElement);
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith("abc"));
    expect(await screen.findByText("Hồ sơ đã được hủy")).toBeTruthy();
  });

  it("hồ sơ chưa duyệt: hộp thoại hủy không nhắc link kích hoạt", async () => {
    api.tracking.mockResolvedValue(view());
    renderTracking();
    fireEvent.click(await screen.findByRole("button", { name: "Hủy hồ sơ" }));
    await screen.findByText(/không thể hoàn tác/);
    expect(screen.queryByText(/link kích hoạt trong email/)).toBeNull();
  });

  const closedCases: [string, string][] = [["ACTIVATED", "Hồ sơ đã được kích hoạt"], ["REJECTED", "Hồ sơ không được duyệt"], ["CANCELLED", "Hồ sơ đã được hủy"], ["EXPIRED", "Hồ sơ đã hết hạn"]];
  for (const [status, title] of closedCases) {
    it(`thông báo riêng cho trạng thái cuối ${status}`, async () => {
      api.tracking.mockImplementation(async () => { throw new ApiError(410, "x", [], "TRACKING_CLOSED", { code: "TRACKING_CLOSED", status }); });
      renderTracking();
      expect(await screen.findByText(title)).toBeTruthy();
    });
  }

  it("token sai và thiếu token có thông báo riêng", async () => {
    api.tracking.mockImplementation(async () => { throw new ApiError(404, "x", [], "INVALID"); });
    renderTracking();
    expect(await screen.findByText("Liên kết không hợp lệ")).toBeTruthy();
    cleanup();
    renderTracking("/registration/track");
    expect(await screen.findByText("Liên kết không hợp lệ")).toBeTruthy();
  });
});

describe("TrackingScreen: hạn link và hết hạn duyệt", () => {
  it("hồ sơ đã duyệt: nhắc mở lại link hết hạn để nhận link mới và nêu hạn kích hoạt", async () => {
    api.tracking.mockResolvedValue(view({ status: "APPROVED", approvalExpiresAt: "2026-12-31T03:00:00Z" }));
    renderTracking();
    expect(await screen.findByText("Hồ sơ đã được duyệt")).toBeTruthy();
    expect(screen.getByText(/Gửi liên kết mới/)).toBeTruthy();
    expect(screen.getByText(/kích hoạt trước 31\/12\/2026/)).toBeTruthy();
  });

  it("hồ sơ đã duyệt không có hạn (duyệt trước quy tắc): không nêu ngày", async () => {
    api.tracking.mockResolvedValue(view({ status: "APPROVED", approvalExpiresAt: null }));
    renderTracking();
    await screen.findByText("Hồ sơ đã được duyệt");
    expect(screen.queryByText(/kích hoạt trước/)).toBeNull();
  });

  it("hết hạn duyệt (APPROVAL_TIMEOUT) khác hết hạn bổ sung", async () => {
    api.tracking.mockRejectedValue(new ApiError(410, "x", [], "TRACKING_CLOSED", { code: "TRACKING_CLOSED", status: "EXPIRED", expiredReason: "APPROVAL_TIMEOUT" }));
    const { unmount } = renderTracking();
    expect(await screen.findByText("Hồ sơ đã hết hạn kích hoạt")).toBeTruthy();
    expect(screen.getByText(/quá 30 ngày kể từ khi được duyệt/)).toBeTruthy();
    expect(screen.getByText("Nộp hồ sơ mới").closest("a")?.getAttribute("href")).toBe("/signup");
    unmount();
    api.tracking.mockRejectedValue(new ApiError(410, "x", [], "TRACKING_CLOSED", { code: "TRACKING_CLOSED", status: "EXPIRED", expiredReason: "NEEDS_INFO_TIMEOUT" }));
    renderTracking();
    expect(await screen.findByText("Hồ sơ đã hết hạn")).toBeTruthy();
    expect(screen.getByText(/không được bổ sung trong 7 ngày/)).toBeTruthy();
  });
});
