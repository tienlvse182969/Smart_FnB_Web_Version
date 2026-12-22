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
  it("gói dùng thử mở form sửa; mã và giá khoá, có phần mua thêm như gói khác", async () => {
    mount([plan({}), trial]);
    expect(await screen.findAllByText("Đang bán")).toHaveLength(2);
    fireEvent.click(screen.getByText("Dùng thử 14 ngày"));

    expect(await screen.findByText("Lưu gói")).toBeTruthy();
    expect((screen.getByTestId("plan-code") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("plan-price") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId("plan-pack-enabled")).toBeTruthy();
    expect(screen.getByTestId("plan-branch-enabled")).toBeTruthy();
  });

  it("lưu gói dùng thử gửi hạn mức, tính năng riêng và trạng thái bán", async () => {
    const update = vi.spyOn(adminApi, "updatePlan").mockResolvedValue(trial);
    mount([plan({}), { ...trial, extraBranchEnabled: false, extraAccountPackEnabled: false }]);
    fireEvent.click(await screen.findByText("TRIAL"));
    fireEvent.click(await screen.findByTestId("plan-branding"));
    expect(screen.queryByTestId("plan-trial-addon-note")).toBeNull();
    fireEvent.click(screen.getByTestId("plan-branch-enabled"));
    expect(screen.getByTestId("plan-trial-addon-note").textContent).toMatch(/chưa mua thêm được/);
    fireEvent.change(screen.getByTestId("plan-branch-price"), { target: { value: "50000" } });
    fireEvent.blur(screen.getByTestId("plan-branch-price"));
    fireEvent.click(screen.getByTestId("plan-active"));
    fireEvent.click(screen.getByText("Lưu gói"));
    expect((await screen.findByTestId("confirm-plan")).textContent).toMatch(/Khách đang dùng thử giữ hạn mức cũ/);
    fireEvent.click(screen.getAllByText("Lưu gói").at(-1)!);

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0]).toEqual(["trial", expect.objectContaining({
      code: "TRIAL", monthlyPrice: 0, maxBranches: 3, brandingEnabled: false, isActive: false, extraBranchEnabled: true, extraBranchPrice: 50000, extraAccountPackEnabled: false,
    })]);
  });

  it("gói trả phí vẫn mở form sửa như cũ", async () => {
    mount([plan({}), trial]);
    fireEvent.click(await screen.findByText("BASIC"));
    expect(await screen.findByText("Lưu gói")).toBeTruthy();
    expect((screen.getByTestId("plan-code") as HTMLInputElement).disabled).toBe(false);
    expect(screen.getByTestId("plan-pack-enabled")).toBeTruthy();
  });
});
