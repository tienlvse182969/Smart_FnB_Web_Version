import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const plan = (code: string, name: string, monthlyPrice: number, trialEnabled: boolean) =>
  ({ id: code, code, name, monthlyPrice, maxBranches: 3, maxAccounts: 30, brandingEnabled: false, multiBranchComparisonEnabled: false, trialEnabled }) as never;
const basic = plan("BASIC", "Cơ bản", 50000, true);
const standard = plan("STANDARD", "Tiêu chuẩn", 250000, false);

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
  it("chỉ gói bật dùng thử mới ghi kèm dùng thử; không còn đoạn giới thiệu cũ", async () => {
    await show([basic, standard]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Cơ bản", "Tiêu chuẩn"]);
    expect(screen.getAllByText("Kèm dùng thử 14 ngày miễn phí")).toHaveLength(1);
    expect(screen.queryByText(/nâng cấp khi sẵn sàng|để tham khảo/)).toBeNull();
  });
});
