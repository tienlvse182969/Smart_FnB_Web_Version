import { planPriceLabel } from "../../lib/planPrice";
import { App, Table, Tag } from "antd";
import { Hourglass } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { platformStaffApi, type AwaitingActivation } from "../../api/platformStaff";
import { showApiError } from "../../api";
import { formatDateTime, formatVnd } from "../../lib/reportFormat";
import { palette } from "../../theme";
import { APPROVAL_WARN_DAYS, approvalDaysLeft } from "../../lib/registrationStatus";
import { EmptyState } from "../../components/bits";
import TableCard from "../../components/ListPaging";

const PAGE_SIZE = 10;
const SOON_MS = 48 * 60 * 60_000;

/** Trạng thái QR kỳ đầu: "đã tạo QR" là đã sinh link PayOS, KHÔNG phải đã thanh toán. */
export function qrLabel(qr: AwaitingActivation["firstPeriodQr"]): { text: string; color: string } {
  if (qr.paid) return { text: "Đã thanh toán — đang kích hoạt", color: "success" };
  if (qr.needsReview) return { text: "Thanh toán lệch — chờ Admin xác nhận", color: "warning" };
  if (qr.created) return { text: "Đã tạo QR, chưa thanh toán", color: "processing" };
  return { text: "Chưa tạo QR", color: "default" };
}

/** Hạn duyệt: còn X ngày, đỏ khi ≤ 3 ngày hoặc đã quá hạn. Hồ sơ duyệt trước khi có quy tắc này không có hạn. */
export function approvalLabel(row: Pick<AwaitingActivation, "approvalExpiresAt">, now = Date.now()): { text: string; danger: boolean } | null {
  const days = approvalDaysLeft(row.approvalExpiresAt, now);
  if (days === null) return null;
  if (days === 0) return { text: "Đã quá hạn duyệt", danger: true };
  return { text: `Còn ${days} ngày`, danger: days <= APPROVAL_WARN_DAYS };
}

/** Trạng thái email kích hoạt hoặc email nhắc gần nhất (BE gộp cả hai). */
export function emailLabel(delivery: AwaitingActivation["emailDelivery"]): { text: string; color: string; hint?: string } | null {
  if (!delivery) return null;
  if (delivery.status === "SENT") return { text: "Đã gửi", color: "success" };
  if (delivery.status === "FAILED") return { text: "Chưa gửi được", color: "error", hint: delivery.attempts > 0 ? `Đã thử ${delivery.attempts} lần` : undefined };
  return { text: "Đang chờ gửi", color: "default" };
}

function linkLabel(row: AwaitingActivation) {
  if (row.linkExpired) return <Tag color="error">Link đã hết hạn</Tag>;
  const left = row.activationExpiresAt ? new Date(row.activationExpiresAt).getTime() - Date.now() : 0;
  return left < SOON_MS ? <Tag color="warning">Sắp hết hạn</Tag> : null;
}

/**
 * PS-01 / 30.3 "Đã duyệt — chờ kích hoạt": để Platform Staff chủ động liên hệ khách sắp hết hạn link.
 * Chỉ dữ liệu hồ sơ và thanh toán nền tảng (BR-07). Bấm một dòng để mở chi tiết (đổi gói, gửi lại link — bắt buộc ghi chú).
 */
export default function AwaitingActivationTable({ search, reloadKey, onOpen, stickyHeight }: { search?: string; reloadKey?: unknown; onOpen: (id: string) => void; /** Có = trang riêng: bảng nằm trong `TableCard` (chân dính đáy) và tiêu đề cột dính dưới khối đầu trang cao `stickyHeight`. Không có = thẻ nhúng như cũ. */ stickyHeight?: number }) {
  const { message } = App.useApp();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Awaited<ReturnType<typeof platformStaffApi.listAwaitingActivation>>>();
  const [loading, setLoading] = useState(false);

  useEffect(() => { setPage(1); }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await platformStaffApi.listAwaitingActivation({ page, limit: PAGE_SIZE, search })); }
    catch (err) { showApiError(message.error, err, "Không tải được danh sách chờ kích hoạt"); }
    finally { setLoading(false); }
  }, [page, search, message]);
  useEffect(() => { void load(); }, [load, reloadKey]);

  const standalone = stickyHeight !== undefined;
  const table = (
    <Table<AwaitingActivation>
      data-testid="awaiting-activation"
      rowKey="id"
      size="middle"
      loading={loading}
      dataSource={data?.items ?? []}
      scroll={{ x: 1240 }}
      pagination={standalone ? false : { current: data?.pagination.page ?? page, pageSize: PAGE_SIZE, total: data?.pagination.total ?? 0, showSizeChanger: false, onChange: setPage }}
      sticky={standalone ? { offsetHeader: stickyHeight } : undefined}
      onRow={(r) => ({ onClick: () => onOpen(r.id), style: { cursor: "pointer" } })}
      locale={{ emptyText: !standalone ? "Không có hồ sơ nào đang chờ kích hoạt" : search ? "Chưa có hồ sơ nào khớp" : <EmptyState icon={<Hourglass size={24} />} title="Không có hồ sơ nào đang chờ kích hoạt" /> }}
      columns={[
        { title: "Hồ sơ", render: (_, r) => <div><div style={{ fontWeight: 600 }}>{r.businessName}</div><div style={{ fontSize: 12, color: palette.textSubtle }}>{r.applicationCode} · {r.representativeName}</div><div style={{ fontSize: 12, color: palette.textSubtle }}>{r.representativeEmail} · {r.representativePhone}</div></div> },
        { title: "Gói", render: (_, r) => r.approvedPlan ? <div>{r.approvedPlan.name}<div style={{ fontSize: 12, color: palette.textSubtle }}>{planPriceLabel(r.approvedPlan)}</div></div> : "—" },
        { title: "Gửi link", render: (_, r) => (r.activationSentAt ? formatDateTime(r.activationSentAt) : "—") },
        { title: "Hạn link", render: (_, r) => <div>{r.activationExpiresAt ? formatDateTime(r.activationExpiresAt) : "—"}<div>{linkLabel(r)}</div></div> },
        { title: "Hạn duyệt", render: (_, r) => { const a = approvalLabel(r); return a ? <div><span data-testid="approval-left" style={{ color: a.danger ? palette.error.text : undefined, fontWeight: a.danger ? 600 : undefined }}>{a.text}</span><div style={{ fontSize: 12, color: palette.textSubtle }}>{formatDateTime(r.approvalExpiresAt)}</div></div> : "—"; } },
        { title: "Mở link gần nhất", render: (_, r) => (r.activationLastOpenedAt ? formatDateTime(r.activationLastOpenedAt) : <span style={{ color: palette.textSubtle }}>Chưa mở</span>) },
        { title: "Email", render: (_, r) => { const e = emailLabel(r.emailDelivery); return e ? <div><Tag color={e.color}>{e.text}</Tag>{(e.hint || r.emailDelivery?.sentAt) && <div style={{ fontSize: 12, color: palette.textSubtle }}>{e.hint ?? formatDateTime(r.emailDelivery?.sentAt)}</div>}</div> : "—"; } },
        { title: "QR kỳ đầu", render: (_, r) => { const q = qrLabel(r.firstPeriodQr); return <div><Tag color={q.color}>{q.text}</Tag>{r.firstPeriodQr.createdAt && <div style={{ fontSize: 12, color: palette.textSubtle }}>{formatDateTime(r.firstPeriodQr.createdAt)}</div>}</div>; } },
      ]}
    />
  );
  return standalone ? (
    <TableCard testId="awaiting" unit="hồ sơ" fixedSize loading={loading} paging={{ total: data?.pagination.total ?? 0, current: data?.pagination.page ?? page, pageSize: PAGE_SIZE, onChange: (next) => setPage(next) }}>
      {table}
    </TableCard>
  ) : (
    table
  );
}
