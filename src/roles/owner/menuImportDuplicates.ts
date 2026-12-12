import type { MenuImportDraft, MenuImportDraftItem } from "../../api"
import type { MenuItem } from "../../types/menu"

/** Món đang có trong menu chuỗi, chỉ phần cần để so trùng. */
export type ExistingMenuItem = Pick<MenuItem, "id" | "name" | "price" | "categoryName">

export type DuplicateFix = MenuImportDraftItem["action"]

export type RowCheck = {
  /** Món cùng tên trong cùng danh mục đã có trong menu. */
  existing?: ExistingMenuItem
  /** Lỗi sẽ làm bước "Nhập vào menu" thất bại; phải sửa trước khi nhập. */
  problem?: string
  /** Cách xử lý gợi ý để sửa lỗi. */
  fixes: DuplicateFix[]
  /** Thông tin không chặn nhập (ví dụ món đã có và đang để Bỏ qua). */
  info?: string
}

export type DraftCheck = {
  rows: Map<string, RowCheck>
  existingCount: number
  problemCount: number
}

/** Cùng cách so tên với backend (menuNameKey): NFC, bỏ khoảng trắng hai đầu, không phân biệt hoa thường. */
export const nameKey = (value: string) => value.normalize("NFC").trim().toLocaleLowerCase("vi")
const itemKey = (category: string, name: string) => JSON.stringify([nameKey(category), nameKey(name)])
export const rowKey = (categoryIndex: number, itemIndex: number) => `${categoryIndex}:${itemIndex}`

const vnd = (value: number) => `${value.toLocaleString("vi-VN")} ₫`

export function checkDraftDuplicates(draft: MenuImportDraft, menu: ExistingMenuItem[]): DraftCheck {
  const known = new Map<string, ExistingMenuItem>()
  for (const item of menu) known.set(itemKey(item.categoryName, item.name), item)

  // Đếm số dòng (không Bỏ qua) cùng danh mục + tên trong chính bản nháp.
  const inDraft = new Map<string, number>()
  draft.categories.forEach((category) =>
    category.items.forEach((item) => {
      if (item.action === "SKIP" || !item.name.trim()) return
      const key = itemKey(category.name, item.name)
      inDraft.set(key, (inDraft.get(key) ?? 0) + 1)
    }),
  )

  const rows = new Map<string, RowCheck>()
  let existingCount = 0
  let problemCount = 0
  draft.categories.forEach((category, categoryIndex) =>
    category.items.forEach((item, itemIndex) => {
      if (!item.name.trim()) return
      const key = itemKey(category.name, item.name)
      const existing = known.get(key)
      const check: RowCheck = { existing, fixes: [] }
      if (item.action !== "SKIP" && (inDraft.get(key) ?? 0) > 1) {
        check.problem = "Trùng với dòng khác trong bản nháp: sửa tên, xoá bớt hoặc chọn Bỏ qua."
        check.fixes = ["SKIP"]
      } else if (item.action === "CREATE" && existing) {
        check.problem = `Món đã có trong menu (giá hiện tại ${vnd(existing.price)}). Chọn Cập nhật giá hoặc Bỏ qua.`
        check.fixes = ["UPDATE_PRICE", "SKIP"]
      } else if (item.action === "UPDATE_PRICE" && !existing) {
        check.problem = "Không có món này trong menu để cập nhật giá."
        check.fixes = ["CREATE"]
      } else if (existing) {
        check.info = `Đã có trong menu · giá hiện tại ${vnd(existing.price)}`
      }
      if (existing) existingCount += 1
      if (check.problem) problemCount += 1
      if (existing || check.problem) rows.set(rowKey(categoryIndex, itemIndex), check)
    }),
  )
  return { rows, existingCount, problemCount }
}

/**
 * Gắn lại món sẽ được cập nhật theo tên hiện tại của dòng. Nếu không, đổi tên một dòng
 * "Cập nhật giá" vẫn cập nhật món mà AI ghép lúc đầu.
 */
export function syncExistingItemIds(draft: MenuImportDraft, menu: ExistingMenuItem[]): MenuImportDraft {
  const known = new Map(menu.map((item) => [itemKey(item.categoryName, item.name), item.id]))
  return {
    ...draft,
    categories: draft.categories.map((category) => ({
      ...category,
      items: category.items.map((item) => ({
        ...item,
        existingItemId: known.get(itemKey(category.name, item.name)) ?? "",
      })),
    })),
  }
}
