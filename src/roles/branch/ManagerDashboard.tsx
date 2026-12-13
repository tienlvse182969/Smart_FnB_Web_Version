import ReportChart from "../../components/ReportChart";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Card, DatePicker, Segmented, Select, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { Banknote, ReceiptText, RefreshCw, Wallet } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { describeApiError, managerReportApi } from "../../api";
import { paymentMethodInfo } from "../../api/modules/order/codes";
import { SectionTitle } from "../../components/bits";
import DashboardPaymentMix from "../../components/DashboardPaymentMix";
import { greetingFor } from "../../components/GreetingTitle";
import { branchTitle } from "../../lib/branchTitle";
import { RANGE_PRESETS, VN_TIMEZONE, formatCount, formatDateTime, type RangePreset } from "../../lib/reportFormat";
import { useAppStore } from "../../store";
import { palette } from "../../theme";
import type { ManagerReport, ManagerReportCancelledOrder, ManagerReportCashDay, ManagerReportCashDrawer, ManagerReportCombo, ManagerReportItem, ManagerReportPayment, ManagerReportTopping } from "../../types";
import { DashboardSkeleton, KpiCard } from "./dashboardParts";
import { axisMoney, bucketTitle, busiestHourText, compareWithPrevious, formatDong, rangeText } from "./dashboardText";
import {
  GRANULARITY_OPTIONS,
  bucketLabel,
  parseReportFilters,
  presetOf,
  reportFiltersToSearch,
  toReportQuery,
  withPreset,
  type ReportFilters,
  type ReportPreset,
} from "./reportFilters";

dayjs.extend(utc);
dayjs.extend(timezone);

const DAY = "YYYY-MM-DD";
const EMPTY_TEXT = "Chưa có đơn nào trong khoảng ngày này";

function ReportCard({ title, sub, testId, children, empty }: { title: string; sub?: string; testId: string; children: React.ReactNode; empty?: string }) {
  return (
    <Card className="dashboard-report-card" data-testid={testId} style={{ borderRadius: 14, height: "100%" }} styles={{ body: { padding: 20 } }}>
      <SectionTitle title={title} sub={sub} />
      {empty ? <div style={{ padding: "28px 0", textAlign: "center", color: palette.textMuted, fontSize: 13.5 }}>{empty}</div> : children}
    </Card>
  );
}

const money = (v: number) => formatDong(v);
const boldMoney = (v: number) => <b>{formatDong(v)}</b>;
const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);
/** Bảng món: cùng số lượng thì doanh thu cao đứng trước. */
const bySales = <T,>(rows: T[], quantity: (row: T) => number, revenue: (row: T) => number) =>
  [...rows].sort((a, b) => quantity(b) - quantity(a) || revenue(b) - revenue(a));

const paymentColumns: ColumnsType<ManagerReportPayment> = [
  { title: "Hình thức", dataIndex: "method", render: (v: string) => paymentMethodInfo(v).label },
  // BE `fb7cae9` (#72): "Ghi nhận"/"Thực nhận" là số SAU hoàn; số khoản không gồm đơn đã huỷ sau khi trả. Web hiện đúng số BE trả (QĐ 77, 125).
  { title: "Số khoản", dataIndex: "paymentCount", align: "right", render: (v: number) => formatCount(v) },
  { title: "Đã hoàn", dataIndex: "refundAmount", align: "right", render: (v: number | undefined) => (v === undefined ? "Chưa có dữ liệu" : formatDong(v)) },
  { title: "Ghi nhận (sau hoàn)", dataIndex: "settledAmount", align: "right", render: money },
  { title: "Thực nhận (sau hoàn)", dataIndex: "receivedAmount", align: "right", render: money },
];

const rankColumn = { title: "#", key: "rank", width: 44, render: (_: unknown, __: unknown, index: number) => index + 1 };

const itemColumns: ColumnsType<ManagerReportItem> = [
  rankColumn,
  { title: "Món", dataIndex: "name" },
  { title: "Số lượng", dataIndex: "quantity", align: "right", width: 100, render: (v: number) => formatCount(v) },
  { title: "Doanh thu", dataIndex: "lineRevenue", align: "right", width: 130, render: money },
];

const toppingColumns: ColumnsType<ManagerReportTopping> = [
  rankColumn,
  { title: "Topping", dataIndex: "name" },
  { title: "Số lượng", dataIndex: "quantity", align: "right", width: 100, render: (v: number) => formatCount(v) },
  { title: "Doanh thu thêm", dataIndex: "additionalRevenue", align: "right", width: 140, render: money },
];

const comboColumns: ColumnsType<ManagerReportCombo> = [
  rankColumn,
  { title: "Combo", dataIndex: "name" },
  { title: "Số lượng", dataIndex: "quantity", align: "right", render: (v: number) => formatCount(v) },
  { title: "Doanh thu", dataIndex: "revenue", align: "right", render: money },
];

const cashDrawerColumns: ColumnsType<ManagerReportCashDrawer> = [
  {
    title: "Thu ngân",
    dataIndex: "employeeName",
    render: (v: string, row) => (row.employeeId === null ? <i style={{ color: palette.textMuted }}>Chưa ghi nhận thu ngân</i> : v),
  },
  { title: "Tiền mặt thu", dataIndex: "cashCollected", align: "right", render: money },
  { title: "Tiền mặt hoàn", dataIndex: "cashRefunded", align: "right", render: money },
  { title: "Còn lại", dataIndex: "netCash", align: "right", render: boldMoney },
];

const cashDayColumns: ColumnsType<ManagerReportCashDay> = [
  { title: "Ngày", dataIndex: "day", render: (v: string) => dayjs(v, DAY).format("DD/MM/YYYY") },
  { title: "Tiền mặt thu", dataIndex: "cashCollected", align: "right", render: money },
  { title: "Tiền mặt hoàn", dataIndex: "cashRefunded", align: "right", render: money },
  { title: "Còn lại", dataIndex: "netCash", align: "right", render: boldMoney },
];

/** Dòng "Tổng cộng" của hai bảng tiền mặt. */
function cashSummary(rows: { cashCollected: number; cashRefunded: number; netCash: number }[]) {
  return () => (
    <Table.Summary.Row>
      <Table.Summary.Cell index={0}><b>Tổng cộng</b></Table.Summary.Cell>
      <Table.Summary.Cell index={1} align="right">{boldMoney(sum(rows, (r) => r.cashCollected))}</Table.Summary.Cell>
      <Table.Summary.Cell index={2} align="right">{boldMoney(sum(rows, (r) => r.cashRefunded))}</Table.Summary.Cell>
      <Table.Summary.Cell index={3} align="right">{boldMoney(sum(rows, (r) => r.netCash))}</Table.Summary.Cell>
    </Table.Summary.Row>
  );
}

const cancelColumns = (basePath: string): ColumnsType<ManagerReportCancelledOrder> => [
  { title: "STT đơn", dataIndex: "callNumber", width: 90, render: (v: number | null) => v ?? "Chưa có thông tin" },
  {
    title: "Mã đơn",
    dataIndex: "orderCode",
    render: (v: string, row) => (
      <Link to={`${basePath}/orders/${row.id}`} data-testid="report-cancel-link" style={{ fontFamily: "monospace", fontSize: 12.5 }}>
        {v}
      </Link>
    ),
  },
  { title: "Thời điểm huỷ", dataIndex: "cancelledAt", width: 150, render: (v: string | null) => v ? formatDateTime(v) : "Chưa ghi nhận" },
  { title: "Tổng tiền", dataIndex: "totalAmount", align: "right", width: 120, render: money },
  { title: "Đã hoàn / phải hoàn", dataIndex: "refundAmount", align: "right", width: 150, render: (v: number) => (v > 0 ? formatDong(v) : "Không phát sinh") },
  { title: "Người huỷ", dataIndex: "cancelledByName", width: 140, render: (v?: string | null) => v ?? "Chưa có thông tin" },
  {
    title: "Người hoàn",
    key: "refunder",
    width: 160,
    render: (_: unknown, row) => {
      // Hiện người đã hoàn; khoản chưa hoàn xong thì hiện người yêu cầu. BE không trả thì hiện "Chưa ghi nhận".
      const fromRefunds = [...new Set((row.refunds ?? []).map((r) => r.completedByName ?? r.requestedByName).filter((n): n is string => !!n))];
      const names = fromRefunds.length ? fromRefunds : (row.refundedByNames ?? []);
      return names.length ? <span data-testid="report-cancel-refunder">{names.join(", ")}</span> : "Chưa ghi nhận";
    },
  },
  { title: "Lý do", dataIndex: "reason", render: (v: string | null) => v ?? "Chưa có thông tin" },
];

function isEmptyReport(r: ManagerReport): boolean {
  return r.summary.orderCount === 0 && r.cancellations.total === 0 && r.revenue.every((b) => b.revenue === 0 && b.orderCount === 0) && r.ordersByHour.every((h) => h.orderCount === 0);
}

/** Bốn thẻ số, mỗi thẻ kèm so sánh kỳ trước và công thức ghi bằng chính số đang hiện. */
function KpiCards({ report }: { report: ManagerReport }) {
  const { summary, previousSummary: prev, cancellations } = report;
  const range = prev ? { from: prev.from, to: prev.to } : undefined;
  const orders = formatCount(summary.orderCount);
  // BE tính "trung bình" trên đơn chưa huỷ; chỉ viết phép chia từ số tiền trước hoàn khi phép chia đó đúng bằng số đang hiện.
  const divisionMatches = summary.orderCount > 0 && Math.abs(summary.grossRevenue / summary.orderCount - summary.averageOrderValue) < 0.5;
  return (
    <div className="dashboard-kpi-grid">
      <KpiCard
        testId="report-kpi-revenue"
        label="Doanh thu thuần"
        emphasis
        icon={<Banknote size={18} />}
        value={formatDong(summary.revenue)}
        sub={<span data-testid="report-kpi-gross">Trước hoàn tiền: {formatDong(summary.grossRevenue)}</span>}
        comparison={compareWithPrevious(summary.revenue, prev?.revenue, range)}
        explanation={`Doanh thu thuần = Tiền đã thu − Tiền đã hoàn = ${formatDong(summary.grossRevenue)} − ${formatDong(summary.refundAmount)} = ${formatDong(summary.revenue)}`}
      />
      <KpiCard
        testId="report-kpi-orders"
        label="Số đơn đã thanh toán"
        icon={<ReceiptText size={18} />}
        value={orders}
        sub="Không gồm đơn đã huỷ"
        comparison={compareWithPrevious(summary.orderCount, prev?.orderCount, range)}
        explanation={`Đếm đơn đã thanh toán trong khoảng ngày, không gồm đơn đã huỷ sau khi trả tiền: ${orders} đơn.`}
      />
      <KpiCard
        testId="report-kpi-avg"
        label="Trung bình mỗi đơn"
        icon={<Wallet size={18} />}
        value={formatDong(summary.averageOrderValue)}
        sub="Tính trên đơn đã thanh toán"
        comparison={compareWithPrevious(summary.averageOrderValue, prev?.averageOrderValue, range)}
        explanation={
          divisionMatches
            ? `Trung bình mỗi đơn = Tiền đã thu ÷ Số đơn = ${formatDong(summary.grossRevenue)} ÷ ${orders} = ${formatDong(summary.averageOrderValue)}`
            : `Trung bình mỗi đơn = Tiền của các đơn đã thanh toán, không gồm đơn đã huỷ ÷ ${orders} đơn = ${formatDong(summary.averageOrderValue)}`
        }
      />
      <KpiCard
        testId="report-kpi-refund"
        label="Tiền đã hoàn"
        icon={<Wallet size={18} />}
        value={formatDong(summary.refundAmount)}
        sub={
          <>
            {formatCount(cancellations.paidCancellationCount)} đơn huỷ sau khi trả ·{" "}
            <span data-testid="report-kpi-refund-pending">còn chờ hoàn {formatDong(summary.pendingRefundAmount)}</span>
          </>
        }
        comparison={compareWithPrevious(summary.refundAmount, prev?.refundAmount, range)}
        explanation={`Tổng các khoản hoàn có ngày huỷ trong khoảng ngày = ${formatDong(summary.refundAmount)}, trong đó ${formatDong(summary.pendingRefundAmount)} còn chờ hoàn.`}
      />
    </div>
  );
}

/**
 * BM-03: tổng quan chi nhánh của Store Manager. Real `GET /manager/reports` (module `managerReport`). Hiện ĐÚNG số BE trả, không tính lại
 * hay lọc lại (quyết định 78); giờ và ngày BE đã cắt theo giờ Việt Nam. Khoảng thời gian nằm trên URL (F5 giữ nguyên). Không tự làm
 * tươi qua socket (quyết định 79): có nút Làm mới. Hoàn tiền (BR-49/50, BE `514c426` #43): doanh thu là số SAU hoàn của BE, kèm số
 * trước hoàn, đã hoàn và chờ hoàn; web không tự trừ.
 */
export default function ManagerDashboard() {
  const location = useLocation();
  const basePath = location.pathname.startsWith("/manager/") ? "/manager" : "/store-manager";
  const chainId = useAppStore((s) => s.chainId);
  const branchId = useAppStore((s) => s.currentBranchId);
  const userName = useAppStore((s) => s.currentUser?.name);
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseReportFilters(params), [params]);
  const preset: ReportPreset = useMemo(() => presetOf(filters), [filters]);
  const query = useMemo(() => toReportQuery(filters), [filters]);
  const queryKey = JSON.stringify(query);

  const [data, setData] = useState<{ key: string; report: ManagerReport; at: Date } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const [productTab, setProductTab] = useState("items");
  const [detailTab, setDetailTab] = useState("cashier");
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!chainId || !branchId) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const report = await managerReportApi.getReport({ chainId, branchId }, query);
      if (mine !== seq.current) return;
      setData({ key: queryKey, report, at: new Date() });
    } catch (err) {
      if (mine !== seq.current) return;
      setData(null);
      setError(describeApiError(err));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [chainId, branchId, query, queryKey]);

  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load, nonce]);

  const apply = (next: ReportFilters) => setParams(reportFiltersToSearch(next), { replace: false });

  if (!branchId) return <Alert type="warning" showIcon message="Tài khoản chưa được gán chi nhánh nào" />;

  // Đổi khoảng ngày thì hiện khung chờ, không để khối nào còn số của khoảng cũ.
  const report = data && data.key === queryKey ? data.report : null;
  const ordersFilterSearch = new URLSearchParams({ status: "CANCELLED", from: filters.from, to: filters.to }).toString();
  const branchName = report?.branchName ? branchTitle(report.branchName).replace(/^chi nhánh\s+/i, "") : "";
  // Giữa vòng tròn: tổng tiền sau hoàn, khớp cột "Ghi nhận (sau hoàn)" của bảng bên dưới.
  const paymentTotal = report ? sum(report.payments, (p) => p.settledAmount) : 0;

  return (
    <div data-testid="manager-report" className="report-dashboard">
      <SectionTitle
        large
        title={branchName ? `Tổng quan chi nhánh ${branchName}` : "Tổng quan chi nhánh"}
        extra={
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            {report && data && (
              <span data-testid="report-updated" style={{ fontSize: 12.5, color: palette.textMuted }}>
                Cập nhật lúc {dayjs(data.at).tz(VN_TIMEZONE).format("HH:mm")}
              </span>
            )}
            <Button icon={<RefreshCw size={15} />} onClick={() => setNonce((n) => n + 1)} loading={loading && !!report} data-testid="report-refresh">
              Làm mới
            </Button>
          </div>
        }
      />
      <div data-testid="greeting-title" style={{ fontSize: 13, color: palette.textMuted, margin: "-8px 0 14px" }}>
        {greetingFor(new Date().getHours())}
        {userName ? `, ${userName}` : ""} · {rangeText({ from: filters.from, to: filters.to })}
      </div>

      <Card style={{ borderRadius: 14, marginBottom: 16 }} styles={{ body: { padding: 16 } }} data-testid="report-filters">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          <Segmented
            data-testid="report-preset"
            value={preset}
            onChange={(value) => {
              if (value !== "custom") apply(withPreset(filters, value as RangePreset));
            }}
            options={[...RANGE_PRESETS.map((p) => ({ label: p.label, value: p.key as ReportPreset })), { label: "Tuỳ chọn", value: "custom" as ReportPreset }]}
          />
          <DatePicker.RangePicker
            data-testid="report-range"
            allowClear={false}
            format="DD/MM/YYYY"
            value={[dayjs(filters.from, DAY), dayjs(filters.to, DAY)]}
            onChange={(values) => {
              if (values?.[0] && values?.[1]) apply({ ...filters, from: values[0].format(DAY), to: values[1].format(DAY) });
            }}
          />
          <Select
            data-testid="report-granularity"
            style={{ width: 140 }}
            value={filters.granularity}
            options={GRANULARITY_OPTIONS}
            onChange={(granularity) => apply({ ...filters, granularity })}
          />
        </div>
      </Card>

      {error && (
        <Alert
          data-testid="report-error"
          type="error"
          showIcon
          message="Không tải được tổng quan chi nhánh"
          description={error}
          action={
            <Button size="small" onClick={() => setNonce((n) => n + 1)} data-testid="report-retry">
              Thử lại
            </Button>
          }
        />
      )}

      {!error && !report && <DashboardSkeleton />}

      {!error && report && (
        <div style={{ opacity: loading ? 0.6 : 1 }} data-loading={loading}>
          <KpiCards report={report} />

          {isEmptyReport(report) ? (
            <Card data-testid="report-empty" style={{ borderRadius: 14, marginTop: 16 }} styles={{ body: { padding: 20 } }}>
              <div style={{ padding: "36px 0", textAlign: "center", color: palette.textMuted, fontSize: 14 }}>{EMPTY_TEXT}</div>
            </Card>
          ) : (
            <>
              <div className="dashboard-chart-grid">
                <ReportCard title="Doanh thu theo thời gian" sub={GRANULARITY_OPTIONS.find((o) => o.value === report.range.granularity)?.label} testId="report-revenue">
                  <div data-testid="report-revenue-bars">
                    <ReportChart
                      mode="line"
                      title="Doanh thu theo thời gian"
                      format={axisMoney}
                      points={report.revenue.map((b) => ({
                        key: b.bucket,
                        label: bucketLabel(b.bucket, report.range.granularity),
                        value: b.revenue,
                        detail: `${bucketTitle(b.bucket, report.range.granularity)} · ${formatDong(b.revenue)} · ${formatCount(b.orderCount)} đơn`,
                      }))}
                    />
                  </div>
                </ReportCard>
                <ReportCard title="Số đơn theo giờ" sub="Tổng số đơn theo khung giờ trong kỳ · giờ Việt Nam (0–23)" testId="report-hours">
                  <div data-testid="report-hours-bars">
                    <ReportChart
                      mode="bar"
                      title="Số đơn theo giờ"
                      highlightPeak
                      caption={busiestHourText(report.ordersByHour)}
                      format={(v) => String(v)}
                      points={report.ordersByHour.map((h) => ({
                        key: String(h.hour),
                        label: `${h.hour}h`,
                        value: h.orderCount,
                        detail: `${h.hour}:00 – ${h.hour}:59 · ${formatCount(h.orderCount)} đơn`,
                      }))}
                    />
                  </div>
                </ReportCard>
              </div>
              <div className="dashboard-section">
                <ReportCard title="Theo hình thức thanh toán" testId="report-payments" empty={report.payments.length === 0 ? "Chưa có khoản thanh toán trong kỳ." : undefined}>
                  <div className="dashboard-payment-row">
                    <DashboardPaymentMix
                      label={`Tổng tiền ${formatDong(paymentTotal)}`}
                      center={<span data-testid="report-payments-total">Tổng<br /><b>{formatDong(paymentTotal)}</b></span>}
                      format={formatDong}
                      rows={report.payments.map((p) => ({ name: paymentMethodInfo(p.method).label, value: p.settledAmount }))}
                    />
                    <Table<ManagerReportPayment> data-testid="report-payments-table" rowKey="method" size="small" columns={paymentColumns} dataSource={report.payments} pagination={false} scroll={{ x: 510 }} />
                  </div>
                </ReportCard>
              </div>
              <Card title="Sản phẩm bán chạy" className="dashboard-section" style={{ borderRadius: 14 }}>
                <Segmented className="dashboard-detail-tabs" value={productTab} onChange={setProductTab}
                  options={[{ label: "Món", value: "items" }, { label: "Topping", value: "toppings" }, { label: "Combo", value: "combos" }]} />
                <div className="dashboard-tab-panel" hidden={productTab !== "items"}>
                  <ReportCard title={`${query.limit} món bán chạy nhất`} testId="report-top-items" empty={report.topItems.length === 0 ? "Chưa có món nào bán trong kỳ." : undefined}>
                    <Table<ManagerReportItem> rowKey="menuItemId" size="small" columns={itemColumns} dataSource={bySales(report.topItems, (r) => r.quantity, (r) => r.lineRevenue)} pagination={false} />
                  </ReportCard>
                </div>
                <div className="dashboard-tab-panel" hidden={productTab !== "toppings"}>
                  <ReportCard title={`${query.limit} topping bán chạy nhất`} testId="report-top-toppings" empty={report.topToppings.length === 0 ? "Chưa có topping nào bán trong kỳ." : undefined}>
                    <Table<ManagerReportTopping> rowKey="optionId" size="small" columns={toppingColumns} dataSource={bySales(report.topToppings, (r) => r.quantity, (r) => r.additionalRevenue)} pagination={false} />
                  </ReportCard>
                </div>
                <div className="dashboard-tab-panel" hidden={productTab !== "combos"}>
                  <ReportCard title={`${query.limit} combo bán chạy nhất`} testId="report-top-combos" empty={!report.topCombos?.length ? "Chưa có combo nào bán trong kỳ." : undefined}>
                    <Table<ManagerReportCombo> rowKey="comboId" size="small" columns={comboColumns} dataSource={bySales(report.topCombos ?? [], (r) => r.quantity, (r) => r.revenue)} pagination={false} />
                  </ReportCard>
                </div>
              </Card>
              <Card title="Đối soát và đơn huỷ" style={{ marginTop: 16, borderRadius: 14 }}>
                <Segmented className="dashboard-detail-tabs" value={detailTab} onChange={setDetailTab}
                  options={[{ label: "Theo thu ngân", value: "cashier" }, { label: "Theo ngày", value: "day" }, { label: "Đơn huỷ & hoàn tiền", value: "cancel" }]} />
                <div className="dashboard-tab-panel" hidden={detailTab !== "cashier"}>
                  <ReportCard title="Tiền mặt theo Thu ngân" testId="report-cash-drawer" empty={!report.cashDrawer?.length ? "Chưa có giao dịch tiền mặt trong kỳ." : undefined}>
                    <Table<ManagerReportCashDrawer> rowKey={(row) => row.employeeId ?? "unknown"} size="small" columns={cashDrawerColumns} dataSource={report.cashDrawer ?? []} pagination={false} scroll={{ x: 600 }} summary={cashSummary(report.cashDrawer ?? [])} />
                  </ReportCard>
                </div>
                <div className="dashboard-tab-panel" hidden={detailTab !== "day"}>
                  <ReportCard title="Tiền mặt theo ngày" sub="Tổng thu và hoàn tiền theo ngày" testId="report-cash-by-day" empty={!report.cashByDay?.length ? "Chưa có giao dịch tiền mặt trong kỳ." : undefined}>
                    <Table<ManagerReportCashDay> rowKey="day" size="small" columns={cashDayColumns} dataSource={report.cashByDay ?? []} pagination={false} scroll={{ x: 480 }} summary={cashSummary(report.cashByDay ?? [])} />
                  </ReportCard>
                </div>
                <div className="dashboard-tab-panel" hidden={detailTab !== "cancel"}>
                  <ReportCard
                    title="Đơn huỷ"
                    sub={`${formatCount(report.cancellations.total)} đơn huỷ trong kỳ${report.cancellations.total > report.cancellations.items.length ? ` · hiện ${report.cancellations.items.length} đơn gần nhất` : ""}`}
                    testId="report-cancellations"
                    empty={report.cancellations.items.length === 0 ? "Không có đơn huỷ trong kỳ." : undefined}
                  >
                    <Table<ManagerReportCancelledOrder>
                      rowKey="id"
                      size="small"
                      columns={cancelColumns(basePath)}
                      dataSource={report.cancellations.items}
                      pagination={false}
                      scroll={{ x: 940 }}
                      summary={() => (
                        <Table.Summary.Row>
                          <Table.Summary.Cell index={0} colSpan={3}><b>Tổng cộng ({report.cancellations.items.length} đơn đang hiện)</b></Table.Summary.Cell>
                          <Table.Summary.Cell index={3} align="right">{boldMoney(sum(report.cancellations.items, (o) => o.totalAmount))}</Table.Summary.Cell>
                          <Table.Summary.Cell index={4} align="right">{boldMoney(sum(report.cancellations.items, (o) => o.refundAmount))}</Table.Summary.Cell>
                          <Table.Summary.Cell index={5} colSpan={3} />
                        </Table.Summary.Row>
                      )}
                    />
                    {report.cancellations.total > report.cancellations.items.length && (
                      <div style={{ marginTop: 10, fontSize: 13 }}>
                        <Link to={`${basePath}/orders?${ordersFilterSearch}`} data-testid="report-cancel-all">
                          Xem tất cả đơn huỷ ở Tra cứu đơn
                        </Link>
                      </div>
                    )}
                  </ReportCard>
                </div>
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
}
