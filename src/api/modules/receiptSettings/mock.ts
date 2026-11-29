/** Mock của module receipt_settings: giữ cấu hình trong bộ nhớ của tab (mất khi tải lại trang). */
import { mockDelay } from "../../mock/control";
import { assertMockWritable } from "../../mock/guards";
import type { ReceiptSettingsApi } from "./index";
import { EMPTY_RECEIPT_SETTINGS, type ReceiptSettings } from "./rules";
import { assertValid, toBody } from "./real";

let stored: ReceiptSettings | null = null;

export const receiptSettingsMock: ReceiptSettingsApi = {
  async getReceiptSettings() {
    await mockDelay();
    return { ...(stored ?? EMPTY_RECEIPT_SETTINGS) };
  },

  async updateReceiptSettings(input) {
    await mockDelay();
    assertMockWritable();
    assertValid(input);
    const body = toBody(input);
    stored = {
      ...body,
      reviewUrl: body.reviewUrl ? new URL(body.reviewUrl).href : null,
      updatedAt: new Date().toISOString(),
    };
    return { ...stored };
  },
};
