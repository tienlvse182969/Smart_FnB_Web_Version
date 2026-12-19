import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type HTMLAttributes } from "react";
import { Alert, Badge, Button, Card, DatePicker, Popover, Segmented, Select, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { RefreshCw, SlidersHorizontal, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { accountApi, describeApiError, ledgerApi, managerReportApi } from "../../api";
import { paymentMethodInfo } from "../../api/modules/order/codes";
import { SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import StickyTop from "../../components/StickyTop";
import TableCard from "../../components/ListPaging";
import { RANGE_PRESETS, formatDateTime, formatVnd, presetRange, todayInVn, type RangePreset } from "../../lib/reportFormat";
import { useAppStore } from "../../store";
import { palette } from "../../theme";
import type { Ledger, LedgerDirection, LedgerEntry, LedgerSummary } from "../../types";
import { Chip } from "../admin/adminUi";
import "./transactionLedger.css";

const DAY = "YYYY-MM-DD";

const SOURCE_LABEL: Record<string, string> = {
  CASH_PAYMENT: "Thu tiền mặt khi chốt đơn",
  PAYOS_WEBHOOK: "QR — PayOS xác nhận",
  PAYOS_RECHECK: "QR — Kiểm tra lại",
  MANUAL_CONFIRMATION: "QR — Quản lý xác nhận thủ công",
  REFUND: "Hoàn tiền",
};

export const ledgerSourceLabel = (code: string) => SOURCE_LABEL[code] ?? (code ? `Khác (${code})` : "—");

/** Số tiền có dấu: thu `+`, chi `−`. Số nguyên đồng. */
export const signedAmountText = (e: Pick<LedgerEntry, "direction" | "amount">, format: (v: number) => string = formatVnd) => `${e.direction === "OUTFLOW" ? "−" : "+"}${format(e.amount)}`;

/** Cách hiện số và tên cột tổng; trang Tổng quan của Brand Manager truyền vào để khớp với phần còn lại của trang. */
export interface LedgerDisplay {
  format?: (value: number) => string;
  labels?: Partial<Record<keyof LedgerSummary, string>>;
}

export interface LedgerFilters {
  range: [string, string];
  direction?: LedgerDirection;
  /** "CASH" hoặc "BANK_TRANSFER" (QR). */
  method?: string;
  cashierId?: string;
  page: number;
  pageSize: number;
}

const hasFilter = (f: LedgerFilters) => !!(f.direction || f.method || f.cashierId);

/** `orderLink` nhận cả dòng sổ để mở thẳng chi tiết đơn bằng `orderId` (BE trả từ GAP-310). */
type OrderLink = (entry: Pick<LedgerEntry, "orderId" | "orderCode">) => string | null;

const columns = (orderLink?: OrderLink, format?: (v: number) => string): ColumnsType<LedgerEntry> => [
  { title: "Thời điểm", dataIndex: "occurredAt", width: 150, render: (v: string) => formatDateTime(v) },
  {
    title: "Loại",
    dataIndex: "direction",
    width: 80,
    render: (v: LedgerEntry["direction"]) => <Chip tone={v === "OUTFLOW" ? "error" : "success"}>{v === "OUTFLOW" ? "Chi" : "Thu"}</Chip>,
  },
  { title: "Hình thức", dataIndex: "method", width: 150, render: (v: string | null) => (v ? paymentMethodInfo(v).label : "—") },
  { title: "Nguồn", dataIndex: "sourceType", render: (v: string) => ledgerSourceLabel(v) },
  {
    title: "Số tiền",
    dataIndex: "amount",
    align: "right",
    width: 140,
    render: (_: number, e) => <span style={{ fontWeight: 600, color: e.direction === "OUTFLOW" ? palette.error.text : palette.success.text }}>{signedAmountText(e, format)}</span>,
  },
  {
    title: "Mã đơn",
    dataIndex: "orderCode",
    width: 150,
    render: (code: string | null, e) => {
      if (!code) return "—";
      const to = orderLink?.(e);
      return to ? <Link to={to} data-testid="ledger-order-link">{code}</Link> : <span style={{ fontFamily: "monospace", fontSize: 12.5 }}>{code}</span>;
    },
  },
  { title: "STT đơn", dataIndex: "callNumber", width: 80, render: (v: number | null) => v ?? "—" },
  { title: "Người thao tác", dataIndex: "actorName", width: 150, render: (v: string | null) => v ?? "—" },
  { title: "Ghi chú", dataIndex: "note", render: (v: string | null) => v ?? "—" },
];

const dialogColumnWidths: Record<string, string> = {
  occurredAt: "14%",
  direction: "6%",
  method: "12%",
  sourceType: "19%",
  amount: "11%",
  orderCode: "13%",
  callNumber: "6%",
  actorName: "10%",
  note: "9%",
};

export function SummaryRow({ summary, display }: { summary: LedgerSummary; display?: LedgerDisplay }) {
  const tiles: { key: keyof LedgerSummary; label: string; emphasis?: boolean }[] = [
    { key: "cashCollected", label: "Thu tiền mặt" },
    { key: "qrCollected", label: "Thu QR" },
    { key: "cashRefunded", label: "Chi tiền mặt (hoàn)" },
    { key: "netCash", label: "Tiền mặt thuần (phải có trong két)", emphasis: true },
    { key: "netTotal", label: "Thuần tổng" },
  ];
  return (
    <div data-testid="ledger-summary" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 16 }}>
      {tiles.map((t) => (
        <Card key={t.key} styles={{ body: { padding: 14 } }} style={{ borderRadius: 14, borderColor: t.emphasis ? palette.brandPrimary : undefined }}>
          <div style={{ fontSize: 12.5, color: palette.textMuted }}>{display?.labels?.[t.key] ?? t.label}</div>
          <div data-testid={`ledger-total-${t.key}`} style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
            {(display?.format ?? formatVnd)(summary[t.key])}
          </div>
        </Card>
      ))}
    </div>
  );
}

type CrossState = { kind: "idle" } | { kind: "ok" } | { kind: "diff"; report: Pick<LedgerSummary, "cashCollected" | "cashRefunded" | "netCash"> } | { kind: "na"; reason: string };

/**
 * Kiểm chéo (BR-94): tiền mặt thu, hoàn, thuần của sổ phải bằng bảng "Tiền mặt theo Thu ngân" của báo cáo cùng khoảng ngày. Chỉ so khi
 * không có bộ lọc. Lệch thì GHI LẠI cho người dùng thấy, không sửa số nào. Tổng báo cáo cộng từ các dòng Thu ngân BE trả.
 */
export function CrossCheck({ range, summary }: { range: [string, string]; summary: LedgerSummary }) {
  const chainId = useAppStore((s) => s.chainId);
  const branchId = useAppStore((s) => s.currentBranchId);
  const [state, setState] = useState<CrossState>({ kind: "idle" });

  useEffect(() => {
    if (!chainId || !branchId) return;
    let cancelled = false;
    setState({ kind: "idle" });
    managerReportApi
      .getReport({ chainId, branchId }, { from: range[0], to: range[1], granularity: "day", limit: 10 })
      .then((report) => {
        if (cancelled) return;
        if (!report.cashDrawer) return setState({ kind: "na", reason: "báo cáo chưa có bảng tiền mặt theo Thu ngân" });
        const sum = report.cashDrawer.reduce(
          (acc, row) => ({ cashCollected: acc.cashCollected + row.cashCollected, cashRefunded: acc.cashRefunded + row.cashRefunded, netCash: acc.netCash + row.netCash }),
          { cashCollected: 0, cashRefunded: 0, netCash: 0 },
        );
        const same = sum.cashCollected === summary.cashCollected && sum.cashRefunded === summary.cashRefunded && sum.netCash === summary.netCash;
        setState(same ? { kind: "ok" } : { kind: "diff", report: sum });
      })
      .catch((err) => !cancelled && setState({ kind: "na", reason: describeApiError(err) }));
    return () => {
      cancelled = true;
    };
  }, [chainId, branchId, range, summary]);

  if (state.kind === "idle") return null;
  if (state.kind === "ok") {
    return (
      <div data-testid="ledger-crosscheck-ok" style={{ marginBottom: 16, fontSize: 12.5, color: palette.success.text }}>
        Khớp báo cáo cùng khoảng ngày (tiền mặt thu, hoàn, thuần).
      </div>
    );
  }
  if (state.kind === "na") {
    return (
      <div data-testid="ledger-crosscheck-na" style={{ marginBottom: 16, fontSize: 12.5, color: palette.textMuted }}>
        Chưa đối chiếu được với báo cáo: {state.reason}.
      </div>
    );
  }
  return (
    <Alert
      data-testid="ledger-crosscheck-diff"
      type="warning"
      showIcon
      style={{ marginBottom: 16 }}
      message="Sổ giao dịch lệch với báo cáo cùng khoảng ngày"
      description={`Sổ: thu ${formatVnd(summary.cashCollected)}, hoàn ${formatVnd(summary.cashRefunded)}, thuần ${formatVnd(summary.netCash)}. Báo cáo: thu ${formatVnd(state.report.cashCollected)}, hoàn ${formatVnd(state.report.cashRefunded)}, thuần ${formatVnd(state.report.netCash)}. Hệ thống không tự sửa số nào; hãy báo cho bộ phận kỹ thuật.`}
    />
  );
}

/**
 * Sổ giao dịch của MỘT chi nhánh (BM-07, mục 32; BR-93, BR-94). Chỉ đọc. Lọc, phân trang và mọi tổng do BE làm; Web chỉ hiện.
 * `cashiers` có thì hiện ô lọc Thu ngân (Store Manager); `crossCheck` đối chiếu với báo cáo chi nhánh (chỉ Store Manager gọi được).
 */
/** Có `header` (màn Store Manager): header + bộ lọc dính đầu vùng cuộn (`StickyTop`); không có (hộp của Brand Manager): như cũ. */
function FilterWrap({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return header ? <StickyTop>{header}{children}</StickyTop> : <>{children}</>;
}

export function LedgerPanel({
  branchId,
  orderLink,
  initialRange,
  cashiers,
  crossCheck = false,
  stickyHeader,
  display,
  fitTable = false,
}: {
  branchId: string;
  orderLink?: OrderLink;
  initialRange?: [string, string];
  cashiers?: { id: string; name: string }[];
  crossCheck?: boolean;
  /** Tuỳ chọn: nội dung (tiêu đề trang) đặt cùng bộ lọc trong khối dính đầu trang. Bỏ trống = hành vi cũ, bộ lọc không dính. */
  stickyHeader?: ReactNode;
  display?: LedgerDisplay;
  fitTable?: boolean;
}) {
  const [filters, setFilters] = useState<LedgerFilters>(() => ({ range: initialRange ?? [todayInVn(), todayInVn()], page: 1, pageSize: 50 }));
  const [data, setData] = useState<Ledger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const [preset, setPreset] = useState<RangePreset | "custom">(initialRange ? "custom" : "today");
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const ledger = await ledgerApi.getBranchLedger(branchId, {
        from: filters.range[0],
        to: filters.range[1],
        direction: filters.direction,
        paymentMethod: filters.method,
        cashierId: filters.cashierId,
        page: filters.page,
        pageSize: filters.pageSize,
      });
      if (mine === seq.current) setData(ledger);
    } catch (err) {
      if (mine !== seq.current) return;
      setData(null);
      setError(describeApiError(err));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [branchId, filters]);

  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load, nonce]);

  const change = (patch: Partial<LedgerFilters>) => setFilters((f) => ({ ...f, ...patch, page: 1 }));
  const [moreOpen, setMoreOpen] = useState(false);
  const moreFilterCount = [filters.direction, filters.method, filters.cashierId].filter(Boolean).length;
  const summary = data?.summary;
  const tableColumns = useMemo(() => {
    const ledgerColumns = columns(orderLink, display?.format);
    if (!fitTable) return ledgerColumns;
    return ledgerColumns.map((column) => ({
      ...column,
      width: "dataIndex" in column ? dialogColumnWidths[String(column.dataIndex)] : undefined,
      onCell: () => ({ "data-column-label": column.title } as HTMLAttributes<HTMLElement>),
    }));
  }, [orderLink, display, fitTable]);

  return (
    <div data-testid="ledger-panel" className={fitTable ? "ledger-fit-panel" : undefined} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <FilterWrap header={stickyHeader}>
      <Card style={{ borderRadius: 14, marginBottom: stickyHeader ? 0 : 16 }} styles={{ body: { padding: 16 } }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          <Segmented
            data-testid="ledger-preset"
            value={preset}
            onChange={(value) => {
              if (value === "custom") return;
              setPreset(value as RangePreset);
              const r = presetRange(value as RangePreset);
              change({ range: [r.from, r.to] });
            }}
            options={[...RANGE_PRESETS.map((p) => ({ label: p.label, value: p.key as RangePreset | "custom" })), { label: "Tuỳ chọn", value: "custom" as const }]}
          />
          <DatePicker.RangePicker
            data-testid="ledger-range"
            allowClear={false}
            format="DD/MM/YYYY"
            value={[dayjs(filters.range[0], DAY), dayjs(filters.range[1], DAY)]}
            disabledDate={(d) => d.isAfter(dayjs(), "day")}
            onChange={(values) => {
              if (values?.[0] && values?.[1]) {
                setPreset("custom");
                change({ range: [values[0].format(DAY), values[1].format(DAY)] });
              }
            }}
            aria-label="Khoảng ngày"
          />
          {/* Loại, Hình thức, Thu ngân gom vào một popup "Bộ lọc" (số trên nút = số bộ lọc đang chọn) */}
          <Popover
            trigger="click"
            placement="bottomLeft"
            open={moreOpen}
            onOpenChange={setMoreOpen}
            content={
              <div data-testid="ledger-more-panel" style={{ display: "grid", gap: 10, width: 240 }}>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 4 }}>Loại</div>
                  <Select
                    data-testid="ledger-direction"
                    aria-label="Loại"
                    allowClear
                    placeholder="Thu, Chi"
                    style={{ width: "100%" }}
                    value={filters.direction}
                    getPopupContainer={(node) => node.parentElement ?? document.body}
                    onChange={(v) => change({ direction: v })}
                    options={[
                      { value: "INFLOW", label: "Thu" },
                      { value: "OUTFLOW", label: "Chi" },
                    ]}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 4 }}>Hình thức</div>
                  <Select
                    data-testid="ledger-method"
                    aria-label="Hình thức"
                    allowClear
                    placeholder="Tiền mặt, QR"
                    style={{ width: "100%" }}
                    value={filters.method}
                    getPopupContainer={(node) => node.parentElement ?? document.body}
                    onChange={(v) => change({ method: v })}
                    options={[
                      { value: "CASH", label: "Tiền mặt" },
                      { value: "BANK_TRANSFER", label: "QR (chuyển khoản)" },
                    ]}
                  />
                </div>
                {cashiers && (
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 4 }}>Thu ngân</div>
                    <Select
                      data-testid="ledger-cashier"
                      aria-label="Thu ngân"
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      placeholder="Tất cả thu ngân"
                      style={{ width: "100%" }}
                      value={filters.cashierId}
                      getPopupContainer={(node) => node.parentElement ?? document.body}
                      onChange={(v) => change({ cashierId: v })}
                      options={cashiers.map((c) => ({ value: c.id, label: c.name }))}
                    />
                  </div>
                )}
                <Button
                  icon={<X size={15} />}
                  disabled={moreFilterCount === 0}
                  onClick={() => change({ direction: undefined, method: undefined, cashierId: undefined })}
                  data-testid="ledger-clear"
                >
                  Xoá bộ lọc
                </Button>
              </div>
            }
          >
            <Badge count={moreFilterCount} size="small" offset={[-4, 4]}>
              <Button icon={<SlidersHorizontal size={15} />} data-testid="ledger-more-filters">
                Bộ lọc
              </Button>
            </Badge>
          </Popover>
          <Button icon={<RefreshCw size={14} />} loading={loading} onClick={() => setNonce((n) => n + 1)} data-testid="ledger-refresh" style={{ marginLeft: "auto" }}>
            Làm mới
          </Button>
        </div>
      </Card>
      </FilterWrap>

      {error && (
        <Alert
          data-testid="ledger-error"
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message={error}
          action={
            <Button size="small" onClick={() => setNonce((n) => n + 1)}>
              Thử lại
            </Button>
          }
        />
      )}

      {summary && <SummaryRow summary={summary} display={display} />}
      {summary && hasFilter(filters) && (
        <div data-testid="ledger-filtered-note" style={{ marginBottom: 16, fontSize: 12.5, color: palette.textMuted }}>
          Các tổng ở trên tính theo bộ lọc đang chọn.
        </div>
      )}
      {crossCheck && summary && !hasFilter(filters) && <CrossCheck range={filters.range} summary={summary} />}

      <TableCard
        testId="ledger"
        unit="dòng"
        loading={loading}
        paging={{
          total: data?.pagination.total ?? 0,
          current: data?.pagination.page ?? filters.page,
          pageSize: filters.pageSize,
          onChange: (page, pageSize) => setFilters((f) => ({ ...f, page: pageSize !== f.pageSize ? 1 : page, pageSize })),
        }}
      >
        <Table<LedgerEntry>
          className={fitTable ? "ledger-fit-table" : undefined}
          size={fitTable ? "small" : "middle"}
          tableLayout={fitTable ? "fixed" : undefined}
          rowKey="id"
          loading={loading}
          dataSource={data?.items ?? []}
          columns={tableColumns}
          scroll={fitTable ? undefined : { x: 960 }}
          pagination={false}
          locale={{ emptyText: <span style={{ color: palette.textMuted }}>{error ? "Không tải được sổ giao dịch" : "Không có giao dịch trong khoảng ngày này"}</span> }}
        />
      </TableCard>
    </div>
  );
}

/** BM-07: màn Sổ giao dịch của Store Manager (chi nhánh của mình). */
export default function TransactionLedger() {
  const chainId = useAppStore((s) => s.chainId);
  const branchId = useAppStore((s) => s.currentBranchId);
  const basePath = useLocation().pathname.startsWith("/manager/") ? "/manager" : "/store-manager";
  const [cashiers, setCashiers] = useState<{ id: string; name: string }[] | undefined>();

  useEffect(() => {
    if (!chainId || !branchId) return;
    let cancelled = false;
    accountApi
      .listStaff(chainId, branchId, { role: "CASHIER" })
      .then((page) => !cancelled && setCashiers(page.items.map((s) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`.trim() || s.employeeCode }))))
      .catch(() => undefined); // không có danh sách thu ngân thì chỉ ẩn ô lọc, sổ vẫn dùng được
    return () => {
      cancelled = true;
    };
  }, [chainId, branchId]);

  const orderLink = useCallback<OrderLink>(
    (e) => (e.orderId ? `${basePath}/orders/${e.orderId}` : e.orderCode ? `${basePath}/orders?orderCode=${encodeURIComponent(e.orderCode)}` : null),
    [basePath],
  );

  const ledgerTitle = <SectionTitle large title="Sổ giao dịch" sub="Mọi khoản tiền vào, ra của chi nhánh qua hệ thống — chỉ xem, không sửa hay xoá" />;

  return (
    <FillHeight testId="ledger-page">
      {branchId ? (
        <LedgerPanel branchId={branchId} orderLink={orderLink} cashiers={cashiers} crossCheck stickyHeader={ledgerTitle} />
      ) : (
        <>
          {ledgerTitle}
          <Alert type="warning" showIcon message="Tài khoản chưa được gán chi nhánh nào" />
        </>
      )}
    </FillHeight>
  );
}
