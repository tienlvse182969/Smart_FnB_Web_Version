/**
 * Mã trạng thái của BE (`prisma/schema.prisma`: OrderStatus :120-130, OrderPaymentStatus :132-137, OrderItemStatus :139-149,
 * PaymentMethod :183-189, PaymentStatus :191-197) → nhãn tiếng Việt theo đặc tả v9 mục 5.3 (đơn), 5.4 (dòng món), 5.5 (thanh toán).
 *
 * Map ĐỦ mọi giá trị enum của BE. Giá trị BE không có trong đặc tả (dữ liệu v7 hoặc trạng thái nháp của POS) hiện "Khác (<mã>)"
 * cho tới khi Khánh duyệt nhãn (BAN-GIAO, quyết định 70). Màu theo BR-42: đỏ cảnh báo, vàng đang chờ, xanh xong, xám vô hiệu.
 * "Cần xử lý" (OrderStatus.REQUIRES_ATTENTION) và "Lệch số tiền" (PaymentStatus.AMOUNT_MISMATCH) là enum thật của BE từ `main` `d98b4c1`
 * (migration `20261010090000_payment_mismatch_attention`, quyết định 88); không suy ra từ dữ liệu khác.
 */
import type { StatusColorKey } from "../../../theme";

export const ORDER_STATUS_CODES = ["PENDING", "SUBMITTED", "CONFIRMED", "PREPARING", "READY", "SERVED", "COMPLETED", "DELIVERED", "CANCELLED", "REQUIRES_ATTENTION"] as const;
export const ORDER_PAYMENT_STATUS_CODES = ["UNPAID", "PARTIALLY_PAID", "PAID", "REFUNDED"] as const;
export const ORDER_ITEM_STATUS_CODES = ["PENDING", "QUEUED", "CONFIRMED", "PREPARING", "READY", "SERVED", "DELIVERED", "OUT_OF_STOCK", "CANCELLED"] as const;
export const PAYMENT_METHOD_CODES = ["CASH", "CARD", "BANK_TRANSFER", "E_WALLET", "OTHER"] as const;
export const PAYMENT_STATUS_CODES = ["PENDING", "SUCCESS", "FAILED", "REFUNDED", "PARTIALLY_REFUNDED", "AMOUNT_MISMATCH", "EXPIRED", "REQUIRES_ATTENTION"] as const;

export interface StatusInfo {
  label: string;
  tone: StatusColorKey;
  /** false = giá trị chưa có trong đặc tả (hoặc BE trả mã lạ): nhãn "Khác (<mã>)". */
  known: boolean;
}

const other = (code: string): StatusInfo => ({ label: `Khác (${code})`, tone: "neutral", known: false });
const known = (label: string, tone: StatusColorKey): StatusInfo => ({ label, tone, known: true });

/** Đơn (5.3), mỗi trạng thái một màu riêng. Đơn quầy v9: CONFIRMED = đã chốt, chờ trả; SUBMITTED = đã trả, chờ pha; DELIVERED = pha chế bấm Đã giao (Hoàn tất). */
const ORDER_STATUS: Record<(typeof ORDER_STATUS_CODES)[number], StatusInfo> = {
  PENDING: other("PENDING"),
  SUBMITTED: known("Đã thanh toán", "info"),
  CONFIRMED: known("Chờ thanh toán", "warning"),
  PREPARING: known("Đang pha", "purple"),
  READY: known("Sẵn sàng", "teal"),
  SERVED: other("SERVED"),
  COMPLETED: known("Hoàn tất", "success"),
  DELIVERED: known("Hoàn tất", "success"),
  CANCELLED: known("Đã huỷ", "rose"),
  // Webhook/Kiểm tra lại báo số tiền khác tổng đơn (BR-28): đơn chờ Manager xử lý. Tông đỏ theo BR-42.
  REQUIRES_ATTENTION: known("Cần xử lý", "error"),
};

export function orderStatusInfo(code: string): StatusInfo {
  return (ORDER_STATUS as Record<string, StatusInfo>)[code] ?? other(code);
}

/** Dòng món (5.4). */
const ORDER_ITEM_STATUS: Record<(typeof ORDER_ITEM_STATUS_CODES)[number], StatusInfo> = {
  PENDING: other("PENDING"),
  QUEUED: known("Chờ pha", "warning"),
  CONFIRMED: other("CONFIRMED"),
  PREPARING: known("Đang pha", "purple"),
  READY: known("Xong", "success"),
  SERVED: other("SERVED"),
  DELIVERED: known("Xong", "success"),
  OUT_OF_STOCK: known("Hết món", "error"),
  CANCELLED: known("Đã huỷ", "neutral"),
};

export function orderItemStatusInfo(code: string): StatusInfo {
  return (ORDER_ITEM_STATUS as Record<string, StatusInfo>)[code] ?? other(code);
}

/** Giá trị v7 mà BE còn trả về (đơn cũ): nhãn tiếng Việt, KHÔNG phải "Khác (<mã>)" (QĐ 103), `known: false` vì không có trong đặc tả. */
const legacy = (label: string): StatusInfo => ({ label, tone: "neutral", known: false });

/**
 * Hình thức thanh toán: đặc tả chỉ có tiền mặt và QR (chuyển khoản qua PayOS). CARD, E_WALLET, OTHER là dữ liệu v7 còn trong enum BE
 * (`schema.prisma:184-190`): chỉ hiện nhãn, KHÔNG có trong ô lọc hay lựa chọn nào (`PAYMENT_METHOD_FILTER`).
 */
const PAYMENT_METHOD: Record<(typeof PAYMENT_METHOD_CODES)[number], StatusInfo> = {
  CASH: known("Tiền mặt", "neutral"),
  CARD: legacy("Thẻ"),
  BANK_TRANSFER: known("Chuyển khoản (QR)", "neutral"),
  E_WALLET: legacy("Ví điện tử"),
  OTHER: legacy("Khác"),
};

export function paymentMethodInfo(code: string): StatusInfo {
  return (PAYMENT_METHOD as Record<string, StatusInfo>)[code] ?? other(code);
}

/**
 * Một khoản thanh toán (5.5). PENDING của tiền mặt = "Khởi tạo", của chuyển khoản = "Chờ chuyển khoản"; AMOUNT_MISMATCH = "Lệch số tiền"
 * (BR-28). FAILED, REFUNDED, PARTIALLY_REFUNDED chưa có trong đặc tả (huỷ đơn đã trả không đổi trạng thái thanh toán, 5.5).
 */
export function paymentStatusInfo(code: string, methodCode?: string, expiresAt?: string | null, now: number = Date.now()): StatusInfo {
  switch (code) {
    case "SUCCESS":
      return known("Đã thanh toán", "success");
    case "PENDING":
      if (methodCode === "CASH") return known("Khởi tạo", "neutral");
      // BE không có job hết hạn (#45): khoản QR còn PENDING nhưng quá `expiresAt` thì hiện "Hết hạn" (QĐ 124 / #50).
      if (isQrExpired({ status: code, method: methodCode ?? "", expiresAt }, now)) return known("Hết hạn", "neutral");
      return known("Chờ chuyển khoản", "warning");
    case "AMOUNT_MISMATCH":
      return known("Lệch số tiền", "error");
    // BE `fb7cae9` (migration `20261012100000_late_expired_payos`): QR hết hạn; tiền về sau khi hết hạn cần Manager xem.
    case "EXPIRED":
      return known("Hết hạn", "neutral");
    case "REQUIRES_ATTENTION":
      return known("Cần xử lý", "error");
    // BE đặt FAILED khi mã QR bị huỷ (đổi sang tiền mặt, huỷ đơn, PayOS báo huỷ).
    case "FAILED":
      return known("Đã huỷ", "neutral");
    default:
      return other(code);
  }
}

/** Lý do lỗi/huỷ của một khoản thanh toán (BE `payment.failureReason`) → câu tiếng Việt. Mã lạ giữ nguyên. */
export function paymentFailureText(reason: string | null | undefined): string | null {
  const raw = reason?.trim();
  if (!raw) return null;
  const KNOWN: Record<string, string> = {
    PAYOS_CANCELLED: "Đã huỷ mã QR",
    PAYOS_CANCELLED_SWITCH_TO_CASH: "Huỷ QR, khách đổi sang tiền mặt",
    PAYOS_CANCELLED_ORDER: "Huỷ QR do huỷ đơn",
    PAYOS_EXPIRED: "Mã QR hết hạn",
    PAYMENT_RECEIVED_AFTER_EXPIRY: "Tiền về sau khi QR hết hạn",
  };
  if (KNOWN[raw]) return KNOWN[raw];
  // BE huỷ QR kèm ghi chú: `PAYOS_CANCELLED: <ghi chú của thu ngân>`.
  const withNote = /^PAYOS_CANCELLED:\s*(.+)$/s.exec(raw);
  if (withNote) return `Huỷ mã QR: ${withNote[1].trim()}`;
  return raw;
}

/** Khoản đã thực sự nhận tiền (kể cả đã hoàn sau đó). QR đã huỷ/hết hạn/đang chờ không tính. */
export const RECEIVED_PAYMENT_STATUSES: readonly string[] = ["SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED"];

/** Hình thức thanh toán của đơn: chỉ các khoản đã nhận tiền, không trùng lặp. Chưa nhận đồng nào → rỗng. */
export function receivedPaymentMethods(payments: { method: string; status: string }[]): string[] {
  return [...new Set(payments.filter((p) => RECEIVED_PAYMENT_STATUSES.includes(p.status)).map((p) => paymentMethodInfo(p.method).label))];
}

/**
 * Dòng combo cha không tự đi qua pha chế (BE để `PENDING`): lấy trạng thái theo các món bên trong.
 * Có món đang pha → Đang pha; tất cả xong → Xong; tất cả huỷ/hết món → Đã huỷ; còn lại → Chờ pha.
 */
export function comboLineStatusInfo(childStatuses: string[]): StatusInfo {
  const live = childStatuses.filter((s) => s !== "CANCELLED" && s !== "OUT_OF_STOCK");
  if (!childStatuses.length) return known("Chờ pha", "warning");
  if (!live.length) return known("Đã huỷ", "neutral");
  if (live.some((s) => s === "PREPARING")) return known("Đang pha", "purple");
  if (live.every((s) => s === "READY" || s === "DELIVERED" || s === "SERVED")) return known("Xong", "success");
  return known("Chờ pha", "warning");
}

/** Khoản QR (không phải tiền mặt) còn `PENDING` nhưng đã quá hạn mã. Thiếu `expiresAt` → không coi là hết hạn. */
export function isQrExpired(p: { status: string; method: string; expiresAt?: string | null }, now: number = Date.now()): boolean {
  if (p.status !== "PENDING" || p.method === "CASH" || !p.expiresAt) return false;
  const at = new Date(p.expiresAt).getTime();
  return Number.isFinite(at) && at <= now;
}

/**
 * Lý do "Cần xử lý" (QĐ 123). Mã BE ghi ở `orders.attention_reason` (`fb7cae9`): PAID_ITEM_OUT_OF_STOCK, PAID_OPTION_OUT_OF_STOCK,
 * PAYMENT_RECEIVED_AFTER_EXPIRY. Đơn lệch tiền BE chưa ghi lý do (#77): suy từ khoản AMOUNT_MISMATCH. Mã lạ → "Khác (<mã>)".
 * Trả `null` khi đơn không có lý do nào biết được (đơn không ở trạng thái cần xử lý).
 */
export type AttentionReasonKind = "AMOUNT_MISMATCH" | "RECEIVED_AFTER_EXPIRY" | "ITEM_OUT_OF_STOCK" | "OPTION_OUT_OF_STOCK" | "RECEIVED_AFTER_CANCELLATION" | "UNKNOWN";

const ATTENTION_REASON: Record<string, { kind: AttentionReasonKind; label: string }> = {
  PAYMENT_AMOUNT_MISMATCH: { kind: "AMOUNT_MISMATCH", label: "Lệch số tiền" },
  PAYMENT_RECEIVED_AFTER_EXPIRY: { kind: "RECEIVED_AFTER_EXPIRY", label: "Tiền về sau khi QR hết hạn" },
  PAID_ITEM_OUT_OF_STOCK: { kind: "ITEM_OUT_OF_STOCK", label: "Hết món (đơn đã trả)" },
  PAID_OPTION_OUT_OF_STOCK: { kind: "OPTION_OUT_OF_STOCK", label: "Hết tuỳ chọn (đơn đã trả)" },
  PAYMENT_RECEIVED_AFTER_CANCELLATION: { kind: "RECEIVED_AFTER_CANCELLATION", label: "Tiền về sau khi đơn đã huỷ" },
  // Khách quét QR rồi chuyển sang trả tiền mặt, tiền QR vẫn về sau đó: phải hoàn khoản QR (cùng cách xử lý như sau huỷ).
  PAYMENT_RECEIVED_AFTER_SWITCH_TO_CASH: { kind: "RECEIVED_AFTER_CANCELLATION", label: "Tiền QR về sau khi đã thu tiền mặt" },
};

export function attentionReasonInfo(order: { attentionReason?: string | null; payments: { status: string }[] }): { code: string | null; kind: AttentionReasonKind; label: string; known: boolean } {
  const code = order.attentionReason ?? null;
  if (code) {
    const hit = ATTENTION_REASON[code];
    return hit ? { code, ...hit, known: true } : { code, kind: "UNKNOWN", label: `Khác (${code})`, known: false };
  }
  if (order.payments.some((p) => p.status === "AMOUNT_MISMATCH")) return { code: null, ...ATTENTION_REASON.PAYMENT_AMOUNT_MISMATCH, known: true };
  if (order.payments.some((p) => p.status === "REQUIRES_ATTENTION")) return { code: null, ...ATTENTION_REASON.PAYMENT_RECEIVED_AFTER_EXPIRY, known: true };
  return { code: null, kind: "UNKNOWN", label: "Chưa rõ lý do", known: false };
}

/**
 * Trạng thái thanh toán của CẢ ĐƠN trong danh sách: từ `paymentStatus` của đơn, trạng thái đơn và các khoản thanh toán kèm theo.
 * Đơn chưa trả: có khoản chuyển khoản đang chờ → "Chờ chuyển khoản"; đơn đã huỷ → "Đã huỷ"; còn lại → "Khởi tạo".
 * PARTIALLY_PAID và REFUNDED là dữ liệu v7, chưa có trong đặc tả.
 */
export function orderPaymentInfo(order: {
  status: string;
  paymentStatus: string;
  payments: { method: string; status: string; expiresAt?: string | null }[];
}, now: number = Date.now()): StatusInfo {
  switch (order.paymentStatus) {
    case "PAID":
      return known("Đã thanh toán", "success");
    case "UNPAID":
      if (order.status === "CANCELLED") return known("Đã huỷ", "neutral");
      if (order.payments.some((p) => p.status === "AMOUNT_MISMATCH")) return known("Lệch số tiền", "error");
      if (order.payments.some((p) => p.status === "REQUIRES_ATTENTION")) return known("Cần xử lý", "error");
      // Còn khoản chờ chưa quá hạn → "Chờ chuyển khoản"; mọi khoản QR đã hết hạn (EXPIRED hoặc PENDING quá `expiresAt`) → "QR hết hạn".
      if (order.payments.some((p) => p.status === "PENDING" && p.method !== "CASH" && !isQrExpired(p, now))) return known("Chờ chuyển khoản", "warning");
      if (order.payments.some((p) => p.method !== "CASH" && (p.status === "EXPIRED" || isQrExpired(p, now)))) return known("QR hết hạn", "neutral");
      return known("Khởi tạo", "neutral");
    default:
      return other(order.paymentStatus);
  }
}

/**
 * MỘT nhãn trạng thái cho danh sách đơn (thay cho hai cột "Trạng thái đơn" + "Thanh toán"). Giữ được điều cột Thanh toán từng
 * cho biết: đơn huỷ SAU khi đã trả tiền (có hoàn tiền) khác đơn huỷ khi chưa trả; đơn chờ thanh toán có QR đang chờ hay đã hết hạn.
 */
export function orderListStatusInfo(
  order: {
    status: string;
    paymentStatus: string;
    payments: { method: string; status: string; expiresAt?: string | null }[];
    refunds?: { status: string }[];
  },
  now: number = Date.now(),
): StatusInfo {
  const refunds = order.refunds ?? [];
  if (order.status === "CANCELLED") {
    if (refunds.some((r) => r.status === "PENDING")) return known("Đã huỷ · chờ hoàn tiền", "warning");
    if (refunds.length > 0) return known("Đã huỷ · đã hoàn tiền", "rose");
    if (order.paymentStatus === "PAID") return known("Đã huỷ sau khi thanh toán", "rose");
    return known("Đã huỷ", "rose");
  }
  if (order.status === "CONFIRMED" && order.paymentStatus === "UNPAID") {
    const pay = orderPaymentInfo(order, now);
    // QR hết hạn thì đơn vẫn đang chờ khách trả: giữ màu vàng của "Chờ thanh toán", không dùng xám.
    return pay.label === "Khởi tạo" ? known("Chờ thanh toán", "warning") : known(`Chờ thanh toán · ${pay.label}`, pay.tone === "neutral" ? "warning" : pay.tone);
  }
  return orderStatusInfo(order.status);
}

export const REFUND_STATUS_CODES = ["PENDING", "COMPLETED"] as const;
export const REFUND_METHOD_CODES = ["CASH", "BANK_TRANSFER"] as const;
export const REFUND_SOURCE_CODES = ["MANAGER_CANCELLATION", "LATE_PAYMENT"] as const;

/**
 * Khoản phải hoàn (BM-06, BR-49/50; enum `RefundStatus` của BE `514c426`, migration `20261011100000_paid_order_refunds`).
 * Chờ hoàn = vàng (việc còn phải làm), Đã hoàn = xanh.
 */
export function refundStatusInfo(code: string): StatusInfo {
  switch (code) {
    case "PENDING":
      return known("Chờ hoàn tiền", "warning");
    case "COMPLETED":
      return known("Đã hoàn tiền", "success");
    default:
      return other(code);
  }
}

/** Cách hoàn (`RefundMethod`): tiền mặt ghi là đã hoàn ngay; chuyển khoản chờ Manager đánh dấu. */
export function refundMethodInfo(code: string): StatusInfo {
  switch (code) {
    case "CASH":
      return known("Tiền mặt tại quầy", "neutral");
    case "BANK_TRANSFER":
      return known("Chuyển khoản", "neutral");
    default:
      return other(code);
  }
}

/** Nguồn khoản hoàn (`RefundSource`). */
export function refundSourceInfo(code: string): StatusInfo {
  switch (code) {
    case "MANAGER_CANCELLATION":
      return known("Quản lý cửa hàng huỷ đơn đã trả", "neutral");
    case "LATE_PAYMENT":
      return known("Tiền về sau khi đơn đã huỷ", "warning");
    default:
      return other(code);
  }
}

/** Ô lọc "Hoàn tiền": BE chỉ lọc theo `refundStatus` của khoản hoàn (`ManagerOrderQueryDto`). */
export const REFUND_STATUS_FILTER: { value: string; label: string }[] = [
  { value: "PENDING", label: "Còn khoản chờ hoàn" },
  { value: "COMPLETED", label: "Đã hoàn xong" },
];

/** Lựa chọn của ô lọc: giá trị gửi BE → nhãn. Ô trạng thái đơn bỏ các mã chưa có trong đặc tả. */
export const ORDER_STATUS_FILTER: { value: string; label: string }[] = [
  { value: "CONFIRMED", label: "Chờ thanh toán" },
  { value: "SUBMITTED", label: "Đã thanh toán" },
  { value: "PREPARING", label: "Đang pha" },
  { value: "READY", label: "Sẵn sàng" },
  { value: "DELIVERED", label: "Hoàn tất" },
  { value: "CANCELLED", label: "Đã huỷ" },
  { value: "REQUIRES_ATTENTION", label: "Cần xử lý" },
];

/** BE lọc theo `paymentStatus` của đơn: PAID hoặc UNPAID (UNPAID gồm Khởi tạo, Chờ chuyển khoản, Đã huỷ). */
export const ORDER_PAYMENT_FILTER: { value: string; label: string }[] = [
  { value: "PAID", label: "Đã thanh toán" },
  { value: "UNPAID", label: "Chưa thanh toán" },
];

export const PAYMENT_METHOD_FILTER: { value: string; label: string }[] = [
  { value: "CASH", label: "Tiền mặt" },
  { value: "BANK_TRANSFER", label: "Chuyển khoản (QR)" },
];
