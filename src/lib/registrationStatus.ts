import type { RegistrationExpiredReason, RegistrationStatus } from "../types";

/** Bộ lọc trạng thái ở danh sách hồ sơ: "Hết hạn" tách theo nguyên nhân (cùng `status = EXPIRED` ở BE). */
export type RegistrationFilter = RegistrationStatus | "EXPIRED_NEEDS_INFO" | "EXPIRED_APPROVAL" | "ALL";

export function filterToQuery(filter: RegistrationFilter): { status?: RegistrationStatus; expiredReason?: RegistrationExpiredReason } {
  if (filter === "ALL") return {};
  if (filter === "EXPIRED_NEEDS_INFO") return { status: "EXPIRED", expiredReason: "NEEDS_INFO_TIMEOUT" };
  if (filter === "EXPIRED_APPROVAL") return { status: "EXPIRED", expiredReason: "APPROVAL_TIMEOUT" };
  return { status: filter };
}

/** Nhãn trạng thái; `EXPIRED` nói rõ hết hạn bổ sung hay hết hạn duyệt (không có nguyên nhân thì nhãn chung). */
export function registrationStatusLabel(status: RegistrationStatus, reason?: RegistrationExpiredReason | null): string | null {
  if (status !== "EXPIRED") return null;
  if (reason === "APPROVAL_TIMEOUT") return "Hết hạn duyệt";
  if (reason === "NEEDS_INFO_TIMEOUT") return "Hết hạn bổ sung";
  return "Hết hạn";
}

const DAY_MS = 86_400_000;

/** Số ngày còn lại tới hạn duyệt (làm tròn lên); 0 khi đã quá hạn; null khi hồ sơ không có hạn duyệt. */
export function approvalDaysLeft(approvalExpiresAt: string | null | undefined, now = Date.now()): number | null {
  if (!approvalExpiresAt) return null;
  const left = new Date(approvalExpiresAt).getTime() - now;
  return left <= 0 ? 0 : Math.ceil(left / DAY_MS);
}

/** Từ ngày này trở xuống, hạn duyệt hiện màu đỏ. */
export const APPROVAL_WARN_DAYS = 3;

export function approvalIsOver(approvalExpiresAt: string | null | undefined, now = Date.now()): boolean {
  return Boolean(approvalExpiresAt) && new Date(approvalExpiresAt as string).getTime() <= now;
}
