import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const plan = (code: string, name: string, monthlyPrice: number) =>
  ({ id: code, code, name, monthlyPrice, maxBranches: 3, maxAccounts: 30, brandingEnabled: false, multiBranchComparisonEnabled: false }) as never;
const basic = plan("BASIC", "Cơ bản", 50000);
const trial = plan("TRIAL", "Dùng thử 14 ngày", 0);

// Danh sách gói được nhớ trong module, nên mỗi ca nạp lại module.
async function show(plans: never[]) {
  vi.resetModules();
  const api = await import("../../api/modules/admin");
  const list = vi.spyOn(api.adminApi, "listPublicPlans").mockResolvedValue(plans);
  const Section = (await import("./PricingSection")).default;
  render(<MemoryRouter><Section onDark /></MemoryRouter>);
  await screen.findByRole("heading", { name: "Cơ bản" });
  return list;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("PricingSection", () => {
  it("gói dùng thử đứng đầu, ghi Miễn phí; không còn đoạn giới thiệu cũ", async () => {
    const list = await show([basic, trial]);
    expect(list).toHaveBeenCalledWith({ includeTrial: true });
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Dùng thử 14 ngày", "Cơ bản"]);
    expect(screen.getByText("Miễn phí")).toBeTruthy();
    expect(screen.queryByText(/mỗi mã số thuế/)).toBeNull();
    expect(screen.queryByText(/nâng cấp khi sẵn sàng|để tham khảo/)).toBeNull();
  });

  it("gói dùng thử ngừng bán thì không hiện", async () => {
    await show([basic]);
    expect(screen.queryByText(/Dùng thử|Miễn phí/)).toBeNull();
  });
});
