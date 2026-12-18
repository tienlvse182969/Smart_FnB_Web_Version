import { useCallback, useEffect, useMemo, useState } from "react"
import { Alert, App, Button, Card, DatePicker, Segmented, Select, Skeleton, Table } from "antd"
import { ArrowRight, RefreshCw } from "lucide-react"
import dayjs from "dayjs"
import utc from "dayjs/plugin/utc"
import timezone from "dayjs/plugin/timezone"
import { Link, useSearchParams } from "react-router-dom"
import FormModal from "../../components/FormModal"
import { SectionTitle } from "../../components/bits"
import { greetingFor } from "../../components/GreetingTitle"
import NoBranchState from "./NoBranchState"
import { useAppStore } from "../../store"
import type { Ledger, ManagerReportPayment, ReportCancellations, ReportGranularity, RevenueComparison } from "../../types"
import { usePlan } from "../../plan/usePlan"
import ReportChart, { seriesColor } from "../../components/ReportChart"
import { branchPricesApi, ledgerApi, reportApi } from "../../api"
import { palette } from "../../theme"
import { branchTitle } from "../../lib/branchTitle"
import { bucketLabel } from "../branch/reportFilters"
import { KpiCards, KpiSkeleton, PaymentBlock, TopTable, comboColumns, itemColumns, toppingColumns } from "../branch/dashboardParts"
import { axisMoney, bucketTitle, bySales, formatDong, rangeText } from "../branch/dashboardText"
import { refundReasonText } from "../../api/modules/order/attentionActions"
import { useReportSection } from "../../components/useReportSection"
import LedgerByBranch from "./LedgerByBranch"
import { branchesWithOwnPrice, ledgerTotal, orderByRevenue, ordersLink } from "./reportScope"
import {
  RANGE_PRESETS,
  VN_TIMEZONE,
  parseAmount,
  formatCount,
  formatDateTime,
  presetRange,
  previousRange,
  todayInVn,
  type DateRange,
  type RangePreset,
} from "../../lib/reportFormat"
import { useReportData } from "./useReportData"
import { summarizeKpi, type KpiSummary } from "./reportKpi"

dayjs.extend(utc)
dayjs.extend(timezone)

const ALL_BRANCHES = "__all__"
/** Tối đa BE nhận cho một lần xem (reports.service resolveRange). */
const MAX_RANGE_DAYS = 366

const RECONCILE_TABS = [
  { label: "Sổ giao dịch", value: "ledger" },
  { label: "Đơn huỷ & hoàn tiền", value: "cancel" },
] as const
type ReconcileTab = typeof RECONCILE_TABS[number]["value"]

const PRODUCT_TABS = {
  items: { label: "Món", noun: "món", columns: itemColumns<ProductRow>("revenue") },
  combos: { label: "Combo", noun: "combo", columns: comboColumns<ProductRow>("revenue") },
  toppings: { label: "Topping", noun: "topping", columns: toppingColumns<ProductRow>("revenue") },
}
/** Số đơn huỷ gần nhất hiện ngay trên trang. */
const RECENT_CANCELLATIONS = 5

interface ProductRow {
  name: string
  quantity: number
  revenue: string
}

/** Báo cáo doanh thu của Owner — toàn bộ số liệu lấy từ `/reports/*`. */
export default function Reports() {
  const { message } = App.useApp()
  const accessibleBranches = useAppStore((s) => s.apiBranches)
  const [preset, setPreset] = useState<RangePreset | "custom">("7d")
  const [range, setRange] = useState<DateRange>(() => presetRange("7d"))
  const [url, setUrl] = useSearchParams()
  const selected = url.get("branch") ?? ALL_BRANCHES
  const setBranchId = (id: string) =>
    setUrl((previous) => {
      const next = new URLSearchParams(previous)
      if (id === ALL_BRANCHES) next.delete("branch")
      else next.set("branch", id)
      return next
    })
  const [granularity, setGranularity] = useState<ReportGranularity>("day")

  const plan = usePlan()
  const scope = useAppStore((s) => s.scopeStatus)
  const chainId = useAppStore((s) => s.chainId)
  const branches = accessibleBranches.filter((b) => b.chainId === chainId)
  const canCompare =
    branches.length > 1 && !!plan.plan && plan.hasFeature("multiBranchCompare")
  const branchId = branches.some((b) => b.id === selected)
    ? selected
    : canCompare
      ? ALL_BRANCHES
      : branches[0]?.id
  const [product, setProduct] = useState<keyof typeof PRODUCT_TABS>("items")
  const [detailTab, setDetailTab] = useState<ReconcileTab | null>(null)
  /** "Làm mới": đổi số này thì mọi khối tải lại. */
  const [refresh, setRefresh] = useState(0)
  const userName = useAppStore((s) => s.currentUser?.name)
  const [metric, setMetric] = useState<"revenue" | "orders">("revenue")
  /** OW-08: gói có so sánh đa chi nhánh vẽ mỗi chi nhánh một đường trên cùng trục; "Tổng chuỗi" gộp lại thành một đường. */
  const [trendView, setTrendView] = useState<"branches" | "total">("branches")
  const customPrices = useCustomPriceCounts(chainId, refresh)
  const params = useMemo(
    () => ({
      ...range,
      chainId: chainId ?? undefined,
      branchIds: branchId === ALL_BRANCHES ? undefined : [branchId!],
    }),
    [range, chainId, branchId, refresh],
  )
  const enabled = scope === "ready" && !!branchId
  const { comparison, previous, trend, products, payments, cancellations } = useReportData(
    params,
    granularity,
    product,
    enabled,
  )
  // Đang lọc một chi nhánh vẫn cần doanh thu cả chuỗi để bộ chọn giữ đúng thứ tự; gói không có so sánh thì xếp theo tên.
  const loadChain = useCallback(
    () => reportApi.getRevenueComparison({ ...range, chainId: chainId ?? undefined }),
    [range, chainId, refresh],
  )
  const chain = useReportSection(loadChain, enabled && canCompare && branchId !== ALL_BRANCHES)
  const loadLedger = useCallback(
    () => ledgerApi.getChainLedger(chainId!, { from: range.from, to: range.to, page: 1, pageSize: 1 }),
    [chainId, range, refresh],
  )
  const ledger = useReportSection(loadLedger, enabled && !!chainId)
  const updatedAt = useMemo(() => (comparison.data ? new Date() : null), [comparison.data])
  if (scope === "error")
    return <Alert type="error" message="Không tải được phạm vi chi nhánh." />
  if (scope !== "ready") return <Skeleton active />
  if (!branchId)
    return (
      <div>
        <SectionTitle large title="Tổng quan chuỗi" sub="Báo cáo doanh thu của chuỗi" />
        <NoBranchState description="Tạo chi nhánh đầu tiên để bắt đầu bán hàng và xem báo cáo doanh thu." />
      </div>
    )

  const revenueById = new Map(
    ((branchId === ALL_BRANCHES ? comparison.data : chain.data)?.branches ?? []).map((r) => [r.branch.id, parseAmount(r.netRevenue ?? r.revenue)]),
  )
  const ordered = orderByRevenue(branches, revenueById)
  const scoped = branchId === ALL_BRANCHES ? ordered : ordered.filter((b) => b.id === branchId)
  const position = (id: string) => ordered.findIndex((b) => b.id === id)
  const trendSeries = [...(trend.data?.series ?? [])].sort((a, b) => position(a.branch?.id) - position(b.branch?.id))
  const colorOf = (id: string) => seriesColor(Math.max(0, trendSeries.findIndex((s) => s.branch.id === id)))
  const compareSeries =
    branchId === ALL_BRANCHES && trendView === "branches" && trendSeries.length > 1
  const points = (trend.data?.buckets ?? []).map((key, i) => {
    const totals = { revenue: 0, orders: 0, refund: 0 }
    for (const series of trendSeries) {
      const point = series.points[i]
      totals.revenue += parseAmount(point?.netRevenue ?? point?.revenue)
      totals.orders += point?.orderCount ?? 0
      totals.refund += parseAmount(point?.refundAmount)
    }
    return {
      key,
      label: bucketLabel(key, granularity),
      value: totals[metric],
      detail: `${bucketTitle(key, granularity)} · ${formatDong(totals.revenue)} · ${formatCount(totals.orders)} đơn · đã hoàn ${formatDong(totals.refund)}`,
      empty: totals.revenue === 0 && totals.orders === 0 && totals.refund === 0,
    }
  })
  const series = compareSeries
    ? trendSeries.map((s) => ({
        key: s.branch.id,
        name: branchTitle(s.branch.name),
        values: (trend.data?.buckets ?? []).map((_, i) => {
          const point = s.points[i]
          return metric === "orders" ? point?.orderCount ?? 0 : parseAmount(point?.netRevenue ?? point?.revenue)
        }),
      }))
    : undefined
  const noSales = points.length > 0 && points.every((p) => p.empty)
  const methods: ManagerReportPayment[] = (payments.data?.methods ?? []).map((row) => ({
    method: row.method,
    paymentCount: row.paymentCount,
    refundAmount: parseAmount(row.refundAmount),
    settledAmount: parseAmount(row.netAmount),
    receivedAmount: parseAmount(row.receivedAmount),
  }))
  const productRows = bySales<ProductRow>(products.data ?? [], (r) => r.quantity, (r) => parseAmount(r.revenue))
  const tab = PRODUCT_TABS[product]

  const choosePreset = (next: RangePreset) => {
    setPreset(next)
    setRange(presetRange(next))
  }

  const branchName = branchTitle(branches.find((b) => b.id === branchId)?.name ?? "").replace(/^chi nhánh\s+/i, "")

  return (
    <div className="report-dashboard">
      <SectionTitle
        large
        title={`${greetingFor(new Date().getHours())}${userName ? `, ${userName}` : ""}`}
        sub={`${branchId === ALL_BRANCHES ? "Tổng quan chuỗi" : `Tổng quan chi nhánh ${branchName}`} · ${rangeText(range)}`}
        extra={
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            {updatedAt && (
              <span data-testid="report-updated" style={{ fontSize: 12.5, color: palette.textMuted }}>
                Cập nhật lúc {dayjs(updatedAt).tz(VN_TIMEZONE).format("HH:mm")}
              </span>
            )}
            <Button icon={<RefreshCw size={15} />} onClick={() => setRefresh((n) => n + 1)} data-testid="report-refresh">
              Làm mới
            </Button>
          </div>
        }
      />

      {branches.length > 1 && !canCompare && (
        <Alert
          data-testid="report-plan-note"
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Gói ${plan.tierLabel ?? "hiện tại"} xem báo cáo từng chi nhánh`}
          description={`Chọn một chi nhánh để xem. So sánh các chi nhánh trên cùng biểu đồ có từ gói ${plan.requiredTierLabel("multiBranchCompare") ?? "Tiêu chuẩn"}.`}
        />
      )}
      {branches.length === 1 && (
        <Alert
          data-testid="report-single-note"
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Chuỗi hiện chỉ có một chi nhánh nên chưa có phần so sánh chi nhánh."
        />
      )}

      <Card style={{ borderRadius: 14, marginBottom: 16 }} styles={{ body: { padding: 16 } }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          <Segmented
            value={preset}
            onChange={(value) => {
              if (value !== "custom") choosePreset(value as RangePreset)
            }}
            options={[...RANGE_PRESETS.map((p) => ({ label: p.label, value: p.key as RangePreset | "custom" })), { label: "Tuỳ chọn", value: "custom" as const }]}
          />
          <DatePicker.RangePicker
            allowClear={false}
            format="DD/MM/YYYY"
            value={[dayjs(range.from), dayjs(range.to)]}
            disabledDate={(date) => date.format("YYYY-MM-DD") > todayInVn()}
            onChange={(values) => {
              if (!values?.[0] || !values?.[1]) return
              if (values[1].diff(values[0], "day") + 1 > MAX_RANGE_DAYS) {
                message.warning(`Chỉ xem được tối đa ${MAX_RANGE_DAYS} ngày một lần.`)
                return
              }
              setPreset("custom")
              setRange({
                from: values[0].format("YYYY-MM-DD"),
                to: values[1].format("YYYY-MM-DD"),
              })
            }}
          />
          <Select
            aria-label="Chi nhánh"
            value={branchId}
            onChange={setBranchId}
            style={{ minWidth: 220, maxWidth: "100%" }}
            showSearch
            optionFilterProp="label"
            options={[
              ...(canCompare
                ? [{ value: ALL_BRANCHES, label: `Tất cả chi nhánh (${branches.length})` }]
                : []),
              ...ordered.map((b) => ({ value: b.id, label: branchTitle(b.name) })),
            ]}
          />
          <Select
            value={granularity}
            onChange={setGranularity}
            style={{ width: 130 }}
            options={[
              { value: "day", label: "Theo ngày" },
              { value: "week", label: "Theo tuần" },
              { value: "month", label: "Theo tháng" },
            ]}
          />
        </div>
      </Card>

      <SectionState section={comparison} skeleton={<KpiSkeleton />}>
        <Kpis
          comparison={comparison.data}
          previous={previous}
          range={range}
        />
      </SectionState>

      <div className="dashboard-grid">
      <Card title="Doanh thu theo thời gian" className="dash-col-8" style={{ borderRadius: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <Segmented
            value={metric}
            options={[
              { label: "Doanh thu thuần", value: "revenue" },
              { label: "Số đơn đã thanh toán", value: "orders" },
            ]}
            onChange={setMetric}
          />
          {branchId === ALL_BRANCHES && (
            <Segmented
              data-testid="trend-view"
              value={trendView}
              options={[
                { label: "Từng chi nhánh", value: "branches" },
                { label: "Tổng chuỗi", value: "total" },
              ]}
              onChange={setTrendView}
            />
          )}
        </div>
        <SectionState section={trend}>
          {noSales ? (
            <Empty>Chưa có đơn nào trong khoảng ngày này</Empty>
          ) : (
            <ReportChart
              title="Doanh thu theo thời gian"
              mode="line"
              points={points}
              series={series}
              sortTooltip={false}
              caption={series ? "Các đường trùng nhau thì che lên nhau; rê chuột lên biểu đồ để xem số của từng chi nhánh." : undefined}
              format={metric === "orders" ? formatCount : axisMoney}
              formatFull={metric === "orders" ? (v) => `${formatCount(v)} đơn` : formatDong}
            />
          )}
          {range.from === range.to && (
            <div data-testid="single-day-note" style={{ fontSize: 12.5, color: palette.textMuted }}>
              Khoảng một ngày chỉ có một mốc nên không thấy xu hướng; chọn 7 hoặc 30 ngày để so sánh các ngày với nhau.
            </div>
          )}
        </SectionState>
      </Card>

      <Card title="Theo hình thức thanh toán" className="dash-col-4" style={{ borderRadius: 14 }}>
        <SectionState section={payments}>
          {methods.length === 0 ? <Empty>Chưa có khoản thanh toán trong kỳ.</Empty> : <PaymentBlock payments={methods} />}
        </SectionState>
      </Card>
      </div>

      {branchId === ALL_BRANCHES && (
        <Card title="Doanh thu theo chi nhánh" className="dashboard-section" style={{ borderRadius: 14 }}>
          <SectionState section={comparison}>
            <BranchRanking
              rows={ordered.flatMap((b) => comparison.data?.branches.filter((r) => r.branch.id === b.id) ?? [])}
              customPrices={customPrices}
              colorOf={colorOf}
              onPick={setBranchId}
              range={range}
            />
          </SectionState>
        </Card>
      )}

      <div className="dashboard-grid">
      <Card title="Sản phẩm bán chạy" className="dash-col-6" style={{ borderRadius: 14 }}>
        <Segmented<typeof product>
          className="dashboard-detail-tabs"
          value={product}
          options={Object.entries(PRODUCT_TABS).map(([value, t]) => ({ label: t.label, value: value as typeof product }))}
          onChange={setProduct}
        />
        <SectionState section={products}>
          {productRows.length === 0 ? (
            <Empty>Chưa có {tab.noun} nào bán trong kỳ.</Empty>
          ) : (
            <div data-testid="report-products">
              <TopTable<ProductRow> key={product} rows={productRows} columns={tab.columns} rowKey={(row) => row.name} noun={tab.noun} />
            </div>
          )}
        </SectionState>
      </Card>

      <Card title="Đối soát và đơn huỷ" className="dash-col-6" style={{ borderRadius: 14 }}>
        <SectionState
          section={{
            loading: ledger.loading || cancellations.loading,
            error: ledger.error ?? cancellations.error,
            reload: () => {
              ledger.reload()
              cancellations.reload()
            },
          }}
        >
          {ledger.data && cancellations.data && (
            <ReconcileSummary
              money={ledgerTotal(ledger.data, scoped, branchId !== ALL_BRANCHES)}
              cancelledCount={cancellations.data.total}
            />
          )}
        </SectionState>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          {RECONCILE_TABS.map(({ label, value }) => (
            <Button key={value} type={value === "ledger" ? "primary" : "default"}
              icon={<ArrowRight size={16} aria-hidden />} iconPlacement="end"
              aria-haspopup="dialog" aria-expanded={detailTab === value} onClick={() => setDetailTab(value)}>
              {label}
            </Button>
          ))}
        </div>
      </Card>
      </div>

      <FormModal open={detailTab !== null} onClose={() => setDetailTab(null)} width={1160}
        destroyOnHidden title="Chi tiết đối soát và đơn huỷ">
        <p style={{ color: palette.textMuted, margin: "0 0 12px" }}>
          {branchId === ALL_BRANCHES ? "Toàn chuỗi" : branchTitle(scoped[0]?.name ?? "")} · {rangeText(range)}
        </p>
        <Segmented<ReconcileTab> aria-label="Danh sách đối soát" className="dashboard-detail-tabs"
          value={detailTab ?? "ledger"} onChange={setDetailTab} options={[...RECONCILE_TABS]} />
        {detailTab === "ledger" && (
          <LedgerByBranch section={ledger} range={range} branches={scoped} single={branchId !== ALL_BRANCHES} />
        )}
        {detailTab === "cancel" && (
          <SectionState section={cancellations}>
            <CancellationsSection
              data={cancellations.data}
              allLink={`/brand-manager/orders?${new URLSearchParams({ status: "CANCELLED", from: range.from, to: range.to, ...(branchId === ALL_BRANCHES ? {} : { branch: branchId }) })}`}
            />
          </SectionState>
        )}
      </FormModal>
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div style={{ padding: "28px 0", textAlign: "center", color: palette.textMuted, fontSize: 13.5 }}>{children}</div>
}

/** Mục 29.4 / dòng 956: số giá riêng đang đặt ở từng chi nhánh, để đọc so sánh doanh thu đúng ngữ cảnh. Lỗi tải thì bỏ qua ghi chú. */
function useCustomPriceCounts(chainId: string | null | undefined, refresh: number) {
  const [counts, setCounts] = useState<Map<string, number>>()
  useEffect(() => {
    if (!chainId) return
    let alive = true
    branchPricesApi.getMatrix(chainId).then(
      (matrix) => {
        if (alive) setCounts(branchesWithOwnPrice(matrix.cells))
      },
      () => {
        if (alive) setCounts(undefined)
      },
    )
    return () => {
      alive = false
    }
  }, [chainId, refresh])
  return counts
}

function BranchRanking({
  rows,
  customPrices,
  colorOf,
  onPick,
  range,
}: {
  rows: RevenueComparison["branches"]
  customPrices?: Map<string, number>
  colorOf: (branchId: string) => string
  onPick: (branchId: string) => void
  range: DateRange
}) {
  const revenueOf = (row: RevenueComparison["branches"][number]) => parseAmount(row.netRevenue ?? row.revenue)
  const total = rows.reduce((sum, r) => sum + Math.max(0, revenueOf(r)), 0)
  const hasCustom = !!customPrices && [...customPrices.values()].some((n) => n > 0)
  return (
    <div data-testid="branch-ranking">
      <Table<RevenueComparison["branches"][number]>
        size="small"
        rowKey={(row) => row.branch.id}
        dataSource={rows}
        pagination={false}
        scroll={{ x: 760 }}
        onRow={(row) => ({ "data-testid": `branch-rank-${row.branch.id}` }) as React.HTMLAttributes<HTMLTableRowElement>}
        columns={[
          {
            title: "Chi nhánh",
            key: "name",
            render: (_, row) => (
              <span style={{ display: "inline-flex", alignItems: "baseline", gap: 8 }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, flexShrink: 0, background: colorOf(row.branch.id) }} />
                <Button type="link" style={{ padding: 0, height: "auto", whiteSpace: "normal", textAlign: "left", textDecoration: "underline" }} onClick={() => onPick(row.branch.id)}>
                  {branchTitle(row.branch.name)}
                </Button>
              </span>
            ),
          },
          { title: "Doanh thu thuần", key: "revenue", align: "right", width: 140, render: (_, row) => <b>{formatDong(revenueOf(row))}</b> },
          {
            title: "Tỷ trọng",
            key: "share",
            align: "right",
            width: 90,
            render: (_, row) => `${(total > 0 ? (100 * Math.max(0, revenueOf(row))) / total : 0).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`,
          },
          { title: "Số đơn đã thanh toán", key: "orders", align: "right", width: 110, render: (_, row) => formatCount(row.orderCount) },
          { title: "Trung bình mỗi đơn", key: "avg", align: "right", width: 130, render: (_, row) => formatDong(parseAmount(row.averageOrderValue)) },
          {
            title: "Giá riêng",
            key: "custom",
            width: 90,
            render: (_, row) => {
              const custom = customPrices?.get(row.branch.id) ?? 0
              return custom > 0 ? <span data-testid="branch-custom-prices" style={{ whiteSpace: "nowrap" }}>{formatCount(custom)} món</span> : "—"
            },
          },
          {
            title: "",
            key: "orders-link",
            width: 90,
            render: (_, row) => (
              <Link to={ordersLink(row.branch.id, range)} style={{ whiteSpace: "nowrap", textDecoration: "underline" }} data-testid={`branch-orders-${row.branch.id}`}>Xem đơn</Link>
            ),
          },
        ]}
      />
      {hasCustom && (
        <div style={{ fontSize: 12.5, color: palette.textMuted, marginTop: 8 }}>
          "Giá riêng" là số món chi nhánh bán khác giá chung của chuỗi. Doanh thu tính theo giá bán thực tế, nên chênh lệch giữa các chi nhánh có thể một phần do giá khác nhau.
        </div>
      )}
    </div>
  )
}

const personName = (p: { firstName?: string; lastName?: string; employeeCode?: string } | null) =>
  p ? [p.firstName, p.lastName].filter(Boolean).join(" ").trim() || p.employeeCode || "Chưa ghi nhận" : "Chưa ghi nhận"

/** BR-50: hoàn tiền trừ vào ngày huỷ; mục này cho biết đơn nào bị huỷ, ai huỷ và ai hoàn. */
function CancellationsSection({ data, allLink }: { data?: ReportCancellations; allLink: string }) {
  if (!data) return null
  const recent = data.items.slice(0, RECENT_CANCELLATIONS)
  if (data.total === 0 && data.paidCancellationCount === 0) return <p>Không có đơn huỷ trong kỳ.</p>
  return (
    <div data-testid="report-cancellations">
      <p style={{ marginTop: 0 }}>
        {formatCount(data.total)} đơn huỷ · {formatCount(data.paidCancellationCount)} đơn huỷ sau khi trả · Tiền đã hoàn {formatDong(parseAmount(data.refundAmount))}
        {parseAmount(data.pendingRefundAmount) > 0 && <> · còn chờ hoàn {formatDong(parseAmount(data.pendingRefundAmount))}</>}
        {data.total > recent.length && <> · hiện {recent.length} đơn gần nhất</>}
      </p>
      <Table
        size="small"
        rowKey="id"
        pagination={false}
        scroll={{ x: 860 }}
        dataSource={recent}
        summary={() => recent.length > 0 ? (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={2}><b>Tổng cộng ({recent.length} đơn đang hiện)</b></Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right"><b style={{ whiteSpace: "nowrap" }}>{formatDong(recent.reduce((sum, o) => sum + parseAmount(o.totalAmount), 0))}</b></Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right"><b style={{ whiteSpace: "nowrap" }}>{formatDong(recent.reduce((sum, o) => sum + parseAmount(o.refundAmount), 0))}</b></Table.Summary.Cell>
            <Table.Summary.Cell index={4} colSpan={3} />
          </Table.Summary.Row>
        ) : null}
        columns={[
          {
            title: "Đơn",
            key: "order",
            render: (_, row) => (
              <>
                <div style={{ fontFamily: "monospace", fontSize: 12, whiteSpace: "nowrap" }}>{row.orderCode}</div>
                <div style={{ fontSize: 12.5, color: palette.textMuted }}>{branchTitle(row.branch.name)}</div>
              </>
            ),
          },
          { title: "Thời điểm huỷ", dataIndex: "cancelledAt", render: (v: string | null) => v ? formatDateTime(v) : "Chưa ghi nhận" },
          { title: "Tổng tiền", dataIndex: "totalAmount", align: "right", render: (v: string) => <span style={{ whiteSpace: "nowrap" }}>{formatDong(parseAmount(v))}</span> },
          { title: "Đã hoàn / phải hoàn", dataIndex: "refundAmount", align: "right", render: (v: string) => (parseAmount(v) > 0 ? formatDong(parseAmount(v)) : "Không phát sinh") },
          { title: "Người huỷ", render: (_, row) => personName(row.cancelledBy) },
          { title: "Người hoàn", render: (_, row) => [...new Set(row.refunds.map((r) => personName(r.completedBy)).filter((n) => n !== "Chưa ghi nhận"))].join(", ") || "Chưa ghi nhận" },
          { title: "Lý do", dataIndex: "reason", render: (v: string | null) => v ? refundReasonText(v) : "Chưa có thông tin" },
        ]}
      />
      {data.total > recent.length && (
        <div style={{ marginTop: 10, fontSize: 13 }}>
          <Link to={allLink} data-testid="report-cancel-all" style={{ textDecoration: "underline" }}>Xem tất cả</Link>
        </div>
      )}
    </div>
  )
}

/** Bốn số đối soát của phạm vi đang lọc; tên giống cột trong bảng chi tiết. */
function ReconcileSummary({ money, cancelledCount }: { money: Ledger["summary"]; cancelledCount: number }) {
  const tiles = [
    { key: "cash", label: "Tiền mặt thu", value: formatDong(money.cashCollected) },
    { key: "qr", label: "Tiền QR thu", value: formatDong(money.qrCollected) },
    { key: "refund", label: "Tiền mặt hoàn", value: formatDong(money.cashRefunded) },
    { key: "cancelled", label: "Số đơn huỷ", value: formatCount(cancelledCount) },
  ]
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
      {tiles.map((t) => (
        <div key={t.key} data-testid={`reconcile-${t.key}`} style={{ border: `1px solid ${palette.line}`, borderRadius: 12, padding: 12 }}>
          <div style={{ fontSize: 12.5, color: palette.textMuted }}>{t.label}</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4, overflowWrap: "anywhere" }}>{t.value}</div>
        </div>
      ))}
    </div>
  )
}

function SectionState({
  section,
  children,
  skeleton = <Skeleton active />,
}: {
  section: {
    loading: boolean
    error?: string
    reload: () => void
  }
  children: React.ReactNode
  skeleton?: React.ReactNode
}) {
  if (section.error)
    return (
      <Alert
        type="error"
        showIcon
        message={section.error}
        action={<Button onClick={section.reload}>Thử lại</Button>}
      />
    )
  return <>{section.loading ? skeleton : children}</>
}

/** 4 thẻ số của Store Manager, đổ số tổng của phạm vi đang lọc. */
function Kpis({ comparison, previous, range }: {
  comparison?: RevenueComparison
  previous: { data?: RevenueComparison; error?: string; loading: boolean }
  range: DateRange
}) {
  const values = (k: KpiSummary) => ({ ...k, revenue: k.netRevenue })
  const current = summarizeKpi(comparison)
  const rows = comparison?.branches ?? []
  // Mẫu số của "trung bình": BE trả theo từng chi nhánh; không có thì chỉ viết phép chia khi số trước hoàn khớp đúng.
  const orderValue = rows.length > 0 && rows.every((r) => r.completedOrderValue !== undefined)
    ? rows.reduce((sum, r) => sum + parseAmount(r.completedOrderValue), 0)
    : current.orderCount > 0 && current.averageOrderValue !== null && Math.abs(current.grossRevenue / current.orderCount - current.averageOrderValue) < 0.5
      ? current.grossRevenue
      : null
  return (
    <KpiCards
      values={values(current)}
      previous={previous.data ? values(summarizeKpi(previous.data)) : undefined}
      previousRange={previousRange(range)}
      previousNote={previous.loading ? "Đang tải số kỳ trước…" : previous.error ? "Không tải được số kỳ trước" : undefined}
      orderValue={orderValue}
    />
  )
}
