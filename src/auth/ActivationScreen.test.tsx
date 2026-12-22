import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../api/http/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("../api/http/client")>()), request: api.request }));

import { ApiError } from "../api/http/client";
import ActivationScreen, { ACTIVATION_POLL_MS, activationFailure } from "./ActivationScreen";

const activation = (extra = {}) => ({
  businessName: "Cafe", representativeEmail: "owner@example.com", approvedPlan: { code: "BASIC", name: "Cơ bản", monthlyPrice: 300000 }, expiresAt: "2026-12-01",
  options: { paid: true, trial: true }, trialAvailable: true, trialUnavailableReason: null, trialDays: 14, ...extra,
});

function renderActivation(url = "/activate?token=test-token") {
  render(<MemoryRouter initialEntries={[url]}><ActivationScreen /></MemoryRouter>);
}

const FAILURES: [string, string, number][] = [
  ["INVALID", "Liên kết không hợp lệ", 404],
  ["EXPIRED", "Liên kết đã hết hạn", 410],
  ["ALREADY_ACTIVATED", "Doanh nghiệp đã được kích hoạt", 409],
  ["CANCELLED", "Hồ sơ đã được hủy", 410],
];

describe("ActivationScreen", () => {
  beforeEach(() => { api.request.mockReset(); });

  it("luôn có hai lựa chọn: trả tháng đầu và dùng thử 14 ngày miễn phí", async () => {
    api.request.mockResolvedValue(activation());
    renderActivation();
    expect(await screen.findByRole("button", { name: /Trả tháng đầu · 300.000/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dùng thử 14 ngày miễn phí" })).toBeTruthy();
  });

  it("ẩn dùng thử khi mã số thuế đã từng dùng thử và giải thích bằng một dòng", async () => {
    api.request.mockResolvedValue(activation({ options: { paid: true, trial: false }, trialAvailable: false, trialUnavailableReason: "TAX_CODE_ALREADY_TRIED" }));
    renderActivation();
    expect(await screen.findByRole("button", { name: /Trả tháng đầu/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dùng thử/ })).toBeNull();
    expect(screen.getByText(/mã số thuế của doanh nghiệp đã từng dùng thử/)).toBeTruthy();
  });

  it("nếu BE từ chối dùng thử (TRIAL_ALREADY_USED) thì ẩn nút và báo lý do", async () => {
    api.request.mockImplementation(async (_url: string, options?: { method?: string }) => {
      if (options?.method === "POST") throw new ApiError(409, "x", [], "TRIAL_ALREADY_USED");
      return activation();
    });
    renderActivation();
    fireEvent.click(await screen.findByRole("button", { name: "Dùng thử 14 ngày miễn phí" }));
    expect(await screen.findByText(/đã từng dùng thử nên không thể dùng thử lần nữa/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dùng thử/ })).toBeNull();
  });

  it("hồ sơ duyệt gói dùng thử: chỉ có nút bắt đầu dùng thử, không đòi trả tiền", async () => {
    const trial = { approvedPlan: { code: "TRIAL", name: "Dùng thử 14 ngày", monthlyPrice: 0 } };
    api.request.mockResolvedValue(activation({ ...trial, options: { paid: false, trial: true } }));
    renderActivation();
    expect(await screen.findByRole("button", { name: "Bắt đầu dùng thử 14 ngày miễn phí" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Trả tháng đầu/ })).toBeNull();
    expect(screen.getByText(/Miễn phí 14 ngày/)).toBeTruthy();
  });

  it("hồ sơ duyệt gói dùng thử nhưng không còn dùng thử được: hướng dẫn liên hệ để đổi gói", async () => {
    api.request.mockResolvedValue(activation({ approvedPlan: { code: "TRIAL", name: "Dùng thử 14 ngày", monthlyPrice: 0 }, options: { paid: false, trial: false }, trialAvailable: false, trialUnavailableReason: "TAX_CODE_ALREADY_TRIED" }));
    renderActivation();
    expect(await screen.findByText(/liên hệ nền tảng để đổi sang gói trả phí/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Trả tháng đầu|dùng thử/i })).toBeNull();
  });

  it("nền tảng tắt gói dùng thử: không có nút dùng thử, nêu đúng lý do", async () => {
    api.request.mockResolvedValue(activation({ options: { paid: true, trial: false }, trialAvailable: false, trialUnavailableReason: "TRIAL_NOT_OFFERED" }));
    renderActivation();
    expect(await screen.findByText(/tạm ngừng dùng thử/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Dùng thử/ })).toBeNull();
    expect(screen.queryByText(/mã số thuế/)).toBeNull();
  });

  for (const button of [/Trả tháng đầu/, /Dùng thử 14 ngày/]) {
    it(`ACCOUNT_INFO_IN_USE hiện thông báo liên hệ nền tảng khi bấm ${button.source}`, async () => {
      api.request.mockImplementation(async (_url: string, options?: { method?: string }) => {
        if (options?.method === "POST") throw new ApiError(409, "x", [], "ACCOUNT_INFO_IN_USE");
        return activation();
      });
      renderActivation();
      fireEvent.click(await screen.findByRole("button", { name: button }));
      expect(await screen.findByText("Thông tin đăng ký đã được dùng cho một tài khoản khác. Vui lòng liên hệ nền tảng để được hỗ trợ.")).toBeTruthy();
    });
  }

  for (const [code, title, status] of FAILURES) {
    it(`màn lỗi riêng cho ${code}`, async () => {
      api.request.mockImplementation(async () => { throw new ApiError(status, "x", [], code); });
      renderActivation();
      expect(await screen.findByText(title)).toBeTruthy();
      if (code === "EXPIRED") expect(screen.getByText(/liên hệ nền tảng Smart F&B/)).toBeTruthy();
      if (code === "ALREADY_ACTIVATED") expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Trả tháng đầu/ })).toBeNull();
    });
  }

  it("lỗi lạ được phân loại là UNKNOWN", () => {
    expect(activationFailure(new ApiError(500, "x"))).toBe("UNKNOWN");
    expect(activationFailure(new ApiError(404, "x", [], "INVALID"))).toBe("INVALID");
  });

  it("quay về từ PayOS: trang tự kiểm tra lại mỗi 3 giây và hiện đã kích hoạt khi BE xác nhận với PayOS", async () => {
    const paid = { id: "chk", status: "PAID", checkoutUrl: "https://pay.payos.vn/x", emailStatus: "SENT" };
    const pending = { ...paid, status: "PENDING", emailStatus: "PENDING" };
    let statusCalls = 0;
    api.request.mockImplementation(async (url: string) => {
      if (String(url ?? "").includes("/activation/checkouts/chk")) return ++statusCalls === 1 ? pending : paid;
      return activation({ options: { paid: true, trial: false }, trialAvailable: false });
    });
    renderActivation("/activate?token=test-token&checkout=chk");
    expect(await screen.findByText("Đang kiểm tra thanh toán với PayOS…")).toBeTruthy();
    expect(await screen.findByText("Doanh nghiệp đã được kích hoạt", undefined, { timeout: 4500 })).toBeTruthy();
    expect(statusCalls).toBe(2);
    expect(ACTIVATION_POLL_MS).toBe(3000);
  });
});
