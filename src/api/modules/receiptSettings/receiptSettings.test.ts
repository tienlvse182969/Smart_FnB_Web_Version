import { describe, expect, it } from "vitest";
import { isGoogleReviewUrl, validateReceiptSettings } from "./rules";
import { toBody } from "./real";

const input = (over: Partial<Parameters<typeof validateReceiptSettings>[0]> = {}) => ({
  wifiName: "",
  wifiPassword: "",
  reviewUrl: "",
  footerNote: "",
  ...over,
});

describe("tuỳ biến hoá đơn (BM-08)", () => {
  it("nhận link https của Google Maps, từ chối link khác", () => {
    expect(isGoogleReviewUrl("https://g.page/r/CabcDEF/review")).toBe(true);
    expect(isGoogleReviewUrl("https://maps.app.goo.gl/AbC123")).toBe(true);
    expect(isGoogleReviewUrl("https://www.google.com.vn/maps/place/Quan")).toBe(true);
    expect(isGoogleReviewUrl("http://g.page/r/abc/review")).toBe(false);
    expect(isGoogleReviewUrl("https://google.com.evil.example/maps")).toBe(false);
    expect(isGoogleReviewUrl("không phải link")).toBe(false);
  });

  it("form trống là hợp lệ; lỗi theo từng ô bằng tiếng Việt", () => {
    expect(validateReceiptSettings(input())).toEqual({});
    const errors = validateReceiptSettings(
      input({ wifiPassword: "mậtkhẩu", reviewUrl: "https://example.com", footerNote: "x".repeat(121) }),
    );
    expect(errors.wifiPassword).toMatch(/không dấu/);
    expect(errors.reviewUrl).toMatch(/Google Maps/);
    expect(errors.footerNote).toMatch(/120/);
  });

  it("ô để trống gửi null để BE bỏ dòng đó", () => {
    expect(toBody(input({ wifiName: "  Quan_Wifi ", wifiPassword: " " }))).toEqual({
      wifiName: "Quan_Wifi",
      wifiPassword: null,
      reviewUrl: null,
      footerNote: null,
    });
  });
});
