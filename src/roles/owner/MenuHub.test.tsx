/** "Món & danh mục": tab nằm đầu Card, nút hành động cùng hàng với bộ lọc/tìm kiếm của tab Món. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter } from "react-router-dom";
import { menuApi } from "../../api";
import { mockControl } from "../../api/mock/control";
import { setScenario } from "../../api/mock/scenario";
import { useAppStore } from "../../store";
import MenuHub from "./MenuHub";

mockControl.latency = [0, 0];
mockControl.failure = null;
vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  setScenario({ profile: "A", tier: null, expired: false });
  act(() => useAppStore.setState({ chainId: "c1" }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); act(() => useAppStore.setState({ chainId: null })); });

const mount = () => render(<MemoryRouter><AntApp><MenuHub /></AntApp></MemoryRouter>);

describe("Món & danh mục", () => {
  it("bỏ dòng mô tả bật/tắt cấp chuỗi; tab nằm trong Card, trước bộ lọc", () => {
    mount();
    expect(document.body.textContent).not.toContain("Bật/tắt kinh doanh ở cấp chuỗi");
    const card = document.querySelector(".ant-card")!;
    const tablist = screen.getByRole("tablist");
    expect(card.contains(tablist)).toBe(true);
    const search = screen.getByPlaceholderText("Tìm theo tên hoặc SKU");
    expect(tablist.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("Nhập từ ảnh (AI), Nhập Excel, Thêm món cùng hàng với ô tìm kiếm", () => {
    mount();
    const row = screen.getByPlaceholderText("Tìm theo tên hoặc SKU").closest("div[style*='flex-wrap']")!;
    for (const name of ["Nhập từ ảnh (AI)", "Nhập Excel", "Thêm món"]) {
      expect(row.contains(screen.getByRole("button", { name: (n) => n.includes(name) }))).toBe(true);
    }
  });

  it("chuyển sang tab Danh mục: vẫn còn thanh tab, hiện nút Thêm danh mục", async () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "Danh mục" }));
    expect(await screen.findByRole("button", { name: /Thêm danh mục/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Món" })).toBeTruthy();
    expect(screen.queryByPlaceholderText("Tìm theo tên hoặc SKU")).toBeNull();
  });

  it("tab Danh mục: nút Thêm danh mục cùng dòng với câu mô tả thứ tự hiển thị", async () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "Danh mục" }));
    const add = await screen.findByRole("button", { name: (n) => n.includes("Thêm danh mục") });
    const hint = screen.getByText(/thứ tự hiển thị tại POS/);
    expect(hint.parentElement!.contains(add)).toBe(true);
  });

  it("tiêu đề, tab và bộ lọc nằm trong khối cố định ở đầu; chân phân trang dính đáy", () => {
    mount();
    const top = screen.getByTestId("menu-sticky-header");
    expect(top.style.position).toBe("sticky");
    expect(top.contains(screen.getByRole("heading", { level: 1, name: "Món & danh mục" }))).toBe(true);
    expect(top.contains(screen.getByRole("tablist"))).toBe(true);
    expect(top.contains(screen.getByPlaceholderText("Tìm theo tên hoặc SKU"))).toBe(true);
    expect(screen.getByTestId("menu-footer").style.position).toBe("sticky");
  });

  it("tab Danh mục cũng có khối đầu cố định với tiêu đề và tab", async () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "Danh mục" }));
    const top = await screen.findByTestId("categories-sticky-header");
    expect(top.style.position).toBe("sticky");
    expect(top.contains(screen.getByRole("heading", { level: 1, name: "Món & danh mục" }))).toBe(true);
    expect(top.contains(screen.getByRole("tablist"))).toBe(true);
  });

  it("phân trang danh sách món: 20 món/trang, tổng số ở chân bảng", async () => {
    const items = Array.from({ length: 45 }, (_, i) => ({
      id: `i${i}`, name: `Món ${String(i + 1).padStart(2, "0")}`, sku: `SKU${i}`, price: 10000, categoryId: "c", categoryName: "Cat", isActive: true, imageUrl: null, enabledBranchCount: 0, branches: [],
    }));
    vi.spyOn(menuApi, "listItems").mockResolvedValue(items as never);
    mount();
    await screen.findByText("Món 01");
    expect(screen.getByTestId("menu-total").textContent).toBe("45 món");
    expect(screen.getByText("Món 20")).toBeTruthy();
    expect(screen.queryByText("Món 21")).toBeNull();
    fireEvent.click(screen.getByTitle("2"));
    await waitFor(() => expect(screen.getByText("Món 21")).toBeTruthy());
    expect(screen.queryByText("Món 01")).toBeNull();
  });

  it("tab Danh mục: phân trang 20/trang, số thứ tự tính trên toàn danh sách", async () => {
    const categories = Array.from({ length: 25 }, (_, i) => ({
      id: `c${i}`, name: `Danh mục ${String(i + 1).padStart(2, "0")}`, description: "", isActive: true, displayOrder: i, itemCount: 0,
    }));
    vi.spyOn(menuApi, "listCategories").mockResolvedValue(categories as never);
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "Danh mục" }));
    await screen.findByText("Danh mục 01");
    expect(screen.getByTestId("categories-total").textContent).toBe("25 danh mục");
    expect(screen.getByTestId("categories-footer").style.position).toBe("sticky");
    expect(screen.queryByText("Danh mục 21")).toBeNull();
    fireEvent.click(screen.getByTitle("2"));
    const row = (await screen.findByText("Danh mục 21")).closest("tr")!;
    expect(row.textContent).toContain("21");
    expect(screen.queryByText("Danh mục 01")).toBeNull();
  });
});
