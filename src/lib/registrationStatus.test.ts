import { describe, expect, it } from "vitest";
import { approvalDaysLeft, approvalIsOver, filterToQuery, registrationStatusLabel } from "./registrationStatus";

const NOW = new Date("2026-12-12T00:00:00Z").getTime();
const day = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

describe("bộ lọc và nhãn hồ sơ hết hạn", () => {
  it("hai kiểu hết hạn cùng gửi status=EXPIRED, khác expiredReason; các trạng thái khác gửi nguyên", () => {
    expect(filterToQuery("EXPIRED_NEEDS_INFO")).toEqual({ status: "EXPIRED", expiredReason: "NEEDS_INFO_TIMEOUT" });
    expect(filterToQuery("EXPIRED_APPROVAL")).toEqual({ status: "EXPIRED", expiredReason: "APPROVAL_TIMEOUT" });
    expect(filterToQuery("APPROVED")).toEqual({ status: "APPROVED" });
    expect(filterToQuery("ALL")).toEqual({});
  });

  it("nhãn EXPIRED phân biệt hết hạn bổ sung và hết hạn duyệt; trạng thái khác không đổi nhãn", () => {
    expect(registrationStatusLabel("EXPIRED", "NEEDS_INFO_TIMEOUT")).toBe("Hết hạn bổ sung");
    expect(registrationStatusLabel("EXPIRED", "APPROVAL_TIMEOUT")).toBe("Hết hạn duyệt");
    expect(registrationStatusLabel("EXPIRED", null)).toBe("Hết hạn");
    expect(registrationStatusLabel("APPROVED", "APPROVAL_TIMEOUT")).toBeNull();
  });
});

describe("hạn duyệt", () => {
  it("đếm ngày làm tròn lên, 0 khi quá hạn, null khi không có hạn", () => {
    expect(approvalDaysLeft(day(10), NOW)).toBe(10);
    expect(approvalDaysLeft(new Date(NOW + 3_600_000).toISOString(), NOW)).toBe(1);
    expect(approvalDaysLeft(day(-1), NOW)).toBe(0);
    expect(approvalDaysLeft(null, NOW)).toBeNull();
    expect(approvalDaysLeft(undefined, NOW)).toBeNull();
  });

  it("quá hạn khi mốc đã qua; không có hạn thì không bao giờ quá hạn", () => {
    expect(approvalIsOver(day(-0.01), NOW)).toBe(true);
    expect(approvalIsOver(day(1), NOW)).toBe(false);
    expect(approvalIsOver(null, NOW)).toBe(false);
  });
});
