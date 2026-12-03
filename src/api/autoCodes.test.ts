import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockControl } from "./mock/control";
import { setScenario } from "./mock/scenario";
import { resetMockStates } from "./mock/store";
import { branchMock } from "./modules/branch/mock";
import { menuMock } from "./modules/menu/mock";
import { menuReal } from "./modules/menu/real";
import { optionsMock } from "./modules/options/mock";
import { validateGroupFields, validateOptionFields } from "./modules/options/rules";

mockControl.latency = [0, 0];
mockControl.failure = null;

let chainId = "";
beforeEach(async () => {
  setScenario({ profile: "A", tier: null, expired: false });
  resetMockStates();
  chainId = (await branchMock.listChains())[0].id;
});
afterEach(() => vi.unstubAllGlobals());

describe("Người dùng không phải nhập mã: hệ thống tự sinh", () => {
  it("nhóm tuỳ chọn và tuỳ chọn không cần mã để hợp lệ", () => {
    expect(validateGroupFields({ name: "Size", isRequired: false, minSelections: 0, maxSelections: 1 })).toEqual([]);
    expect(validateOptionFields({ name: "L", priceDelta: 5000 })).toEqual([]);
  });

  it("nhóm tuỳ chọn: mã sinh từ tên, trùng thì thêm -2", async () => {
    await optionsMock.addGroup(chainId, { name: "Mức đá", isRequired: false, minSelections: 0, maxSelections: 1 });
    await optionsMock.addGroup(chainId, { name: "Mức đá", isRequired: false, minSelections: 0, maxSelections: 1 });
    const codes = (await optionsMock.listGroups(chainId)).filter((g) => g.name === "Mức đá").map((g) => g.code);
    expect(codes).toEqual(["MUC-DA", "MUC-DA-2"]);
    const group = (await optionsMock.listGroups(chainId)).find((g) => g.code === "MUC-DA")!;
    const option = await optionsMock.addOption(chainId, group.id, { name: "Ít đá", priceDelta: 0 });
    expect(option.code).toBe("IT-DA");
  });

  it("món: SKU sinh từ tên món khi không nhập", async () => {
    const categoryId = (await menuMock.listCategories(chainId))[0].id;
    const branchIds = (await branchMock.listBranches()).filter((b) => b.chainId === chainId).map((b) => b.id);
    const item = await menuMock.createItem(chainId, { categoryId, name: "Trà vải hoa hồng", price: 35000, branchIds });
    expect(item.sku).toBe("TRA-VAI-HOA-HONG");
  });

  it("món (real): không gửi sku lên BE khi người dùng không nhập", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "i", sku: "TRA-DAO", name: "Trà đào", basePrice: "30000", categoryId: "c" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await menuReal.createItem("chain", { categoryId: "c", name: "Trà đào", price: 30000, branchIds: ["b"] }).catch(() => undefined);
    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body).not.toHaveProperty("sku");
  });

  it("chi nhánh: mã CN-XXXXXX được tạo khi không nhập", async () => {
    const created = await branchMock.createBranch(chainId, { name: "Chi nhánh mới", addressLine1: "1 Lê Lợi", city: "Hồ Chí Minh" });
    expect(created.code).toMatch(/^CN-[0-9A-F]{6}$/);
  });
});
