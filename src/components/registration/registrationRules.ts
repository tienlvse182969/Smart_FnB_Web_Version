import type { RegistrationBusinessType } from "../../types";
import { ApiError } from "../../api/http/client";

/** BR-95: bỏ khoảng trắng và dấu gạch trước khi kiểm. */
export const normalizeTaxCode = (value: string) => value.replace(/[\s-]/g, "");

const TAX_LENGTHS: Record<RegistrationBusinessType, number[]> = { ENTERPRISE: [10, 13], HOUSEHOLD: [10, 12, 13] };

/** Trả thông báo lỗi, hoặc chuỗi rỗng khi hợp lệ. */
export function taxCodeError(value: string, type: RegistrationBusinessType): string {
  const digits = normalizeTaxCode(value);
  if (!digits) return "Vui lòng nhập mã số thuế";
  if (!/^\d+$/.test(digits) || !TAX_LENGTHS[type].includes(digits.length)) {
    return type === "ENTERPRISE"
      ? "Mã số thuế doanh nghiệp gồm 10 hoặc 13 chữ số"
      : "Mã số thuế hộ kinh doanh gồm 10, 12 hoặc 13 chữ số";
  }
  return "";
}

export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const phonePattern = /^0\d{9,10}$/;
export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "application/pdf"];
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

/** Kiểm nhanh ở client (BE vẫn kiểm lại bằng magic bytes). Trả thông báo lỗi hoặc chuỗi rỗng. */
export function evidenceFileError(file: Pick<File, "type" | "size" | "name">, maxBytes = DEFAULT_MAX_BYTES): string {
  const byName = /\.(jpe?g|png|pdf)$/i.test(file.name);
  if (!ACCEPTED_TYPES.includes(file.type) || !byName) return "Chỉ nhận ảnh JPG, PNG hoặc tệp PDF.";
  if (file.size === 0) return "Tệp rỗng.";
  if (file.size > maxBytes) return `Tệp lớn hơn ${Math.round(maxBytes / 1024 / 1024)}MB. Hãy chọn tệp nhỏ hơn.`;
  return "";
}

export const formatFileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export const apiCode = (error: unknown): string | null => (error instanceof ApiError ? error.code ?? null : null);

/** Thông báo cho lỗi gửi/nhập OTP theo mã lỗi của BE. BE gộp sai mã, hết hạn và bị khoá thành một mã để không lộ thông tin. */
export function otpErrorText(error: unknown): string {
  switch (apiCode(error)) {
    case "OTP_INVALID":
      return "Mã không đúng, đã hết hạn hoặc đã bị khoá sau 5 lần nhập sai. Hãy gửi mã mới nếu cần.";
    case "TOO_MANY_REQUESTS":
      return "Bạn thao tác quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.";
    case "CAPTCHA_FAILED":
      return "Xác minh captcha chưa thành công. Vui lòng thử lại.";
    case "CAPTCHA_UNAVAILABLE":
      return "Chưa thể xác minh captcha lúc này. Vui lòng thử lại sau.";
    default:
      return error instanceof ApiError && error.status === 0 ? error.message : "Không xử lý được yêu cầu. Vui lòng thử lại.";
  }
}

export type SubmitFailure = { step: 1 | 2 | 3 | 4; text: string; clearTicket?: boolean };

/** Quyết định quay về bước nào và nói gì khi nộp hồ sơ thất bại. */
export function submitFailure(error: unknown): SubmitFailure {
  switch (apiCode(error)) {
    case "EMAIL_TICKET_INVALID":
      return { step: 2, clearTicket: true, text: "Phiên xác minh email đã hết hạn. Dữ liệu và tệp của bạn vẫn được giữ, chỉ cần xác minh lại email." };
    case "CAPTCHA_FAILED":
    case "CAPTCHA_UNAVAILABLE":
      return { step: 4, text: "Xác minh captcha chưa thành công. Vui lòng thử lại." };
    case "TAX_CODE_INVALID":
      return { step: 1, text: "Mã số thuế không hợp lệ với loại hình đã chọn." };
    case "PLAN_INVALID":
      return { step: 1, text: "Gói đã chọn không còn khả dụng. Vui lòng chọn lại." };
    case "CONSENT_VERSION_MISMATCH":
      return { step: 3, text: "Nội dung đồng ý đã được cập nhật. Vui lòng đọc lại và đồng ý." };
    case "TOO_MANY_REQUESTS":
      return { step: 4, text: "Bạn nộp quá nhiều lần. Vui lòng thử lại sau." };
    case "SUBMIT_CONFLICT":
      return { step: 4, text: "Hệ thống đang xử lý một yêu cầu khác của bạn. Vui lòng thử lại sau vài giây." };
    default:
      if (/^DOCUMENT_/.test(apiCode(error) ?? "")) return { step: 3, text: error instanceof ApiError ? error.message : "Tệp minh chứng không hợp lệ." };
      return { step: 4, text: error instanceof ApiError && error.message ? error.message : "Không gửi được hồ sơ. Vui lòng thử lại." };
  }
}
