/** Trang CRUD nhóm Thực đơn và Nhân sự của Brand Manager: đầu trang cố định, tiêu đề cột dính, chân phân trang dính đáy. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import type { ReactElement } from "react";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { accountApi, branchPricesApi, combosApi, extrasApi, menuApi, optionsApi } from "../../api";
import * as client from "../../api/http/client";
import { mockControl } from "../../api/mock/control";
import { setScenario } from "../../api/mock/scenario";
import { useAppStore } from "../../store";
import PasswordResetRequests from "../../auth/PasswordResetRequests";
import BranchPrices from "./BranchPrices";
import CombosPage from "./CombosPage";
import ExtrasLibrary from "./ExtrasLibrary";
import ManagerAccounts from "./ManagerAccounts";
import OptionGroups from "./OptionGroups";

mockControl.latency = [0, 0];
mockControl.failure = null;
vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  localStorage.clear();
  setScenario({ profile: "A", tier: null, expired: false });
  vi.spyOn(accountApi, "listManagers").mockResolvedValue({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } });
  vi.spyOn(accountApi, "listStaffAccounts").mockResolvedValue([]);
  vi.spyOn(branchPricesApi, "getMatrix").mockResolvedValue({ branches: [{ id: "b1", name: "Quận 1" }], cells: [] });
  vi.spyOn(menuApi, "listItems").mockResolvedValue([]);
  vi.spyOn(menuApi, "listCategories").mockResolvedValue([]);
  vi.spyOn(combosApi, "listCombos").mockResolvedValue([]);
  act(() => useAppStore.setState({
    currentUser: { id: "owner", name: "Owner", role: "owner", email: "owner@example.com", tenantId: "c1" } as never,
    chainId: "c1",
    branches: [{ id: "b1", name: "Quận 1", address: "", status: "open" }] as never,
  }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); act(() => useAppStore.setState({ chainId: null })); });

const inRouter = (page: ReactElement) => {
  const router = createMemoryRouter([{ path: "*", element: <AntApp>{page}</AntApp> }]);
  return render(<RouterProvider router={router} />);
};

/** Tiêu đề trang nằm trong khối dính ở đầu; chân bảng dính đáy. */
function expectPinned(title: string, footerId: string) {
  // Tiêu đề là h1 (PageHeader) hoặc chữ lớn của SectionTitle (không phải heading).
  const titleEl = screen.queryByRole("heading", { level: 1, name: title }) ?? screen.getByText(title);
  const top = titleEl.closest("[style*='sticky']") as HTMLElement;
  expect(top).toBeTruthy();
  expect(top.style.top).toBe("0px");
  // Phải cao hơn z-index cột cố định của antd (tăng theo số cột), nếu không cột nổi lên trên đầu trang.
  expect(Number(top.style.zIndex)).toBeGreaterThanOrEqual(100);
  const footer = screen.getByTestId(footerId);
  expect(footer.style.position).toBe("sticky");
  expect(footer.style.bottom).toBe("0px");
}

describe("trang CRUD cố định đầu trang và phân trang ở đáy", () => {
  it("Tuỳ chọn", async () => {
    vi.spyOn(optionsApi, "listGroups").mockResolvedValue([]);
    inRouter(<OptionGroups />);
    await screen.findByTestId("options-footer");
    expectPinned("Tuỳ chọn", "options-footer");
  });

  it("Topping", async () => {
    vi.spyOn(extrasApi, "listExtras").mockResolvedValue([]);
    inRouter(<ExtrasLibrary />);
    await screen.findByTestId("extras-footer");
    expectPinned("Topping", "extras-footer");
    // Ghi chú cuối bảng chuyển thành icon Info ở chân phân trang (không còn dòng chữ dưới bảng).
    expect(screen.getByTestId("extras-footer").contains(screen.getByTestId("hint-extras-trigger"))).toBe(true);
  });

  it("Combo: bộ lọc nằm trong khối cố định", async () => {
    inRouter(<CombosPage />);
    await screen.findByTestId("combos-footer");
    expectPinned("Combo", "combos-footer");
    const top = screen.getByTestId("combos-page").querySelector("[style*='sticky']") as HTMLElement;
    expect(top.textContent).toContain("Tất cả danh mục");
  });

  it("Giá theo chi nhánh: thanh công cụ trong khối cố định", async () => {
    inRouter(<BranchPrices />);
    await screen.findByTestId("prices-footer");
    expectPinned("Giá theo chi nhánh", "prices-footer");
    expect(screen.getByTestId("prices-footer").contains(screen.getByTestId("hint-branch-prices-trigger"))).toBe(true);
    const top = screen.getByTestId("branch-prices").querySelector("[style*='sticky']") as HTMLElement;
    expect(top.querySelector("input")).toBeTruthy();
  });

  it("Tài khoản quản lý: tab trong khối cố định, mỗi tab có chân phân trang", async () => {
    inRouter(<ManagerAccounts />);
    await screen.findByTestId("managers-footer");
    expectPinned("Tài khoản quản lý", "managers-footer");
    const top = screen.getByRole("heading", { level: 1, name: "Tài khoản quản lý" }).closest("[style*='sticky']") as HTMLElement;
    expect(top.contains(screen.getByRole("tablist"))).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: /Thu ngân/ }));
    await waitFor(() => expect(screen.getByTestId("staff-footer")).toBeTruthy());
    expectPinned("Tài khoản quản lý", "staff-footer");
  });

  it("Yêu cầu đặt lại mật khẩu", async () => {
    vi.spyOn(client, "request").mockResolvedValue([]);
    inRouter(<PasswordResetRequests />);
    await screen.findByTestId("reset-requests-footer");
    expectPinned("Yêu cầu đặt lại mật khẩu", "reset-requests-footer");
  });
});
