/**
 * Module receipt_settings — Store Manager tuỳ biến hoá đơn của chi nhánh (BM-08): tên/mật khẩu wifi, link đánh giá
 * Google Maps (in thành mã QR) và lời nhắn cuối phiếu. Chi nhánh lấy từ JWT. Real: GET/PUT `/manager/receipt-settings`.
 */
import { defineApi } from "../../define";
import { receiptSettingsMock } from "./mock";
import { receiptSettingsReal } from "./real";
import type { ReceiptSettings, ReceiptSettingsInput } from "./rules";

export { EMPTY_RECEIPT_SETTINGS, type ReceiptSettings, type ReceiptSettingsInput } from "./rules";

export interface ReceiptSettingsApi {
  getReceiptSettings(): Promise<ReceiptSettings>;
  /** Ô để trống = bỏ dòng đó khỏi hoá đơn. Lỗi kiểm tra (400) mang thông điệp tiếng Việt. */
  updateReceiptSettings(input: ReceiptSettingsInput): Promise<ReceiptSettings>;
}

export const receiptSettingsApi = defineApi<ReceiptSettingsApi>("receipt_settings", {
  real: receiptSettingsReal,
  mock: receiptSettingsMock,
});
