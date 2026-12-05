/** Khung vai trò: Brand Manager không có breadcrumb và tiêu đề trang to; vai trò khác giữ nguyên. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PageHeader } from "../components/bits";
import RoleLayout from "./RoleLayout";
import { roleBasePath, type WebRole } from "./routeConfig";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

/** Trang nằm trong một nhóm sidebar (có breadcrumb "Nhóm / Trang" ở vai trò còn dùng breadcrumb). */
const mountAt = (role: WebRole, relativePath: string) =>
  render(
    <MemoryRouter initialEntries={[`${roleBasePath(role)}/${relativePath}`]}>
      <Routes>
        <Route path={`${roleBasePath(role)}/*`} element={<RoleLayout role={role} />}>
          <Route path="*" element={<PageHeader title="Tiêu đề thử" />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

afterEach(cleanup);

describe("RoleLayout: kiểu tiêu đề theo vai trò", () => {
  it("Brand Manager: trang trong nhóm Thực đơn không có breadcrumb, tiêu đề 28px", () => {
    mountAt("owner", "menu/extras");
    expect(screen.queryByTestId("page-breadcrumb")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Tiêu đề thử" }).style.fontSize).toBe("28px");
  });

  it("Brand Manager: trang trong nhóm Thương hiệu cũng không có breadcrumb", () => {
    mountAt("owner", "branding");
    expect(screen.queryByTestId("page-breadcrumb")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Tiêu đề thử" }).style.fontSize).toBe("28px");
  });

  it("Store Manager: giữ breadcrumb và tiêu đề 20px như cũ", () => {
    mountAt("manager", "stations");
    expect(screen.getByTestId("page-breadcrumb").textContent).toBe("Chi nhánh / Quầy và máy in");
    expect(screen.getByRole("heading", { level: 1, name: "Tiêu đề thử" }).style.fontSize).toBe("20px");
  });
});
