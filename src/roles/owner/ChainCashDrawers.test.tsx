/** Két tiền mặt (Brand Manager): lần chốt Store Manager tự chốt chờ Brand Manager, chính sách của chuỗi. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App as AntApp } from "antd";
import { cashDrawerMock, resetCashDrawerMock } from "../../api/modules/cashDrawer/mock";
import { mapChainOverview } from "../../api/modules/cashDrawer/real";
import { mockControl } from "../../api/mock/control";
import { useAppStore } from "../../store";
import ChainCashDrawers from "./ChainCashDrawers";

vi.mock("../../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api")>()),
  cashDrawerApi: (await import("../../api/modules/cashDrawer/mock")).cashDrawerMock,
}));

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

mockControl.latency = [0, 0];
mockControl.failure = null;

const renderPage = () =>
  render(
    <AntApp>
      <ChainCashDrawers />
    </AntApp>,
  );

beforeEach(() => {
  resetCashDrawerMock();
  useAppStore.setState({ chainId: "chain-1" });
});

describe("chain cash drawer mapper", () => {
  it("đổi số liệu chi nhánh và lần chốt của BE sang số", () => {
    const overview = mapChainOverview({
      policy: { blindCount: false, defaultKeep: 300000, cashierSpendLimit: 200000, autoAcceptVariance: 2000, recountThreshold: 20000, minChangeFloat: "150000.00" },
      policyIsDefault: false,
      defaultPolicy: { blindCount: true, defaultKeep: 500000, cashierSpendLimit: 100000, autoAcceptVariance: 5000, recountThreshold: 10000 },
      policyUpdatedAt: "2026-12-12T02:00:00.000Z",
      branches: [{ branch: { id: "b1", name: "Quận 1" }, stationCount: 3, drawerCount: 2, cashInDrawers: "1545000", overdueCount: 1, lowFloatCount: 1, openVariances: 2, escalated: 1, handoverPendingCount: 1, handoverPendingAmount: "680000.00" }],
      counts: [{ id: "c1", stationId: "s1", stationName: "Quầy 1", branchId: "b1", branchName: "Quận 1", countedAt: "2026-12-12T02:00:00.000Z", expectedAmount: "495000", countedAmount: "480000", variance: "-15000", attempts: [], closedAt: "2026-12-12T02:01:00.000Z", varianceStatus: "NEEDS_EXPLANATION", escalated: true, resolvedByBrandManager: false }],
    });
    expect(overview.branches[0]).toMatchObject({ name: "Quận 1", cashInDrawers: 1_545_000, handoverPendingAmount: 680_000, escalated: 1 });
    expect(overview.counts[0]).toMatchObject({ branchName: "Quận 1", variance: -15_000, escalated: true, closed: true });
    expect(overview.policy.cashierSpendLimit).toBe(200_000);
    expect(overview.policy.minChangeFloat).toBe(150_000);
    expect(overview.branches[0].lowFloatCount).toBe(1);
  });
});

describe("chain cash drawer mock", () => {
  it("lần Store Manager tự chốt chỉ hiện ở bộ lọc chờ Brand Manager và xử lý được một lần", async () => {
    const escalated = await cashDrawerMock.getChainOverview("chain-1", { filter: "escalated" });
    expect(escalated.counts.map((c) => c.id).sort()).toEqual(["c-3", "c-b2-2"]);
    await cashDrawerMock.resolveChainCount("chain-1", "c-3", "STAFF_COMPENSATION", "Quản lý nộp bù");
    await expect(cashDrawerMock.resolveChainCount("chain-1", "c-3", "ACCEPT_LOSS", "Lần nữa")).rejects.toMatchObject({ status: 409 });
    const after = await cashDrawerMock.getChainOverview("chain-1", { filter: "all" });
    expect(after.counts.find((c) => c.id === "c-3")).toMatchObject({ varianceStatus: "RESOLVED", resolvedByBrandManager: true });
  });

  it("không lưu chính sách có mức bắt đếm lại nhỏ hơn mức tự chấp nhận", async () => {
    const { policy } = await cashDrawerMock.getChainOverview("chain-1", { filter: "open" });
    await expect(cashDrawerMock.updateChainPolicy("chain-1", { ...policy, recountThreshold: 1_000 })).rejects.toMatchObject({ status: 400 });
    await cashDrawerMock.updateChainPolicy("chain-1", { ...policy, cashierSpendLimit: 200_000 });
    expect((await cashDrawerMock.getOverview()).policy.cashierSpendLimit).toBe(200_000);
  });
});

describe("ChainCashDrawers", () => {
  it("nút Làm mới tải lại dữ liệu két của chuỗi", async () => {
    renderPage();
    const button = await screen.findByTestId("chain-cash-drawers-refresh");
    const spy = vi.spyOn(cashDrawerMock, "getChainOverview");
    fireEvent.click(button);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    spy.mockRestore();
  }, 60_000);

  it("mở ở bộ lọc Tất cả, lọc Chờ bạn xử lý chỉ còn lần Store Manager tự chốt", async () => {
    renderPage();
    const page = await screen.findByTestId("chain-cash-drawers");
    expect(await within(page).findByText("Chi nhánh Thủ Đức · Quầy chính")).toBeTruthy();
    expect(within(page).getAllByText("Quản lý cửa hàng tự chốt").length).toBeGreaterThan(0);
    const rows = () => Array.from(page.querySelectorAll("tr.ant-table-row"));
    expect(rows().length).toBeGreaterThan(2);
    fireEvent.click(within(page).getByText(/^Chờ bạn xử lý \(\d+\)$/));
    await waitFor(() => expect(rows().length).toBe(2));
    expect(rows().every((row) => row.textContent?.includes("Quản lý cửa hàng tự chốt"))).toBe(true);
    // không còn cột thao tác: bấm dòng mở chi tiết, nút xử lý nằm ở chân chi tiết
    fireEvent.click(rows()[0]);
    fireEvent.click(await screen.findByText("Xử lý chênh lệch", { selector: "button span" }));
    expect(await screen.findByText("Xác nhận")).toBeTruthy();
  }, 60_000);

  it("ghi chú lần Store Manager tự chốt tự bật khi vào trang, Không hiện lại thì lần sau không bật", async () => {
    localStorage.removeItem("fnb.hint.dismissed.chain-drawer-escalated");
    const first = renderPage();
    expect(await screen.findByTestId("hint-chain-drawer-escalated")).toBeTruthy();
    fireEvent.click(screen.getByTestId("hint-chain-drawer-escalated-never"));
    first.unmount();
    renderPage();
    expect(await screen.findByTestId("hint-chain-drawer-escalated-trigger")).toBeTruthy();
    expect(screen.queryByTestId("hint-chain-drawer-escalated")).toBeNull();
  }, 60_000);

  it("lưu chính sách cho cả chuỗi", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("tab", { name: "Chính sách" }));
    const limit = await screen.findByLabelText("Hạn mức chi của thu ngân");
    fireEvent.change(limit, { target: { value: "200000" } });
    fireEvent.blur(limit);
    fireEvent.click(screen.getByRole("button", { name: "Lưu chính sách" }));
    await waitFor(async () => expect((await cashDrawerMock.getOverview()).policy.cashierSpendLimit).toBe(200_000));
  }, 60_000);
});
