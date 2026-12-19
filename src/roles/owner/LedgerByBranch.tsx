import { useState } from "react";
import { Alert, Button, Card, Table } from "antd";
import FormModal from "../../components/FormModal";
import type { ColumnsType } from "antd/es/table";
import { Link } from "react-router-dom";
import { SectionTitle } from "../../components/bits";
import type { DateRange } from "../../lib/reportFormat";
import { palette } from "../../theme";
import { branchTitle } from "../../lib/branchTitle";
import type { Ledger, LedgerBranchSummary, LedgerSummary } from "../../types";
import { LedgerPanel, type LedgerDisplay } from "../branch/TransactionLedger";
import { formatDong } from "../branch/dashboardText";
import { ledgerRows, ledgerTotal, ordersLink } from "./reportScope";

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
 * OW-08 + BM-07 (mục 32.5, BR-94): bảng tổng sổ giao dịch theo chi nhánh trong báo cáo. Số liệu đến từ một lời gọi
 * `GET /restaurant-chains/:chainId/cash-ledger` (trang gọi, để ô tóm tắt dùng chung): tổng cả chuỗi và tổng từng chi nhánh;
 * Web KHÔNG tự cộng. Bấm một chi nhánh mở sổ chi tiết của chi nhánh đó.
 */
export default function LedgerByBranch({ section, range, branches, single }: {
  section: { data?: Ledger; error?: string; loading: boolean; reload: () => void };
  range: DateRange;
  /** Chi nhánh đang lọc, đã xếp theo thứ tự chung của trang. */
  branches: { id: string; name: string }[];
  /** Đang lọc đúng một chi nhánh: dòng "Tổng cộng" lấy số của chi nhánh đó. */
  single: boolean;
}) {
  const [open, setOpen] = useState<LedgerBranchSummary | null>(null);
  const { data, error, loading, reload } = section;
  const rows = data ? ledgerRows(branches, data.branches) : [];
  const shownTotal = data ? ledgerTotal(data, branches, single) : null;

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
            <Button size="small" onClick={reload}>
              Thử lại
            </Button>
          }
        />
      )}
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
      <FormModal open={open !== null} onClose={() => setOpen(null)} width={1160} destroyOnHidden title={open ? `Sổ giao dịch — ${branchTitle(open.name)}` : ""}
      >
        {open && (
          <LedgerPanel
            branchId={open.branchId}
            initialRange={[range.from, range.to]}
            orderLink={(e) => (e.orderId ? `/brand-manager/orders/${e.orderId}` : null)}
            display={DISPLAY}
            fitTable
          />
        )}
      </FormModal>
    </Card>
  );
}
