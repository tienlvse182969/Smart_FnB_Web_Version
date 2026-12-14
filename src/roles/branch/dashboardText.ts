/**
 * Cách viết số, ngày và câu chữ của trang Tổng quan chi nhánh. Chỉ định dạng số BE trả, không tính chỉ số mới.
 */
import dayjs from "dayjs";
import { formatDate, formatDayLabel } from "../../lib/reportFormat";
import type { ManagerReportGranularity } from "../../types";

const WHOLE = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const ONE_DECIMAL = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** `599000` → `599.000 đ`; số âm có dấu "−". */
export function formatDong(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${safe < 0 ? "−" : ""}${WHOLE.format(Math.abs(safe))} đ`;
}

/** Nhãn trục doanh thu: "100 nghìn", "1,5 triệu". */
export function axisMoney(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}${ONE_DECIMAL.format(abs / 1_000_000)} triệu`;
  if (abs >= 1_000) return `${sign}${ONE_DECIMAL.format(abs / 1_000)} nghìn`;
  return `${sign}${WHOLE.format(abs)}`;
}

/** `30/11–06/12/2026`; một ngày thì `06/12/2026`; khác năm thì cả hai đầu đều có năm. */
export function rangeText({ from, to }: { from: string; to: string }): string {
  if (from === to) return formatDate(to);
  return `${from.slice(0, 4) === to.slice(0, 4) ? formatDayLabel(from) : formatDate(from)}–${formatDate(to)}`;
}

export interface Comparison {
  direction: "up" | "down" | "flat" | "none";
  text: string;
}

/** "▼ Giảm 30,8% so với 30/11–06/12/2026". Kỳ trước bằng 0 hoặc không có thì không có phần trăm (BR-132). */
export function compareWithPrevious(current: number, previous: number | undefined, range: { from: string; to: string } | undefined): Comparison {
  if (!previous || !range) return { direction: "none", text: "Kỳ trước chưa có dữ liệu" };
  const percent = Math.round((Math.abs(current - previous) / Math.abs(previous)) * 1000) / 10;
  if (percent === 0) return { direction: "flat", text: `Không đổi so với ${rangeText(range)}` };
  const up = current > previous;
  return { direction: up ? "up" : "down", text: `${up ? "▲ Tăng" : "▼ Giảm"} ${ONE_DECIMAL.format(percent)}% so với ${rangeText(range)}` };
}

/** Mốc thời gian đầy đủ trong hộp số liệu của biểu đồ doanh thu. */
export function bucketTitle(bucket: string, granularity: ManagerReportGranularity): string {
  const d = dayjs(bucket);
  if (granularity === "month") return `Tháng ${d.format("MM/YYYY")}`;
  if (granularity === "week") return `Tuần từ ${d.format("DD/MM/YYYY")}`;
  return d.format("DD/MM/YYYY");
}

/** "Giờ đông nhất: 7h (4 đơn)"; nhiều giờ bằng nhau thì liệt kê đủ. */
export function busiestHourText(rows: { hour: number; orderCount: number }[]): string {
  const peak = Math.max(0, ...rows.map((r) => r.orderCount));
  if (peak === 0) return "Chưa có đơn nào trong khoảng ngày này";
  const hours = rows.filter((r) => r.orderCount === peak).map((r) => `${r.hour}h`);
  return `Giờ đông nhất: ${hours.join(", ")} (${WHOLE.format(peak)} đơn)`;
}

/** Câu "Cách tính" dùng chung cho dashboard Store Manager và Brand Manager, đúng theo cách BE đang tính. */
export function paidOrdersExplanation(orderCount: number): string {
  return `Đếm đơn đã thanh toán trong khoảng ngày: ${WHOLE.format(orderCount)} đơn. Đơn đã huỷ sau khi trả tiền không được tính; đơn chỉ hoàn một phần vẫn được tính.`;
}

/** `orderValue` = tổng tiền (trước hoàn) của các đơn không bị huỷ; null khi BE không trả số đó. */
export function averageExplanation(average: number, orderCount: number, orderValue: number | null): string {
  if (orderCount === 0) return "Chưa có đơn đã thanh toán trong khoảng ngày nên chưa tính được.";
  const basis = "Tính trên tiền trước hoàn của các đơn không bị huỷ (đơn huỷ sau khi trả tiền không tính; tiền hoàn một phần không bị trừ).";
  const division = orderValue === null
    ? `${formatDong(average)} = trung bình của ${WHOLE.format(orderCount)} đơn.`
    : `${formatDong(orderValue)} ÷ ${WHOLE.format(orderCount)} đơn = ${formatDong(average)}.`;
  return `${division} ${basis}`;
}

/** Bảng món: xếp theo số lượng, cùng số lượng thì doanh thu cao đứng trước. */
export function bySales<T>(rows: T[], quantity: (row: T) => number, revenue: (row: T) => number): T[] {
  return [...rows].sort((a, b) => quantity(b) - quantity(a) || revenue(b) - revenue(a));
}
