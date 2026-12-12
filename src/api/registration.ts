/**
 * Đăng ký doanh nghiệp (công khai, không Bearer) và phần xem minh chứng của nhân viên nền tảng.
 * Bám `docs/API-dang-ky-xac-minh-cho-FE.md` ở BE. Không có bản mock: luồng này cần BE thật (OTP, file, captcha).
 */
import { API_BASE_URL } from "../config";
import { ApiError, parseBody, request, toApiError } from "./http/client";
import type { RegistrationBusinessType, RegistrationDocumentType, RegistrationStatus } from "../types";

export const DOCUMENT_TYPES: RegistrationDocumentType[] = ["BUSINESS_CERT", "ID_FRONT", "ID_BACK"];

export const DOCUMENT_LABEL: Record<RegistrationDocumentType, string> = {
  BUSINESS_CERT: "Giấy chứng nhận đăng ký (có mã số thuế)",
  ID_FRONT: "CCCD mặt trước",
  ID_BACK: "CCCD mặt sau",
};

export type RegistrationRequirements = {
  consentVersion: string;
  businessTypes: RegistrationBusinessType[];
  expectedBranchCount: { min: number; max: number };
  documents: { required: RegistrationDocumentType[]; formats: string[]; maxBytes: number };
  otp: { length: number; expiresInSeconds: number; resendAfterSeconds: number };
};

export type OtpSendResult = { sent: true; resendAfterSeconds: number; expiresInSeconds: number };
export type OtpTicket = { ticket: string; expiresAt: string };

export type SubmitFields = {
  businessName: string;
  businessType: RegistrationBusinessType;
  taxCode: string;
  headquartersAddress: string;
  expectedBranchCount: number;
  requestedPlanId: string;
  representativeName: string;
  representativeEmail: string;
  representativePhone: string;
  consentVersion: string;
  emailTicket: string;
  turnstileToken?: string;
};

export type TrackingView = {
  applicationCode: string;
  status: RegistrationStatus;
  businessName: string;
  businessType: RegistrationBusinessType | null;
  taxCode: string | null;
  representativeName: string;
  representativeEmail: string;
  expectedBranchCount: number | null;
  requestedPlan: { id: string; code: string; name: string; monthlyPrice: string | number } | null;
  submittedAt: string;
  documents: { type: RegistrationDocumentType; version: number; uploadedAt: string }[];
  needsInfo: { documentTypes: RegistrationDocumentType[]; note: string; expiresAt: string } | null;
  canSupplement: boolean;
  canCancel: boolean;
};

const base = "/registration-applications";

export function buildSubmitForm(fields: SubmitFields, files: Record<RegistrationDocumentType, File>): FormData {
  const form = new FormData();
  form.set("businessName", fields.businessName.trim());
  form.set("businessType", fields.businessType);
  form.set("taxCode", fields.taxCode.trim());
  if (fields.headquartersAddress.trim()) form.set("headquartersAddress", fields.headquartersAddress.trim());
  form.set("expectedBranchCount", String(fields.expectedBranchCount));
  form.set("requestedPlanId", fields.requestedPlanId);
  form.set("representativeName", fields.representativeName.trim());
  form.set("representativeEmail", fields.representativeEmail.trim().toLowerCase());
  form.set("representativePhone", fields.representativePhone.trim());
  form.set("consent", "true");
  form.set("consentVersion", fields.consentVersion);
  form.set("emailTicket", fields.emailTicket);
  if (fields.turnstileToken) form.set("turnstileToken", fields.turnstileToken);
  for (const type of DOCUMENT_TYPES) form.set(type, files[type], files[type].name);
  return form;
}

/** `fetch` chưa báo tiến trình tải lên nên phần gửi file dùng XHR; lỗi được chuẩn hoá về `ApiError` như `request()`. */
function upload<T>(path: string, form: FormData, onProgress?: (percent: number) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}${path}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onerror = () => reject(new ApiError(0, "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại."));
    xhr.onload = async () => {
      const body = await parseBody(new Response(xhr.responseText, { status: xhr.status }));
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else {
        const error = toApiError(xhr.status, body);
        error.method = "POST";
        reject(error);
      }
    };
    xhr.send(form);
  });
}

export const registrationApi = {
  requirements: () => request<RegistrationRequirements>(`${base}/requirements`, { anonymous: true }),
  sendOtp: (email: string, turnstileToken?: string) =>
    request<OtpSendResult>(`${base}/otp/send`, { method: "POST", anonymous: true, body: { email: email.trim().toLowerCase(), turnstileToken } }),
  verifyOtp: (email: string, code: string) =>
    request<OtpTicket>(`${base}/otp/verify`, { method: "POST", anonymous: true, body: { email: email.trim().toLowerCase(), code } }),
  submit: (form: FormData, onProgress?: (percent: number) => void) => upload<{ received: true; message: string }>(base, form, onProgress),

  tracking: (token: string) => request<TrackingView>(`${base}/tracking?token=${encodeURIComponent(token)}`, { anonymous: true }),
  supplement: (token: string, files: Partial<Record<RegistrationDocumentType, File>>, onProgress?: (percent: number) => void) => {
    const form = new FormData();
    form.set("token", token);
    for (const [type, file] of Object.entries(files)) if (file) form.set(type, file, file.name);
    return upload<{ submitted: true; status: RegistrationStatus }>(`${base}/tracking/supplement`, form, onProgress);
  },
  cancel: (token: string) => request<{ cancelled: true }>(`${base}/tracking/cancel`, { method: "POST", anonymous: true, body: { token } }),
};

/** Nhân viên và Admin cùng dùng đường `/platform-staff` (Admin kế thừa vai trò nhân viên nền tảng). */
export const reviewDocumentsApi = {
  requestInfo: (basePath: "/admin" | "/platform-staff", id: string, documentTypes: RegistrationDocumentType[], note: string) =>
    request(`${basePath}/registration-applications/${id}/request-info`, { method: "POST", body: { documentTypes, note: note.trim() } }),
  /** Xin link ký mới mỗi lần xem; link hết hạn trong tối đa 5 phút và mỗi lần xin được ghi nhật ký. */
  async viewLink(id: string, documentId: string) {
    const link = await request<{ url: string; expiresAt: string; mimeType: string; local: boolean }>(
      `/platform-staff/registration-applications/${id}/documents/${documentId}/view-link`,
      { method: "POST" },
    );
    // Link local là đường dẫn tương đối của BE (đã gồm tiền tố API); link S3/R2 là URL tuyệt đối.
    const origin = new URL(API_BASE_URL).origin;
    return { ...link, url: link.url.startsWith("/") ? `${origin}${link.url}` : link.url };
  },
};
