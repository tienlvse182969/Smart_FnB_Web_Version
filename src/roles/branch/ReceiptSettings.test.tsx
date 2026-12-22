import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { branchApi, receiptSettingsApi, EMPTY_RECEIPT_SETTINGS } from "../../api";
import { BrandContext, PLATFORM_BRAND_TOKENS } from "../../theme";
import RECEIPT_LOGO from "../../assets/brand/receipt-logo.png";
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
    expect(screen.getByTestId("receipt-wifi-hint").textContent).toMatch(/mạng dành cho khách/);
    expect(screen.queryByTestId("preview-wifi")).toBeNull();
    expect(screen.queryByTestId("preview-wifi-qr")).toBeNull();
    fireEvent.change(name, { target: { value: "Quan_Guest" } });
    fireEvent.change(screen.getByTestId("receipt-wifi-password"), { target: { value: "12345678" } });
    expect(screen.getByTestId("preview-wifi").textContent).toContain("Quan_Guest");
    // tên wifi có rồi → có mã QR kết nối wifi
    expect(screen.getByTestId("preview-wifi-qr").textContent).toContain("Quét để vào Wi-Fi");

    fireEvent.change(screen.getByTestId("receipt-review-url"), { target: { value: "https://g.page/r/Cabc/review" } });
    expect(screen.getByTestId("preview-review-qr").textContent).toContain("Quét để đánh giá quán");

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

  it("link không phải https: báo lỗi, không có QR và không cho lưu", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    mount();
    fireEvent.change(await screen.findByTestId("receipt-review-url"), { target: { value: "http://example.com/review" } });

    expect(screen.getByText(/Hãy dán link đầy đủ, bắt đầu bằng https/)).toBeTruthy();
    expect(screen.queryByTestId("preview-review-qr")).toBeNull();
    expect((screen.getByTestId("receipt-save") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("receipt-review-open").getAttribute("href")).toBeNull();
  });

  it("link Facebook: hiện QR, mở thử được và cho lưu", async () => {
    const url = "https://www.facebook.com/profile.php?id=61597789108426";
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    mount();
    fireEvent.change(await screen.findByTestId("receipt-review-url"), { target: { value: url } });

    expect(screen.queryByText(/Hãy dán link/)).toBeNull();
    expect(screen.getByTestId("preview-review-qr")).toBeTruthy();
    expect((screen.getByTestId("receipt-save") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId("receipt-review-open").getAttribute("href")).toBe(url);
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
    expect(logo.getAttribute("src")).toBe(RECEIPT_LOGO);
    // logo mặc định là logo dọc → nằm bên trái, thông tin quán bên phải như đầu bill PDF
    expect(screen.getByTestId("preview-header").getAttribute("data-layout")).toBe("side");
  });

  it("danh sách món theo kiểu giỏ hàng: tên + khung size, gạch đầu dòng, combo có món con, thành tiền bên phải", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    mount();
    const table = await screen.findByTestId("preview-items");
    expect(table.textContent).toContain("Thành tiền (₫)");
    const [, second, combo] = screen.getAllByTestId("preview-item");
    expect(second.textContent).toContain("2× Trà đào cam sả");
    expect(second.textContent).toContain("Kích cỡ M");
    expect(second.textContent).toContain("•Thêm Trân châu");
    expect(second.textContent).toContain("•Ghi chú: Ít ngọt");
    expect(second.textContent).not.toContain("2 × 45.000");
    expect(second.textContent).toContain("90.000");
    expect(combo.textContent).toContain("2× Bánh mì");
    expect(screen.getByTestId("receipt-preview").textContent).toContain("178.000 ₫");
  });

  it("phần đầu và tiền giống bill PDF: tiêu đề, mã đơn / thời gian / quầy thu ngân / thu ngân, tiền khách đưa và tiền thừa", async () => {
    vi.spyOn(receiptSettingsApi, "getReceiptSettings").mockResolvedValue({ ...EMPTY_RECEIPT_SETTINGS });
    mount();
    const preview = await screen.findByTestId("receipt-preview");
    expect(preview.textContent).toContain("HÓA ĐƠN");
    expect(screen.getByTestId("preview-meta").textContent).toMatch(
      /^Mã đơn: CTR-0042Thời gian: .+Quầy thu ngân: .+Thu ngân: /,
    );
    expect(preview.textContent).toContain("Tiền khách đưa200.000 ₫");
    expect(preview.textContent).toContain("Tiền thừa22.000 ₫");
    expect(preview.textContent).not.toContain("không phải hóa đơn điện tử");
  });
});
