/** Nhãn dùng chung cho màn két tiền mặt của Store Manager và Brand Manager. */
import type { CashReason, Resolution } from "../../../api/modules/cashDrawer";
import { formatVnd } from "../../../lib/reportFormat";

export const REASON_LABEL: Record<CashReason, string> = {
  OPERATING: "Chi vận hành",
  SAFE_DROP: "Rút cất két sắt",
  CHANGE_FLOAT: "Nạp tiền lẻ",
  BACKFILL: "Ghi bù",
  OTHER: "Khác",
};

/** Cách xử lý chỉ ghi nhận quyết định; không sửa số đã chốt (sổ chỉ ghi thêm). */
export const RESOLUTION_LABEL: Record<Resolution, { label: string; hint: string }> = {
  BACKFILL: { label: "Duyệt ghi bù", hint: "Khoản lệch là một khoản chi có thật mà người chốt quên ghi (vd. tiền mua đá)." },
  STAFF_COMPENSATION: { label: "Nhân viên bù tiền", hint: "Người chốt két nộp lại phần thiếu." },
  ACCEPT_LOSS: { label: "Chấp nhận hao hụt", hint: "Ghi nhận khoản lệch là hao hụt của quán." },
  REJECT: { label: "Không chấp nhận giải trình", hint: "Khoản lệch được ghi nhận cho người đã chốt két." },
};

/** Bảng thông tin lần chốt (2 cặp nhãn – giá trị mỗi hàng): cột nhãn cùng bề rộng, không xuống dòng; hai cột giá trị chia đều. */
export const COUNT_DESC_STYLES = {
  label: { width: 120, whiteSpace: "nowrap" as const },
  content: { width: "50%" },
};

/** Các lần đếm, mỗi lần một dòng (hiện trong ô có white-space: pre-line). */
export const attemptLines = (attempts: { attempt: number; amount: number }[]) =>
  attempts.map((a) => `Lần ${a.attempt}: ${formatVnd(a.amount)}`).join("\n") || "—";
