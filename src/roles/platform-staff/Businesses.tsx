import { App, Button, Card, Input, Select, Table, Typography } from "antd";
import { Building2 } from "lucide-react";
import FormModal from "../../components/FormModal";
import { palette } from "../../theme";
import { useCallback, useEffect, useMemo, useState } from "react";
import { platformStaffApi } from "../../api/platformStaff";
import { showApiError } from "../../api";
import type { Business, Paginated, ServicePlan } from "../../types";
import { formatDateTime, formatVnd } from "../../lib/reportFormat";
import { Field, SubscriptionChip, dash, dateLabel } from "../admin/adminUi";
import { EmptyState, SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import StickyTop from "../../components/StickyTop";
import TableCard from "../../components/ListPaging";
import { usageLabel } from "../../lib/usageLabel";
import InvoiceStatusTag from "../admin/InvoiceStatusTag";
import NextPeriodPanel, { supportAdapter } from "../owner/NextPeriodPanel";
import { reviewReasonText } from "../admin/invoiceReview";

export default function PlatformBusinesses() {
  const { message, modal } = App.useApp();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [data, setData] = useState<Paginated<Business>>();
  const [selected, setSelected] = useState<Business>();
  const [loading, setLoading] = useState(false);
  const [plans, setPlans] = useState<ServicePlan[]>([]);
  const [billing, setBilling] = useState<Awaited<ReturnType<typeof platformStaffApi.getBusinessBilling>>>();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [stickyHeight, setStickyHeight] = useState(0);
  const [resetOwnerId, setResetOwnerId] = useState<string>();
  const [resetNote, setResetNote] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await platformStaffApi.listBusinesses({ page, limit: 10, search })); }
    catch (err) { showApiError(message.error, err, "Không tải được doanh nghiệp"); }
    finally { setLoading(false); }
  }, [page, search, message]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void platformStaffApi.listPlans().then(setPlans).catch(() => undefined); }, []);

  const openBusiness = async (row: Business) => {
    setSelected(row); setBilling(undefined); setNote(""); setResetNote(""); setResetOwnerId(row.owners[0]?.id);
    try { const [detail, bills] = await Promise.all([platformStaffApi.getBusiness(row.id), platformStaffApi.getBusinessBilling(row.id)]); setSelected(detail); setBilling(bills); }
    catch (err) { showApiError(message.error, err, "Không tải được thông tin hỗ trợ"); }
  };

  const nextAdapter = useMemo(() => (selected ? supportAdapter("/platform-staff", selected.id) : null), [selected?.id]);
  const afterNextSaved = async () => {
    if (!selected) return;
    const [detail, bills] = await Promise.all([platformStaffApi.getBusiness(selected.id), platformStaffApi.getBusinessBilling(selected.id)]);
    setSelected(detail); setBilling(bills); await load();
  };

  const support = async (action: "resend" | "recheck", checkoutId?: string) => {
    if (!selected) return;
    if (note.trim().length < 3) { message.warning("Nhập ghi chú ít nhất 3 ký tự"); return; }
    setBusy(true);
    try {
      if (action === "resend") await platformStaffApi.resendInvoice(selected.id, note);
      else await platformStaffApi.recheckPayment(selected.id, checkoutId!, note);
      const [detail, bills] = await Promise.all([platformStaffApi.getBusiness(selected.id), platformStaffApi.getBusinessBilling(selected.id)]);
      setSelected(detail); setBilling(bills); setNote(""); await load(); message.success("Đã ghi nhận thao tác hỗ trợ");
    } catch (err) { showApiError(message.error, err, "Không thực hiện được thao tác hỗ trợ"); }
    finally { setBusy(false); }
  };

  const resetOwner = selected?.owners.find((o) => o.id === resetOwnerId) ?? selected?.owners[0];
  /** PS-01/BR-56: chỉ sau khi đã gọi xác minh Brand Manager ngoài hệ thống. */
  const resetBrandManager = () => {
    if (!resetOwner) return;
    if (resetNote.trim().length < 3) { message.warning("Nhập ghi chú yêu cầu ít nhất 3 ký tự"); return; }
    modal.confirm({
      title: "Đặt lại mật khẩu quản lý toàn chuỗi?",
      content: `Mật khẩu hiện tại và mọi phiên đăng nhập của ${resetOwner.name} bị vô hiệu ngay. Link đặt mật khẩu mới (24 giờ) chỉ gửi tới ${resetOwner.email}.`,
      okText: "Đặt lại",
      okButtonProps: { danger: true },
      onOk: async () => {
        setResetBusy(true);
        try {
          const result = await platformStaffApi.resetOwnerPassword(resetOwner.id, resetNote);
          setResetNote("");
          if (result.emailStatus === "SENT") {
            message.success(`Đã gửi link đặt mật khẩu tới ${result.recipient}, hiệu lực tới ${formatDateTime(result.expiresAt)}`);
          } else if (result.emailStatus === "FAILED") {
            message.error(`Chưa gửi được email tới ${result.recipient}. Tài khoản đã bị vô hiệu hoá; hãy kiểm tra cấu hình email và gửi lại link.`);
          } else {
            message.warning(`Email tới ${result.recipient} đang chờ gửi. Tài khoản đã bị vô hiệu hoá; hãy kiểm tra trạng thái gửi trước khi báo cho quản lý toàn chuỗi.`);
          }
        } catch (err) { showApiError(message.error, err, "Không đặt lại được mật khẩu"); }
        finally { setResetBusy(false); }
      },
    });
  };

  const canResend = billing?.checkouts.some((checkout) => checkout.status === "PENDING" && !!checkout.checkoutUrl && Date.now() - new Date(checkout.createdAt).getTime() < 15 * 60_000) ?? false;

  return <FillHeight>
    <StickyTop onHeight={setStickyHeight}>
    <SectionTitle large title="Doanh nghiệp thuê bao" sub="Thông tin gói và mức sử dụng tổng hợp để hỗ trợ khách hàng" />
    <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
      <Input.Search allowClear placeholder="Tìm theo mã hoặc tên doanh nghiệp" style={{ maxWidth: 360 }} onSearch={(value) => { setSearch(value); setPage(1); }} />
    </Card>
    </StickyTop>
    <TableCard testId="businesses" unit="doanh nghiệp" fixedSize loading={loading} paging={{ total: data?.pagination.total ?? 0, current: data?.pagination.page ?? page, pageSize: 10, onChange: (next) => setPage(next) }}>
    <Table<Business> rowKey="id" size="middle" loading={loading} dataSource={data?.items ?? []} scroll={{ x: 980 }} onRow={(row) => ({ onClick: () => void openBusiness(row), style: { cursor: "pointer" } })} locale={{ emptyText: search ? "Chưa có doanh nghiệp nào khớp" : <EmptyState icon={<Building2 size={24} />} title="Chưa có doanh nghiệp nào" description="Doanh nghiệp xuất hiện sau khi hồ sơ đăng ký được kích hoạt." /> }} pagination={false} sticky={{ offsetHeader: stickyHeight }} columns={[
      { title: "Doanh nghiệp", render: (_, row) => <><strong>{row.name}</strong><br /><small>{row.code}</small></> },
      { title: "Người đại diện", render: (_, row) => dash(row.representativeName) },
      { title: "Gói", render: (_, row) => dash(row.subscription?.plan.name) },
      { title: "Trạng thái", render: (_, row) => row.subscription ? <SubscriptionChip state={row.subscription.state} /> : "—" },
      { title: "Hết hạn", render: (_, row) => dateLabel(row.subscription?.expiresAt) },
      { title: "Chi nhánh", align: "right", render: (_, row) => usageLabel(row.usage.branchCount, row.usage.branchLimit ?? row.subscription?.plan.maxBranches) },
      { title: "Tài khoản", align: "right", render: (_, row) => usageLabel(row.usage.accountCount, row.usage.accountLimit ?? row.subscription?.plan.maxAccounts) },
      { title: "Đơn trong tháng", align: "right", render: (_, row) => row.usage.monthlyOrderCount },
    ]} />
    </TableCard>
    <FormModal title={selected?.name ?? "Doanh nghiệp"} open={!!selected} onClose={() => { setSelected(undefined); setBilling(undefined); }} width={480}
    >
      {selected && <>
        <div style={{ marginBottom: 14 }}>{selected.subscription ? <SubscriptionChip state={selected.subscription.state} /> : "Chưa có thuê bao"}</div>
        <Field label="Mã doanh nghiệp">{selected.code}</Field>
        <Field label="Mã số thuế">{dash(selected.taxCode)}</Field>
        <Field label="Người đại diện">{dash(selected.representativeName)}</Field>
        <Field label="Email">{dash(selected.representativeEmail)}</Field>
        <Field label="Điện thoại">{dash(selected.representativePhone)}</Field>
        <Field label="Tạo lúc">{formatDateTime(selected.createdAt)}</Field>
        <Typography.Text type="secondary" style={{ display: "block", margin: "18px 0 12px", fontWeight: 600, fontSize: 12 }}>GÓI VÀ HẠN MỨC</Typography.Text>
        <Field label="Gói hiện tại">{dash(selected.subscription?.plan.name)}</Field>
        <Field label="Phí tháng">{selected.subscription ? formatVnd(selected.subscription.monthlyPrice) : "—"}</Field>
        <Field label="Hết hạn">{dateLabel(selected.subscription?.expiresAt)}</Field>
        <Field label="Gói kỳ sau">{selected.subscription?.nextPlan?.name ?? "Giữ gói hiện tại"}</Field>
        <Field label="Mua thêm đang có">{selected.usage.activeExtraBranches ?? 0} chi nhánh · {selected.usage.activeAccountPacks ?? 0} gói tài khoản</Field>
        <Field label="Chi nhánh">{usageLabel(selected.usage.branchCount, selected.usage.branchLimit ?? selected.subscription?.plan.maxBranches)}</Field>
        <Field label="Tài khoản">{usageLabel(selected.usage.accountCount, selected.usage.accountLimit ?? selected.subscription?.plan.maxAccounts)}</Field>
        <Field label="Số đơn tháng này">{selected.usage.monthlyOrderCount}</Field>
        <div style={{ marginTop: 22, display: "grid", gap: 10 }}>
          <Typography.Title level={5}>Hỗ trợ thuê bao</Typography.Title>
          <Input.TextArea placeholder="Ghi chú hỗ trợ bắt buộc" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} />
          <Button loading={busy} disabled={!canResend || note.trim().length < 3} onClick={() => void support("resend")}>Gửi lại hoá đơn PayOS đang chờ</Button>
        </div>
        <div data-testid="bm-reset" style={{ marginTop: 22, display: "grid", gap: 10 }}>
          <Typography.Title level={5}>Đặt lại mật khẩu quản lý toàn chuỗi</Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>Dùng khi quản lý toàn chuỗi báo quên mật khẩu, sau khi đã gọi xác minh. Hệ thống không hiện mật khẩu; quản lý toàn chuỗi tự đặt mật khẩu mới từ link trong email.</Typography.Text>
          {selected.owners.length > 1 && <Select value={resetOwner?.id} onChange={setResetOwnerId} options={selected.owners.map((o) => ({ value: o.id, label: `${o.name} · ${o.email}` }))} />}
          {resetOwner ? <div style={{ fontSize: 13 }}>Quản lý toàn chuỗi: <b>{resetOwner.name}</b> · {resetOwner.email}</div> : <Typography.Text type="secondary">Doanh nghiệp chưa có tài khoản quản lý toàn chuỗi.</Typography.Text>}
          <Input.TextArea data-testid="bm-reset-note" placeholder="Ghi chú yêu cầu bắt buộc (VD: đã gọi số đăng ký, BM xác nhận quên mật khẩu)" value={resetNote} onChange={(e) => setResetNote(e.target.value)} rows={2} maxLength={1000} />
          <Button danger data-testid="bm-reset-submit" loading={resetBusy} disabled={!resetOwner || resetNote.trim().length < 3} onClick={resetBrandManager}>Đặt lại mật khẩu quản lý toàn chuỗi</Button>
        </div>
        {selected.subscription && selected.subscription.plan.code !== "TRIAL" && nextAdapter && (
          <>
            <Typography.Title level={5} style={{ marginTop: 24 }}>Gói và mua thêm cho kỳ tới (theo yêu cầu khách)</Typography.Title>
            <NextPeriodPanel key={selected.id} adapter={nextAdapter} catalog={plans} requireNote onSaved={afterNextSaved} />
          </>
        )}
        <Typography.Title level={5} style={{ marginTop: 24 }}>Lịch sử thanh toán nền tảng</Typography.Title>
        {billing?.checkouts.length ? billing.checkouts.map((checkout) => <div key={checkout.id} style={{ borderTop: `1px solid ${palette.line}`, padding: "12px 0", fontSize: 13 }}>
          {formatDateTime(checkout.createdAt)} · {formatVnd(Number(checkout.amount))} · <InvoiceStatusTag value={checkout.status} reason={checkout.reviewReason} />
          {checkout.reviewReason && <div>{reviewReasonText(checkout.reviewReason)}</div>}
          <div style={{ marginTop: 6 }}><Button size="small" loading={busy} disabled={note.trim().length < 3 || !["PENDING", "NEEDS_REVIEW"].includes(checkout.status)} onClick={() => void support("recheck", checkout.id)}>Kiểm tra lại với PayOS</Button></div>
        </div>) : <Typography.Text type="secondary">Chưa có thanh toán nền tảng.</Typography.Text>}
      </>}
    </FormModal>
  </FillHeight>;
}
