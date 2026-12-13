import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Table } from "antd";
import FormModal from "../../components/FormModal";
import type { ColumnsType } from "antd/es/table";
import { Link } from "react-router-dom";
import { describeApiError, ledgerApi } from "../../api";
import { SectionTitle } from "../../components/bits";
import type { DateRange } from "../../lib/reportFormat";
import { palette } from "../../theme";
import { branchTitle } from "../../lib/branchTitle";
import type { LedgerBranchSummary, LedgerSummary } from "../../types";
import { LedgerPanel, SummaryRow, type LedgerDisplay } from "../branch/TransactionLedger";
import { formatDong } from "../branch/dashboardText";
import { ledgerRows, ordersLink } from "./reportScope";

/** Tên dùng ở cả ô tổng, cột bảng và sổ chi tiết mở từ trang này. */
const LABELS = {
  cashCollected: "Tiền mặt thu",
  qrCollected: "Tiền QR thu",
  cashRefunded: "Tiền mặt hoàn",
  netCash: "Tiền mặt thuần",
  netTotal: "Tổng thu trừ hoàn",
};
const DISPLAY: LedgerDisplay = { format: formatDong, labels: LABELS };

/**
 * OW-08 + BM-07 (mục 32.5, BR-94): bảng tổng sổ giao dịch theo chi nhánh trong báo cáo. Một lời gọi
 * `GET /restaurant-chains/:chainId/cash-ledger` trả tổng cả chuỗi và tổng từng chi nhánh (`branches[].summary`); Web KHÔNG tự cộng.
 * Bấm một chi nhánh mở sổ chi tiết của chi nhánh đó.
 */
export default function LedgerByBranch({ chainId, range, branches, single, reloadKey }: {
  chainId: string | undefined;
  range: DateRange;
  /** Chi nhánh đang lọc, đã xếp theo thứ tự chung của trang. */
  branches: { id: string; name: string }[];
  /** Đang lọc đúng một chi nhánh: ô tổng và dòng "Tổng cộng" lấy số của chi nhánh đó. */
  single: boolean;
  reloadKey: number;
}) {
  const [apiRows, setRows] = useState<LedgerBranchSummary[]>([]);
  const [total, setTotal] = useState<LedgerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [open, setOpen] = useState<LedgerBranchSummary | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!chainId) return;
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      // `pageSize: 1`: chỉ cần phần tổng, không cần danh sách dòng.
      const ledger = await ledgerApi.getChainLedger(chainId, { from: range.from, to: range.to, page: 1, pageSize: 1 });
      if (mine !== seq.current) return;
      setRows(ledger.branches);
      setTotal(ledger.summary);
    } catch (err) {
      if (mine !== seq.current) return;
      setRows([]);
      setTotal(null);
      setError(describeApiError(err));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [chainId, range.from, range.to]);

  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load, nonce, reloadKey]);

  const rows = total ? ledgerRows(branches, apiRows) : [];
  // Cả chuỗi thì dùng tổng BE trả, một chi nhánh thì dùng số của chi nhánh đó: web không tự cộng.
  const shownTotal = total && single ? rows[0]?.summary : total;

  const columns: ColumnsType<LedgerBranchSummary> = [
    { title: "Chi nhánh", key: "branch", render: (_v, r) => branchTitle(r.name) },
    ...(Object.keys(LABELS) as (keyof LedgerSummary)[]).map((key) => ({
      title: LABELS[key],
      key,
      align: "right" as const,
      render: (_v: unknown, row: LedgerBranchSummary) => <span style={{ whiteSpace: "nowrap" }}>{formatDong(row.summary[key])}</span>,
    })),
    {
      title: "",
      key: "action",
      width: 210,
      render: (_v, r) => (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10, whiteSpace: "nowrap" }}>
          <Button size="small" onClick={() => setOpen(r)} data-testid={`ledger-open-${r.branchId}`}>
            Xem sổ chi tiết
          </Button>
          <Link to={ordersLink(r.branchId, range)} style={{ textDecoration: "underline" }} data-testid={`ledger-orders-${r.branchId}`}>Xem đơn</Link>
        </span>
      ),
    },
  ];

  return (
    <Card data-testid="ledger-by-branch" style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
      <SectionTitle title="Sổ giao dịch theo chi nhánh" sub="Tổng thu, chi trong khoảng ngày đang chọn — chỉ xem" />
      {error && (
        <Alert
          data-testid="ledger-by-branch-error"
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message={error}
          action={
            <Button size="small" onClick={() => setNonce((n) => n + 1)}>
              Thử lại
            </Button>
          }
        />
      )}
      {shownTotal && <SummaryRow summary={shownTotal} display={DISPLAY} />}
      <Table<LedgerBranchSummary>
        size="small"
        rowKey="branchId"
        loading={loading}
        pagination={false}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 900 }}
        summary={() =>
          shownTotal && rows.length > 0 ? (
            <Table.Summary.Row data-testid="ledger-by-branch-total">
              <Table.Summary.Cell index={0}><b>Tổng cộng</b></Table.Summary.Cell>
              {(Object.keys(LABELS) as (keyof LedgerSummary)[]).map((key, i) => (
                <Table.Summary.Cell key={key} index={i + 1} align="right"><b style={{ whiteSpace: "nowrap" }}>{formatDong(shownTotal[key])}</b></Table.Summary.Cell>
              ))}
              <Table.Summary.Cell index={6} />
            </Table.Summary.Row>
          ) : null
        }
        locale={{ emptyText: <span style={{ color: palette.textMuted }}>{error ? "Không tải được sổ giao dịch" : "Không có giao dịch trong khoảng ngày này"}</span> }}
      />
      <FormModal open={open !== null} onClose={() => setOpen(null)} width={960} destroyOnHidden title={open ? `Sổ giao dịch — ${branchTitle(open.name)}` : ""}
      >
        {open && (
          <LedgerPanel
            branchId={open.branchId}
            initialRange={[range.from, range.to]}
            orderLink={(e) => (e.orderId ? `/brand-manager/orders/${e.orderId}` : null)}
            display={DISPLAY}
          />
        )}
      </FormModal>
    </Card>
  );
}
