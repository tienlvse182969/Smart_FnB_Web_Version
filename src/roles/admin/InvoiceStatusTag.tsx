import { Tag, Tooltip } from "antd";
import { platformInvoiceStatusText } from "../../lib/platformInvoiceStatus";
import { reviewReasonText } from "./invoiceReview";

const COLORS: Record<string, string> = { PENDING: "gold", PAID: "green", FAILED: "default", NEEDS_REVIEW: "red" };

/** Nhãn trạng thái hoá đơn/thanh toán thuê bao nền tảng (Admin và Staff dùng chung): chữ từ `lib/platformInvoiceStatus`, màu theo trạng thái. */
export default function InvoiceStatusTag({ value, reason }: { value: string; reason?: string | null }) {
  const tag = (
    <Tag color={COLORS[value] ?? "default"} data-testid={`invoice-status-${value}`}>
      {platformInvoiceStatusText(value)}
    </Tag>
  );
  return value === "NEEDS_REVIEW" ? <Tooltip title={`Khách đã trả, cần xác nhận: ${reviewReasonText(reason)}`}>{tag}</Tooltip> : tag;
}
