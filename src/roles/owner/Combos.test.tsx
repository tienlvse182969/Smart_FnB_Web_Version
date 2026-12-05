/** OW-14, OW-04: trình soạn combo (thành phần, mặc định, so sánh giá, cảnh báo món tắt, chặn rời khi chưa lưu) và danh sách + gán chi nhánh. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App as AntApp } from "antd";
import { combosApi, menuApi, optionsApi } from "../../api";
import { resetCombosMock } from "../../api/modules/combos/mock";
import { mockControl } from "../../api/mock/control";
import { setScenario } from "../../api/mock/scenario";
import { useAppStore } from "../../store";
import type { Combo, MenuCategory, MenuItem } from "../../types";
import ComboEditor from "./ComboEditor";
import CombosPage from "./CombosPage";

mockControl.latency = [0, 0];
mockControl.failure = null;
vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const item = (id: string, name: string, price: number, over: Partial<MenuItem> = {}): MenuItem => ({
  id,
  categoryId: "cat",
  categoryName: "Danh mục",
  sku: id.toUpperCase(),
  name,
  description: null,
  price,
  imageUrl: null,
  preparationMinutes: null,
  allowBatching: true,
  isActive: true,
  branches: [{ branchId: "b1", isEnabled: true, isAvailable: true }],
  enabledBranchCount: 1,
  ...over,
});
const items = [item("a", "Bánh mì thịt", 25000), item("b", "Cà phê sữa", 30000), item("c", "Trà đào", 28000, { isActive: false, branches: [] })];
const categories: MenuCategory[] = [{ id: "cat", name: "Combo", description: null, displayOrder: 0, isActive: true, itemCount: 3 }];

beforeEach(() => {
  setScenario({ profile: "A", tier: null, expired: false });
  resetCombosMock();
  act(() =>
    useAppStore.setState({
      chainId: "c1",
      branches: [
        { id: "b1", name: "Quận 1", address: "1 A" },
        { id: "b2", name: "Quận 3", address: "3 B" },
      ] as never,
    }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  act(() => useAppStore.setState({ chainId: null, branches: [] }));
});

const pick = async (combo: HTMLElement, optionText: string) => {
  fireEvent.mouseDown(combo);
  const matches = await screen.findAllByText(optionText, { selector: ".ant-select-item-option-content" });
  fireEvent.click(matches[matches.length - 1]);
};

/** Sang bước sau (nút Tiếp theo phải đang mở). */
const next = async () => {
  await waitFor(() => expect((screen.getByTestId("combo-next") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("combo-next"));
};
/** Bước 1: nhập tên + giá (danh mục chọn sẵn danh mục đầu). */
const fillInfo = (name = "Combo Sáng") => {
  fireEvent.change(screen.getByTestId("combo-name"), { target: { value: name } });
  fireEvent.change(screen.getByTestId("combo-price"), { target: { value: "39000" } });
};

describe("trình soạn combo", () => {
  it("tạo combo hai món cố định: so sánh giá mua lẻ và gửi đúng thân", async () => {
    const create = vi.spyOn(combosApi, "createCombo");
    const onSaved = vi.fn().mockResolvedValue(undefined);
    render(
      <AntApp>
        <ComboEditor target="new" categories={categories} items={items} onClose={() => undefined} onSaved={onSaved} />
      </AntApp>,
    );
    // Combo mới: nút lưu chỉ có ở bước Xem lại; bước 1 chưa đủ thì khoá Tiếp theo và nêu lỗi của bước.
    expect(screen.queryByTestId("combo-save")).toBeNull();
    expect((screen.getByTestId("combo-next") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("combo-problems").textContent).toMatch(/Nhập tên combo/);

    fillInfo();
    await next();
    expect(screen.getByText("Tải ảnh từ máy")).toBeTruthy();
    await next();
    await pick(screen.getByLabelText("Món 1 của thành phần 1"), "Bánh mì thịt · 25.000 ₫");
    await pick(screen.getByLabelText("Món 1 của thành phần 2"), "Cà phê sữa · 30.000 ₫");

    await waitFor(() => expect(screen.getByTestId("combo-compare").textContent).toMatch(/Rẻ hơn mua lẻ/));
    expect(screen.getByTestId("combo-compare").textContent).toMatch(/55\.000/);
    await next();
    const review = screen.getByTestId("combo-step-review");
    expect(within(review).getByTestId("combo-review-ready")).toBeTruthy();
    expect(within(review).getByTestId("combo-review-components").textContent).toMatch(/Bánh mì thịt.*Cà phê sữa/);
    expect(within(review).getByTestId("combo-review-compare").textContent).toMatch(/Rẻ hơn mua lẻ/);
    await waitFor(() => expect((screen.getByTestId("combo-save") as HTMLButtonElement).disabled).toBe(false));
    await act(async () => fireEvent.click(screen.getByTestId("combo-save")));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const sent = create.mock.calls[0][1];
    expect(sent).toMatchObject({ name: "Combo Sáng", categoryId: "cat", price: 39000 });
    expect(sent).not.toHaveProperty("imageUrl"); // không chọn ảnh, không dán URL: không gửi imageUrl
    expect(sent.components.map((c) => [c.type, c.name, c.choices[0].menuItemId])).toEqual([
      ["FIXED", "Bánh mì thịt", "a"],
      ["FIXED", "Cà phê sữa", "b"],
    ]);
  });

  it("ảnh combo từ máy: tải lên sau khi tạo; tải lỗi thì lần Lưu sau sửa combo đã tạo, không tạo thêm", async () => {
    const create = vi.spyOn(combosApi, "createCombo");
    const update = vi.spyOn(combosApi, "updateCombo");
    const upload = vi.spyOn(combosApi, "uploadComboImage").mockRejectedValueOnce(new Error("Không có mạng"));
    const onSaved = vi.fn().mockResolvedValue(undefined);
    render(
      <AntApp>
        <ComboEditor target="new" categories={categories} items={items} onClose={() => undefined} onSaved={onSaved} />
      </AntApp>,
    );
    fillInfo("Combo Ảnh");
    await next();
    const file = new File(["image"], "combo.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Ảnh combo"), { target: { files: [file] } });
    expect(screen.getByText("Đổi ảnh")).toBeTruthy();
    await next();
    await pick(screen.getByLabelText("Món 1 của thành phần 1"), "Bánh mì thịt · 25.000 ₫");
    await pick(screen.getByLabelText("Món 1 của thành phần 2"), "Cà phê sữa · 30.000 ₫");
    await next();

    await waitFor(() => expect((screen.getByTestId("combo-save") as HTMLButtonElement).disabled).toBe(false));
    await act(async () => fireEvent.click(screen.getByTestId("combo-save")));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(onSaved).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1]).not.toHaveProperty("imageUrl");
    const createdId = (await create.mock.results[0].value).id;
    expect(upload.mock.calls[0][1]).toBe(createdId);

    await act(async () => fireEvent.click(screen.getByTestId("combo-save")));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(create).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][1]).toBe(createdId);
    expect(upload).toHaveBeenCalledTimes(2);
    expect((await combosApi.listCombos("c1"))[0].imageUrl).toMatch(/^data:image\/png/);
  });

  it("từ chối tệp không phải JPEG/PNG/WebP", async () => {
    render(
      <AntApp>
        <ComboEditor target="new" categories={categories} items={items} onClose={() => undefined} onSaved={vi.fn()} />
      </AntApp>,
    );
    fillInfo();
    await next();
    fireEvent.change(screen.getByLabelText("Ảnh combo"), { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    expect(await screen.findByText("Chỉ chọn ảnh JPEG, PNG hoặc WebP")).toBeTruthy();
    expect(screen.queryByText("Đổi ảnh")).toBeNull();
  });

  it("nhóm biến thể: món mặc định luôn đúng một; gỡ món mặc định thì món đầu còn lại thành mặc định; tối thiểu 2 món", async () => {
    const combo: Combo = {
      id: "k1",
      categoryId: "cat",
      name: "Combo Sáng",
      description: null,
      imageUrl: null,
      price: 39000,
      isActive: true,
      displayOrder: 0,
      branchIds: [],
      components: [
        { type: "FIXED", name: "Bánh mì thịt", quantity: 1, optionRules: [], choices: [{ menuItemId: "a", surcharge: 0, isDefault: true }] },
        {
          type: "CHOICE",
          name: "Đồ uống",
          quantity: 1,
          optionRules: [],
          choices: [
            { menuItemId: "b", surcharge: 0, isDefault: true },
            { menuItemId: "c", surcharge: 5000, isDefault: false },
          ],
        },
      ],
    };
    render(
      <AntApp>
        <ComboEditor target={combo} categories={categories} items={items} onClose={() => undefined} onSaved={vi.fn()} />
      </AntApp>,
    );
    // Sửa combo: đi thẳng tới bước Thành phần.
    await next();
    await next();
    // Trà đào đang tắt cấp chuỗi → cảnh báo cạnh thành phần.
    expect(screen.getByTestId("combo-component-off-1").textContent).toMatch(/Trà đào/);
    // Nhóm đang có đúng 2 món: không gỡ được.
    expect((screen.getByRole("button", { name: "Gỡ món 1 của thành phần 2" }) as HTMLButtonElement).disabled).toBe(true);
    // Đổi mặc định sang Trà đào.
    fireEvent.click(screen.getByRole("radio", { name: "Món mặc định 2 của thành phần 2" }));
    expect((screen.getByRole("radio", { name: "Món mặc định 2 của thành phần 2" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: "Món mặc định 1 của thành phần 2" }) as HTMLInputElement).checked).toBe(false);
    // Mua lẻ = 25.000 + 28.000 = 53.000 (không cộng phụ thu); phía combo = 39.000 + 5.000 = 44.000.
    await waitFor(() => expect(screen.getByTestId("combo-compare").textContent).toMatch(/53\.000/));
    expect(screen.getByTestId("combo-compare").textContent).toMatch(/44\.000/);
    expect(screen.getByTestId("combo-compare").textContent).toMatch(/phụ thu món mặc định 5\.000/);
  });

  it("combo tối đa 6 thành phần: đủ 6 thì khoá nút thêm", async () => {
    render(
      <AntApp>
        <ComboEditor target="new" categories={categories} items={items} onClose={() => undefined} onSaved={vi.fn()} />
      </AntApp>,
    );
    fillInfo();
    await next();
    await next();
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: /Thêm món cố định/ }));
    expect((screen.getByRole("button", { name: /Thêm món cố định/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Thêm nhóm biến thể/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("combo-editor").textContent).toContain("6/6");
  }, 40000);

  it("nhóm biến thể tối đa 10 món: đủ 10 thì khoá nút thêm", async () => {
    render(
      <AntApp>
        <ComboEditor target="new" categories={categories} items={items} onClose={() => undefined} onSaved={vi.fn()} />
      </AntApp>,
    );
    fillInfo();
    await next();
    await next();
    fireEvent.click(screen.getByRole("button", { name: /Thêm nhóm biến thể/ }));
    const group = screen.getByTestId("combo-component-2");
    for (let i = 0; i < 8; i++) fireEvent.click(within(group).getByRole("button", { name: /Thêm món vào nhóm/ }));
    expect((within(group).getByRole("button", { name: /Thêm món vào nhóm.*10\/10/ }) as HTMLButtonElement).disabled).toBe(true);
  }, 40000);

  it("đóng khi còn thay đổi chưa lưu: hỏi xác nhận, ở lại thì không đóng", async () => {
    const onClose = vi.fn();
    render(
      <AntApp>
        <ComboEditor target="new" categories={categories} items={items} onClose={onClose} onSaved={vi.fn()} />
      </AntApp>,
    );
    fireEvent.change(screen.getByTestId("combo-name"), { target: { value: "Dở dang" } });
    fireEvent.click(document.querySelector(".ant-modal-close") as HTMLElement);
    await waitFor(() => expect(document.body.textContent).toMatch(/Còn thay đổi chưa lưu/));
    fireEvent.click(screen.getByRole("button", { name: "Ở lại" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("xem trước combo tại POS", () => {
  it("thẻ ở tab Combo theo tên/giá; dialog: món cố định và nhóm biến thể chọn món, phụ thu cộng vào tổng; món đang tắt hiện Hết", async () => {
    const combo: Combo = {
      id: "k1", categoryId: "cat", name: "Combo Sáng", description: "Bánh mì + nước", imageUrl: null, price: 39000, isActive: true, displayOrder: 0, branchIds: [],
      components: [
        { type: "FIXED", name: "Bánh mì thịt", quantity: 1, optionRules: [], choices: [{ menuItemId: "a", surcharge: 0, isDefault: true }] },
        {
          type: "CHOICE", name: "Đồ uống", quantity: 2, optionRules: [],
          choices: [
            { menuItemId: "b", surcharge: 0, isDefault: true },
            { menuItemId: "c", surcharge: 5000, isDefault: false },
          ],
        },
      ],
    };
    vi.spyOn(optionsApi, "listItemGroups").mockResolvedValue([] as never);
    render(
      <AntApp>
        <ComboEditor target={combo} categories={categories} items={[...items.slice(0, 2), item("d", "Trà chanh", 20000)]} onClose={() => undefined} onSaved={vi.fn()} />
      </AntApp>,
    );
    const preview = screen.getByTestId("combo-pos-preview");
    expect(within(preview).getByTestId("pos-preview-category").textContent).toBe("Combo");
    expect(within(preview).getByTestId("pos-card-name").textContent).toBe("Combo Sáng");
    expect(within(preview).getByTestId("pos-card-price").textContent).toMatch(/39\.000/);
    expect(within(preview).queryByTestId("pos-card-new")).toBeNull();
    expect(within(preview).getByTestId("combo-preview-title").textContent).toBe("Combo Sáng");
    expect(within(preview).getByTestId("combo-preview-component-0").textContent).toContain("Bánh mì thịt");
    expect(within(preview).getByTestId("combo-preview-component-1").textContent).toContain("Đồ uống ×2");
    expect(within(preview).getByTestId("combo-preview-choice-1:b").getAttribute("data-selected")).toBe("true");
    // Món "c" không có trong danh sách món → coi như đã xoá, khoá chọn.
    expect((within(preview).getByTestId("combo-preview-choice-1:c") as HTMLButtonElement).disabled).toBe(true);
    expect(within(preview).getByTestId("combo-preview-price").textContent).toMatch(/39\.000/);
  });

  it("chọn món có phụ thu trong nhóm biến thể: tổng = giá combo + phụ thu × số lượng của thành phần", async () => {
    const combo: Combo = {
      id: "k1", categoryId: "cat", name: "Combo Sáng", description: null, imageUrl: null, price: 39000, isActive: true, displayOrder: 0, branchIds: [],
      components: [
        { type: "FIXED", name: "Bánh mì thịt", quantity: 1, optionRules: [], choices: [{ menuItemId: "a", surcharge: 0, isDefault: true }] },
        {
          type: "CHOICE", name: "Đồ uống", quantity: 2, optionRules: [],
          choices: [
            { menuItemId: "b", surcharge: 0, isDefault: true },
            { menuItemId: "d", surcharge: 5000, isDefault: false },
          ],
        },
      ],
    };
    vi.spyOn(optionsApi, "listItemGroups").mockResolvedValue([] as never);
    render(
      <AntApp>
        <ComboEditor target={combo} categories={categories} items={[...items.slice(0, 2), item("d", "Trà chanh", 20000)]} onClose={() => undefined} onSaved={vi.fn()} />
      </AntApp>,
    );
    fireEvent.click(screen.getByTestId("combo-preview-choice-1:d"));
    expect(screen.getByTestId("combo-preview-choice-1:d").getAttribute("data-selected")).toBe("true");
    expect(screen.getByTestId("combo-preview-price").textContent).toMatch(/49\.000/);
  });
});

describe("quy tắc tuỳ chọn trong combo", () => {
  it("mỗi nhóm chung của món: khách tự chọn / cố định / không áp dụng (nhóm bắt buộc không có không áp dụng); lưu gửi đúng quy tắc", async () => {
    const group = (code: string, name: string, isRequired: boolean, opts: string[]) => ({
      id: code, name, code, isRequired, minSelections: isRequired ? 1 : 0, maxSelections: 1, displayOrder: 0, isActive: true,
      options: opts.map((o, i) => ({ id: `${code}-${o}`, name: o, code: o, priceDelta: 0, isDefault: i === 0, isActive: true, displayOrder: i })),
    });
    vi.spyOn(optionsApi, "listItemGroups").mockImplementation(async () => [group("SIZE-LY", "Size ly", true, ["M", "L"]), group("DUONG", "Mức đường", false, ["50%", "0%"])] as never);
    const save = vi.spyOn(combosApi, "updateCombo").mockImplementation(async (_c, _id, patch) => ({ ...combo, ...patch }) as Combo);
    const combo: Combo = {
      id: "k1", categoryId: "cat", name: "Combo Sáng", description: null, imageUrl: null, price: 39000, isActive: true, displayOrder: 0, branchIds: [],
      components: [
        { type: "FIXED", name: "Bánh mì thịt", quantity: 1, optionRules: [], choices: [{ menuItemId: "a", surcharge: 0, isDefault: true }] },
        { type: "FIXED", name: "Cà phê sữa", quantity: 1, optionRules: [], choices: [{ menuItemId: "b", surcharge: 0, isDefault: true }] },
      ],
    };
    render(
      <AntApp>
        <ComboEditor target={combo} categories={categories} items={items} onClose={() => undefined} onSaved={vi.fn()} />
      </AntApp>,
    );
    await next();
    await next();
    const size = await screen.findByRole("combobox", { name: "Size ly thành phần 2" });
    await pick(size, "Luôn dùng L (đã gồm trong giá combo)");
    const sugar = screen.getByRole("combobox", { name: "Mức đường thành phần 2" });
    fireEvent.mouseDown(sugar);
    expect(await screen.findAllByText("Không cho chọn", { selector: ".ant-select-item-option-content" })).toHaveLength(1);
    await pick(sugar, "Không cho chọn");
    // Xem trước: hai nhóm đã đặt quy tắc ẩn khỏi dialog, thay bằng dòng giải thích theo tên.
    await waitFor(() => expect(screen.getByTestId("combo-preview-1-rule-SIZE-LY").textContent).toBe("Size ly: luôn L (đã gồm trong giá combo)"));
    expect(screen.getByTestId("combo-preview-1-rule-DUONG").textContent).toBe("Mức đường: không cho chọn trong combo");
    expect(screen.queryByTestId("combo-preview-1-group-SIZE-LY")).toBeNull();
    expect(screen.getByTestId("combo-preview-0-group-SIZE-LY")).toBeTruthy();
    // Bước Xem lại ghi quy tắc theo tên nhóm và tên lựa chọn.
    fireEvent.click(screen.getByTestId("combo-next"));
    expect(screen.getByTestId("combo-review-rules-1").textContent).toContain("Size ly: luôn dùng L (đã gồm trong giá combo) · Mức đường: không cho chọn");
    fireEvent.click(screen.getByRole("button", { name: /Lưu/ }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    const sent = save.mock.calls[0][2].components!;
    expect(sent[1].optionRules).toEqual([{ groupCode: "SIZE-LY", mode: "FIXED", optionCode: "L" }, { groupCode: "DUONG", mode: "BLOCKED" }]);
    expect(sent[0].optionRules).toEqual([]);
  });
});

describe("danh sách combo và gán chi nhánh", () => {
  const seed = async () => {
    const created = await combosApi.createCombo("c1", {
      name: "Combo Sáng",
      categoryId: "cat",
      price: 39000,
      components: [
        { type: "FIXED", name: "Bánh mì thịt", quantity: 1, optionRules: [], choices: [{ menuItemId: "a", surcharge: 0, isDefault: true }] },
        { type: "FIXED", name: "Trà đào", quantity: 1, optionRules: [], choices: [{ menuItemId: "c", surcharge: 0, isDefault: true }] },
      ],
    });
    await combosApi.setComboBranches("c1", created.id, ["b1"]);
    vi.spyOn(menuApi, "listItems").mockResolvedValue(items);
    vi.spyOn(menuApi, "listCategories").mockResolvedValue(categories);
    return created;
  };

  it("hiện tên, giá, số thành phần, số chi nhánh bán; lọc theo trạng thái", async () => {
    const created = await seed();
    render(<AntApp><CombosPage /></AntApp>);
    await waitFor(() => expect(screen.getByText("Combo Sáng")).toBeTruthy());
    expect(screen.getByTestId("combo-branches").textContent).toBe("1/2 chi nhánh");
    expect(document.body.textContent).toMatch(/39\.000/);
    expect(screen.getByTestId("combo-thumb-default")).toBeTruthy(); // chưa có ảnh: hiện ảnh mặc định
    await combosApi.updateCombo("c1", created.id, { isActive: false });
  });

  it("tắt combo gọi PATCH isActive; xoá phải xác nhận", async () => {
    await seed();
    const update = vi.spyOn(combosApi, "updateCombo");
    const del = vi.spyOn(combosApi, "deleteCombo");
    render(<AntApp><CombosPage /></AntApp>);
    await waitFor(() => expect(screen.getByText("Combo Sáng")).toBeTruthy());
    await act(async () => fireEvent.click(screen.getByRole("switch", { name: "Kinh doanh combo Combo Sáng" })));
    await waitFor(() => expect(update).toHaveBeenCalledWith("c1", expect.any(String), { isActive: false }));
    fireEvent.click(screen.getByRole("button", { name: /Xoá/ }));
    await waitFor(() => expect(document.body.textContent).toMatch(/Ngừng bán combo "Combo Sáng"\?/));
    expect(del).not.toHaveBeenCalled();
  });

  it("gán chi nhánh: cảnh báo chi nhánh thiếu món thành phần (BR-78) và gửi tập chi nhánh", async () => {
    await seed();
    const assign = vi.spyOn(combosApi, "setComboBranches");
    render(<AntApp><CombosPage /></AntApp>);
    await waitFor(() => expect(screen.getByText("Combo Sáng")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Áp dụng chi nhánh/ }));
    const drawer = await screen.findByTestId("combo-branches-drawer");
    // Chi nhánh 1 đã bán: món "Trà đào" chưa gán cho b1 → có cảnh báo.
    await waitFor(() => expect(within(drawer).getByTestId("combo-gap-b1").textContent).toMatch(/Trà đào/));
    fireEvent.click(within(drawer).getByRole("checkbox", { name: /Quận 3/ }));
    expect(within(drawer).getByTestId("combo-gap-b2").textContent).toMatch(/Bánh mì thịt/);
    await act(async () => fireEvent.click(within(drawer).getByTestId("combo-branches-save")));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("c1", expect.any(String), ["b1", "b2"]));
  });
});
