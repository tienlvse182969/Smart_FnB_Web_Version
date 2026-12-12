/** Bản nháp nhập menu: báo món trùng ngay khi sửa, không đợi tới lúc nhập. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { App as AntApp } from "antd"
import { MemoryRouter } from "react-router-dom"
import { advancedMenuApi, menuApi, type MenuImport as MenuImportRecord, type MenuImportDraftItem } from "../../api"
import { useAppStore } from "../../store"
import MenuImport from "./MenuImport"

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }))
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })

const row = (name: string, action: MenuImportDraftItem["action"]): MenuImportDraftItem => ({
  name, action, price: 30000, description: "", existingItemId: "", branchIds: [], optionGroups: [], extras: [], warning: "",
})
const record: MenuImportRecord = {
  id: "imp1", status: "WAITING_REVIEW", imageUrls: [], ocrText: ["x"], result: null, errorReason: null, expiresAt: "2026-12-20T00:00:00Z",
  draft: { categories: [{ name: "Cà phê", items: [row("Cà phê muối", "CREATE"), row("Bạc xỉu", "CREATE")] }], unresolved: [] },
}

let listItems: ReturnType<typeof vi.fn>
beforeEach(() => {
  localStorage.setItem("smartfnb_menu_import_c1", "imp1")
  vi.spyOn(advancedMenuApi, "getMenuImport").mockResolvedValue(record)
  listItems = vi.spyOn(menuApi, "listItems").mockResolvedValue([{ id: "m1", name: "Cà phê sữa", price: 25000, categoryName: "Cà phê" }] as never)
  act(() => useAppStore.setState({ chainId: "c1", branches: [{ id: "b1", name: "Branch" }] as never }))
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); act(() => useAppStore.setState({ chainId: null })) })

const commitButton = () => screen.getByText("Nhập vào menu").closest("button")!
const fixButton = (label: string) => {
  const button = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="import-row-problem"] button')].find((entry) => entry.textContent === label)
  if (!button) throw new Error(`no fix button ${label}`)
  return button
}

describe("MenuImport báo trùng khi sửa", () => {
  it("báo ngay khi đổi tên trùng món đã có, khoá nhập, và sửa bằng một chạm", async () => {
    render(<MemoryRouter><AntApp><MenuImport /></AntApp></MemoryRouter>)
    const name = await screen.findByDisplayValue("Cà phê muối")
    await waitFor(() => expect(listItems).toHaveBeenCalled())
    expect(screen.queryByTestId("import-row-problem")).toBeNull()

    fireEvent.change(name, { target: { value: "cà phê sữa" } })
    expect((await screen.findByTestId("import-row-problem")).textContent).toMatch(/đã có trong menu \(giá hiện tại 25\.000 ₫\)/)
    expect((screen.getByTestId("import-duplicates")).textContent).toMatch("1 dòng cần sửa trước khi nhập")
    expect(commitButton().hasAttribute("disabled")).toBe(true)

    fireEvent.click(fixButton("Cập nhật giá"))
    expect(screen.queryByTestId("import-row-problem")).toBeNull()
    expect(screen.getByText(/Đã có trong menu · giá hiện tại 25\.000 ₫/)).toBeTruthy()
    expect(commitButton().hasAttribute("disabled")).toBe(false)
  })

  it("báo hai dòng trùng nhau trong bản nháp và gửi món cần cập nhật theo tên hiện tại", async () => {
    const save = vi.spyOn(advancedMenuApi, "updateMenuImportDraft").mockResolvedValue(record)
    render(<MemoryRouter><AntApp><MenuImport /></AntApp></MemoryRouter>)
    fireEvent.change(await screen.findByDisplayValue("Bạc xỉu"), { target: { value: "cà phê muối" } })
    expect(await screen.findAllByTestId("import-row-problem")).toHaveLength(2)

    fireEvent.change(screen.getAllByDisplayValue(/cà phê muối/i)[0], { target: { value: "Cà phê sữa" } })
    fireEvent.click(await waitFor(() => fixButton("Cập nhật giá")))
    fireEvent.click(screen.getByText("Lưu nháp").closest("button")!)
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][2].categories[0].items.map((item) => item.existingItemId)).toEqual(["m1", ""])
  })
})
