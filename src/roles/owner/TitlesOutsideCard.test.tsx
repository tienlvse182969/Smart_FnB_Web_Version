/** Brand Manager: tiêu đề trang nằm ngoài Card (cùng kiểu với trang Đơn hàng), không nằm trong khung. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter } from "react-router-dom";
import { accountApi } from "../../api";
import { mockControl } from "../../api/mock/control";
import { setScenario } from "../../api/mock/scenario";
import { useAppStore } from "../../store";
import ManagerAccounts from "./ManagerAccounts";
import MenuImport from "./MenuImport";
import OptionGroups from "./OptionGroups";

mockControl.latency = [0, 0];
mockControl.failure = null;
vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => {
  setScenario({ profile: "A", tier: null, expired: false });
  vi.spyOn(accountApi, "listManagers").mockResolvedValue({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } });
  vi.spyOn(accountApi, "listStaffAccounts").mockResolvedValue([]);
  act(() => useAppStore.setState({
    currentUser: { id: "owner", name: "Owner", role: "owner", email: "owner@example.com", tenantId: "c1" } as never,
    chainId: "c1", branches: [{ id: "branch", name: "Branch" }] as never,
  }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); act(() => useAppStore.setState({ chainId: null })); });

const heading = (name: string) => screen.getByRole("heading", { level: 1, name });

describe("tiêu đề trang nằm ngoài Card", () => {
  it("Tuỳ chọn", () => {
    render(<AntApp><OptionGroups /></AntApp>);
    expect(heading("Tuỳ chọn").closest(".ant-card")).toBeNull();
  });

  it("Tài khoản quản lý", () => {
    render(<AntApp><ManagerAccounts /></AntApp>);
    expect(heading("Tài khoản quản lý").closest(".ant-card")).toBeNull();
  });

  it("Nhập từ ảnh (AI)", () => {
    render(<MemoryRouter><AntApp><MenuImport /></AntApp></MemoryRouter>);
    expect(heading("Nhập từ ảnh (AI)").closest(".ant-card")).toBeNull();
  });
});

describe("tiêu đề trang nằm ngoài Card (nhập từ Excel)", () => {
  it("Nhập từ Excel", () => {
    render(<MemoryRouter initialEntries={["/?source=excel"]}><AntApp><MenuImport /></AntApp></MemoryRouter>);
    expect(document.querySelector(".ant-card h1")).toBeNull();
  });
});
