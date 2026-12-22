import { App as AntApp } from "antd";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  trialEnabled: false,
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
  it("không hiện dòng TRIAL nội bộ", async () => {
    mount([plan({}), trial]);
    expect(await screen.findByText("BASIC")).toBeTruthy();
    expect(screen.queryByText("TRIAL")).toBeNull();
    expect(screen.queryByText("Dùng thử 14 ngày")).toBeNull();
  });

  it("bật kèm dùng thử cho gói rồi lưu", async () => {
    const update = vi.spyOn(adminApi, "updatePlan").mockResolvedValue(plan({}));
    mount([plan({})]);
    fireEvent.click(await screen.findByText("BASIC"));
    const toggle = await screen.findByTestId("plan-trial");
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    fireEvent.click(screen.getByText("Lưu gói"));
    expect((await screen.findByTestId("confirm-plan")).textContent).toMatch(/Kèm dùng thử 14 ngày: có/);
    fireEvent.click(screen.getAllByText("Lưu gói").at(-1)!);
    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ code: "BASIC", trialEnabled: true })));
  });

  it("gói trả phí vẫn mở form sửa như cũ", async () => {
    mount([plan({}), trial]);
    fireEvent.click(await screen.findByText("BASIC"));
    expect(await screen.findByText("Lưu gói")).toBeTruthy();
    expect((screen.getByTestId("plan-code") as HTMLInputElement).disabled).toBe(false);
    expect(screen.getByTestId("plan-pack-enabled")).toBeTruthy();
  });
});
