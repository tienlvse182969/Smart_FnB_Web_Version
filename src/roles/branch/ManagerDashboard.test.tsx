import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { mockControl } from "../../api/mock/control";
import { setScenario } from "../../api/mock/scenario";
import { resetMockStates } from "../../api/mock/store";
import { branchMock } from "../../api/modules/branch/mock";
import { ApiError } from "../../api/http/errors";
import { managerReportApi } from "../../api";
import { useAppStore } from "../../store";
import type { ManagerReport } from "../../types";
import ManagerDashboard from "./ManagerDashboard";

mockControl.latency = [0, 0];
mockControl.failure = null;

vi.stubGlobal(
  "matchMedia",
  (query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }),
);
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

function Probe() {
  const location = useLocation();
  return <div data-testid="probe">{location.pathname + location.search}</div>;
}

const mount = (url = "/manager/dashboard") =>
  render(
    <AntApp>
      <MemoryRouter initialEntries={[url]}>
        <Probe />
        <Routes>
          <Route path="/manager/dashboard" element={<ManagerDashboard />} />
          <Route path="/manager/orders/:orderId" element={<div data-testid="detail">chi tiết</div>} />
          <Route path="/manager/orders" element={<div data-testid="list">danh sách</div>} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );
const txt = (id: string) => screen.getByTestId(id).textContent ?? "";

beforeEach(async () => {
  setScenario({ profile: "A", tier: null, expired: false });
  resetMockStates();
  const chainId = (await branchMock.listChains())[0].id;
  const branches = await branchMock.listBranches();
  act(() => useAppStore.setState({ chainId, currentBranchId: branches[0].id, branches: [] }));
});
afterEach(() => {
  vi.restoreAllMocks();
  act(() => useAppStore.setState({ chainId: null, currentBranchId: null }));
});

const report = (over: Partial<ManagerReport> = {}): ManagerReport => ({
  branchName: "Chi nhánh thử",
  timezone: "Asia/Ho_Chi_Minh",
  range: { from: "2026-10-09", to: "2026-10-15", granularity: "day" },
  summary: { revenue: 1090000, grossRevenue: 1090000, refundAmount: 0, pendingRefundAmount: 0, netRevenue: 1090000, orderCount: 11, averageOrderValue: 99090.91 },
  revenue: [{ bucket: "2026-10-14", revenue: 1090000, grossRevenue: 1090000, refundAmount: 0, orderCount: 11 }],
  payments: [{ method: "CASH", settledAmount: 1090000, receivedAmount: 1155000, paymentCount: 11 }],
  topItems: [{ menuItemId: "m1", name: "Cơm gà nướng", quantity: 9, lineRevenue: 585000 }],
  topToppings: [{ optionId: "o1", name: "Trân châu đen", quantity: 3, additionalRevenue: 15000 }],
  ordersByHour: Array.from({ length: 24 }, (_, hour) => ({ hour, orderCount: hour === 12 ? 11 : 0 })),
  preparation: { averageSeconds: 0.02, completedUnits: 2 },
  cancellations: {
    total: 1,
    paidCancellationCount: 0,
    refundAmount: 0,
    pendingRefundAmount: 0,
    limit: 10,
    items: [{ id: "ord-1", orderCode: "CTR-1-AF0042", callNumber: null, totalAmount: 75000, cancelledAt: "2026-10-14T05:56:59.324Z", reason: "Khách đổi ý trước khi trả tiền", refundAmount: 0 }],
  },
  ...over,
});

describe("màn Báo cáo chi nhánh (BM-03)", () => {
  it("mặc định: 7 ngày, URL sạch, đủ mục (thẻ số, doanh thu, hình thức, giờ, món, topping, đơn huỷ)", async () => {
    mount();
    await waitFor(() => expect(screen.getByTestId("report-kpi-revenue")).toBeTruthy());
    expect(screen.getByTestId("probe").textContent).toBe("/manager/dashboard");
    for (const id of ["report-kpi-orders", "report-kpi-avg", "report-kpi-refund", "report-revenue-bars", "report-payments", "report-hours-bars", "report-top-items", "report-top-toppings", "report-cancellations"]) {
      expect(screen.getByTestId(id), id).toBeTruthy();
    }
    expect(document.querySelectorAll('[data-testid="report-hours-bars"] [data-key]')).toHaveLength(24);
    expect(document.querySelectorAll('[data-testid="report-revenue-bars"] [data-key]')).toHaveLength(7);
    expect(document.body.textContent).not.toMatch(/CASH|BANK_TRANSFER|sắp có|chưa có mục hoàn/i);
    // BE 514c426 (#43): có mục hoàn tiền (gộp, đã trừ, còn chờ), không còn chữ "chưa có".
    expect(screen.getByTestId("report-kpi-gross")).toBeTruthy();
    expect(screen.getByTestId("report-kpi-refund")).toBeTruthy();
    expect(screen.getByTestId("report-kpi-refund-pending")).toBeTruthy();
  });

  it("URL giữ khoảng và kỳ: F5 (mount lại) cho cùng kết quả; chọn nhanh ghi URL", async () => {
    const first = mount("/manager/dashboard?from=2026-09-16&to=2026-10-15&granularity=week");
    await waitFor(() => expect(screen.getByTestId("report-revenue-bars")).toBeTruthy());
    const keys = [...document.querySelectorAll('[data-testid="report-revenue-bars"] [data-key]')].map((e) => e.getAttribute("data-key"));
    expect(keys[0]).toBe("2026-09-14"); // thứ Hai của tuần chứa 16/09
    first.unmount();
    mount("/manager/dashboard?from=2026-09-16&to=2026-10-15&granularity=week");
    await waitFor(() => expect(screen.getByTestId("report-revenue-bars")).toBeTruthy());
    expect([...document.querySelectorAll('[data-testid="report-revenue-bars"] [data-key]')].map((e) => e.getAttribute("data-key"))).toEqual(keys);
  });

  it("chọn nhanh 'Hôm nay' và '30 ngày' ghi from/to lên URL", async () => {
    mount();
    await waitFor(() => expect(screen.getByTestId("report-kpi-revenue")).toBeTruthy());
    const seg = screen.getByTestId("report-preset");
    fireEvent.click([...seg.querySelectorAll("label")].find((l) => l.textContent === "Hôm nay")!);
    await waitFor(() => expect(screen.getByTestId("probe").textContent).toBe("/manager/dashboard?from=2026-10-15&to=2026-10-15"));
    fireEvent.click([...seg.querySelectorAll("label")].find((l) => l.textContent === "30 ngày")!);
    await waitFor(() => expect(screen.getByTestId("probe").textContent).toBe("/manager/dashboard?from=2026-09-16&to=2026-10-15"));
    fireEvent.click([...seg.querySelectorAll("label")].find((l) => l.textContent === "7 ngày")!);
    await waitFor(() => expect(screen.getByTestId("probe").textContent).toBe("/manager/dashboard"));
  });

  it("URL hỏng bị bỏ qua, không lỗi", async () => {
    mount("/manager/dashboard?from=abc&to=xyz&granularity=year");
    await waitFor(() => expect(screen.getByTestId("report-kpi-revenue")).toBeTruthy());
    expect(screen.queryByTestId("report-error")).toBeNull();
  });

  it("thẻ số hiện đúng số BE; không còn thẻ Thời gian pha TB", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report());
    mount();
    await waitFor(() => expect(screen.getByTestId("report-kpi-revenue")).toBeTruthy());
    expect(txt("section-title-large")).toMatch(/^Chào buổi (sáng|trưa|chiều|tối)/);
    expect(screen.getByText(/^Tổng quan chi nhánh thử · /)).toBeTruthy();
    expect(txt("report-updated")).toMatch(/^Cập nhật lúc \d{2}:\d{2}$/);
    expect(txt("report-kpi-revenue")).toContain("1.090.000 đ");
    expect(txt("report-kpi-revenue")).toContain("Trước hoàn tiền: 1.090.000 đ");
    expect(txt("report-kpi-orders")).toContain("Số đơn đã thanh toán");
    expect(txt("report-kpi-orders")).toContain("11");
    expect(txt("report-kpi-avg")).toContain("Trung bình mỗi đơn");
    expect(txt("report-kpi-avg")).toContain("99.091 đ"); // làm tròn đồng khi hiện, không tính lại
    expect(txt("report-kpi-refund")).toContain("Tiền đã hoàn");
    expect(screen.queryByTestId("report-kpi-prep")).toBeNull();
    expect(screen.queryByText("Thời gian pha TB")).toBeNull();
  });

  it("Làm mới gửi đúng 1 lần GET, giữ khoảng thời gian", async () => {
    const spy = vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report());
    mount("/manager/dashboard?from=2026-10-01&to=2026-10-10");
    await waitFor(() => expect(screen.getByTestId("report-kpi-revenue")).toBeTruthy());
    const before = spy.mock.calls.length;
    fireEvent.click(screen.getByTestId("report-refresh"));
    await waitFor(() => expect(spy.mock.calls.length).toBe(before + 1));
    await new Promise((r) => setTimeout(r, 300));
    expect(spy.mock.calls.length).toBe(before + 1);
    expect(spy.mock.calls.at(-1)![1]).toMatchObject({ from: "2026-10-01", to: "2026-10-10", granularity: "day", limit: 10 });
    expect(screen.getByTestId("probe").textContent).toBe("/manager/dashboard?from=2026-10-01&to=2026-10-10");
  });

  it("thẻ số so với kỳ trước bằng chữ và mũi tên; kỳ trước bằng 0 thì không có phần trăm", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report({
      summary: { revenue: 1200000, grossRevenue: 1300000, refundAmount: 100000, pendingRefundAmount: 0, netRevenue: 1200000, orderCount: 12, averageOrderValue: 100000 },
      previousSummary: { from: "2026-10-02", to: "2026-10-08", revenue: 1000000, grossRevenue: 1000000, refundAmount: 50000, orderCount: 12, averageOrderValue: 0 },
    }));
    mount();
    await waitFor(() => expect(txt("report-kpi-revenue-compare")).toBe("▲ Tăng 20% so với 02/10–08/10/2026"));
    expect(txt("report-kpi-orders-compare")).toBe("Không đổi so với 02/10–08/10/2026");
    expect(txt("report-kpi-avg-compare")).toBe("Kỳ trước chưa có dữ liệu");
    expect(txt("report-kpi-refund-compare")).toBe("▲ Tăng 100% so với 02/10–08/10/2026");
  });

  it("'i' Cách tính ghi công thức bằng số đang hiện", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report({
      summary: { revenue: 599000, grossRevenue: 599000, refundAmount: 0, pendingRefundAmount: 0, netRevenue: 599000, orderCount: 4, averageOrderValue: 149750 },
    }));
    mount();
    await waitFor(() => expect(screen.getByTestId("report-kpi-revenue")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Cách tính Doanh thu thuần" }));
    await waitFor(() => expect(txt("report-kpi-revenue-formula")).toBe("Doanh thu thuần = Tiền đã thu − Tiền đã hoàn = 599.000 đ − 0 đ = 599.000 đ"));
    fireEvent.click(screen.getByRole("button", { name: "Cách tính Trung bình mỗi đơn" }));
    await waitFor(() => expect(txt("report-kpi-avg-formula")).toContain("599.000 đ ÷ 4 đơn = 149.750 đ. Tính trên tiền trước hoàn"));
    fireEvent.click(screen.getByRole("button", { name: "Cách tính Số đơn đã thanh toán" }));
    await waitFor(() => expect(txt("report-kpi-orders-formula")).toContain("Đơn đã huỷ sau khi trả tiền không được tính"));
  });

  it("thanh toán: tổng sau hoàn giữa vòng tròn, bảng mở theo yêu cầu; giờ đông nhất; trục 'nghìn'", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report());
    mount();
    await waitFor(() => expect(screen.getByTestId("report-payments")).toBeTruthy());
    expect(txt("report-payments-total")).toBe("Sau hoàn1.090.000 đ");
    // Bảng chi tiết ẩn cho tới khi bấm "Xem chi tiết thanh toán".
    expect(screen.queryByTestId("report-payments-table")).toBeNull();
    expect(txt("report-payments")).not.toMatch(/Trước hoàn/);
    fireEvent.click(screen.getByRole("button", { name: "Xem chi tiết thanh toán" }));
    await waitFor(() => expect(screen.getByTestId("report-payments-table")).toBeTruthy());
    expect(txt("report-hours")).toContain("Giờ đông nhất: 12h (11 đơn)");
    expect(txt("report-revenue")).toContain("nghìn");
    expect(txt("report-revenue")).not.toMatch(/\d N\b/);
  });

  it("'i' của Ghi nhận / Thực nhận giải thích phần chuyển dư bằng số thật (A2)", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report({
      payments: [{ method: "BANK_TRANSFER", settledAmount: 100000, receivedAmount: 120000, paymentCount: 1 }],
    }));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Xem chi tiết thanh toán" }));
    await waitFor(() => expect(screen.getByTestId("report-payments-table")).toBeTruthy());
    fireEvent.click(screen.getAllByRole("button", { name: "Cách tính Thực nhận" })[0]);
    await waitFor(() => expect(txt("report-amount-formula")).toContain("Chênh so với ghi nhận 20.000 đ"));
  });

  it("món bán chạy: có cột '#', cùng số lượng thì doanh thu cao đứng trước", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report({
      topItems: [
        { menuItemId: "a", name: "Cà phê đen", quantity: 5, lineRevenue: 100000 },
        { menuItemId: "b", name: "Trà đào", quantity: 5, lineRevenue: 200000 },
      ],
    }));
    mount();
    await waitFor(() => expect(screen.getByTestId("report-top-items")).toBeTruthy());
    const rows = [...screen.getByTestId("report-top-items").querySelectorAll("tbody tr.ant-table-row")].map((r) => [...r.querySelectorAll("td")].slice(0, 2).map((td) => td.textContent).join(" "));
    expect(rows).toEqual(["1 Trà đào", "2 Cà phê đen"]);
    expect(txt("report-top-items")).toContain("2 món bán chạy nhất");
  });

  it("bán chạy: hiện 5 dòng, 'Xem thêm' mở đến 10", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report({
      topItems: Array.from({ length: 12 }, (_, i) => ({ menuItemId: "m" + i, name: "Món " + i, quantity: 20 - i, lineRevenue: 1000 })),
    }));
    mount();
    await waitFor(() => expect(screen.getByTestId("report-top-items")).toBeTruthy());
    const count = () => screen.getByTestId("report-top-items").querySelectorAll("tbody tr.ant-table-row").length;
    expect(count()).toBe(5);
    fireEvent.click(screen.getByRole("button", { name: "Xem thêm" }));
    expect(count()).toBe(10);
  });

  it("tiền mặt: dòng không có thu ngân ghi 'Chưa ghi nhận thu ngân'; mỗi bảng đối soát có 'Tổng cộng'", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report({
      cashDrawer: [
        { employeeId: "e1", employeeName: "Lan Trần", cashCollected: 250000, cashRefunded: 0, netCash: 250000 },
        { employeeId: null, employeeName: "Chưa xác định", cashCollected: 150000, cashRefunded: 0, netCash: 150000 },
      ],
      cashByDay: [{ day: "2026-10-14", cashCollected: 400000, cashRefunded: 0, netCash: 400000 }],
    }));
    mount();
    await waitFor(() => expect(screen.getByTestId("report-cash-drawer")).toBeTruthy());
    expect(txt("report-cash-drawer")).toContain("Chưa ghi nhận thu ngân");
    expect(txt("report-cash-drawer")).not.toContain("Chưa xác định");
    for (const id of ["report-cash-drawer", "report-cash-by-day", "report-cancellations"]) expect(txt(id), id).toContain("Tổng cộng");
    expect(txt("report-cash-drawer")).toContain("400.000 đ");
  });

  it("BR-50/BR-83: đơn huỷ nêu người huỷ, người hoàn; có bảng tiền mặt theo ngày", async () => {
    const base = report();
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report({
      cancellations: { ...base.cancellations, items: [{ ...base.cancellations.items[0], refundAmount: 75000, cancelledByName: "Lan Trần", refundedByNames: ["Minh Lê"] }] },
      cashByDay: [{ day: "2026-10-14", cashCollected: 300000, cashRefunded: 50000, netCash: 250000 }],
    }));
    mount();
    await waitFor(() => expect(screen.getByTestId("report-cash-by-day")).toBeTruthy());
    expect(txt("report-cancellations")).toContain("Lan Trần");
    expect(txt("report-cancellations")).toContain("Minh Lê");
    expect(txt("report-cash-by-day")).toContain("14/10/2026");
    expect(txt("report-cash-by-day")).toContain("250.000");
  });

  it("đơn huỷ: lý do hiện, bấm mã đơn dẫn tới /manager/orders/:id", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report());
    mount();
    await waitFor(() => expect(screen.getByTestId("report-cancellations")).toBeTruthy());
    expect(txt("report-cancellations")).toContain("Khách đổi ý trước khi trả tiền");
    expect(txt("report-cancellations")).toContain("75.000");
    const link = screen.getByTestId("report-cancel-link") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/manager/orders/ord-1");
    fireEvent.click(link);
    await waitFor(() => expect(screen.getByTestId("detail")).toBeTruthy());
    expect(screen.getByTestId("probe").textContent).toBe("/manager/orders/ord-1");
  });

  it("ngày chỉ có khoản hoàn (doanh thu âm, BE #43): hiện nhãn '−' và thanh cảnh báo, số đúng như BE", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(
      report({
        summary: { revenue: 950000, grossRevenue: 1090000, refundAmount: 140000, pendingRefundAmount: 75000, netRevenue: 950000, orderCount: 11, averageOrderValue: 99090.91 },
        revenue: [
          { bucket: "2026-10-14", revenue: 1090000, grossRevenue: 1090000, refundAmount: 0, orderCount: 11 },
          { bucket: "2026-10-15", revenue: -140000, grossRevenue: 0, refundAmount: 140000, orderCount: 0 },
        ],
      }),
    );
    mount("/manager/dashboard?from=2026-10-09&to=2026-10-15");
    await waitFor(() => expect(screen.getByTestId("report-revenue-bars")).toBeTruthy());
    const neg = document.querySelector('[data-testid="report-revenue-bars"] [data-negative="true"]');
    expect(neg).toBeTruthy();
    // Biểu đồ theo giờ: hộp số liệu ghi rõ khung giờ.
    const hours = screen.getByTestId("report-hours-bars").querySelector("[data-testid=report-chart]")!;
    fireEvent.keyDown(hours, { key: "ArrowRight" });
    expect(screen.getByTestId("report-hours-bars").querySelector("[data-testid=chart-tooltip]")!.textContent).toContain("0:00 – 0:59");
    // Phím End đi tới mốc cuối (ngày chỉ có hoàn tiền): hộp số liệu hiện ngay với dấu "−".
    const chart = screen.getByTestId("report-revenue-bars").querySelector("[data-testid=report-chart]")!;
    fireEvent.keyDown(chart, { key: "End" });
    expect(screen.getByTestId("report-revenue-bars").querySelector("[data-testid=chart-tooltip]")!.textContent).toMatch(/−/);
    expect(screen.getByTestId("report-kpi-revenue").textContent).toContain("950.000");
    expect(screen.getByTestId("report-kpi-gross").textContent).toContain("1.090.000");
    expect(screen.getByTestId("report-kpi-refund").textContent).toContain("140.000");
    expect(screen.getByTestId("report-kpi-refund-pending").textContent).toContain("75.000");
  });

  it("còn nhiều đơn huỷ hơn danh sách: có liên kết 'Xem tất cả' sang Tra cứu đơn đã lọc", async () => {
    vi.spyOn(managerReportApi, "getReport").mockResolvedValue(report({ cancellations: { ...report().cancellations, total: 25 } }));
    mount("/manager/dashboard?from=2026-10-01&to=2026-10-10");
    await waitFor(() => expect(screen.getByTestId("report-cancel-all")).toBeTruthy());
    expect((screen.getByTestId("report-cancel-all") as HTMLAnchorElement).getAttribute("href")).toBe("/manager/orders?status=CANCELLED&from=2026-10-01&to=2026-10-10");
    expect(txt("report-cancellations")).toContain("25 đơn huỷ");
  });

  it("rỗng: 'Chưa có đơn nào trong khoảng ngày này', thẻ số vẫn hiện 0", async () => {
    mount("/manager/dashboard?from=2000-01-01&to=2000-01-07");
    await waitFor(() => expect(screen.getByTestId("report-empty")).toBeTruthy());
    expect(txt("report-empty")).toBe("Chưa có đơn nào trong khoảng ngày này");
    expect(txt("report-kpi-orders")).toContain("0");
    expect(screen.queryByTestId("report-payments")).toBeNull();
  });

  it("lỗi 500: khối lỗi tiếng Việt + Thử lại tải lại được", async () => {
    const spy = vi.spyOn(managerReportApi, "getReport").mockRejectedValueOnce(new ApiError(500, "Internal server error"));
    mount();
    await waitFor(() => expect(screen.getByTestId("report-error")).toBeTruthy());
    expect(txt("report-error")).not.toMatch(/Internal server error/i);
    fireEvent.click(screen.getByTestId("report-retry"));
    await waitFor(() => expect(screen.getByTestId("report-kpi-revenue")).toBeTruthy());
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("lỗi 400 do tham số: câu tiếng Việt, không treo", async () => {
    vi.spyOn(managerReportApi, "getReport").mockRejectedValueOnce(new ApiError(400, "Report range must contain 1 to 366 days"));
    mount();
    await waitFor(() => expect(screen.getByTestId("report-error")).toBeTruthy());
    expect(txt("report-error")).toMatch(/Khoảng ngày báo cáo không hợp lệ/);
    expect(screen.getByTestId("report-filters")).toBeTruthy();
  });
});
