/** Két tiền mặt (Store Manager): số dư theo quầy, nhận tiền nộp về, không tự duyệt lần chốt của chính mình. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter } from "react-router-dom";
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
    <MemoryRouter>
      <AntApp>
        <CashDrawers />
      </AntApp>
    </MemoryRouter>,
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

  it("card chỉ hiện tiền dự kiến, thao tác nằm trong menu 3 chấm", async () => {
    renderPage();
    const card = await screen.findByTestId("drawer-station-st-1");
    expect(within(card).getByText("Tiền dự kiến trong két")).toBeTruthy();
    expect(within(card).queryByText("Thu tiền mặt")).toBeNull();
    expect(within(card).queryByText("Nạp tiền lẻ")).toBeNull();
    fireEvent.click(within(card).getByTestId("drawer-menu-st-1"));
    expect(await screen.findByText("Nạp tiền lẻ")).toBeTruthy();
    expect(screen.getByText("Rút cất két sắt")).toBeTruthy();
    expect(screen.getByText(/^Giao dịch \(\d+\)$/)).toBeTruthy();
    expect(within(await screen.findByTestId("drawer-station-st-3")).queryByTestId("drawer-menu-st-3")).toBeNull();
  }, 60_000);

  it("bấm card mở trang chi tiết két kèm bảng giao dịch, Quay lại về danh sách", async () => {
    renderPage();
    const card = await screen.findByTestId("drawer-station-st-1");
    fireEvent.click(within(card).getByTestId("drawer-menu-st-1"));
    expect(screen.queryByTestId("drawer-detail")).toBeNull();
    fireEvent.click(within(card).getByText("Tiền dự kiến trong két"));
    const detail = await screen.findByTestId("drawer-detail");
    expect(within(detail).getByText("Két · Quầy 1")).toBeTruthy();
    expect(within(detail).getByText("Chi ngoài đơn")).toBeTruthy();
    expect(within(detail).getByText(/^Kỳ bắt đầu/)).toBeTruthy();
    // số đơn ở cột "STT đơn" riêng, tên giao dịch chỉ còn "Thu đơn"
    expect((await within(detail).findAllByText("Thu đơn")).length).toBeGreaterThan(0);
    expect(within(detail).queryAllByText(/^Thu đơn #/)).toHaveLength(0);
    expect(within(detail).getAllByText("STT đơn").length).toBeGreaterThan(0);
    fireEvent.click(within(detail).getByTestId("drawer-detail-back"));
    expect(await screen.findByTestId("drawer-station-st-1")).toBeTruthy();
    expect(screen.queryByTestId("drawer-detail")).toBeNull();
  }, 60_000);

  it("nút Làm mới tải lại dữ liệu két, ở cả danh sách và trang chi tiết", async () => {
    renderPage();
    const card = await screen.findByTestId("drawer-station-st-1");
    const spy = vi.spyOn(cashDrawerMock, "getOverview");
    fireEvent.click(screen.getByTestId("cash-drawers-refresh"));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    fireEvent.click(within(card).getByText("Tiền dự kiến trong két"));
    const detail = await screen.findByTestId("drawer-detail");
    fireEvent.click(within(detail).getByTestId("cash-drawers-refresh"));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    spy.mockRestore();
  }, 60_000);

  it("bấm dòng lần chốt mở chi tiết, nhận tiền nộp về lệch thì báo lệch khi bàn giao", async () => {
    renderPage();
    fireEvent.click(await screen.findByText(/^Lần chốt két/));
    fireEvent.click(await screen.findByText(/^Chờ nhận tiền \(\d+\)$/));
    const row = await waitFor(() => {
      const found = document.querySelector("tr.ant-table-row");
      if (!found) throw new Error("chưa có dòng");
      return found;
    });
    fireEvent.click(row);
    fireEvent.click(await screen.findByText("Nhận tiền nộp về", { selector: "button span" }));
    const input = await screen.findByLabelText("Số tiền nhận được");
    fireEvent.change(input, { target: { value: "670000" } });
    expect(await screen.findByText(/Lệch khi bàn giao −10\.000/)).toBeTruthy();
  }, 60_000);

  it("Store Manager không tự duyệt chênh lệch của lần chốt do chính mình đứng quầy", async () => {
    renderPage();
    fireEvent.click(await screen.findByText(/^Lần chốt két/));
    // lần chốt Quầy 2 do chính Store Manager (Trần Minh Quân) đứng quầy: bấm dòng, xử lý ở chân chi tiết
    fireEvent.click((await screen.findByText("Trần Minh Quân", { selector: "td" })).closest("tr")!);
    fireEvent.click(await screen.findByText("Xử lý chênh lệch", { selector: "button span" }));
    expect(await screen.findByText("Bạn là người chốt lần này")).toBeTruthy();
  }, 60_000);
});
