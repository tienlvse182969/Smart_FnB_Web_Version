import { formatVnd } from "./reportFormat";

/** Giá gói để hiển thị: gói dùng thử ghi "Miễn phí 14 ngày" thay cho "0 ₫/tháng". */
export function planPriceLabel(plan: { code: string; monthlyPrice: number | string }): string {
  return plan.code === "TRIAL" ? "Miễn phí 14 ngày" : `${formatVnd(Number(plan.monthlyPrice))}/tháng`;
}
