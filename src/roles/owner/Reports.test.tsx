import { render, screen, waitFor, within, fireEvent } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"
import { useAppStore } from "../../store"
import { branchPricesApi, ledgerApi, reportApi } from "../../api"
import Reports from "./Reports"
import { subscriptionPoints } from "../admin/SubscriptionChart"
import type { PlatformRevenueReport } from "../../types"

vi.mock("../../api", () => ({
  reportApi: {
    getRevenueComparison: vi.fn(),
    getRevenueTimeseries: vi.fn(),
    getTopItems: vi.fn(),
    getPaymentMethods: vi.fn(),
    getCancellations: vi.fn(),
  },
  // LedgerByBranch và ghi chú giá riêng gọi API khác; trong test khối sổ theo chi nhánh để ở trạng thái đang tải, không chen vào "Thử lại" của khối kiểm thử.
  ledgerApi: { getChainLedger: vi.fn() },
  branchPricesApi: { getMatrix: vi.fn().mockResolvedValue({ cells: [] }) },
  describeApiError: (error: unknown) => (error instanceof Error ? error.message : "Lỗi"),
}))
vi.stubGlobal("matchMedia", () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
}))
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)
const original = useAppStore.getState()
afterEach(() => {
  useAppStore.setState(original)
  vi.resetAllMocks()
})
const noCancellations = { total: 0, paidCancellationCount: 0, refundAmount: "0", pendingRefundAmount: "0", limit: 10, items: [] }

it("loads one branch on Basic, renders a refund-only day and retries only the failed section", async () => {
  useAppStore.setState({
    scopeStatus: "ready",
    chainId: "c",
    apiBranches: ["a", "b"].map((id) => ({
      id,
      chainId: "c",
      name: id,
      code: id,
    })) as never,
    plan: { features: { multiBranchCompare: { enabled: false } } } as never,
  })
  vi.mocked(reportApi.getRevenueComparison).mockResolvedValue({
    branches: [],
    totals: {},
  } as never)
  vi.mocked(reportApi.getRevenueTimeseries).mockResolvedValue({
    buckets: ["2026-11-02"],
    series: [
      {
        points: [
          { netRevenue: "-100000", refundAmount: "100000", orderCount: 0 },
        ],
      },
    ],
  } as never)
  vi.mocked(reportApi.getPaymentMethods).mockResolvedValue({ methods: [] } as never)
  vi.mocked(reportApi.getCancellations).mockResolvedValue(noCancellations)
  vi.mocked(ledgerApi.getChainLedger).mockImplementation(() => new Promise(() => undefined))
  vi.mocked(reportApi.getTopItems)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ items: [] } as never)
  render(
    <MemoryRouter initialEntries={["/brand-manager/reports?branch=__all__"]}>
      <Reports />
    </MemoryRouter>,
  )
  await waitFor(() =>
    expect(document.querySelector('[data-value="-100000"]')).toBeTruthy(),
  )
  expect(reportApi.getRevenueComparison).toHaveBeenCalledWith(
    expect.objectContaining({ branchIds: ["a"] }),
  )
  expect(screen.queryByText("Doanh thu theo chi nhánh")).toBeNull()
  fireEvent.click(await screen.findByText("Thử lại"))
  expect((await screen.findByText(/nào bán trong kỳ/)).textContent).toBe("Chưa có món nào bán trong kỳ.")
  expect(reportApi.getRevenueTimeseries).toHaveBeenCalledTimes(1)
})

it("compares branches on one chart, labels months, shows chain AOV, price overrides and cancellations (OW-08, BR-50)", async () => {
  useAppStore.setState({
    scopeStatus: "ready",
    chainId: "c",
    apiBranches: ["a", "b"].map((id) => ({ id, chainId: "c", name: "CN " + id, code: id })) as never,
    plan: { features: { multiBranchCompare: { enabled: true } } } as never,
  })
  vi.mocked(reportApi.getRevenueComparison).mockResolvedValue({
    totals: { revenue: "500000", grossRevenue: "500000", refundAmount: "0", pendingRefundAmount: "0", netRevenue: "500000", paidCancellationCount: 0, orderCount: 4, averageOrderValue: "125000.00" },
    branches: [
      { branch: { id: "a", name: "CN a" }, revenue: "300000", orderCount: 2, averageOrderValue: "150000.00" },
      { branch: { id: "b", name: "CN b" }, revenue: "200000", orderCount: 2, averageOrderValue: "100000.00" },
    ],
  } as never)
  vi.mocked(reportApi.getRevenueTimeseries).mockResolvedValue({
    buckets: ["2026-10-01", "2026-11-01"],
    series: [
      { branch: { id: "a", name: "CN a" }, points: [{ netRevenue: "100000", orderCount: 1 }, { netRevenue: "200000", orderCount: 1 }] },
      { branch: { id: "b", name: "CN b" }, points: [{ netRevenue: "50000", orderCount: 1 }, { netRevenue: "150000", orderCount: 1 }] },
    ],
  } as never)
  vi.mocked(reportApi.getPaymentMethods).mockResolvedValue({ methods: [] } as never)
  vi.mocked(reportApi.getTopItems).mockResolvedValue({ items: [] } as never)
  const money = { cashCollected: 500000, qrCollected: 0, cashRefunded: 0, netCash: 500000, netTotal: 500000 }
  vi.mocked(ledgerApi.getChainLedger).mockResolvedValue({ summary: money, branches: [{ branchId: "a", code: "a", name: "CN a", summary: money }] } as never)
  vi.mocked(branchPricesApi.getMatrix).mockResolvedValue({ cells: [{ branchId: "b", priceOverride: 30000 }, { branchId: "b", priceOverride: null }, { branchId: "a", priceOverride: null }] } as never)
  vi.mocked(reportApi.getCancellations).mockResolvedValue({
    total: 1, paidCancellationCount: 1, refundAmount: "45000", pendingRefundAmount: "0", limit: 10,
    items: [{ id: "o1", orderCode: "CTR-9", callNumber: 9, totalAmount: "45000", cancelledAt: "2026-11-02T03:00:00Z", reason: "Hết món", branch: { id: "a", name: "CN a" }, cancelledBy: { firstName: "Lan" }, refundAmount: "45000", refunds: [{ id: "r1", amount: "45000", status: "COMPLETED", completedBy: { firstName: "Minh", lastName: "Lê" } }] }],
  })
  render(
    <MemoryRouter initialEntries={["/brand-manager/reports"]}>
      <Reports />
    </MemoryRouter>,
  )
  await waitFor(() => expect(document.querySelectorAll("[data-series]").length).toBe(2))
  expect(screen.getByTestId("chart-legend").textContent).toContain("CN a")
  expect(screen.getByTestId("chart-legend").textContent).toContain("CN b")
  // Chain-wide AOV comes from BE totals instead of being hidden.
  expect(screen.getByTestId("report-kpi-avg").textContent).toContain("125.000 đ")
  // Cùng tên chỉ số với dashboard Store Manager, không còn tên cũ.
  expect(document.body.textContent).toContain("Số đơn đã thanh toán")
  expect(document.body.textContent).toContain("Trước hoàn tiền: 500.000 đ")
  for (const old of ["Thuần tổng", "Đã trừ hoàn tiền", "Chi tiền mặt (hoàn)", "Gộp ", "TB đơn", "GĐ-", "₫"]) expect(document.body.textContent).not.toContain(old)
  expect(screen.getByTestId("report-updated").textContent).toMatch(/Cập nhật lúc \d{2}:\d{2}/)
  expect(screen.getByTestId("branch-orders-a").getAttribute("href")).toMatch(/^\/brand-manager\/orders\?branch=a&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/)
  expect(await screen.findByTestId("branch-custom-prices")).toBeTruthy()
  expect(screen.getByTestId("branch-rank-b").textContent).toContain("1 món")
  expect(screen.getByTestId("branch-rank-a").textContent).toContain("60%")
  // Đối soát tóm tắt của cả chuỗi; bảng chi tiết chỉ mở khi bấm một nút mở danh sách.
  expect((await screen.findByTestId("reconcile-cash")).textContent).toContain("500.000 đ")
  expect(screen.getByTestId("reconcile-cancelled").textContent).toContain("1")
  expect(screen.queryByTestId("report-cancellations")).toBeNull()
  expect(screen.queryByTestId("ledger-by-branch")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Sổ giao dịch" }))
  const details = await screen.findByRole("dialog")
  expect(within(details).getByText("Chi tiết đối soát và đơn huỷ")).toBeTruthy()
  expect(screen.queryByTestId("report-cancellations")).toBeNull()
  // Chi nhánh không có giao dịch vẫn là một dòng 0 đ; dòng "Tổng cộng" là tổng BE trả.
  expect(screen.getByTestId("ledger-by-branch").textContent).toContain("CN b")
  expect(screen.getByTestId("ledger-by-branch-total").textContent).toContain("500.000 đ")
  fireEvent.click(within(details).getByRole("radio", { name: "Đơn huỷ & hoàn tiền" }))
  const cancelled = await screen.findByTestId("report-cancellations")
  expect(cancelled.textContent).toContain("Minh Lê")
  expect(cancelled.textContent).toContain("Lan")
  expect(screen.queryByTestId("ledger-by-branch")).toBeNull()
  fireEvent.click(within(details).getByRole("button", { name: "Close" }))
  expect(screen.getByRole("button", { name: "Đơn huỷ & hoàn tiền" }).getAttribute("aria-expanded")).toBe("false")
  fireEvent.click(screen.getByRole("button", { name: "Đơn huỷ & hoàn tiền" }))
  expect(await screen.findByTestId("report-cancellations")).toBeTruthy()
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }))
  // Previous period gets the same branches and the 7 days before (default preset).
  const calls = vi.mocked(reportApi.getRevenueComparison).mock.calls.map((c) => c[0]!)
  expect(calls.length).toBe(2)
  expect(calls[1].from! < calls[0].from!).toBe(true)
  // Same numbers both periods → "không đổi", kèm khoảng ngày kỳ trước.
  expect(screen.getByTestId("report-kpi-revenue-compare").textContent).toMatch(/^Không đổi so với \d{2}\/\d{2}–\d{2}\/\d{2}\/\d{4}$/)
  // Kỳ trước bằng 0 thì không tính phần trăm.
  expect(screen.getByTestId("report-kpi-refund-compare").textContent).toBe("Kỳ trước chưa có dữ liệu")
  // "Làm mới" gọi lại BE.
  fireEvent.click(screen.getByTestId("report-refresh"))
  await waitFor(() => expect(reportApi.getRevenueComparison).toHaveBeenCalledTimes(4))
  await waitFor(() => expect(document.querySelectorAll("[data-series]").length).toBe(2))
  // "Tổng chuỗi" collapses the comparison back into one line.
  fireEvent.click(screen.getByText("Tổng chuỗi"))
  await waitFor(() => expect(document.querySelectorAll("[data-series]").length).toBe(0))
})

it("labels week and month buckets instead of DD/MM", async () => {
  const { bucketLabel } = await import("../branch/reportFilters")
  expect(bucketLabel("2026-11-01", "month")).toBe("11/2026")
  expect(bucketLabel("2026-11-02", "week")).toBe("Tuần 02/11")
})

it("fills missing subscription days in Vietnam time and preserves the collected total", () => {
  const points = subscriptionPoints({
    range: {
      from: "2026-10-31T17:00:00Z",
      to: "2026-11-02T17:00:00Z",
      groupBy: "day",
    },
    series: [{ period: "2026-11-02", revenue: 300000, invoiceCount: 1 }],
  } as PlatformRevenueReport)
  expect(points.map((p) => [p.key, p.value])).toEqual([
    ["2026-11-01", 0],
    ["2026-11-02", 300000],
    ["2026-11-03", 0],
  ])
  // Hộp số liệu dùng ngày kiểu Việt Nam, không hiện "2026-11-02".
  expect(points[1].label).toBe("02/11")
  expect(points[1].detail.startsWith("02/11/2026 · ")).toBe(true)
  const months = subscriptionPoints({
    range: { from: "2026-09-30T17:00:00Z", to: "2026-10-31T16:59:59Z", groupBy: "month" },
    series: [{ period: "2026-10", revenue: 798000, invoiceCount: 2 }],
  } as PlatformRevenueReport)
  expect(months.map((p) => p.label)).toEqual(["10/2026"])
  expect(months[0].detail.startsWith("Tháng 10/2026 · ")).toBe(true)
})
