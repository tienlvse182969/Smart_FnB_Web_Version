import { useState, type ReactNode } from "react";
import { Button, Card, Popover, Skeleton, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Banknote, Info, ReceiptText, Undo2, Wallet } from "lucide-react";
import DashboardPaymentMix from "../../components/DashboardPaymentMix";
import FormModal from "../../components/FormModal";
import { paymentMethodInfo } from "../../api/modules/order/codes";
import { formatCount } from "../../lib/reportFormat";
import { palette } from "../../theme";
import type { ManagerReportPayment } from "../../types";
import { averageExplanation, compareWithPrevious, formatDong, paidOrdersExplanation, type Comparison } from "./dashboardText";
import "../../components/dashboard.css";

/** Một thẻ số của Tổng quan: số lớn, dòng phụ, so với kỳ trước bằng chữ và mũi tên, nút "i" giải thích cách tính. */
export function KpiCard({
  testId, label, value, sub, comparison, explanation, icon, emphasis,
}: {
  testId: string;
  label: string;
  value: string;
  sub?: ReactNode;
  comparison: Comparison;
  explanation: string;
  icon?: ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div data-testid={testId} style={{ height: "100%" }}>
      <Card className="dashboard-kpi" style={{ borderTop: emphasis ? `3px solid ${palette.brandPrimary}` : undefined }}>
        <div className="dashboard-kpi-label" style={{ color: palette.textMuted }}>
          <span className="dashboard-kpi-title">
            {label}
            <Popover
              trigger="click"
              title="Cách tính"
              content={<div data-testid={`${testId}-formula`} style={{ maxWidth: 280, fontSize: 13, lineHeight: 1.55 }}>{explanation}</div>}
            >
              <button type="button" className="dashboard-info-button" aria-label={`Cách tính ${label}`}>
                <Info size={14} aria-hidden />
              </button>
            </Popover>
          </span>
          <span style={{ color: emphasis ? palette.brandPrimary : palette.textSubtle }}>{icon}</span>
        </div>
        <div className="dashboard-kpi-value" style={{ color: emphasis ? palette.brandPrimary : undefined }}>{value}</div>
        {sub && <div className="dashboard-kpi-hint" style={{ color: palette.textMuted }}>{sub}</div>}
        <div className="dashboard-kpi-comparison" data-testid={`${testId}-compare`} data-direction={comparison.direction} style={{ color: palette.textSubtle }}>
          {comparison.text}
        </div>
      </Card>
    </div>
  );
}

export interface KpiValues {
  revenue: number;
  grossRevenue: number;
  refundAmount: number;
  pendingRefundAmount: number;
  orderCount: number;
  /** null khi BE không trả số trung bình cho phạm vi đang xem. */
  averageOrderValue: number | null;
  paidCancellationCount: number;
}

/**
 * Bốn thẻ số dùng chung cho dashboard Store Manager và Brand Manager: cùng tên, cùng dòng phụ, cùng cách giải thích.
 * `previousNote` thay dòng so sánh khi số kỳ trước đang tải hoặc tải lỗi (khác với "kỳ trước không có dữ liệu").
 */
export function KpiCards({ values, previous, previousRange, previousNote, orderValue }: {
  values: KpiValues;
  previous?: Partial<KpiValues> | null;
  previousRange?: { from: string; to: string };
  previousNote?: string;
  /** Tổng tiền trước hoàn của các đơn không bị huỷ (mẫu số của "trung bình"); null khi không biết chính xác. */
  orderValue: number | null;
}) {
  const compare = (current: number | null, before: number | null | undefined): Comparison =>
    previousNote
      ? { direction: "none", text: previousNote }
      : current === null
        ? { direction: "none", text: "Chưa có dữ liệu" }
        : compareWithPrevious(current, before ?? undefined, previousRange);
  return (
    <div className="dashboard-kpi-grid">
      <KpiCard
        testId="report-kpi-revenue"
        label="Doanh thu thuần"
        emphasis
        icon={<Banknote size={18} />}
        value={formatDong(values.revenue)}
        sub={<span data-testid="report-kpi-gross">Trước hoàn tiền: {formatDong(values.grossRevenue)}</span>}
        comparison={compare(values.revenue, previous?.revenue)}
        explanation={`Doanh thu thuần = Tiền đã thu − Tiền đã hoàn = ${formatDong(values.grossRevenue)} − ${formatDong(values.refundAmount)} = ${formatDong(values.revenue)}`}
      />
      <KpiCard
        testId="report-kpi-orders"
        label="Số đơn đã thanh toán"
        icon={<ReceiptText size={18} />}
        value={formatCount(values.orderCount)}
        sub="Không gồm đơn đã huỷ"
        comparison={compare(values.orderCount, previous?.orderCount)}
        explanation={paidOrdersExplanation(values.orderCount)}
      />
      <KpiCard
        testId="report-kpi-avg"
        label="Trung bình mỗi đơn"
        icon={<Wallet size={18} />}
        value={values.averageOrderValue === null ? "Chưa có dữ liệu" : formatDong(values.averageOrderValue)}
        sub="Tính trên đơn đã thanh toán"
        comparison={compare(values.averageOrderValue, previous?.averageOrderValue)}
        explanation={values.averageOrderValue === null ? "Chưa có số trung bình cho phạm vi đang xem." : averageExplanation(values.averageOrderValue, values.orderCount, orderValue)}
      />
      <KpiCard
        testId="report-kpi-refund"
        label="Tiền đã hoàn"
        icon={<Undo2 size={18} />}
        value={formatDong(values.refundAmount)}
        sub={
          <>
            {formatCount(values.paidCancellationCount)} đơn huỷ sau khi trả ·{" "}
            <span data-testid="report-kpi-refund-pending">còn chờ hoàn {formatDong(values.pendingRefundAmount)}</span>
          </>
        }
        comparison={compare(values.refundAmount, previous?.refundAmount)}
        explanation={`Tổng các khoản hoàn có ngày huỷ trong khoảng ngày = ${formatDong(values.refundAmount)}, trong đó ${formatDong(values.pendingRefundAmount)} còn chờ hoàn.`}
      />
    </div>
  );
}

export function KpiSkeleton() {
  return (
    <div className="dashboard-kpi-grid" aria-busy="true">
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} className="dashboard-kpi"><Skeleton active paragraph={{ rows: 2 }} /></Card>
      ))}
    </div>
  );
}

/** Cột "#", tên, số lượng, doanh thu của bảng bán chạy; hai dashboard dùng chung. */
function rankedColumns<T>(name: string, revenueTitle: string, revenueKey: keyof T & string): ColumnsType<T> {
  return [
    { title: "#", key: "rank", width: 44, render: (_: unknown, __: T, index: number) => index + 1 },
    { title: name, dataIndex: "name" },
    { title: "Số lượng", dataIndex: "quantity", align: "right", width: 100, render: (v: number) => formatCount(v) },
    { title: revenueTitle, dataIndex: revenueKey, align: "right", width: 140, render: (v: number | string) => formatDong(Number(v)) },
  ];
}
export const itemColumns = <T,>(revenueKey: keyof T & string) => rankedColumns<T>("Món", "Doanh thu", revenueKey);
export const toppingColumns = <T,>(revenueKey: keyof T & string) => rankedColumns<T>("Topping", "Doanh thu thêm", revenueKey);
export const comboColumns = <T,>(revenueKey: keyof T & string) => rankedColumns<T>("Combo", "Doanh thu", revenueKey);

/** Tiêu đề cột kèm nút "i": "Ghi nhận" và "Thực nhận" chỉ khác nhau khi khách chuyển khoản dư so với tiền đơn. */
function amountTitle(title: string, text: string) {
  return (
    <span>
      {title}{" "}
      <Popover trigger="click" title="Cách tính" content={<div data-testid="report-amount-formula" style={{ maxWidth: 280, fontSize: 13 }}>{text}</div>}>
        <button type="button" className="dashboard-info-button" aria-label={`Cách tính ${title}`}>
          <Info size={13} aria-hidden />
        </button>
      </Popover>
    </span>
  );
}

/** Bảng "Theo hình thức thanh toán"; số khoản và số tiền hiện đúng số BE trả (QĐ 77, 125). */
export function paymentColumns(payments: ManagerReportPayment[]): ColumnsType<ManagerReportPayment> {
  const recorded = payments.reduce((total, p) => total + p.settledAmount, 0);
  const received = payments.reduce((total, p) => total + p.receivedAmount, 0);
  return [
    { title: "Hình thức", dataIndex: "method", render: (v: string) => paymentMethodInfo(v).label },
    { title: "Số khoản", dataIndex: "paymentCount", align: "right", render: (v: number) => formatCount(v) },
    { title: "Đã hoàn", dataIndex: "refundAmount", align: "right", render: (v: number | undefined) => (v === undefined ? "Chưa có dữ liệu" : formatDong(v)) },
    {
      title: amountTitle("Ghi nhận", `Số tiền tính vào đơn hàng, đã trừ hoàn: ${formatDong(recorded)}. Đây là số dùng cho doanh thu.`),
      dataIndex: "settledAmount", align: "right", render: (v: number) => formatDong(v),
    },
    {
      title: amountTitle("Thực nhận", `Số tiền thực về (tiền mặt hoặc theo ngân hàng), đã trừ hoàn: ${formatDong(received)}. Chênh so với ghi nhận ${formatDong(received - recorded)} là tiền khách chuyển dư so với đơn.`),
      dataIndex: "receivedAmount", align: "right", render: (v: number) => formatDong(v),
    },
  ];
}

/** Số dòng bán chạy hiện sẵn và khi bấm "Xem thêm". */
const TOP_COLLAPSED = 5;
const TOP_EXPANDED = 10;

/** Bảng bán chạy thu gọn: 5 dòng đầu, "Xem thêm" mở đến 10. `noun` để ghi tiêu đề "5 món bán chạy nhất". */
export function TopTable<T extends object>({ rows, columns, rowKey, noun }: {
  rows: T[];
  columns: ColumnsType<T>;
  rowKey: (row: T) => string;
  noun: string;
}) {
  const [all, setAll] = useState(false);
  const shown = rows.slice(0, all ? TOP_EXPANDED : TOP_COLLAPSED);
  return (
    <>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>{shown.length} {noun} bán chạy nhất</div>
      <Table<T> size="small" rowKey={rowKey} columns={columns} dataSource={shown} pagination={false} scroll={{ x: 420 }} />
      {rows.length > TOP_COLLAPSED && (
        <Button style={{ marginTop: 10 }} onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "Thu gọn" : "Xem thêm"}
        </Button>
      )}
    </>
  );
}

/** Khối thanh toán: biểu đồ tròn và chú thích; bảng chi tiết mở trong hộp thoại để hai khối cùng hàng không bị xô lệch. */
export function PaymentBlock({ payments }: { payments: ManagerReportPayment[] }) {
  const [open, setOpen] = useState(false);
  // Giữa vòng tròn: tổng sau hoàn, khớp cột "Ghi nhận" của bảng chi tiết.
  const total = payments.reduce((t, p) => t + p.settledAmount, 0);
  const hasNegative = payments.some((p) => p.settledAmount < 0);
  const canDraw = total > 0 && !hasNegative;
  const ordered = [...payments].sort((a, b) => Number(b.method === "CASH") - Number(a.method === "CASH"));
  return (
    <>
      {canDraw ? (
        <DashboardPaymentMix
          label={`Tổng tiền ${formatDong(total)}`}
          center={<span data-testid="report-payments-total">Sau hoàn<br /><b>{formatDong(total)}</b></span>}
          format={formatDong}
          rows={ordered.map((p) => ({
            name: paymentMethodInfo(p.method).label, value: p.settledAmount,
            color: p.method === "CASH" ? "#2563eb" : p.method === "BANK_TRANSFER" ? "#d97706" : "#667085",
          }))}
        />
      ) : (
        <p>{hasNegative ? "Có phương thức âm sau hoàn. Xem chi tiết để đối chiếu số tiền." : "Không có số tiền sau hoàn để tính tỷ trọng."}</p>
      )}
      <Button onClick={() => setOpen(true)}>Xem chi tiết thanh toán</Button>
      <FormModal open={open} onClose={() => setOpen(false)} width={760} title="Chi tiết theo hình thức thanh toán">
        <p style={{ margin: "0 0 12px", color: palette.textMuted }}>Số tiền ghi nhận và thực nhận đã trừ hoàn tiền.</p>
        <Table<ManagerReportPayment> data-testid="report-payments-table" rowKey="method" size="small" columns={paymentColumns(payments)} dataSource={ordered} pagination={false} scroll={{ x: 560 }} />
      </FormModal>
    </>
  );
}

/** Khung chờ khi tải lần đầu hoặc đổi khoảng ngày, giữ đúng bố cục các khối. */
export function DashboardSkeleton() {
  return (
    <div data-testid="report-skeleton" aria-busy="true">
      <KpiSkeleton />
      {[[8, 4], [7, 5]].map((columns) => (
        <div className="dashboard-grid" key={columns.join()}>
          {columns.map((span) => (
            <Card key={span} className={`dash-col-${span}`} style={{ borderRadius: 14 }}><Skeleton active paragraph={{ rows: 6 }} /></Card>
          ))}
        </div>
      ))}
    </div>
  );
}
