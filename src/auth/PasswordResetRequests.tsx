import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { Alert, App, Button, Input, Space, Table, Tag, Typography } from "antd";
import { KeyRound } from "lucide-react";
import { EmptyState, SectionTitle } from "../components/bits";
import FormModal from "../components/FormModal";
import FillHeight from "../components/FillHeight";
import AccountIdentity from "../components/AccountIdentity";
import StickyTop from "../components/StickyTop";
import TableCard, { useListPaging } from "../components/ListPaging";
import { ApiError } from "../api/http/errors";
import { request } from "../api/http/client";
import { modeOf } from "../api/flags";
import { describeApiError, showApiError } from "../api";
import { formatDateTime } from "../lib/reportFormat";
import { palette, type StatusColorKey } from "../theme";
import { Chip } from "../roles/admin/adminUi";
import { subscribeOperations } from "../api/realtime/operations";

export type ResetRequest = {
  id: string;
  status: "PENDING" | "RESET" | "REJECTED" | "EXPIRED";
  createdAt: string;
  expiresAt: string;
  user: { email: string; status: string; emailSendStatus?: "PENDING" | "SENT" | "FAILED" | null; role: { code: string }; employee?: { firstName: string; lastName: string } | null; owner?: { firstName: string; lastName: string } | null };
  handledByName?: string | null;
};

/** Tên vai trò theo đặc tả (mục 2), không hiện mã BE. */
export const RESET_ROLE_LABEL: Record<string, string> = {
  MANAGER: "Quản lý cửa hàng",
  OWNER: "Quản lý toàn chuỗi",
  PLATFORM_STAFF: "Platform Staff",
};

const STATUS_LABEL: Record<ResetRequest["status"], { text: string; tone: StatusColorKey }> = {
  PENDING: { text: "Chờ xử lý", tone: "warning" },
  RESET: { text: "Đã đặt lại", tone: "success" },
  REJECTED: { text: "Bị từ chối", tone: "neutral" },
  EXPIRED: { text: "Hết hạn", tone: "neutral" },
};

/** BE trả 409 "Đã được <tên người xử lý> xử lý" khi người khác chốt trước (22.8): hiện nguyên câu đó. */
export const alreadyHandledMessage = (error: unknown): string | null =>
  error instanceof ApiError && error.status === 409 && /^Đã được .+ xử lý$/.test(error.message.trim()) ? error.message.trim() : null;

type ResolveResult = { status: "RESET" | "REJECTED"; emailStatus?: "PENDING" | "SENT" | "FAILED" | null };
const emailResult = (status?: "PENDING" | "SENT" | "FAILED" | null) => status === "SENT" ? "Đã gửi link đặt mật khẩu" : "Chưa gửi được email. Hãy kiểm tra cấu hình và gửi lại.";

export default function PasswordResetRequests() {
  const pendingOnly = new URLSearchParams(useLocation().search).get("status") === "PENDING";
  const { message } = App.useApp();
  const [rows, setRows] = useState<ResetRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState<ResetRequest | null>(null);
  const [decision, setDecision] = useState<"approve" | "reject">("approve");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const isMock = modeOf("auth") === "mock";

  const load = useCallback(async () => {
    if (isMock) { setRows([]); return; }
    setLoading(true);
    try {
      setRows(await request<ResetRequest[]>(pendingOnly ? "/password-reset-requests?status=PENDING" : "/password-reset-requests"));
      setLoadError(null);
    } catch (error) {
      setLoadError(describeApiError(error));
    } finally { setLoading(false); }
  }, [isMock, pendingOnly]);

  useEffect(() => { void load(); const timer = window.setInterval(() => void load(), 15000); return () => window.clearInterval(timer); }, [load]);
  useEffect(() => {
    if (isMock) return;
    return subscribeOperations({ onEvent: (event) => { if (event.type.startsWith("password-reset.")) void load(); }, onStatus: (status, info) => { if (status === "connected" && info.reconnected) void load(); } });
  }, [isMock, load]);

  const resolve = async (item: ResetRequest, action: "approve" | "reject", rejectionNote?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await request<ResolveResult>(`/password-reset-requests/${item.id}/${action}`, { method: "POST", ...(action === "reject" ? { body: { note: rejectionNote?.trim() } } : {}) });
      if (action === "approve" && result.emailStatus !== "SENT") message.warning(emailResult(result.emailStatus));
      else message.success(action === "approve" ? emailResult(result.emailStatus) : "Đã từ chối yêu cầu");
      setActive(null); setNote(""); await load();
    } catch (error) {
      const handled = alreadyHandledMessage(error);
      if (handled) { message.warning(handled); setActive(null); setNote(""); }
      else showApiError(message.error, error, "Không xử lý được yêu cầu");
      await load();
    } finally { setBusy(false); }
  };

  const resend = async (item: ResetRequest) => {
    if (busy) return;
    setBusy(true);
    try { const result = await request<{ emailStatus?: "PENDING" | "SENT" | "FAILED" }>(`/password-reset-requests/${item.id}/resend`, { method: "POST" }); if (result.emailStatus === "SENT") message.success("Đã gửi lại link đặt mật khẩu"); else message.warning(emailResult(result.emailStatus)); await load(); }
    catch (error) { showApiError(message.error, error, "Không gửi lại được email"); }
    finally { setBusy(false); }
  };

  const nameOf = (item: ResetRequest) =>
    [item.user.owner?.firstName ?? item.user.employee?.firstName, item.user.owner?.lastName ?? item.user.employee?.lastName].filter(Boolean).join(" ") || item.user.email;

  const actions = (item: ResetRequest) => {
    if (item.status === "RESET" && item.user.status === "INACTIVE") return <><Button disabled={busy} onClick={() => void resend(item)}>Gửi lại email</Button><div data-testid="reset-handled-by">{item.handledByName ?? "—"}</div></>;
    if (item.status !== "PENDING") return <span data-testid="reset-handled-by">{item.handledByName ?? "—"}</span>;
    const locked = item.user.status !== "ACTIVE";
    return (
      <Space direction="vertical" size={4}>
        <Space>
          {!locked && <Button type="primary" disabled={busy} onClick={() => { setDecision("approve"); setActive(item); }}>Đặt lại</Button>}
          <Button danger disabled={busy} onClick={() => { setDecision("reject"); setActive(item); setNote(""); }}>Từ chối</Button>
        </Space>
        {locked && <span data-testid="reset-locked-note" style={{ fontSize: 12, color: palette.textMuted }}>Tài khoản đang bị khoá, chỉ có thể từ chối</span>}
      </Space>
    );
  };

  const [stickyHeight, setStickyHeight] = useState(0);
  const { pageItems, paging } = useListPaging(rows);

  return <FillHeight>
  <StickyTop onHeight={setStickyHeight}>
  <SectionTitle
    large
    title={pendingOnly ? "Yêu cầu đặt lại mật khẩu đang chờ" : "Yêu cầu đặt lại mật khẩu"}
    sub="Xác minh người yêu cầu qua điện thoại hoặc trực tiếp trước khi đặt lại. Link chỉ được gửi tới email của tài khoản."
    extra={<Button onClick={() => void load()} loading={loading}>Làm mới</Button>}
  />
  </StickyTop>
    {loadError && (
      <Alert
        data-testid="reset-load-error"
        type="error"
        showIcon
        style={{ marginBottom: 16 }}
        message="Không tải được yêu cầu đặt lại mật khẩu"
        description={loadError}
        action={<Button size="small" onClick={() => void load()}>Thử lại</Button>}
      />
    )}
    <TableCard paging={paging} unit="yêu cầu" testId="reset-requests" loading={loading}>
    <Table rowKey="id" dataSource={pageItems} loading={loading && rows.length === 0} pagination={false} sticky={{ offsetHeader: stickyHeight }}
      locale={{ emptyText: loadError ? <span style={{ color: palette.textMuted }}>Không tải được danh sách</span> : <EmptyState icon={<KeyRound size={24} />} title="Chưa có yêu cầu đặt lại mật khẩu nào" description="Khi có người quên mật khẩu, yêu cầu sẽ hiện ở đây để bạn xử lý." /> }}
      columns={[
        { title: "Tài khoản", render: (_, item) => <AccountIdentity name={nameOf(item)} email={item.user.email}>{(item.user.emailSendStatus === "FAILED" || item.user.emailSendStatus === "PENDING") && <Tag color="warning">Chưa gửi được email</Tag>}</AccountIdentity> },
        { title: "Vai trò", render: (_, item) => RESET_ROLE_LABEL[item.user.role.code] ?? item.user.role.code },
        { title: "Gửi lúc", render: (_, item) => formatDateTime(item.createdAt) },
        { title: "Hạn xử lý", render: (_, item) => item.status === "PENDING" ? formatDateTime(item.expiresAt) : "—" },
        { title: "Trạng thái", render: (_, item) => <Chip tone={STATUS_LABEL[item.status].tone}>{STATUS_LABEL[item.status].text}</Chip> },
        { title: "Xử lý", render: (_, item) => actions(item) },
      ]} />
    </TableCard>
    <FormModal
      title={`Xử lý yêu cầu của ${active?.user.email ?? ""}`}
      open={!!active}
      onClose={() => { if (!busy) setActive(null); }}
      closable={!busy}
      maskClosable={!busy}
      destroyOnHidden
      footer={decision === "approve"
        ? <Button type="primary" loading={busy} onClick={() => active && void resolve(active, "approve")}>Xác nhận đặt lại và gửi email</Button>
        : <Button danger disabled={!note.trim()} loading={busy} onClick={() => active && void resolve(active, "reject", note)}>Từ chối yêu cầu</Button>}
    >
      {decision === "approve" ? (
        <Typography.Paragraph>Hãy xác minh danh tính trước khi tiếp tục. Đặt lại sẽ vô hiệu mật khẩu cũ và đăng xuất các phiên đang mở ngay lập tức.</Typography.Paragraph>
      ) : <>
        <Typography.Paragraph>Ghi chú từ chối chỉ lưu nội bộ, không gửi email cho người yêu cầu.</Typography.Paragraph>
        <Input.TextArea data-testid="reset-reject-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} rows={3} />
      </>}
    </FormModal>
  </FillHeight>;
}
