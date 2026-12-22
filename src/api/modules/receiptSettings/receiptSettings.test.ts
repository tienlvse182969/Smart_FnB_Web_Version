import { describe, expect, it } from "vitest";
import { isReviewUrl, validateReceiptSettings, wifiQrPayload } from "./rules";
import { toBody } from "./real";

const input = (over: Partial<Parameters<typeof validateReceiptSettings>[0]> = {}) => ({
  wifiName: "",
  wifiPassword: "",
  reviewUrl: "",
  footerNote: "",
  ...over,
});

describe("tuỳ biến hoá đơn (BM-08)", () => {
  it("nhận link https công khai của mọi trang, từ chối http, IP/nội bộ và link giả tên miền", () => {
    expect(isReviewUrl("https://g.page/r/CabcDEF/review")).toBe(true);
    expect(isReviewUrl("https://maps.app.goo.gl/AbC123")).toBe(true);
    expect(isReviewUrl("https://www.google.com.vn/maps/place/Quan")).toBe(true);
    expect(isReviewUrl("https://www.facebook.com/profile.php?id=61597789108426")).toBe(true);
    expect(isReviewUrl("https://www.tiktok.com/@quan.cafe")).toBe(true);
    expect(isReviewUrl("https://quancaphe.vn/danh-gia")).toBe(true);
    expect(isReviewUrl("http://g.page/r/abc/review")).toBe(false);
    expect(isReviewUrl("https://localhost/review")).toBe(false);
    expect(isReviewUrl("https://192.168.1.10/review")).toBe(false);
    expect(isReviewUrl("https://google.com@evil.example/maps")).toBe(false);
    expect(isReviewUrl("không phải link")).toBe(false);
  });

  it("form trống là hợp lệ; lỗi theo từng ô bằng tiếng Việt", () => {
    expect(validateReceiptSettings(input())).toEqual({});
    const errors = validateReceiptSettings(
      input({ wifiPassword: "mậtkhẩu", reviewUrl: "http://example.com", footerNote: "x".repeat(121) }),
    );
    expect(errors.wifiPassword).toMatch(/không dấu/);
    expect(errors.reviewUrl).toMatch(/https/);
    expect(errors.footerNote).toMatch(/120/);
  });

  it("mã QR wifi theo định dạng chuẩn: có kiểu bảo mật và thoát ký tự đặc biệt", () => {
    expect(wifiQrPayload("Quan_Guest", "matkhau123")).toBe("WIFI:T:WPA;S:Quan_Guest;P:matkhau123;;");
    expect(wifiQrPayload(" Cà phê ", "")).toBe("WIFI:T:nopass;S:Cà phê;;");
    expect(wifiQrPayload("A;B", 'p:a,s"s\\')).toBe('WIFI:T:WPA;S:A\\;B;P:p\\:a\\,s\\"s\\\\;;');
    expect(wifiQrPayload("", "matkhau123")).toBeNull();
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
