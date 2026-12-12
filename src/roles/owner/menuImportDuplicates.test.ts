import { describe, expect, it } from "vitest"
import type { MenuImportDraft, MenuImportDraftItem } from "../../api"
import { checkDraftDuplicates, rowKey, syncExistingItemIds } from "./menuImportDuplicates"

const item = (name: string, action: MenuImportDraftItem["action"], extra: Partial<MenuImportDraftItem> = {}): MenuImportDraftItem => ({
  name, action, price: 30000, description: "", existingItemId: "", branchIds: [], optionGroups: [], extras: [], warning: "", ...extra,
})
const draftOf = (...items: MenuImportDraftItem[]): MenuImportDraft => ({ categories: [{ name: "Cà phê", items }], unresolved: [] })
const menu = [{ id: "m1", name: "Cà phê sữa", price: 25000, categoryName: "cà phê" }]

describe("checkDraftDuplicates", () => {
  it("blocks Tạo mới for an item already in the menu, ignoring case and spaces", () => {
    const check = checkDraftDuplicates(draftOf(item("  CÀ PHÊ SỮA ", "CREATE")), menu)
    const row = check.rows.get(rowKey(0, 0))!
    expect(row.existing?.id).toBe("m1")
    expect(row.problem).toMatch(/đã có trong menu/)
    expect(row.fixes).toEqual(["UPDATE_PRICE", "SKIP"])
    expect(check).toMatchObject({ existingCount: 1, problemCount: 1 })
  })

  it("only informs when an existing item is skipped or repriced", () => {
    const check = checkDraftDuplicates(draftOf(item("Cà phê sữa", "SKIP")), menu)
    expect(check.rows.get(rowKey(0, 0))).toMatchObject({ info: expect.stringMatching(/25\.000 ₫/) })
    expect(check.problemCount).toBe(0)
  })

  it("flags Cập nhật giá when the renamed item is not in the menu", () => {
    const check = checkDraftDuplicates(draftOf(item("Cà phê muối", "UPDATE_PRICE")), menu)
    expect(check.rows.get(rowKey(0, 0))).toMatchObject({ fixes: ["CREATE"] })
  })

  it("flags rows repeated inside the draft unless skipped", () => {
    const twice = checkDraftDuplicates(draftOf(item("Bạc xỉu", "CREATE"), item("bạc xỉu", "CREATE")), menu)
    expect(twice.problemCount).toBe(2)
    const skipped = checkDraftDuplicates(draftOf(item("Bạc xỉu", "CREATE"), item("bạc xỉu", "SKIP")), menu)
    expect(skipped.problemCount).toBe(0)
  })

  it("does not match the same name in another category", () => {
    const draft: MenuImportDraft = { categories: [{ name: "Trà", items: [item("Cà phê sữa", "CREATE")] }], unresolved: [] }
    expect(checkDraftDuplicates(draft, menu).rows.size).toBe(0)
  })
})

describe("syncExistingItemIds", () => {
  it("re-links the item to update from the current name", () => {
    const synced = syncExistingItemIds(draftOf(item("Cà phê muối", "UPDATE_PRICE", { existingItemId: "m1" }), item("cà phê sữa", "UPDATE_PRICE")), menu)
    expect(synced.categories[0].items.map((entry) => entry.existingItemId)).toEqual(["", "m1"])
  })
})
