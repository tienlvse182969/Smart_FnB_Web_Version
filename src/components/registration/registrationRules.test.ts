import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/http/client";
import { evidenceFileError, normalizeTaxCode, otpErrorText, submitFailure, taxCodeError } from "./registrationRules";

describe("mã số thuế", () => {
  it("bỏ khoảng trắng và dấu gạch", () => expect(normalizeTaxCode(" 0312 345-678-001 ")).toBe("0312345678001"));
  it("doanh nghiệp: 10 hoặc 13 số", () => {
    expect(taxCodeError("0312345678", "ENTERPRISE")).toBe("");
    expect(taxCodeError("0312345678-001", "ENTERPRISE")).toBe("");
    expect(taxCodeError("031234567890", "ENTERPRISE")).not.toBe("");
    expect(taxCodeError("12345", "ENTERPRISE")).not.toBe("");
    expect(taxCodeError("03123456AB", "ENTERPRISE")).not.toBe("");
  });
  it("hộ kinh doanh: 10, 12 hoặc 13 số", () => {
    for (const code of ["0312345678", "031234567890", "0312345678001"]) expect(taxCodeError(code, "HOUSEHOLD")).toBe("");
    expect(taxCodeError("03123456789", "HOUSEHOLD")).not.toBe("");
    expect(taxCodeError("", "HOUSEHOLD")).toBe("Vui lòng nhập mã số thuế");
  });
});

describe("tệp minh chứng", () => {
  const file = (type: string, name: string, size = 1000) => ({ type, name, size });
  it("nhận JPG, PNG, PDF ≤ 5MB", () => {
    expect(evidenceFileError(file("image/jpeg", "a.jpg"))).toBe("");
    expect(evidenceFileError(file("image/png", "a.PNG"))).toBe("");
    expect(evidenceFileError(file("application/pdf", "a.pdf", 5 * 1024 * 1024))).toBe("");
  });
  it("từ chối sai định dạng, rỗng hoặc quá lớn", () => {
    expect(evidenceFileError(file("image/gif", "a.gif"))).toMatch(/JPG, PNG hoặc tệp PDF/);
    expect(evidenceFileError(file("image/png", "a.exe"))).toMatch(/JPG, PNG hoặc tệp PDF/);
    expect(evidenceFileError(file("image/png", "a.png", 0))).toBe("Tệp rỗng.");
    expect(evidenceFileError(file("image/png", "a.png", 5 * 1024 * 1024 + 1))).toMatch(/lớn hơn 5MB/);
  });
});

describe("thông báo lỗi theo mã BE", () => {
  it("OTP", () => {
    expect(otpErrorText(new ApiError(400, "x", [], "OTP_INVALID"))).toMatch(/đã hết hạn/);
    expect(otpErrorText(new ApiError(429, "x", [], "TOO_MANY_REQUESTS"))).toMatch(/quá nhiều lần/);
    expect(otpErrorText(new ApiError(400, "x", [], "CAPTCHA_FAILED"))).toMatch(/captcha/);
  });
  it("nộp hồ sơ: vé hết hạn quay về bước 2 và bỏ vé; lỗi tệp về bước 3", () => {
    expect(submitFailure(new ApiError(400, "x", [], "EMAIL_TICKET_INVALID"))).toMatchObject({ step: 2, clearTicket: true });
    expect(submitFailure(new ApiError(400, "Tệp lỗi", [], "DOCUMENT_FORMAT"))).toMatchObject({ step: 3, text: "Tệp lỗi" });
    expect(submitFailure(new ApiError(400, "x", [], "TAX_CODE_INVALID")).step).toBe(1);
    expect(submitFailure(new ApiError(500, "Máy chủ lỗi")).step).toBe(4);
  });
});
