import type { PlatformInvoiceStatus } from "../types";

/** Nhãn tiếng Việt của trạng thái hoá đơn thuê bao nền tảng (một nơi, dùng cho Admin và Staff). */
export const PLATFORM_INVOICE_STATUS_TEXT: Record<PlatformInvoiceStatus, string> = {
  PENDING: "Chưa thanh toán",
  PAID: "Đã thanh toán",
  FAILED: "Đã huỷ / thất bại",
  NEEDS_REVIEW: "Cần xem xét",
};

/** Nhãn của một mã trạng thái; mã lạ thì hiện nguyên mã. */
export const platformInvoiceStatusText = (status: string): string => (PLATFORM_INVOICE_STATUS_TEXT as Record<string, string | undefined>)[status] ?? status;
