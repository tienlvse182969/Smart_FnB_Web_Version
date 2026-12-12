/** Két tiền mặt (Store Manager): số dư theo quầy, nhận tiền nộp về, không tự duyệt lần chốt của chính mình. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { App as AntApp } from "antd";
import { cashDrawerMock, resetCashDrawerMock } from "../../../api/modules/cashDrawer/mock";
import { mapOverview } from "../../../api/modules/cashDrawer/real";
import { mockControl } from "../../../api/mock/control";
import CashDrawers from "./CashDrawers";

vi.mock("../../../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../api")>()),
  cashDrawerApi: (await import("../../../api/modules/cashDrawer/mock")).cashDrawerMock,
}));

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

mockControl.latency = [0, 0];
mockControl.failure = null;

const renderPage = () =>
  render(
    <AntApp>
      <CashDrawers />
    </AntApp>,
  );

beforeEach(() => resetCashDrawerMock());

describe("cash drawer mapper", () => {
  it("đổi tiền dạng chuỗi Decimal của BE sang số", () => {
    const overview = mapOverview({
      policy: { blindCount: true, defaultKeep: 500000, cashierSpendLimit: 100000, autoAcceptVariance: 5000, recountThreshold: 10000 },
      drawers: [
        { station: { id: "s1", name: "Quầy 1" }, initialized: true, periodStartedAt: "2026-12-12T01:00:00.000Z", openingAmount: "500000.00", defaultKeep: "300000", totals: { cashSales: "85000", cashRefunds: "40000", cashIn: "0", cashOut: "50000", expected: "495000" }, activityCount: 3, recountPending: false, lowFloat: true },
        { station: { id: "s2", name: "Quầy 2" }, initialized: false },
      ],
      counts: [{ id: "c1", stationId: "s1", stationName: "Quầy 1", countedAt: "2026-12-12T02:00:00.000Z", expectedAmount: "495000", countedAmount: "475000", variance: "-20000", attempts: [{ attempt: 1, amount: 470000 }], keptAmount: null, handoverAmount: null, closedAt: null, varianceStatus: "NEEDS_EXPLANATION", countedBySelf: false }],
      requests: [],
    });
    expect(overview.stations[0].totals?.expected).toBe(495_000);
    expect(overview.stations[0].defaultKeep).toBe(300_000);
    expect(overview.stations[1].totals).toBeNull();
    expect(overview.stations[0].lowFloat).toBe(true);
    expect(overview.stations[1].lowFloat).toBe(false);
    expect(overview.counts[0]).toMatchObject({ variance: -20_000, kept: null, closed: false });
  });
});

describe("cash drawer mock", () => {
  it("dự kiến = đầu kỳ + thu − hoàn + nạp − chi trong kỳ", async () => {
    const overview = await cashDrawerMock.getOverview();
    // 500k + (45+230+64+125+89)k − 40k + 200k − 50k
    expect(overview.stations[0].totals?.expected).toBe(1_163_000);
  });

  it("không cho Store Manager tự xử lý lần chốt của chính mình", async () => {
    await expect(cashDrawerMock.resolveCount("c-3", "ACCEPT_LOSS", "Tự duyệt")).rejects.toMatchObject({ status: 403 });
  });
});

describe("CashDrawers", () => {
  it("hiện quầy chưa khởi tạo và quầy quên chốt két", async () => {
    renderPage();
    expect(within(await screen.findByTestId("drawer-station-st-3")).getByText("Chưa khởi tạo két")).toBeTruthy();
    expect(within(screen.getByTestId("drawer-station-st-2")).getByText("Chưa chốt két hơn 1 ngày")).toBeTruthy();
  }, 60_000);

  it("nhận tiền nộp về lệch thì báo lệch khi bàn giao", async () => {
    renderPage();
    fireEvent.click(await screen.findByText(/^Lần chốt két/));
    fireEvent.click((await screen.findAllByText("Nhận tiền")).find((el) => el.closest("button"))!);
    const input = await screen.findByLabelText("Số tiền nhận được");
    fireEvent.change(input, { target: { value: "670000" } });
    expect(await screen.findByText(/Lệch khi bàn giao −10\.000/)).toBeTruthy();
  }, 60_000);

  it("Store Manager không tự duyệt chênh lệch của lần chốt do chính mình đứng quầy", async () => {
    renderPage();
    fireEvent.click(await screen.findByText(/^Lần chốt két/));
    const buttons = await screen.findAllByText("Xử lý chênh lệch");
    // dòng thứ hai là lần chốt Quầy 2 do Store Manager tự chốt
    fireEvent.click(buttons[1]);
    expect(await screen.findByText("Bạn là người chốt lần này")).toBeTruthy();
  }, 60_000);
});
