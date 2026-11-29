import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { branchApi, receiptSettingsApi, EMPTY_RECEIPT_SETTINGS } from "../../api";
import { BrandContext, PLATFORM_BRAND_TOKENS } from "../../theme";
import { PLATFORM_LOGO } from "../../components/brand/PlatformLogo";
import ReceiptSettings from "./ReceiptSettings";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const mount = () => render(<AntApp><ReceiptSettings /></AntApp>);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(branchApi, "getBranch").mockRejectedValue(new Error("offline"));
});

describe("ReceiptSettings (BM-08)", () => {
  it("xem trước cập nhật theo ô nhập và lưu gửi đúng dữ liệu", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    const update = vi.spyOn(receiptSettingsApi, "updateReceiptSettings").mockImplementation(async (input) => ({
      wifiName: input.wifiName || null,
      wifiPassword: input.wifiPassword || null,
      reviewUrl: input.reviewUrl || null,
      footerNote: input.footerNote || null,
      updatedAt: "2026-11-28T03:00:00.000Z",
    }));
    mount();

    const name = await screen.findByTestId("receipt-wifi-name");
    expect(screen.queryByTestId("preview-wifi")).toBeNull();
    fireEvent.change(name, { target: { value: "Quan_Guest" } });
    fireEvent.change(screen.getByTestId("receipt-wifi-password"), { target: { value: "12345678" } });
    expect(screen.getByTestId("preview-wifi").textContent).toContain("Quan_Guest");

    fireEvent.change(screen.getByTestId("receipt-review-url"), { target: { value: "https://g.page/r/Cabc/review" } });
    expect(screen.getByTestId("preview-review-qr")).toBeTruthy();

    fireEvent.click(screen.getByTestId("receipt-save"));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({
        wifiName: "Quan_Guest",
        wifiPassword: "12345678",
        reviewUrl: "https://g.page/r/Cabc/review",
        footerNote: "",
      }),
    );
  });

  it("link không phải Google Maps: báo lỗi, không có QR và không cho lưu", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    mount();
    fireEvent.change(await screen.findByTestId("receipt-review-url"), { target: { value: "https://example.com/review" } });

    expect(screen.getByText(/Hãy dán link https của Google Maps/)).toBeTruthy();
    expect(screen.queryByTestId("preview-review-qr")).toBeNull();
    expect((screen.getByTestId("receipt-save") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("receipt-review-open").getAttribute("href")).toBeNull();
  });

  it("cuối bill luôn có dòng Powered by Smart F&B Platform, sau lời nhắn của quán", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS, footerNote: "Hẹn gặp lại!" });
    mount();
    const preview = await screen.findByTestId("receipt-preview");
    expect(screen.getByTestId("preview-powered-by").textContent).toBe("Powered by Smart F&B Platform");
    expect(preview.lastElementChild?.getAttribute("data-testid")).toBe("preview-powered-by");
    expect(preview.textContent).toMatch(/Hẹn gặp lại!Powered by/);
  });

  it("nút Mở thử ở cuối ô link mở đúng link hợp lệ trong tab mới", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    mount();
    fireEvent.change(await screen.findByTestId("receipt-review-url"), { target: { value: "https://maps.app.goo.gl/Abc123" } });

    const open = screen.getByTestId("receipt-review-open");
    expect(open.getAttribute("href")).toBe("https://maps.app.goo.gl/Abc123");
    expect(open.getAttribute("target")).toBe("_blank");
  });

  it("xem trước có logo của quán trên tên quán khi chuỗi đã đặt logo", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    render(
      <BrandContext.Provider value={{ ...PLATFORM_BRAND_TOKENS, displayName: "Cà phê Mẫu", logo: "https://cdn.example/logo.png", custom: true }}>
        <AntApp><ReceiptSettings /></AntApp>
      </BrandContext.Provider>,
    );

    const logo = await screen.findByTestId("preview-logo");
    expect(logo.getAttribute("src")).toBe("https://cdn.example/logo.png");
    expect(screen.getByTestId("receipt-preview").textContent).toContain("Cà phê Mẫu");
  });

  it("chuỗi chưa có logo thì xem trước dùng logo mặc định của nền tảng, giống bill PDF", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    mount();
    const logo = await screen.findByTestId("preview-logo");
    expect(logo.getAttribute("src")).toBe(PLATFORM_LOGO.wordmark.dark);
  });

  it("danh sách món là bảng 2 cột: tên món + số lượng bên trái, thành tiền bên phải", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    mount();
    const table = await screen.findByTestId("preview-items");
    const headers = [...table.querySelectorAll("th")].map((th) => th.textContent);
    expect(headers).toEqual(["Món", "Thành tiền (₫)"]);
    const [, second] = [...table.querySelectorAll("tbody tr")];
    const [left, right] = [...second.querySelectorAll("td")];
    expect(left.textContent).toContain("Trà đào cam sả");
    expect(left.textContent).toContain("SL: 2 × 45.000");
    expect(right.textContent).toBe("90.000");
  });
});
