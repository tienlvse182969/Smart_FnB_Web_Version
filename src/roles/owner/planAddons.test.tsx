import { describe, expect, it, vi } from "vitest";
import { App } from "antd";
import { render, screen, waitFor } from "@testing-library/react";
import { addonViolation, computeLimits, maxSellableExtraBranches, type PricingPlan } from "../../lib/subscriptionPricing";
import { mapPlan } from "../../api/modules/admin/mapper";
import type { NextInvoicePreview } from "../../api/subscriptionSchedule";
import type { ServicePlan } from "../../types";
import NextPeriodPanel, { type NextPeriodAdapter } from "./NextPeriodPanel";

const plan = (over: Partial<ServicePlan>): ServicePlan =>
  ({
    id: "p", code: "BASIC", name: "Cơ bản", description: null, isActive: true, monthlyPrice: 590000, maxBranches: 3, maxAccounts: 30,
    extraBranchPrice: 250000, extraBranchAccounts: 8, extraBranchEnabled: true, extraAccountPackPrice: 50000,
    maxExtraBranches: 5, extraAccountPackEnabled: true, accountPackSize: 5, maxAccountPacks: 4,
    brandingEnabled: false, multiBranchComparisonEnabled: false, ...over,
  }) as ServicePlan;

describe("Mua thêm theo cấu hình từng gói (Platform Admin đặt)", () => {
  it("số tài khoản mỗi gói và số gói tối đa lấy từ gói", () => {
    const p = plan({ accountPackSize: 10, maxAccountPacks: 2 }) as unknown as PricingPlan;
    expect(computeLimits(p, { extraBranches: 0, accountPacks: 2 }).accountLimit).toBe(50);
    expect(addonViolation(p, { extraBranches: 0, accountPacks: 3 }, [p])?.message).toMatch(/Tối đa 2 gói/);
  });

  it("số chi nhánh mua thêm tối đa lấy từ gói", () => {
    const p = plan({ maxExtraBranches: 2, extraBranchPrice: 1000 }) as unknown as PricingPlan;
    expect(maxSellableExtraBranches(p, [p])).toBe(2);
    expect(addonViolation(p, { extraBranches: 3, accountPacks: 0 }, [p])?.error).toBe("MAX_BRANCHES_EXCEEDED");
  });

  it("tắt bán gói tài khoản thì không mua được dù giá > 0", () => {
    const p = plan({ extraAccountPackEnabled: false }) as unknown as PricingPlan;
    expect(addonViolation(p, { extraBranches: 0, accountPacks: 1 }, [p])?.error).toBe("ADDON_NOT_SOLD");
  });

  it("BE cũ chưa trả các trường mới: dùng đúng giá trị cố định trước đây", () => {
    const mapped = mapPlan({ id: "x", code: "BASIC", name: "Cơ bản", monthlyPrice: "590000", maxBranches: 3, maxAccounts: 30, isActive: true });
    expect(mapped).toMatchObject({ accountPackSize: 5, maxAccountPacks: 4, maxExtraBranches: 7, extraAccountPackEnabled: true });
  });

  it("màn mua thêm hiện đúng số Admin đặt", async () => {
    const BASIC = plan({ accountPackSize: 10, maxAccountPacks: 2, maxExtraBranches: 3, extraAccountPackPrice: 90000 });
    const preview: NextInvoicePreview = {
      plan: BASIC, extraBranches: 0, accountPacks: 0, branchLimit: 3, accountLimit: 30,
      startsAt: "2026-12-27T00:00:00.000Z", endsAt: "2027-01-27T00:00:00.000Z", currentPeriodEndsAt: "2026-12-27T00:00:00.000Z",
      paidUpcoming: false, registered: false, lines: [], total: 590000,
    };
    const adapter: NextPeriodAdapter = { preview: async () => preview, candidates: vi.fn(), save: vi.fn() } as unknown as NextPeriodAdapter;
    render(<App><NextPeriodPanel adapter={adapter} catalog={[BASIC]} /></App>);
    await waitFor(() => expect(screen.getByTestId("next-account-packs")).toBeTruthy());
    expect(document.body.textContent).toMatch(/Gói 10 tài khoản90\.000\s₫\/gói · tối đa 2/);
    expect(document.body.textContent).toMatch(/kèm 8 tài khoản · tối đa 3/);
  });
});
