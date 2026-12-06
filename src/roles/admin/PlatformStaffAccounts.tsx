import { App, Button, Input, Space, Table, Tag } from "antd";
import { UsersRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { request } from "../../api/http/client";
import { showApiError } from "../../api";
import { formatDateTime } from "../../lib/reportFormat";
import RemoveAccountModal from "../../components/RemoveAccountModal";
import AccountIdentity from "../../components/AccountIdentity";
import { EmptyState, SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import FormModal from "../../components/FormModal";
import StickyTop from "../../components/StickyTop";
import TableCard, { useListPaging } from "../../components/ListPaging";
import { Chip } from "./adminUi";
import type { AccountRemovalMode, AccountRemovalPreview } from "../../types";

const removalPreview = (id: string) => request<AccountRemovalPreview>(`/admin/platform-staff-accounts/${id}/removal`);

type Staff = { id: string; email: string; status: "ACTIVE" | "INACTIVE" | "SUSPENDED"; staffInvitationState: string | null; emailVerifiedAt: string | null; emailSendStatus?: "PENDING" | "SENT" | "FAILED" | null; emailSentAt?: string | null; invitationExpiresAt: string | null; createdAt: string; lastLoginAt: string | null };
type EmailResult = { emailStatus: "SENT" | "PENDING" | "FAILED" };

export default function PlatformStaffAccounts() {
  const { message, modal } = App.useApp();
  const [rows, setRows] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [stickyHeight, setStickyHeight] = useState(0);
  const { pageItems, paging } = useListPaging(rows);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; label: string } | null>(null);
  const removeAccount = useCallback(
    (id: string, reason: string) => request<{ mode: AccountRemovalMode }>(`/admin/platform-staff-accounts/${id}/remove`, { method: "POST", body: { note: reason } }),
    [],
  );
  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await request<Staff[]>("/admin/platform-staff-accounts")); }
    catch (err) { showApiError(message.error, err, "Không tải được tài khoản Staff"); }
    finally { setLoading(false); }
  }, [message]);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    if (!email.trim() || note.trim().length < 3) { message.warning("Nhập email và ghi chú ít nhất 3 ký tự"); return; }
    setBusy(true);
    try { const result = await request<EmailResult>("/admin/platform-staff-accounts", { method: "POST", body: { email: email.trim(), note: note.trim() } }); setOpen(false); setEmail(""); setNote(""); if (result.emailStatus === "SENT") message.success("Đã gửi link đặt mật khẩu cho Staff"); else message.warning("Đã tạo tài khoản nhưng email chưa gửi thành công. Hãy gửi lại link."); await load(); }
    catch (err) { showApiError(message.error, err, "Không tạo được tài khoản"); }
    finally { setBusy(false); }
  };

  const act = (staff: Staff, action: "lock" | "unlock" | "reset-password") => {
    let value = "";
    modal.confirm({ title: action === "lock" ? "Khoá tài khoản" : action === "unlock" ? "Mở khoá tài khoản" : staff.emailVerifiedAt ? "Gửi link đặt lại mật khẩu" : "Gửi lại link đặt mật khẩu", content: <><p>{staff.email}</p><Input.TextArea placeholder="Ghi chú bắt buộc" onChange={(e) => { value = e.target.value; }} /></>, onOk: async () => {
      if (value.trim().length < 3) { message.warning("Nhập ghi chú ít nhất 3 ký tự"); throw new Error("Missing note"); }
      try { const result = await request<EmailResult>(`/admin/platform-staff-accounts/${staff.id}/${action}`, { method: "POST", body: { note: value.trim() } }); if (action === "reset-password" && result.emailStatus !== "SENT") message.warning("Link đã được tạo nhưng email chưa gửi thành công. Hãy thử gửi lại."); else message.success(action === "reset-password" ? "Đã gửi link đặt mật khẩu" : "Đã cập nhật tài khoản"); await load(); }
      catch (err) { showApiError(message.error, err, "Không cập nhật được tài khoản"); throw err; }
    } });
  };

  return <FillHeight>
    <StickyTop onHeight={setStickyHeight}>
      <SectionTitle large title="Platform Staff" sub="Admin mời qua email; Staff tự đặt mật khẩu trước khi đăng nhập." extra={<Button type="primary" onClick={() => setOpen(true)}>Tạo tài khoản</Button>} />
    </StickyTop>
    <TableCard paging={paging} unit="tài khoản" testId="platform-staff" loading={loading}>
    <Table<Staff> rowKey="id" loading={loading} dataSource={pageItems} pagination={false} sticky={{ offsetHeader: stickyHeight }} scroll={{ x: 700 }} locale={{ emptyText: <EmptyState icon={<UsersRound size={24} />} title="Chưa có tài khoản Platform Staff nào" description="Mời Platform Staff qua email để họ hỗ trợ khách hàng." actionNode={<Button type="primary" onClick={() => setOpen(true)}>Tạo tài khoản</Button>} /> }} columns={[
      { title: "Tài khoản", render: (_, row) => <AccountIdentity email={row.email}>{(row.emailSendStatus === "FAILED" || row.emailSendStatus === "PENDING") && <Tag color="warning">Chưa gửi được email</Tag>}</AccountIdentity> },
      { title: "Trạng thái", render: (_, row) => <Chip tone={row.status === "ACTIVE" ? "success" : row.status === "INACTIVE" ? "warning" : "error"}>{row.status === "ACTIVE" ? "Hoạt động" : row.status === "INACTIVE" ? "Chờ kích hoạt" : "Bị khoá"}</Chip> },
      { title: "Xác nhận email", render: (_, row) => row.emailVerifiedAt ? `Đã xác nhận · ${formatDateTime(row.emailVerifiedAt)}` : `Chờ đặt mật khẩu · hạn ${row.invitationExpiresAt ? formatDateTime(row.invitationExpiresAt) : "—"}` },
      { title: "Đăng nhập gần nhất", render: (_, row) => row.lastLoginAt ? formatDateTime(row.lastLoginAt) : "—" },
      { title: "Thao tác", render: (_, row) => <Space><Button size="small" onClick={() => act(row, row.status === "SUSPENDED" ? "unlock" : "lock")}>{row.status === "SUSPENDED" ? "Mở khoá" : "Khoá"}</Button><Button size="small" disabled={row.status === "SUSPENDED"} onClick={() => act(row, "reset-password")}>{row.emailVerifiedAt ? "Đặt lại mật khẩu" : "Gửi lại link"}</Button>{(row.status === "SUSPENDED" || row.staffInvitationState === "CANCELLED") && <Button size="small" danger data-testid={`remove-staff-${row.id}`} onClick={() => setRemoveTarget({ id: row.id, label: row.email })}>Xoá</Button>}</Space> },
    ]} />
    </TableCard>
    <RemoveAccountModal
      target={removeTarget}
      loadPreview={removalPreview}
      submit={removeAccount}
      onClose={() => setRemoveTarget(null)}
      onRemoved={async (mode) => {
        setRemoveTarget(null);
        message.success(mode === "DELETE" ? "Đã xoá hẳn tài khoản; email có thể được mời lại" : "Đã ẩn danh tài khoản: lịch sử được giữ, email đã được giải phóng");
        await load();
      }}
    />
    <FormModal
      title="Tạo Platform Staff"
      open={open}
      onClose={() => { if (!busy) setOpen(false); }}
      closable={!busy}
      maskClosable={!busy}
      footer={<Button type="primary" htmlType="submit" form="platform-staff-create-form" loading={busy}>Tạo và gửi email</Button>}
    >
      <form id="platform-staff-create-form" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <Input placeholder="Email Staff" aria-label="Email Staff" value={email} onChange={(e) => setEmail(e.target.value)} style={{ marginBottom: 12 }} />
        <Input.TextArea placeholder="Ghi chú tạo tài khoản" aria-label="Ghi chú tạo tài khoản" value={note} onChange={(e) => setNote(e.target.value)} />
      </form>
    </FormModal>
  </FillHeight>;
}
