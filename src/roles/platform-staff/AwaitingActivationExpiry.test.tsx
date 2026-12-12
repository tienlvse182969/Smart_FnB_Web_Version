import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { App as AntApp } from "antd";
import { mapAwaitingActivation, platformStaffApi } from "../../api/platformStaff";
import AwaitingActivationTable, { approvalLabel, emailLabel } from "./AwaitingActivation";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const NOW = new Date("2026-12-12T00:00:00Z").getTime();
const inDays = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

describe("hạn duyệt trong danh sách chờ kích hoạt", () => {
  it("còn X ngày; đỏ khi còn ≤ 3 ngày; quá hạn ghi rõ; không có hạn thì không hiện", () => {
    expect(approvalLabel({ approvalExpiresAt: inDays(20) }, NOW)).toEqual({ text: "Còn 20 ngày", danger: false });
    expect(approvalLabel({ approvalExpiresAt: inDays(4) }, NOW)).toEqual({ text: "Còn 4 ngày", danger: false });
    expect(approvalLabel({ approvalExpiresAt: inDays(3) }, NOW)).toEqual({ text: "Còn 3 ngày", danger: true });
    expect(approvalLabel({ approvalExpiresAt: inDays(0.2) }, NOW)).toEqual({ text: "Còn 1 ngày", danger: true });
    expect(approvalLabel({ approvalExpiresAt: inDays(-1) }, NOW)).toEqual({ text: "Đã quá hạn duyệt", danger: true });
    expect(approvalLabel({ approvalExpiresAt: null }, NOW)).toBeNull();
  });
});

describe("trạng thái gửi email trong danh sách", () => {
  it("đã gửi / đang chờ / chưa gửi được kèm số lần thử / chưa có email", () => {
    expect(emailLabel({ status: "SENT", attempts: 1, lastError: null, sentAt: "2026-12-10T00:00:00Z" })).toMatchObject({ text: "Đã gửi", color: "success" });
    expect(emailLabel({ status: "PENDING", attempts: 0, lastError: null, sentAt: null })).toMatchObject({ text: "Đang chờ gửi" });
    expect(emailLabel({ status: "FAILED", attempts: 3, lastError: "x", sentAt: null })).toMatchObject({ text: "Chưa gửi được", color: "error", hint: "Đã thử 3 lần" });
    expect(emailLabel(null)).toBeNull();
  });

  it("bảng có cột Hạn duyệt (đỏ khi ≤ 3 ngày) và cột Email", async () => {
    const base = {
      applicationCode: "A", representativeName: "An", representativePhone: "0900", approvedPlan: { id: "p", code: "BASIC", name: "Cơ bản", monthlyPrice: "299000" },
      activationSentAt: "2026-12-10T08:00:00Z", activationExpiresAt: "2099-01-01T00:00:00Z", activationLastOpenedAt: null, linkExpired: false, approvalExpired: false,
      firstPeriodQr: { created: false, createdAt: null, latestStatus: null, paid: false, needsReview: false, amount: null },
    };
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const later = new Date(Date.now() + 25 * 86_400_000).toISOString();
    vi.spyOn(platformStaffApi, "listAwaitingActivation").mockResolvedValue({
      items: [
        mapAwaitingActivation({ ...base, id: "a1", businessName: "Quán Gấp", representativeEmail: "a@example.com", approvalExpiresAt: soon, emailDelivery: { status: "FAILED", attempts: 2, lastError: "x", sentAt: null } } as never),
        mapAwaitingActivation({ ...base, id: "a2", businessName: "Quán Thong Thả", representativeEmail: "b@example.com", approvalExpiresAt: later, emailDelivery: { status: "SENT", attempts: 1, lastError: null, sentAt: "2026-12-10T08:00:00Z" } } as never),
      ],
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
    });
    render(<AntApp><AwaitingActivationTable onOpen={() => {}} /></AntApp>);
    const urgent = (await screen.findByText("Quán Gấp")).closest("tr") as HTMLElement;
    const calm = screen.getByText("Quán Thong Thả").closest("tr") as HTMLElement;
    expect(screen.getAllByText("Hạn duyệt").length).toBeGreaterThan(0);
    expect(within(urgent).getByTestId("approval-left").textContent).toMatch(/^Còn [23] ngày$/);
    expect(within(urgent).getByTestId("approval-left").style.color).not.toBe("");
    expect(within(calm).getByTestId("approval-left").textContent).toBe("Còn 25 ngày");
    expect(within(calm).getByTestId("approval-left").style.color).toBe("");
    expect(within(urgent).getByText("Chưa gửi được")).toBeTruthy();
    expect(within(calm).getByText("Đã gửi")).toBeTruthy();
  });
});
