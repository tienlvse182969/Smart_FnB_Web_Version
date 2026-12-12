import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/http/client";
import { evidenceFileError, normalizeTaxCode, submitFailure, taxCodeError } from "./registrationRules";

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
  it("nộp hồ sơ: lỗi tệp và đồng ý về bước 2, lỗi captcha và giới hạn về bước 3", () => {
    expect(submitFailure(new ApiError(400, "Tệp lỗi", [], "DOCUMENT_FORMAT"))).toMatchObject({ step: 2, text: "Tệp lỗi" });
    expect(submitFailure(new ApiError(400, "x", [], "CONSENT_VERSION_MISMATCH")).step).toBe(2);
    expect(submitFailure(new ApiError(400, "x", [], "TAX_CODE_INVALID")).step).toBe(1);
    expect(submitFailure(new ApiError(400, "x", [], "PLAN_INVALID")).step).toBe(1);
    expect(submitFailure(new ApiError(400, "x", [], "CAPTCHA_FAILED"))).toMatchObject({ step: 3, text: "Xác minh captcha chưa thành công. Vui lòng thử lại." });
    expect(submitFailure(new ApiError(429, "x", [], "TOO_MANY_REQUESTS")).step).toBe(3);
    expect(submitFailure(new ApiError(500, "Máy chủ lỗi")).step).toBe(3);
  });
  it("captcha không khả dụng: báo sự cố hệ thống, không nhắc captcha", () => {
    expect(submitFailure(new ApiError(503, "x", [], "CAPTCHA_UNAVAILABLE"))).toEqual({ step: 3, text: "Hệ thống đăng ký đang gặp sự cố, vui lòng thử lại sau ít phút" });
  });
});
