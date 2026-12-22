/**
 * Kiểm tra dữ liệu tuỳ biến hoá đơn (BM-08) trước khi gửi BE. Cùng quy tắc với BE `branch-manager/receipt-settings.ts`
 * nên lỗi hiện ngay bằng tiếng Việt thay vì câu tiếng Anh của BE.
 */
export const RECEIPT_LIMITS = { wifiName: 32, wifiPassword: 63, reviewUrl: 500, footerNote: 120 } as const;

export interface ReceiptSettings {
  wifiName: string | null;
  wifiPassword: string | null;
  reviewUrl: string | null;
  footerNote: string | null;
  updatedAt: string | null;
}

export const EMPTY_RECEIPT_SETTINGS: ReceiptSettings = {
  wifiName: null,
  wifiPassword: null,
  reviewUrl: null,
  footerNote: null,
  updatedAt: null,
};

export interface ReceiptSettingsInput {
  wifiName: string;
  wifiPassword: string;
  reviewUrl: string;
  footerNote: string;
}

export type ReceiptSettingsErrors = Partial<Record<keyof ReceiptSettingsInput, string>>;

/** Tên miền công khai (facebook.com, g.page, quan.vn…); không nhận localhost, địa chỉ IP. */
const PUBLIC_HOST = /^([a-z0-9_-]+\.)+[a-z][a-z0-9-]+$/;

/**
 * Link đánh giá: mọi trang https công khai (Google Maps, Facebook, TikTok, web riêng của quán…), cùng quy tắc với BE
 * `normalizeReviewUrl`. Không nhận link kèm tài khoản (`https://google.com@trang-la.com`) vì nhìn như dẫn tới trang khác.
 */
export function isReviewUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  return !url.username && !url.password && PUBLIC_HOST.test(url.hostname.toLowerCase());
}

/**
 * Nội dung mã QR wifi (định dạng chuẩn `WIFI:T:…;S:…;P:…;;`): điện thoại quét bằng camera là hiện nút kết nối, như tự
 * chọn mạng rồi nhập mật khẩu. Có mật khẩu thì `T:WPA` (dùng chung cho WPA/WPA2/WPA3 cá nhân), không có thì `T:nopass`
 * — thiếu `T` nhiều máy hiểu là mạng không mật khẩu và kết nối hỏng. Các ký tự \ ; , : " phải thêm \ phía trước.
 * Không có tên wifi thì không có mã. Giống `wifiQrPayload` của bill PDF (BE) và app thu ngân.
 */
export function wifiQrPayload(name: string | null | undefined, password: string | null | undefined): string | null {
  const ssid = name?.trim();
  if (!ssid) return null;
  const escape = (value: string) => value.replace(/[\\;,:"]/g, (char) => `\\${char}`);
  const secret = password?.trim();
  return secret ? `WIFI:T:WPA;S:${escape(ssid)};P:${escape(secret)};;` : `WIFI:T:nopass;S:${escape(ssid)};;`;
}

/** Chữ có dấu tiếng Việt / ký tự ngoài ASCII: máy in chế độ chữ in không dấu hoặc thành "?". */
export const hasNonAscii = (value: string) => /[^\x20-\x7e]/.test(value);

export function validateReceiptSettings(input: ReceiptSettingsInput): ReceiptSettingsErrors {
  const errors: ReceiptSettingsErrors = {};
  const wifiName = input.wifiName.trim();
  const wifiPassword = input.wifiPassword.trim();
  const reviewUrl = input.reviewUrl.trim();
  const footerNote = input.footerNote.trim();

  if (wifiName.length > RECEIPT_LIMITS.wifiName) errors.wifiName = `Tên wifi tối đa ${RECEIPT_LIMITS.wifiName} ký tự.`;
  if (wifiPassword.length > RECEIPT_LIMITS.wifiPassword) {
    errors.wifiPassword = `Mật khẩu wifi tối đa ${RECEIPT_LIMITS.wifiPassword} ký tự.`;
  } else if (hasNonAscii(wifiPassword)) {
    errors.wifiPassword = "Mật khẩu wifi chỉ gồm chữ không dấu, số và ký hiệu bàn phím để máy in in đúng.";
  }
  if (reviewUrl) {
    if (!isReviewUrl(reviewUrl)) {
      errors.reviewUrl = "Hãy dán link đầy đủ, bắt đầu bằng https:// (Google Maps, Facebook, TikTok hoặc trang đánh giá khác).";
    } else if (new URL(reviewUrl).href.length > RECEIPT_LIMITS.reviewUrl) {
      errors.reviewUrl = `Link đánh giá tối đa ${RECEIPT_LIMITS.reviewUrl} ký tự.`;
    }
  }
  if (footerNote.length > RECEIPT_LIMITS.footerNote) {
    errors.footerNote = `Lời nhắn tối đa ${RECEIPT_LIMITS.footerNote} ký tự.`;
  }
  return errors;
}
