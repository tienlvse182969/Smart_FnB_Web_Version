/** Bản REAL của module receipt_settings — BE `branch-manager.controller.ts` GET/PUT `manager/receipt-settings` (chỉ MANAGER). */
import { request } from "../../http/client";
import { ApiError } from "../../http/errors";
import type { ReceiptSettingsApi } from "./index";
import { validateReceiptSettings, type ReceiptSettings, type ReceiptSettingsInput } from "./rules";

type RawReceiptSettings = Partial<ReceiptSettings>;

export function mapReceiptSettings(raw: RawReceiptSettings): ReceiptSettings {
  return {
    wifiName: raw.wifiName ?? null,
    wifiPassword: raw.wifiPassword ?? null,
    reviewUrl: raw.reviewUrl ?? null,
    footerNote: raw.footerNote ?? null,
    updatedAt: raw.updatedAt ?? null,
  };
}

/** Lỗi kiểm tra đầu tiên (theo thứ tự ô trên form), hoặc `null` nếu hợp lệ. */
export function assertValid(input: ReceiptSettingsInput) {
  const errors = Object.values(validateReceiptSettings(input));
  if (errors.length) throw new ApiError(400, errors[0], errors);
}

/** Chuỗi rỗng = xoá dòng đó; BE nhận `null`/chuỗi rỗng như nhau, gửi `null` cho rõ nghĩa. */
export const toBody = (input: ReceiptSettingsInput) => ({
  wifiName: input.wifiName.trim() || null,
  wifiPassword: input.wifiPassword.trim() || null,
  reviewUrl: input.reviewUrl.trim() || null,
  footerNote: input.footerNote.trim() || null,
});

export const receiptSettingsReal: ReceiptSettingsApi = {
  async getReceiptSettings() {
    return mapReceiptSettings(await request<RawReceiptSettings>("/manager/receipt-settings"));
  },

  async updateReceiptSettings(input) {
    assertValid(input);
    return mapReceiptSettings(
      await request<RawReceiptSettings>("/manager/receipt-settings", { method: "PUT", body: toBody(input) }),
    );
  },
};
