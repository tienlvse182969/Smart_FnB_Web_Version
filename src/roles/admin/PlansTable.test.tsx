import { App as AntApp } from "antd";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminApi } from "../../api";
import type { ServicePlan } from "../../types";
import PlansTable from "./PlansTable";

const plan = (over: Partial<ServicePlan>): ServicePlan => ({
  id: "basic",
  code: "BASIC",
  name: "Cơ bản",
  monthlyPrice: 50000,
  maxBranches: 3,
  maxAccounts: 30,
  extraBranchPrice: 0,
  extraBranchAccounts: 8,
  extraAccountPackPrice: 0,
  extraBranchEnabled: false,
  maxExtraBranches: 0,
  extraAccountPackEnabled: false,
  accountPackSize: 5,
  maxAccountPacks: 0,
  brandingEnabled: true,
  multiBranchComparisonEnabled: true,
  isActive: true,
  ...over,
} as ServicePlan);
const trial = plan({ id: "trial", code: "TRIAL", name: "Dùng thử 14 ngày", monthlyPrice: 0 });

function mount(plans: ServicePlan[]) {
  vi.spyOn(adminApi, "listPlans").mockResolvedValue(plans);
  render(<MemoryRouter><AntApp><PlansTable /></AntApp></MemoryRouter>);
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PlansTable (PA-04)", () => {
  it("gói dùng thử hiện Tự động, bấm vào chỉ xem giải thích chứ không mở form sửa", async () => {
    mount([plan({}), trial]);
    fireEvent.click(await screen.findByText("Dùng thử 14 ngày"));

    expect(screen.getByText("Tự động")).toBeTruthy();
    expect(screen.getAllByText("Đang bán")).toHaveLength(1);
    expect((await screen.findByTestId("auto-plan-info")).textContent).toMatch(/hãy sửa gói Cơ bản/);
    expect(screen.queryByTestId("auto-plan-basic-off")).toBeNull();
    expect(screen.queryByText("Lưu gói")).toBeNull();
  });

  it("gói Cơ bản ngừng bán: cảnh báo khách chưa dùng thử được", async () => {
    mount([plan({ isActive: false }), trial]);
    fireEvent.click(await screen.findByText("Dùng thử 14 ngày"));
    expect(await screen.findByTestId("auto-plan-basic-off")).toBeTruthy();
  });

  it("gói trả phí vẫn mở form sửa như cũ", async () => {
    mount([plan({}), trial]);
    fireEvent.click(await screen.findByText("BASIC"));
    expect(await screen.findByText("Lưu gói")).toBeTruthy();
    expect(screen.queryByTestId("auto-plan-info")).toBeNull();
  });
});
