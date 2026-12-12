import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../api/http/client", async (importOriginal) => ({ ...(await importOriginal<typeof import("../api/http/client")>()), request: api.request }));

import { ApiError } from "../api/http/client";
import ActivationScreen from "./ActivationScreen";
import { retryMinutes } from "./ExpiredLinkResend";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
afterEach(cleanup);
beforeEach(() => { api.request.mockReset(); });

const EXPIRED = (extra = {}) => new ApiError(410, "x", [], "EXPIRED", { code: "EXPIRED", maskedEmail: "b***@gmail.com", canResend: true, ...extra });
const BUTTON = /Gửi liên kết mới tới b\*\*\*@gmail\.com/;

/** GET activation báo hết hạn; POST resend do từng ca quyết định. */
function setup(onResend: () => Promise<unknown>, expired: ApiError = EXPIRED()) {
  api.request.mockImplementation(async (url: string, options?: { method?: string }) => {
    if (options?.method === "POST" && String(url).endsWith("/activation/resend")) return onResend();
    throw expired;
  });
  render(<MemoryRouter initialEntries={["/activate?token=old-token"]}><ActivationScreen /></MemoryRouter>);
}
const posts = () => api.request.mock.calls.filter(([, options]) => options?.method === "POST");

describe("liên kết kích hoạt hết hạn: khách tự gửi lại", () => {
  it("hiện 'Liên kết đã hết hạn' và nút gửi tới email che bớt; gửi xong báo email và hạn mới", async () => {
    setup(async () => ({ maskedEmail: "b***@gmail.com", expiresAt: "2026-12-19T03:00:00.000Z" }));
    expect(await screen.findByText("Liên kết đã hết hạn")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText("Đã gửi tới b***@gmail.com")).toBeTruthy();
    expect(screen.getByText(/Liên kết mới hết hạn lúc 19\/12\/2026 10:00/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: BUTTON })).toBeNull();
    const [url, options] = posts()[0]!;
    expect(url).toBe("/registration-applications/activation/resend");
    expect(options).toMatchObject({ method: "POST", body: { token: "old-token" }, anonymous: true });
  });

  it("bấm đúp chỉ gửi một yêu cầu", async () => {
    let release: (value: unknown) => void = () => {};
    setup(() => new Promise((resolve) => { release = resolve; }));
    const button = await screen.findByRole("button", { name: BUTTON });
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(posts()).toHaveLength(1);
    release({ maskedEmail: "b***@gmail.com", expiresAt: "2026-12-19T03:00:00.000Z" });
    await screen.findByText("Đã gửi tới b***@gmail.com");
    expect(posts()).toHaveLength(1);
  });

  it("429: báo thử lại sau số phút theo retryAfterSeconds và khoá nút", async () => {
    setup(async () => { throw new ApiError(429, "x", [], "TOO_MANY_REQUESTS", { code: "TOO_MANY_REQUESTS", retryAfterSeconds: 541 }); });
    fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText(/thử lại sau 10 phút/)).toBeTruthy();
    expect((screen.getByRole("button", { name: BUTTON }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: BUTTON }));
    expect(posts()).toHaveLength(1);
  });

  it("PAYMENT_CHECK_PENDING: báo đang kiểm tra thanh toán, cho thử lại", async () => {
    setup(async () => { throw new ApiError(409, "x", [], "PAYMENT_CHECK_PENDING"); });
    fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText(/đang kiểm tra thanh toán/)).toBeTruthy();
    await waitFor(() => expect((screen.getByRole("button", { name: BUTTON }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("ALREADY_ACTIVATED: chuyển sang màn Đã kích hoạt có nút Đăng nhập", async () => {
    setup(async () => { throw new ApiError(409, "x", [], "ALREADY_ACTIVATED"); });
    fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText("Doanh nghiệp đã được kích hoạt")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: BUTTON })).toBeNull();
  });

  it("APPROVAL_EXPIRED khi gửi lại: chuyển sang màn hết hạn kích hoạt", async () => {
    setup(async () => { throw new ApiError(410, "x", [], "APPROVAL_EXPIRED"); });
    fireEvent.click(await screen.findByRole("button", { name: BUTTON }));
    expect(await screen.findByText("Hồ sơ đã hết hạn kích hoạt")).toBeTruthy();
  });

  it("không có nút khi BE báo canResend=false hoặc không kèm email", async () => {
    setup(async () => ({}), EXPIRED({ canResend: false }));
    expect(await screen.findByText("Liên kết đã hết hạn")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gửi liên kết mới/ })).toBeNull();
    expect(screen.getByText(/liên hệ nền tảng Smart F&B/)).toBeTruthy();
  });

  it("APPROVAL_EXPIRED ở GET: nói quá 30 ngày và dẫn tới /signup", async () => {
    api.request.mockImplementation(async () => { throw new ApiError(410, "x", [], "APPROVAL_EXPIRED"); });
    render(<MemoryRouter initialEntries={["/activate?token=t"]}><ActivationScreen /></MemoryRouter>);
    expect(await screen.findByText("Hồ sơ đã hết hạn kích hoạt")).toBeTruthy();
    expect(screen.getByText(/quá 30 ngày kể từ khi được duyệt/)).toBeTruthy();
    expect(screen.getByText("Nộp hồ sơ mới").closest("a")?.getAttribute("href")).toBe("/signup");
    expect(screen.queryByRole("button", { name: /Gửi liên kết mới/ })).toBeNull();
  });

  it("INVALID giữ câu 'mở liên kết trong email gần nhất'", async () => {
    api.request.mockImplementation(async () => { throw new ApiError(404, "x", [], "INVALID"); });
    render(<MemoryRouter initialEntries={["/activate?token=t"]}><ActivationScreen /></MemoryRouter>);
    expect(await screen.findByText(/mở liên kết trong email gần nhất/)).toBeTruthy();
  });

  it("đổi giây thành phút, tối thiểu 1", () => {
    expect(retryMinutes(1)).toBe(1);
    expect(retryMinutes(600)).toBe(10);
    expect(retryMinutes(601)).toBe(11);
  });
});
