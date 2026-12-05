/** Modal Thêm/Sửa món: làm từng bước bên trái, bên phải xem trước thẻ món tại POS (theo thẻ món màn menu thu ngân). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter } from "react-router-dom";
import { menuApi } from "../../api";
import { mockControl } from "../../api/mock/control";
import { setScenario } from "../../api/mock/scenario";
import { useAppStore } from "../../store";
import MenuHub from "./MenuHub";
import OptionPreview from "./OptionPreview";

mockControl.latency = [0, 0];
mockControl.failure = null;
vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const CATEGORY = { id: "cat1", name: "Trà sữa", description: "", isActive: true, displayOrder: 0, itemCount: 1 };
const ITEM = {
  id: "i1", name: "Trà đào", sku: "TRA-DAO", price: 35000, categoryId: "cat1", categoryName: "Trà sữa", description: null, imageUrl: null,
  preparationMinutes: null, allowBatching: true, isActive: true, enabledBranchCount: 0, branches: [],
};

beforeEach(() => {
  setScenario({ profile: "A", tier: null, expired: false });
  vi.spyOn(menuApi, "listCategories").mockResolvedValue([CATEGORY] as never);
  vi.spyOn(menuApi, "listItems").mockResolvedValue([ITEM] as never);
  act(() => useAppStore.setState({ chainId: "c1", branches: [{ id: "b1", name: "Chi nhánh Quận 1", address: "1 Lê Lợi" }] as never }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); act(() => useAppStore.setState({ chainId: null, branches: [] })); });

const mount = () => render(<MemoryRouter><AntApp><MenuHub /></AntApp></MemoryRouter>);

const openNew = async () => {
  mount();
  await screen.findByText("Trà đào");
  const add = screen.getAllByRole("button", { name: (n) => n.includes("Thêm món") })[0];
  fireEvent.click(add);
  return screen.findByTestId("item-modal");
};

describe("modal Thêm món từng bước", () => {
  it("bước 1: chưa có nút lưu; Tiếp theo khoá tới khi đủ tên và giá; xem trước cập nhật theo ô nhập", async () => {
    const modal = await openNew();
    expect(within(modal).getByTestId("item-step-info")).toBeTruthy();
    expect(within(modal).queryByTestId("item-save")).toBeNull();
    expect(within(modal).getByTestId("item-next").hasAttribute("disabled")).toBe(true);

    // Thẻ POS khi chưa nhập: chữ giữ chỗ, ô ảnh giữ chỗ, nhãn "Mới", nút "+".
    const preview = within(modal).getByTestId("pos-preview");
    expect(within(preview).getByTestId("pos-card-name").textContent).toBe("Tên món");
    expect(within(preview).getByTestId("pos-card-placeholder")).toBeTruthy();
    expect(within(preview).getByTestId("pos-card-new").textContent).toBe("Mới");
    expect(within(preview).getByTestId("pos-card-add")).toBeTruthy();
    await waitFor(() => expect(within(preview).getByTestId("pos-preview-category").textContent).toBe("Trà sữa"));

    fireEvent.change(within(modal).getByPlaceholderText("VD: Trà sữa trân châu"), { target: { value: "Cà phê muối" } });
    const priceInput = within(within(modal).getByTestId("item-step-info")).getByRole("spinbutton");
    fireEvent.change(priceInput, { target: { value: "29000" } });
    fireEvent.blur(priceInput);
    expect(within(preview).getByTestId("pos-card-name").textContent).toBe("Cà phê muối");
    await waitFor(() => expect(within(preview).getByTestId("pos-card-price").textContent).toMatch(/29\.000/));
    expect(within(modal).getByTestId("item-next").hasAttribute("disabled")).toBe(false);
  });

  it("đi hết các bước: Ảnh & bán → Tuỳ chọn & topping → Xem lại; chỉ bước Xem lại có nút Thêm món; Sửa quay về đúng bước", async () => {
    const modal = await openNew();
    fireEvent.change(within(modal).getByPlaceholderText("VD: Trà sữa trân châu"), { target: { value: "Cà phê muối" } });
    const priceInput = within(within(modal).getByTestId("item-step-info")).getByRole("spinbutton");
    fireEvent.change(priceInput, { target: { value: "29000" } });
    fireEvent.blur(priceInput);
    await waitFor(() => expect(within(modal).getByTestId("item-next").hasAttribute("disabled")).toBe(false));

    fireEvent.click(within(modal).getByTestId("item-next"));
    expect(within(modal).getByTestId("item-step-sell")).toBeTruthy();
    expect(within(modal).getByTestId("new-item-branches")).toBeTruthy();
    expect(within(modal).queryByTestId("item-save")).toBeNull();

    fireEvent.click(within(modal).getByTestId("item-next"));
    expect(within(modal).getByTestId("item-step-options")).toBeTruthy();
    expect(within(modal).getByTestId("item-options")).toBeTruthy();
    expect(within(modal).queryByTestId("item-save")).toBeNull();
    // Bảng tuỳ chọn khi thu ngân bấm vào món nằm ở khung xem trước.
    expect(within(within(modal).getByTestId("pos-preview")).getByTestId("option-preview")).toBeTruthy();

    // Bước cuối: tổng kết mọi thiết lập.
    fireEvent.click(within(modal).getByTestId("item-next"));
    const review = within(modal).getByTestId("item-step-review");
    expect(within(modal).queryByTestId("item-next")).toBeNull();
    expect(within(modal).getByTestId("item-save").textContent).toContain("Thêm món");
    expect(within(review).getByTestId("review-ready")).toBeTruthy();
    const info = within(review).getByTestId("review-section-0").textContent!;
    expect(info).toContain("Trà sữa");
    expect(info).toContain("Cà phê muối");
    expect(info).toMatch(/29.000/);
    expect(within(review).getByTestId("review-branches").textContent).toContain("Chi nhánh Quận 1");
    expect(within(review).getByTestId("review-section-2").textContent).toContain("Chưa gắn nhóm tuỳ chọn");

    fireEvent.click(within(review).getByTestId("review-edit-1"));
    expect(within(modal).getByTestId("item-step-sell")).toBeTruthy();
    fireEvent.click(within(modal).getByTestId("item-back"));
    expect(within(modal).getByTestId("item-step-info")).toBeTruthy();
  });
});

describe("modal món trên màn rộng: hai cột cuộn riêng", () => {
  it("thân hộp thoại không cuộn; cột thiết lập (dưới thanh bước) và cột xem trước mỗi cột tự cuộn", async () => {
    // Mọi breakpoint khớp → màn rộng (lg), hai cột đứng cạnh nhau.
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
    try {
      const modal = await openNew();
      const body = modal.querySelector(".ant-modal-body") as HTMLElement;
      expect(body.style.overflow).toBe("hidden");
      const setup = within(modal).getByTestId("item-setup-scroll");
      const preview = within(modal).getByTestId("item-preview-scroll");
      expect(setup.style.overflowY).toBe("auto");
      expect(preview.style.overflowY).toBe("auto");
      expect(setup.contains(within(modal).getByTestId("item-step-info"))).toBe(true);
      expect(setup.contains(within(modal).getByTestId("item-steps"))).toBe(false);
      expect(preview.contains(within(modal).getByTestId("pos-preview"))).toBe(true);
    } finally {
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
    }
  });
});

describe("modal Sửa món", () => {
  it("lưu được ngay từ bước 1, thẻ POS hiện tên/giá của món, không có nhãn Mới", async () => {
    mount();
    await screen.findByText("Trà đào");
    fireEvent.click(screen.getByRole("button", { name: (n) => n.includes("Sửa") }));
    const modal = await screen.findByTestId("item-modal");
    expect(within(modal).getByTestId("item-step-info")).toBeTruthy();
    expect(within(modal).getByTestId("item-save").textContent).toContain("Lưu món");
    const preview = within(modal).getByTestId("pos-preview");
    expect(within(preview).getByTestId("pos-card-name").textContent).toBe("Trà đào");
    expect(within(preview).getByTestId("pos-card-price").textContent).toMatch(/35\.000/);
    expect(within(preview).queryByTestId("pos-card-new")).toBeNull();
  });
});

describe("dialog chọn món xem trước (theo dialog của thu ngân)", () => {
  it("topping chọn số phần bằng bộ tăng giảm tới tối đa; topping đang tắt hiện mờ chữ Hết; số lượng nhân tổng tiền", () => {
    render(
      <OptionPreview
        itemName="Trà sữa"
        itemPrice={30000}
        description="Trà đen, sữa tươi"
        groups={[]}
        extras={[
          { extraId: "a", name: "Trân châu", libraryActive: true, price: 5000, maxQuantity: 2 },
          { extraId: "b", name: "Pudding", libraryActive: false, price: 6000, maxQuantity: 1 },
        ]}
      />,
    );
    expect(screen.getByTestId("preview-title").textContent).toBe("Trà sữa");
    expect(screen.getByTestId("preview-description").textContent).toBe("Trà đen, sữa tươi");
    expect(screen.getByTestId("preview-extra-b").textContent).toContain("Hết");
    expect(screen.queryByTestId("preview-extra-b-plus")).toBeNull();

    const plus = screen.getByTestId("preview-extra-a-plus");
    fireEvent.click(plus);
    expect(screen.getByTestId("preview-price").textContent).toMatch(/35.000/);
    fireEvent.click(plus);
    expect(screen.getByTestId("preview-extra-a").getAttribute("data-qty")).toBe("2");
    expect(plus.hasAttribute("disabled")).toBe(true);
    expect(screen.getByTestId("preview-price").textContent).toMatch(/40.000/);
    fireEvent.click(screen.getByTestId("preview-extra-a-minus"));
    expect(screen.getByTestId("preview-price").textContent).toMatch(/35.000/);

    fireEvent.click(screen.getByTestId("preview-qty-plus"));
    expect(screen.getByTestId("preview-price").textContent).toMatch(/70.000/);
    expect(screen.getByTestId("preview-add").textContent).toMatch(/^Thêm · /);
  });
});

describe("dialog chọn món xem trước: chọn sẵn như app thu ngân", () => {
  const option = (id: string, over: Record<string, unknown> = {}) => ({ id, code: id, name: id.toUpperCase(), priceDelta: 0, isActive: true, isDefault: false, ...over });
  const group = (over: Record<string, unknown>) => ({ id: "g", code: "size", name: "Size", isRequired: true, minSelections: 1, maxSelections: 1, options: [] as unknown[], ...over });

  it("nhóm bắt buộc không có mặc định: chọn sẵn tuỳ chọn đầu tiên đang bán, nút Thêm bấm được", () => {
    const g = group({ options: [option("s", { isActive: false }), option("m", { priceDelta: 5000 }), option("l")] });
    render(<OptionPreview itemName="Soda chanh" itemPrice={30000} groups={[g] as never} />);
    expect(screen.getByTestId("preview-option-size:m").getAttribute("data-selected")).toBe("true");
    expect(screen.getByTestId("preview-option-size:l").getAttribute("data-selected")).toBe("false");
    expect(screen.queryByTestId("preview-errors")).toBeNull();
    expect(screen.getByTestId("preview-add").hasAttribute("disabled")).toBe(false);
    expect(screen.getByTestId("preview-price").textContent).toMatch(/35.000/);
  });

  it("có tuỳ chọn mặc định thì giữ mặc định; nhóm không bắt buộc không chọn sẵn", () => {
    const required = group({ options: [option("s"), option("m", { isDefault: true })] });
    const optional = group({ id: "g2", code: "sugar", name: "Đường", isRequired: false, minSelections: 0, options: [option("it"), option("nhieu")] });
    render(<OptionPreview itemName="Soda chanh" itemPrice={30000} groups={[required, optional] as never} />);
    expect(screen.getByTestId("preview-option-size:m").getAttribute("data-selected")).toBe("true");
    expect(screen.getByTestId("preview-option-size:s").getAttribute("data-selected")).toBe("false");
    expect(screen.getByTestId("preview-option-sugar:it").getAttribute("data-selected")).toBe("false");
  });
});
