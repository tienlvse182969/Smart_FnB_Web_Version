import { App, Button, Card, Input, Select, Table, Tag, Tooltip, Typography } from "antd";
import { CheckCircle2, ReceiptText, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { adminAnalyticsApi } from "../../api/adminAnalytics";
import { showApiError } from "../../api";
import { EmptyState, SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import FormModal from "../../components/FormModal";
import StickyTop from "../../components/StickyTop";
import TableCard from "../../components/ListPaging";
import { PLATFORM_INVOICE_STATUS_TEXT } from "../../lib/platformInvoiceStatus";
import { formatDateTime, formatVnd } from "../../lib/reportFormat";
import type { Paginated, PlatformInvoice, PlatformInvoiceStatus } from "../../types";
import { reviewReasonText } from "./invoiceReview";

const PAGE_SIZE = 12;
const STATUS_OPTIONS = (["PENDING", "PAID", "NEEDS_REVIEW", "FAILED"] as const).map((value) => ({ value, label: PLATFORM_INVOICE_STATUS_TEXT[value] }));

export default function PlatformInvoices() {
  const { message } = App.useApp();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<PlatformInvoiceStatus | undefined>(() => {
    const status = new URLSearchParams(window.location.search).get("status");
    return status === "NEEDS_REVIEW" || status === "PENDING" ? status : undefined;
  });
  const [data, setData] = useState<Paginated<PlatformInvoice>>();
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<PlatformInvoice>();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [stickyHeight, setStickyHeight] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await adminAnalyticsApi.invoices({ page, limit: PAGE_SIZE, search, status })); }
    catch (err) { showApiError(message.error, err, "Không tải được hoá đơn thuê bao"); }
    finally { setLoading(false); }
  }, [page, search, status, message]);

  useEffect(() => { void load(); }, [load]);

  const confirm = async () => {
    if (!selected || note.trim().length < 3) return;
    setSaving(true);
    try {
      await adminAnalyticsApi.confirmInvoice(selected.source, selected.id, note.trim());
      message.success("Đã xác nhận hoá đơn và cập nhật kỳ thuê bao");
      setSelected(undefined); setNote(""); await load();
    } catch (err) { showApiError(message.error, err, "Không xác nhận được hoá đơn"); }
    finally { setSaving(false); }
  };

  return <FillHeight>
    <StickyTop onHeight={setStickyHeight}>
    <SectionTitle
      large
      title="Hoá đơn thuê bao"
      sub="Theo dõi thanh toán kỳ đầu và gia hạn. Hoá đơn “Cần xem xét” là khoản khách đã trả nhưng hệ thống không tự kích hoạt được; rê chuột lên nhãn để xem lý do"
      extra={<Button icon={<RefreshCw size={15} />} onClick={() => void load()} loading={loading}>Làm mới</Button>}
    />
    <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
      <Input.Search allowClear placeholder="Mã hoá đơn, doanh nghiệp" style={{ width: 320 }} onSearch={(value) => { setSearch(value); setPage(1); }} />
      <Select allowClear placeholder="Tất cả trạng thái" style={{ width: 190 }} value={status} options={STATUS_OPTIONS} onChange={(value) => { setStatus(value); setPage(1); }} />
    </div>
    </Card>
    </StickyTop>
    <TableCard
      testId="invoices"
      unit="hoá đơn"
      fixedSize
      loading={loading}
      paging={{ total: data?.pagination.total ?? 0, current: data?.pagination.page ?? page, pageSize: PAGE_SIZE, onChange: (next) => setPage(next) }}
    >
    <Table<PlatformInvoice>
      rowKey={(row) => `${row.source}-${row.id}`}
      loading={loading}
      dataSource={data?.items ?? []}
      scroll={{ x: 1050 }}
      pagination={false}
      sticky={{ offsetHeader: stickyHeight }}
      locale={{ emptyText: search || status ? "Chưa có hoá đơn nào khớp" : <EmptyState icon={<ReceiptText size={24} />} title="Chưa có hoá đơn thuê bao nào" /> }}
      columns={[
        { title: "Doanh nghiệp", render: (_, row) => <><strong>{row.businessName}</strong><br /><Typography.Text type="secondary" style={{ fontSize: 12 }}>{row.businessCode}</Typography.Text></> },
        { title: "Loại", render: (_, row) => row.source === "REGISTRATION" ? "Kỳ đầu" : "Gia hạn" },
        { title: "Gói", dataIndex: "planName" },
        { title: "Số tiền", dataIndex: "amount", align: "right", render: (value: number) => formatVnd(value) },
        { title: "Trạng thái", dataIndex: "status", render: (value: PlatformInvoiceStatus, row) => <InvoiceStatus value={value} reason={row.reviewReason} /> },
        { title: "Tạo lúc", dataIndex: "createdAt", render: formatDateTime },
        { title: "Thanh toán lúc", dataIndex: "paidAt", render: formatDateTime },
        // BR-71: chỉ hoá đơn đã trả nhưng lệch mới cần Admin xác nhận; các dòng khác không có thao tác.
        {
          key: "action",
          width: 110,
          align: "right",
          render: (_, row) =>
            row.status === "NEEDS_REVIEW" ? (
              <Button size="small" type="primary" icon={<CheckCircle2 size={14} />} data-testid="confirm-invoice" onClick={() => { setSelected(row); setNote(""); }}>
                Xác nhận
              </Button>
            ) : null,
        },
      ]}
    />
    </TableCard>
    <FormModal
      title="Xác nhận hoá đơn cần đối chiếu"
      open={!!selected}
      onClose={() => { if (!saving) setSelected(undefined); }}
      closable={!saving}
      maskClosable={!saving}
      footer={<Button type="primary" loading={saving} disabled={note.trim().length < 3} onClick={() => void confirm()}>Xác nhận đã thu</Button>}
    >
      {selected && <>
        <Typography.Paragraph>Doanh nghiệp <strong>{selected.businessName}</strong> · {selected.planName} · <strong>{formatVnd(selected.amount)}</strong></Typography.Paragraph>
        <Typography.Paragraph type="secondary">Lý do hệ thống đưa vào kiểm tra: {reviewReasonText(selected.reviewReason)} Chỉ xác nhận sau khi đã đối chiếu khoản tiền với PayOS hoặc sao kê; xác nhận sẽ kích hoạt hoặc gia hạn đúng một kỳ.</Typography.Paragraph>
        <Typography.Text strong>Ghi chú đối chiếu bắt buộc</Typography.Text>
        <Input.TextArea aria-label="Ghi chú đối chiếu" rows={4} maxLength={1000} showCount value={note} onChange={(event) => setNote(event.target.value)} style={{ marginTop: 8 }} />
      </>}
    </FormModal>
  </FillHeight>;
}

function InvoiceStatus({ value, reason }: { value: PlatformInvoiceStatus; reason?: string | null }) {
  const colors: Record<PlatformInvoiceStatus, string> = { PENDING: "gold", PAID: "green", FAILED: "default", NEEDS_REVIEW: "red" };
  const tag = <Tag color={colors[value]} data-testid={`invoice-status-${value}`}>{PLATFORM_INVOICE_STATUS_TEXT[value]}</Tag>;
  return value === "NEEDS_REVIEW" ? <Tooltip title={`Khách đã trả, cần xác nhận: ${reviewReasonText(reason)}`}>{tag}</Tooltip> : tag;
}
