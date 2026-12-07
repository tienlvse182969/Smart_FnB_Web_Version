import ReportChart from "../../components/ReportChart";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Card, Col, DatePicker, Row, Segmented, Select, Skeleton, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { Banknote, Clock, ReceiptText, RefreshCw, Wallet } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { describeApiError, managerReportApi } from "../../api";
import { paymentMethodInfo } from "../../api/modules/order/codes";
import { SectionTitle, StatCard } from "../../components/bits";
import GreetingTitle from "../../components/GreetingTitle";
import { branchTitle } from "../../lib/branchTitle";
import { RANGE_PRESETS, changeRatio, describeRange, describeRangeFull, formatCount, formatDateTime, formatVnd, formatVndCompact, type RangePreset } from "../../lib/reportFormat";
import { useAppStore } from "../../store";
import { palette } from "../../theme";
import type { ManagerReport, ManagerReportCancelledOrder, ManagerReportCashDay, ManagerReportCashDrawer, ManagerReportCombo, ManagerReportItem, ManagerReportPayment, ManagerReportTopping } from "../../types";
import {
  GRANULARITY_OPTIONS,
  bucketLabel,
  formatPrepTime,
  parseReportFilters,
  presetOf,
  reportFiltersToSearch,
  toReportQuery,
  withPreset,
  type ReportFilters,
  type ReportPreset,
} from "./reportFilters";

const DAY = "YYYY-MM-DD";
const EMPTY_TEXT = "Chưa có đơn trong khoảng thời gian này";

function ReportCard({ title, sub, testId, children, empty }: { title: string; sub?: string; testId: string; children: React.ReactNode; empty?: string }) {
  return (
    <Card data-testid={testId} style={{ borderRadius: 14, height: "100%" }} styles={{ body: { padding: 20 } }}>
      <SectionTitle title={title} sub={sub} />
      {empty ? <div style={{ padding: "28px 0", textAlign: "center", color: palette.textMuted, fontSize: 13.5 }}>{empty}</div> : children}
    </Card>
  );
}

/** Cột đứng đơn giản (cùng kiểu báo cáo của Owner): chiều cao theo `value / max`. */
function Bars({ rows, testId, tooltip, valueLabel }: { rows: { key: string; label: string; value: number }[]; testId: string; tooltip: (row: { label: string; value: number }) => string; valueLabel: (value: number) => string }) {
  return <div data-testid={testId}><ReportChart title={testId === "report-hours-bars" ? "Số đơn theo giờ" : "Doanh thu theo thời gian"}
    format={valueLabel} highlightPeak={testId === "report-hours-bars"} points={rows.map(row => ({
      ...row, detail: row.value < 0 ? row.label + " · −" + formatVnd(-row.value) : tooltip(row),
    }))} /></div>;
}

const paymentColumns: ColumnsType<ManagerReportPayment> = [
  { title: "Hình thức", dataIndex: "method", render: (v: string) => paymentMethodInfo(v).label },
  // BE `fb7cae9` (#72): "Ghi nhận"/"Thực nhận" là số SAU hoàn; số khoản không gồm đơn đã huỷ sau khi trả. Web hiện đúng số BE trả (QĐ 77, 125).
  { title: "Số khoản", dataIndex: "paymentCount", align: "right", render: (v: number) => formatCount(v) },
  { title: "Đã hoàn", dataIndex: "refundAmount", align: "right", render: (v: number | undefined) => (v === undefined ? "—" : formatVnd(v)) },
  { title: "Ghi nhận (sau hoàn)", dataIndex: "settledAmount", align: "right", render: (v: number) => formatVnd(v) },
  { title: "Thực nhận (sau hoàn)", dataIndex: "receivedAmount", align: "right", render: (v: number) => formatVnd(v) },
];

const itemColumns: ColumnsType<ManagerReportItem> = [
  { title: "Món", dataIndex: "name" },
  { title: "Số lượng", dataIndex: "quantity", align: "right", width: 100, render: (v: number) => formatCount(v) },
  { title: "Doanh thu", dataIndex: "lineRevenue", align: "right", width: 130, render: (v: number) => formatVnd(v) },
];

const toppingColumns: ColumnsType<ManagerReportTopping> = [
  { title: "Topping", dataIndex: "name" },
  { title: "Số lượng", dataIndex: "quantity", align: "right", width: 100, render: (v: number) => formatCount(v) },
  { title: "Doanh thu thêm", dataIndex: "additionalRevenue", align: "right", width: 140, render: (v: number) => formatVnd(v) },
];

const comboColumns: ColumnsType<ManagerReportCombo> = [
  { title: "Combo", dataIndex: "name" },
  { title: "Số lượng", dataIndex: "quantity", align: "right", render: (v: number) => formatCount(v) },
  { title: "Doanh thu", dataIndex: "revenue", align: "right", render: (v: number) => formatVnd(v) },
];

const cashDrawerColumns: ColumnsType<ManagerReportCashDrawer> = [
  { title: "Thu ngân", dataIndex: "employeeName" },
  { title: "Tiền mặt thu", dataIndex: "cashCollected", align: "right", render: (v: number) => formatVnd(v) },
  { title: "Tiền mặt hoàn", dataIndex: "cashRefunded", align: "right", render: (v: number) => formatVnd(v) },
  { title: "Còn lại", dataIndex: "netCash", align: "right", render: (v: number) => <b>{formatVnd(v)}</b> },
];

const cashDayColumns: ColumnsType<ManagerReportCashDay> = [
  { title: "Ngày", dataIndex: "day", render: (v: string) => dayjs(v, DAY).format("DD/MM/YYYY") },
  { title: "Tiền mặt thu", dataIndex: "cashCollected", align: "right", render: (v: number) => formatVnd(v) },
  { title: "Tiền mặt hoàn", dataIndex: "cashRefunded", align: "right", render: (v: number) => formatVnd(v) },
  { title: "Còn lại", dataIndex: "netCash", align: "right", render: (v: number) => <b>{formatVnd(v)}</b> },
];

const cancelColumns = (basePath: string): ColumnsType<ManagerReportCancelledOrder> => [
  { title: "STT đơn", dataIndex: "callNumber", width: 90, render: (v: number | null) => v ?? "—" },
  {
    title: "Mã đơn",
    dataIndex: "orderCode",
    render: (v: string, row) => (
      <Link to={`${basePath}/orders/${row.id}`} data-testid="report-cancel-link" style={{ fontFamily: "monospace", fontSize: 12.5 }}>
        {v}
      </Link>
    ),
  },
  { title: "Thời điểm huỷ", dataIndex: "cancelledAt", width: 150, render: (v: string | null) => formatDateTime(v) },
  { title: "Tổng tiền", dataIndex: "totalAmount", align: "right", width: 120, render: (v: number) => formatVnd(v) },
  { title: "Đã hoàn / phải hoàn", dataIndex: "refundAmount", align: "right", width: 150, render: (v: number) => (v > 0 ? formatVnd(v) : "—") },
  { title: "Người huỷ", dataIndex: "cancelledByName", width: 140, render: (v?: string | null) => v ?? "—" },
  {
    title: "Người hoàn",
    key: "refunder",
    width: 160,
    render: (_: unknown, row) => {
      // Hiện người đã hoàn; khoản chưa hoàn xong thì hiện người yêu cầu. BE không trả thì "—".
      const fromRefunds = [...new Set((row.refunds ?? []).map((r) => r.completedByName ?? r.requestedByName).filter((n): n is string => !!n))];
      const names = fromRefunds.length ? fromRefunds : (row.refundedByNames ?? []);
      return names.length ? <span data-testid="report-cancel-refunder">{names.join(", ")}</span> : "—";
    },
  },
  { title: "Lý do", dataIndex: "reason", render: (v: string | null) => v ?? "—" },
];

function isEmptyReport(r: ManagerReport): boolean {
  return r.summary.orderCount === 0 && r.cancellations.total === 0 && r.revenue.every((b) => b.revenue === 0 && b.orderCount === 0) && r.ordersByHour.every((h) => h.orderCount === 0);
}

/**
 * BM-03: báo cáo chi nhánh của Branch Manager. Real `GET /manager/reports` (module `managerReport`). Hiện ĐÚNG số BE trả, không tính lại
 * hay lọc lại (quyết định 78); giờ và ngày BE đã cắt theo giờ Việt Nam. Khoảng thời gian nằm trên URL (F5 giữ nguyên). Không tự làm
 * tươi qua socket (quyết định 79): có nút Làm mới. Hoàn tiền (BR-49/50, BE `514c426` #43): doanh thu là số SAU hoàn của BE, kèm gộp,
 * đã hoàn và chờ hoàn; web không tự trừ.
 */
export default function ManagerDashboard() {
  const location = useLocation();
  const basePath = location.pathname.startsWith("/manager/") ? "/manager" : "/store-manager";
  const chainId = useAppStore((s) => s.chainId);
  const branchId = useAppStore((s) => s.currentBranchId);
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseReportFilters(params), [params]);
  const preset: ReportPreset = useMemo(() => presetOf(filters), [filters]);
  const query = useMemo(() => toReportQuery(filters), [filters]);

  const [data, setData] = useState<ManagerReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!chainId || !branchId) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const report = await managerReportApi.getReport({ chainId, branchId }, query);
      if (mine !== seq.current) return;
      setData(report);
    } catch (err) {
      if (mine !== seq.current) return;
      setData(null);
      setError(describeApiError(err));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [chainId, branchId, query]);

  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load, nonce]);

  const apply = (next: ReportFilters) => setParams(reportFiltersToSearch(next), { replace: false });

  if (!branchId) return <Alert type="warning" showIcon message="Tài khoản chưa được gán chi nhánh nào" />;

  const ordersFilterSearch = new URLSearchParams({ status: "CANCELLED", from: filters.from, to: filters.to }).toString();
  const empty = data ? isEmptyReport(data) : false;

  return (
    <div data-testid="manager-report">
      <GreetingTitle />
      <SectionTitle
        title="Báo cáo chi nhánh"
        sub={`${data?.branchName ? branchTitle(data.branchName) : "Chi nhánh"} ·${describeRangeFull({ from: filters.from, to: filters.to })}`}
        extra={
          <Button icon={<RefreshCw size={15} />} onClick={() => setNonce((n) => n + 1)} loading={loading && !!data} data-testid="report-refresh">
            Làm mới
          </Button>
        }
      />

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
          message="Không tải được báo cáo chi nhánh"
          description={error}
          action={
            <Button size="small" onClick={() => setNonce((n) => n + 1)} data-testid="report-retry">
              Thử lại
            </Button>
          }
        />
      )}

      {!error && !data && <Skeleton active paragraph={{ rows: 8 }} />}

      {!error && data && (
        <div style={{ opacity: loading ? 0.6 : 1 }} data-loading={loading}>
          {(() => {
            const prev = data.previousSummary;
            const delta = (current: number, before: number | undefined, higherIsBetter = true) =>
              prev ? { ratio: changeRatio(current, before), higherIsBetter, label: `so với ${describeRange({ from: prev.from, to: prev.to })}` } : undefined;
            return (
              <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} xl={6}>
                  <div data-testid="report-kpi-revenue" style={{ height: "100%" }}>
                    <StatCard large
                      label="Doanh thu (sau hoàn tiền)"
                      value={formatVnd(data.summary.revenue)}
                      icon={<Banknote size={18} />}
                      emphasis
                      delta={delta(data.summary.revenue, prev?.revenue)}
                      hint={<span data-testid="report-kpi-gross">Gộp {formatVnd(data.summary.grossRevenue)} theo ngày thanh toán, trừ hoàn theo ngày huỷ</span>}
                    />
                  </div>
                </Col>
                <Col xs={12} sm={12} xl={4}>
                  <div data-testid="report-kpi-orders" style={{ height: "100%" }}>
                    <StatCard large label="Số đơn" value={formatCount(data.summary.orderCount)} icon={<ReceiptText size={18} />} delta={delta(data.summary.orderCount, prev?.orderCount)} hint="đã thanh toán" />
                  </div>
                </Col>
                <Col xs={12} sm={12} xl={5}>
                  <div data-testid="report-kpi-avg" style={{ height: "100%" }}>
                    <StatCard large label="Giá trị đơn trung bình" value={formatVnd(data.summary.averageOrderValue)} icon={<Wallet size={18} />} delta={delta(data.summary.averageOrderValue, prev?.averageOrderValue)} hint="đơn hoàn tất" />
                  </div>
                </Col>
                <Col xs={12} sm={12} xl={5}>
                  <div data-testid="report-kpi-refund" style={{ height: "100%" }}>
                    <StatCard large
                      label="Đã trừ hoàn tiền"
                      value={formatVnd(data.summary.refundAmount)}
                      icon={<Wallet size={18} />}
                      delta={delta(data.summary.refundAmount, prev?.refundAmount, false)}
                      hint={
                        <>
                          {formatCount(data.cancellations.paidCancellationCount)} đơn huỷ sau khi trả ·{" "}
                          <span data-testid="report-kpi-refund-pending">còn chờ hoàn {formatVnd(data.summary.pendingRefundAmount)}</span>
                        </>
                      }
                    />
                  </div>
                </Col>
                <Col xs={12} sm={12} xl={4}>
                  <div data-testid="report-kpi-prep" style={{ height: "100%" }}>
                    <StatCard large
                      label="Thời gian pha TB"
                      value={<span style={{ fontSize: 22 }}>{formatPrepTime(data.preparation.averageSeconds)}</span>}
                      icon={<Clock size={18} />}
                      hint={data.preparation.averageSeconds === null ? undefined : `${formatCount(data.preparation.completedUnits)} suất đã xong · phút:giây`}
                    />
                  </div>
                </Col>
              </Row>
            );
          })()}

          {empty ? (
            <Card data-testid="report-empty" style={{ borderRadius: 14, marginTop: 16 }} styles={{ body: { padding: 20 } }}>
              <div style={{ padding: "36px 0", textAlign: "center", color: palette.textMuted, fontSize: 14 }}>{EMPTY_TEXT}</div>
            </Card>
          ) : (
            <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
              <Col xs={24}>
                <ReportCard title="Số đơn theo giờ" sub="Tổng số đơn theo khung giờ trong kỳ · giờ Việt Nam (0–23)" testId="report-hours">
                  <Bars
                    testId="report-hours-bars"
                    rows={data.ordersByHour.map((h) => ({ key: String(h.hour), label: `${h.hour}h`, value: h.orderCount }))}
                    tooltip={(row) => `${row.label.replace("h", "")}:00 – ${row.label.replace("h", "")}:59 · ${row.value} đơn`}
                    valueLabel={(v) => String(v)}
                  />
                </ReportCard>
              </Col>
              <Col xs={24}>
                <ReportCard title="Doanh thu theo thời gian" sub={GRANULARITY_OPTIONS.find((o) => o.value === data.range.granularity)?.label} testId="report-revenue">
                  <Bars
                    testId="report-revenue-bars"
                    rows={data.revenue.map((b) => ({ key: b.bucket, label: bucketLabel(b.bucket, data.range.granularity), value: b.revenue }))}
                    tooltip={(row) => `${row.label} · ${formatVnd(row.value)}`}
                    valueLabel={formatVndCompact}
                  />
                </ReportCard>
              </Col>
              <Col xs={24} lg={12}>
                <ReportCard title="Theo hình thức thanh toán" testId="report-payments" empty={data.payments.length === 0 ? "Chưa có khoản thanh toán trong kỳ." : undefined}>
                  <Table<ManagerReportPayment> rowKey="method" size="small" columns={paymentColumns} dataSource={data.payments} pagination={false} />
                </ReportCard>
              </Col>

              <Col xs={24} lg={12}>
                <ReportCard title="Món bán chạy" sub={`Top ${query.limit}`} testId="report-top-items" empty={data.topItems.length === 0 ? "Chưa có món nào bán trong kỳ." : undefined}>
                  <Table<ManagerReportItem> rowKey="menuItemId" size="small" columns={itemColumns} dataSource={data.topItems} pagination={false} />
                </ReportCard>
              </Col>
              <Col xs={24} lg={12}>
                <ReportCard title="Topping bán chạy" sub={`Top ${query.limit}`} testId="report-top-toppings" empty={data.topToppings.length === 0 ? "Chưa có topping nào bán trong kỳ." : undefined}>
                  <Table<ManagerReportTopping> rowKey="optionId" size="small" columns={toppingColumns} dataSource={data.topToppings} pagination={false} />
                </ReportCard>
              </Col>
              <Col xs={24} lg={12}>
                <ReportCard title="Combo bán chạy" sub={`Top ${query.limit}`} testId="report-top-combos" empty={!data.topCombos?.length ? "Chưa có combo nào bán trong kỳ." : undefined}>
                  <Table<ManagerReportCombo> rowKey="comboId" size="small" columns={comboColumns} dataSource={data.topCombos ?? []} pagination={false} />
                </ReportCard>
              </Col>
              <Col xs={24} lg={12}>
                <ReportCard title="Tiền mặt theo Thu ngân" testId="report-cash-drawer" empty={!data.cashDrawer?.length ? "Chưa có giao dịch tiền mặt trong kỳ." : undefined}>
                  <Table<ManagerReportCashDrawer> rowKey={(row) => row.employeeId ?? "unknown"} size="small" columns={cashDrawerColumns} dataSource={data.cashDrawer ?? []} pagination={false} scroll={{ x: 600 }} />
                </ReportCard>
              </Col>
              <Col xs={24} lg={12}>
                <ReportCard title="Tiền mặt theo ngày" sub="BR-83 · tổng các ngày bằng bảng theo thu ngân" testId="report-cash-by-day" empty={!data.cashByDay?.length ? "Chưa có giao dịch tiền mặt trong kỳ." : undefined}>
                  <Table<ManagerReportCashDay> rowKey="day" size="small" columns={cashDayColumns} dataSource={data.cashByDay ?? []} pagination={false} scroll={{ x: 480 }} />
                </ReportCard>
              </Col>
              <Col xs={24}>
                <ReportCard
                  title="Đơn huỷ"
                  sub={`${formatCount(data.cancellations.total)} đơn huỷ trong kỳ${data.cancellations.total > data.cancellations.items.length ? ` · hiện ${data.cancellations.items.length} đơn gần nhất` : ""}`}
                  testId="report-cancellations"
                  empty={data.cancellations.items.length === 0 ? "Không có đơn huỷ trong kỳ." : undefined}
                >
                  <Table<ManagerReportCancelledOrder> rowKey="id" size="small" columns={cancelColumns(basePath)} dataSource={data.cancellations.items} pagination={false} scroll={{ x: 940 }} />
                  {data.cancellations.total > data.cancellations.items.length && (
                    <div style={{ marginTop: 10, fontSize: 13 }}>
                      <Link to={`${basePath}/orders?${ordersFilterSearch}`} data-testid="report-cancel-all">
                        Xem tất cả đơn huỷ ở Tra cứu đơn
                      </Link>
                    </div>
                  )}
                </ReportCard>
              </Col>
            </Row>
          )}
        </div>
      )}
    </div>
  );
}
