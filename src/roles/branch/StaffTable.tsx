import { App, Button, Card, Dropdown, Input, Select, Table, Tag, Tooltip, type MenuProps } from "antd";
import FormModal from "../../components/FormModal";
import { KeyRound, Lock, MoreHorizontal, Pencil, Plus, Unlock, Trash2, UserX, UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { STAFF_ROLE_LABEL, type AccountQuota, type AccountStatus, type StaffEmployee, type StaffInput, type StaffRole } from "../../types";
import { accountApi, modeOf, showApiError } from "../../api";
import { splitName, staffName, validateStaffInput, validateStaffPatch } from "../../api/modules/account/staffRules";
import { formatDateTime } from "../../lib/reportFormat";
import { EmptyState, SectionTitle } from "../../components/bits";
import AccountIdentity from "../../components/AccountIdentity";
import FillHeight from "../../components/FillHeight";
import StickyTop from "../../components/StickyTop";
import TableCard, { useListPaging } from "../../components/ListPaging";
import { useAppStore } from "../../store";
import ActionButton from "../../plan/ActionButton";
import { useWriteGuard } from "../../plan/useReadOnly";
import RemoveAccountModal from "../../components/RemoveAccountModal";
import { palette } from "../../theme";
import { branchTitle } from "../../lib/branchTitle";
import StaffReasonModal from "./StaffReasonModal";

/** Cùng nhãn với màn Owner quản Manager (`ManagerAccounts.tsx`): INACTIVE = chưa đặt mật khẩu (BE: `UserStatus.INACTIVE` lúc mời). */
const STATUS_LABEL: Record<AccountStatus, string> = { ACTIVE: "Hoạt động", SUSPENDED: "Bị khoá", INACTIVE: "Chờ kích hoạt" };
const statusLabel = (code: string) => STATUS_LABEL[code as AccountStatus] ?? `Khác (${code})`;

/**
 * #64 (BE `fb7cae9`): tách "chưa kích hoạt" (đã mời, còn hạn) khỏi "đã ngừng" (không còn lời mời) và "lời mời hết hạn". Thiếu
 * `invitationStatus` (BE cũ, mock) → null để dùng nhãn theo `status`.
 */
export function invitationLabel(s: Pick<StaffEmployee, "status" | "invitationStatus">): string | null {
  if (s.status !== "INACTIVE") return null;
  switch (s.invitationStatus) {
    case "INVITED":
      return "Chờ kích hoạt";
    case "INVITATION_EXPIRED":
      return "Link hết hạn";
    case "DEACTIVATED":
      return "Đã ngừng";
    case "CANCELLED":
      return "Đã huỷ lời mời";
    default:
      return null;
  }
}

/** Còn lời mời chưa dùng để huỷ (BE: chỉ tài khoản `INACTIVE` có token chưa dùng; còn hạn hay đã hết hạn đều huỷ được). */
export const canCancelInvite = (s: Pick<StaffEmployee, "status" | "invitationStatus">): boolean =>
  s.status === "INACTIVE" && (s.invitationStatus === "INVITED" || s.invitationStatus === "INVITATION_EXPIRED");

const EMAIL_NOTE: Record<"SENT" | "PENDING" | "FAILED", string> = {
  SENT: "Email đã được gửi.",
  PENDING: "Email đã xếp hàng nhưng CHƯA gửi (máy chủ chưa cấu hình gửi thư). Dùng \"Gửi lại email\" sau khi cấu hình.",
  FAILED: "Gửi email THẤT BẠI (tài khoản vẫn được tạo). Dùng \"Gửi lại email\" để gửi lại lời mời.",
};

/**
 * BM-01 (#24, real từ 7.4c): Branch Manager quản Cashier/Barista của CHI NHÁNH MÌNH (BR-05, BR-02) qua `/manager/staff*`. Không có
 * mật khẩu: tài khoản mới ở trạng thái "Chưa kích hoạt" và nhận email đặt mật khẩu một lần (24 giờ); "Gửi lại email" cũng dùng để gửi lại
 * lời mời. Khoá/mở khoá và gửi lại email BẮT BUỘC lý do 3–500 ký tự (audit của BE). Cùng khuôn với màn Owner tạo Manager.
 * Dòng hạn mức "Đã dùng X/Y" lấy từ GÓI THẬT (`plan.limits`, quyết định 54); chưa tải được gói → "Chưa tải được hạn mức gói" + Thử lại
 * nhỏ, KHÔNG chặn màn (quyết định 53). Hết hạn gói thì chỉ đọc (ActionButton). Mock (cờ account=mock) cùng giao diện, thêm cột đăng nhập gần nhất.
 */
export default function StaffTable() {
  const { message, modal } = App.useApp();
  const chainId = useAppStore((s) => s.chainId);
  const branchId = useAppStore((s) => s.currentBranchId);
  const branches = useAppStore((s) => s.branches);
  const branchName = branches.find((b) => b.id === branchId)?.name ?? "";
  const realAccount = modeOf("account") === "real";
  const sampleOnly = realAccount; // real: hạn mức đọc từ gói thật trong store; mock: từ mock tài khoản
  const plan = useAppStore((s) => s.plan);
  const reloadPlan = useAppStore((s) => s.reloadPlan);

  const [items, setItems] = useState<StaffEmployee[]>([]);
  const [quota, setQuota] = useState<AccountQuota | null>(null);
  const [loading, setLoading] = useState(false);
  const [role, setRole] = useState<StaffRole | undefined>();
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [stickyHeight, setStickyHeight] = useState(0);
  const { pageItems, paging } = useListPaging(items, `${role ?? ""}|${search}`);
  const [editing, setEditing] = useState<StaffEmployee | null>(null);
  /** Hộp nhập lý do cho khoá / mở khoá / gửi lại email (BE bắt buộc `reason`). */
  const [reasonFor, setReasonFor] = useState<{ kind: "lock" | "unlock" | "reset" | "cancel-invite"; staff: StaffEmployee } | null>(null);
  const [reasonBusy, setReasonBusy] = useState(false);
  const reasonInFlight = useRef(false);

  const load = useCallback(async () => {
    if (!chainId || !branchId) return;
    setLoading(true);
    try {
      // Real: số "Đã dùng X/Y" lấy từ GÓI THẬT của BE (`plan.limits`, quyết định 54), không từ mock; danh sách nhân viên vẫn là mock (#24).
      const [page, q] = await Promise.all([
        accountApi.listStaff(chainId, branchId, { role, search }),
        sampleOnly ? Promise.resolve(null) : accountApi.getAccountQuota(chainId),
      ]);
      setItems(page.items);
      setQuota(q);
    } catch (err) {
      showApiError(message.error, err, "Không tải được danh sách nhân viên");
    } finally {
      setLoading(false);
    }
  }, [chainId, branchId, role, search, message, sampleOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Sau mỗi thay đổi tài khoản: nạp lại danh sách và gói (số đã dùng đổi nên nút theo hạn mức phải cập nhật). */
  const refreshAll = async () => {
    await load();
    await useAppStore.getState().loadScope({ silent: true });
  };

  /** Chạy một thao tác ghi: lỗi hiện một thông báo rõ (kèm gói cần nâng khi đủ hạn mức), xong thì nạp lại. */
  const run = async (action: () => Promise<void>, failText: string): Promise<boolean> => {
    try {
      await action();
      return true;
    } catch (err) {
      // Mọi lỗi API đi qua showApiError (câu tiếng Việt, chống trùng); lỗi toàn cục (403, hạn mức, mạng) do ApiErrorBridge báo.
      showApiError(message.error, err, failText);
      return false;
    } finally {
      await refreshAll();
    }
  };

  /** Bước cuối của khoá / mở khoá / gửi lại email: gọi API kèm lý do, rồi đóng hộp nếu thành công. Bấm đúp chỉ gửi 1 request. */
  const submitReason = async (reason: string) => {
    // Ref (không phải state): hai lần bấm liên tiếp trong cùng một tick chưa kịp render lại nên `reasonBusy` còn false.
    if (!reasonFor || reasonBusy || reasonInFlight.current) return;
    reasonInFlight.current = true;
    const { kind, staff: s } = reasonFor;
    setReasonBusy(true);
    try {
      const ok = await run(
        async () => {
          if (kind === "reset") {
            const { expiresAt, emailStatus } = await accountApi.resetStaffPassword(chainId!, branchId!, s.id, reason);
            modal.success({
              title: s.status === "INACTIVE" ? `Đã gửi lại lời mời kích hoạt cho ${staffName(s)}` : `Đã xếp email đặt lại mật khẩu cho ${staffName(s)}`,
              content: (
                <div data-testid="password-setup-notice" style={{ fontSize: 13.5, lineHeight: 1.8 }}>
                  Đã xếp email đặt mật khẩu tới <b>{s.email}</b>, hiệu lực tới {formatDateTime(expiresAt)}.
                  {emailStatus && <div data-testid="email-status">{EMAIL_NOTE[emailStatus]}</div>}
                </div>
              ),
            });
          } else if (kind === "cancel-invite") {
            await accountApi.cancelStaffInvitation(chainId!, branchId!, s.id, reason);
            message.success(`Đã huỷ lời mời kích hoạt của ${staffName(s)}`);
          } else {
            await accountApi.setStaffActive(chainId!, branchId!, s.id, kind === "unlock", reason);
            message.success(kind === "lock" ? `Đã khoá tài khoản ${staffName(s)}` : `Đã mở khoá tài khoản ${staffName(s)}`);
          }
        },
        kind === "lock" ? "Không khoá được tài khoản" : kind === "unlock" ? "Không mở khoá được tài khoản" : kind === "cancel-invite" ? "Không huỷ được lời mời" : "Không gửi được email đặt mật khẩu",
      );
      if (ok) setReasonFor(null);
    } finally {
      reasonInFlight.current = false;
      setReasonBusy(false);
    }
  };

  const [removeTarget, setRemoveTarget] = useState<{ id: string; label: string } | null>(null);
  const removalPreview = useCallback((id: string) => accountApi.staffRemovalPreview(chainId!, branchId!, id), [chainId, branchId]);
  const removeAccount = useCallback((id: string, reason: string) => accountApi.removeStaff(chainId!, branchId!, id, reason), [chainId, branchId]);
  const confirmLock = (s: StaffEmployee) => setReasonFor({ kind: s.status === "SUSPENDED" ? "unlock" : "lock", staff: s });
  const confirmReset = (s: StaffEmployee) => setReasonFor({ kind: "reset", staff: s });

  // Số liệu hạn mức: real = gói thật của BE; mock = mock tài khoản. Real mà chưa tải được gói → dòng báo lỗi nhỏ + Thử lại (quyết định 53).
  const planAccounts = plan?.limits.find((l) => l.resource === "accounts");
  const shown: AccountQuota | null = sampleOnly ? (planAccounts ? { used: planAccounts.used, limit: planAccounts.limit } : null) : quota;
  const limitReached = shown?.limit != null && shown.used >= shown.limit;
  const planUnavailable = sampleOnly && plan?.subscriptionUnavailable === true;

  return (
    <FillHeight>
      <StickyTop onHeight={setStickyHeight}>
      <SectionTitle large title="Nhân viên" sub="Tài khoản thu ngân và pha chế của chi nhánh này" />
      <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
      <div data-testid="staff-quota" style={{ fontSize: 13, marginBottom: 14, color: limitReached ? palette.error.text : palette.textMuted }}>
        {planUnavailable ? (
          // Lỗi đọc gói KHÔNG chặn màn (quyết định 53): nút Thêm vẫn bấm được, BE chặn thật nếu vượt hạn mức; không toast.
          <>
            <span data-testid="staff-quota-unavailable">Chưa tải được hạn mức gói</span>{" "}
            <Button size="small" type="link" data-testid="staff-quota-retry" onClick={() => void reloadPlan()} style={{ padding: 0, height: "auto" }}>
              Thử lại
            </Button>
          </>
        ) : shown ? (
          <>
            Đã dùng <b>{shown.used}{shown.limit != null ? `/${shown.limit}` : ""}</b> tài khoản của gói
            {limitReached ? " — đã đủ hạn mức, không tạo mới hay mở khoá thêm được." : "."}
          </>
        ) : sampleOnly && plan?.noActivePlan ? (
          "Chuỗi chưa có gói đang hoạt động."
        ) : (
          "Đang tải hạn mức…"
        )}
        <div style={{ fontSize: 12, color: palette.textSubtle }}>
          Đếm mọi tài khoản đang hoạt động của cả doanh nghiệp (quản lý toàn chuỗi, quản lý cửa hàng, thu ngân, pha chế); tài khoản đã khoá không tính.
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <Select<StaffRole | "all">
          style={{ width: 170 }}
          value={role ?? "all"}
          data-testid="staff-role-filter"
          onChange={(v) => setRole(v === "all" ? undefined : v)}
          options={[{ value: "all", label: "Mọi vai trò" }, { value: "CASHIER", label: "Thu ngân" }, { value: "BARISTA", label: "Pha chế" }]}
        />
        <Input.Search allowClear placeholder="Tìm theo tên, email, mã" style={{ maxWidth: 300 }} onSearch={setSearch} />
        <div style={{ marginLeft: "auto" }}>
          <ActionButton type="primary" icon={<Plus size={15} />} consumes="accounts" data-testid="staff-add" onClick={() => setCreating(true)}>
            Thêm nhân viên
          </ActionButton>
        </div>
      </div>
      </Card>
      </StickyTop>

      <TableCard paging={paging} unit="nhân viên" testId="staff" loading={loading}>
      <Table<StaffEmployee>
        dataSource={pageItems}
        rowKey="id"
        loading={loading}
        pagination={false}
        sticky={{ offsetHeader: stickyHeight }}
        size="middle"
        scroll={{ x: 900 }}
        locale={{
          emptyText:
            role || search ? (
              "Chưa có nhân viên nào khớp"
            ) : (
              <EmptyState
                icon={<UsersRound size={24} />}
                title="Chưa có nhân viên nào"
                description="Thêm tài khoản thu ngân hoặc pha chế để họ đăng nhập app của chi nhánh."
                actionNode={
                  <ActionButton type="primary" icon={<Plus size={15} />} consumes="accounts" onClick={() => setCreating(true)}>
                    Thêm nhân viên
                  </ActionButton>
                }
              />
            ),
        }}
        columns={[
          {
            title: "Nhân viên",
            render: (_, s) => (
              <AccountIdentity name={staffName(s)} email={s.phone ? `${s.email} · ${s.phone}` : s.email}>
                {(s.emailSendStatus === "FAILED" || s.emailSendStatus === "PENDING") && <Tag color="warning">Chưa gửi được email</Tag>}
              </AccountIdentity>
            ),
          },
          { title: "Vai trò", dataIndex: "role", render: (r: StaffRole) => <Tag>{STAFF_ROLE_LABEL[r]}</Tag> },
          {
            title: "Trạng thái",
            dataIndex: "status",
            render: (st: AccountStatus, s: StaffEmployee) => (
              <span
                data-testid="staff-status"
                title={s.invitationExpiresAt && s.invitationStatus === "INVITED" ? `Lời mời có hạn tới ${formatDateTime(s.invitationExpiresAt)}` : undefined}
                style={{
                  background: st === "ACTIVE" ? palette.success.bg : st === "SUSPENDED" ? palette.error.bg : palette.paperSubtle,
                  color: st === "ACTIVE" ? palette.success.text : st === "SUSPENDED" ? palette.error.text : palette.textMuted,
                  padding: "3px 10px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 500,
                  whiteSpace: "nowrap",
                }}
              >
                {invitationLabel(s) ?? statusLabel(st)}
              </span>
            ),
          },
          // BE `fb7cae9` (#62) trả `user.lastLoginAt`: cột có ở cả real lẫn mock.
          { title: "Đăng nhập gần nhất", dataIndex: "lastLoginAt", render: (v: string | null) => (v ? formatDateTime(v) : "Chưa từng") },
          { title: "Đổi mật khẩu", render: (_, s) => s.lastPasswordChangedAt ? <span>{formatDateTime(s.lastPasswordChangedAt)}<br /><small>{s.lastPasswordChangeMethod === "SELF_RESET" ? "Tự đặt lại" : s.lastPasswordChangeMethod === "SUPERIOR_RESET" ? "Cấp trên đặt lại" : s.lastPasswordChangeMethod === "FIRST_SETUP" ? "Đặt lần đầu" : "Tự đổi"}</small></span> : "Chưa đặt" },
          {
            title: "",
            align: "right",
            width: 56,
            render: (_, s) => (
              <StaffRowMenu
                staff={s}
                onEdit={() => setEditing(s)}
                onResend={() => confirmReset(s)}
                onCancelInvite={canCancelInvite(s) ? () => setReasonFor({ kind: "cancel-invite", staff: s }) : undefined}
                onLock={() => confirmLock(s)}
                onRemove={
                  s.status === "SUSPENDED" || s.invitationStatus === "CANCELLED" || s.invitationStatus === "DEACTIVATED"
                    ? () => setRemoveTarget({ id: s.id, label: `${staffName(s)} · ${s.email}` })
                    : undefined
                }
              />
            ),
          },
        ]}
      />
      </TableCard>

      <RemoveAccountModal
        target={removeTarget}
        loadPreview={removalPreview}
        submit={removeAccount}
        onClose={() => setRemoveTarget(null)}
        onRemoved={async (mode) => {
          setRemoveTarget(null);
          message.success(((mode) => mode === "DELETE" ? "Đã xoá hẳn tài khoản; email có thể được mời lại" : "Đã ẩn danh tài khoản: lịch sử được giữ, email đã được giải phóng")(mode));
          await load();
          await useAppStore.getState().loadScope({ silent: true });
        }}
      />

      <CreateDrawer
        open={creating}
        branchName={branchName}
        onClose={() => setCreating(false)}
        onSubmit={(input) =>
          new Promise<void>((resolve) => {
            modal.confirm({
              title: `Tạo tài khoản ${input.firstName} ${input.lastName}?`,
              content: (
                <div data-testid="confirm-staff" style={{ fontSize: 13.5, lineHeight: 1.7 }}>
                  {STAFF_ROLE_LABEL[input.role]} · <b>{input.email}</b> · <b>{branchTitle(branchName)}</b>
                  <br />
                  Không có mật khẩu: nhân viên nhận email đặt mật khẩu một lần (hiệu lực 24 giờ). Tài khoản mới tính vào hạn mức gói.
                </div>
              ),
              okText: "Tạo tài khoản",
              cancelText: "Huỷ",
              onCancel: () => resolve(),
              onOk: () =>
                run(async () => {
                  const { staff, expiresAt, emailStatus } = await accountApi.createStaff(chainId!, branchId!, input);
                  setCreating(false);
                  modal.success({
                    title: "Đã tạo tài khoản nhân viên",
                    content: (
                      <div data-testid="password-setup-notice" style={{ fontSize: 13.5, lineHeight: 1.8 }}>
                        Đã xếp email đặt mật khẩu tới <b>{staff.email}</b>, hiệu lực tới {formatDateTime(expiresAt)}.
                        {emailStatus && <div data-testid="email-status">{EMAIL_NOTE[emailStatus]}</div>}
                      </div>
                    ),
                  });
                }, "Không tạo được tài khoản").finally(resolve),
            });
          })
        }
      />
      <StaffReasonModal
        open={!!reasonFor}
        busy={reasonBusy}
        kind={reasonFor?.kind ?? "lock"}
        staffName={reasonFor ? staffName(reasonFor.staff) : ""}
        email={reasonFor?.staff.email ?? ""}
        roleLabel={reasonFor ? STAFF_ROLE_LABEL[reasonFor.staff.role] : ""}
        branchName={branchName}
        pending={reasonFor?.staff.status === "INACTIVE"}
        onCancel={() => !reasonBusy && setReasonFor(null)}
        onSubmit={(reason) => void submitReason(reason)}
      />
      <EditDrawer
        staff={editing}
        onClose={() => setEditing(null)}
        onSubmit={(patch) =>
          new Promise<void>((resolve) => {
            const s = editing!;
            modal.confirm({
              title: `Lưu thay đổi cho ${staffName(s)}?`,
              content: (
                <div data-testid="confirm-staff" style={{ fontSize: 13.5, lineHeight: 1.7 }}>
                  Họ tên: <b>{`${patch.firstName} ${patch.lastName}`}</b>
                  <br />
                  Điện thoại: <b>{patch.phone || "—"}</b>
                </div>
              ),
              okText: "Lưu",
              cancelText: "Huỷ",
              onCancel: () => resolve(),
              onOk: () =>
                run(async () => {
                  await accountApi.updateStaff(chainId!, branchId!, s.id, patch);
                  message.success("Đã cập nhật nhân viên");
                  setEditing(null);
                }, "Không lưu được nhân viên").finally(resolve),
            });
          })
        }
      />
    </FillHeight>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  );
}

function CreateDrawer({ open, branchName, onClose, onSubmit }: { open: boolean; branchName: string; onClose: () => void; onSubmit: (input: StaffInput) => Promise<void> }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<StaffRole>("CASHIER");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFullName("");
      setEmail("");
      setPhone("");
      setRole("CASHIER");
    }
  }, [open]);

  const input: StaffInput = { ...splitName(fullName), email, phone: phone || undefined, role };
  const errors = useMemo(() => (fullName || email || phone ? validateStaffInput(input) : []), [fullName, email, phone, role]);
  const canSave = validateStaffInput(input).length === 0 && !saving;

  return (
    <FormModal title="Thêm nhân viên" open={open} onClose={() => { if (!saving) onClose(); }} closable={!saving} maskClosable={!saving} width={420}
      footer={
        <ActionButton
        type="primary"
        loading={saving}
        disabled={!canSave}
        data-testid="staff-save"
        onClick={async () => {
          setSaving(true);
          try {
            await onSubmit({ ...input, firstName: input.firstName.trim(), lastName: input.lastName.trim(), email: email.trim() });
          } finally {
            setSaving(false);
          }
        }}
      >
        Tạo tài khoản
      </ActionButton>
      }
    >
      <div style={{ fontSize: 13, color: palette.textMuted, marginBottom: 18 }}>
        Quản lý cửa hàng tạo tài khoản thu ngân và pha chế cho chi nhánh mình. Vai trò quyết lúc tạo. Không đặt mật khẩu: nhân viên nhận email đặt mật khẩu.
      </div>
      <Field label="Họ và tên">
        <Input data-testid="staff-name" value={fullName} maxLength={200} onChange={(e) => setFullName(e.target.value)} placeholder="VD: Nguyễn Văn An" />
      </Field>
      <Field label="Email đăng nhập">
        <Input data-testid="staff-email" value={email} maxLength={255} onChange={(e) => setEmail(e.target.value)} placeholder="VD: an.nguyen@comtam.vn" />
      </Field>
      <Field label="Điện thoại (tuỳ chọn)">
        <Input data-testid="staff-phone" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} placeholder="+84901234567" />
      </Field>
      <Field label="Vai trò">
        <Select
          style={{ width: "100%" }}
          value={role}
          onChange={setRole}
          data-testid="staff-role"
          options={[{ value: "CASHIER", label: "Thu ngân" }, { value: "BARISTA", label: "Pha chế" }]}
        />
      </Field>
      <Field label="Chi nhánh">
        <Input value={branchTitle(branchName)} disabled />
      </Field>
      {errors.length > 0 && (
        <ul data-testid="staff-errors" style={{ margin: "0 0 12px", paddingLeft: 18, color: palette.error.text, fontSize: 12.5 }}>
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

    </FormModal>
  );
}

function EditDrawer({ staff, onClose, onSubmit }: { staff: StaffEmployee | null; onClose: () => void; onSubmit: (patch: { firstName: string; lastName: string; phone: string | null }) => Promise<void> }) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (staff) {
      setFullName(staffName(staff));
      setPhone(staff.phone ?? "");
    }
  }, [staff]);

  const parts = splitName(fullName);
  const errors = staff ? validateStaffPatch({ ...parts, phone: phone.trim() || null }) : [];
  // BE `fb7cae9` (#63): `PATCH` nhận `phone: null` nên xoá trắng ô số điện thoại là xoá số đã có (cả real lẫn mock).
  const clearsPhone = !!staff && !!staff.phone && !phone.trim();
  return (
    <FormModal title={staff ? `Sửa · ${staffName(staff)}` : ""} open={!!staff} onClose={() => { if (!saving) onClose(); }} closable={!saving} maskClosable={!saving} width={420}
      footer={
        staff ? (
          <ActionButton
            type="primary"
            loading={saving}
            disabled={errors.length > 0}
            data-testid="staff-edit-save"
            onClick={async () => {
              setSaving(true);
              try {
                await onSubmit({ ...parts, phone: phone.trim() || null });
              } finally {
                setSaving(false);
              }
            }}
          >
            Lưu
          </ActionButton>
        ) : null
      }
    >
      {staff && (
        <>
          <Field label="Họ và tên">
            <Input data-testid="staff-edit-name" value={fullName} maxLength={200} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="Điện thoại">
            <Input data-testid="staff-edit-phone" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} />
            {clearsPhone && (
              <div data-testid="staff-edit-phone-clear" style={{ fontSize: 12, color: palette.warning.text, marginTop: 4 }}>
                Để trống sẽ xoá số điện thoại đã có.
              </div>
            )}
          </Field>
          <Field label="Email đăng nhập (không đổi được)">
            <Input value={staff.email} disabled />
          </Field>
          <Field label="Vai trò (không đổi được sau khi tạo)">
            <Input value={STAFF_ROLE_LABEL[staff.role]} disabled />
          </Field>
          {errors.length > 0 && (
            <ul data-testid="staff-edit-errors" style={{ margin: "0 0 12px", paddingLeft: 18, color: palette.error.text, fontSize: 12.5 }}>
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </FormModal>
  );
}

/**
 * Mọi thao tác của một nhân viên gom vào một menu ⋯ (không còn hàng nút đè lên cột "Đổi mật khẩu"). Mục ghi vẫn tự khoá
 * khi gói ở chế độ chỉ đọc hoặc hết hạn mức tài khoản (Mở khoá tiêu thụ hạn mức), kèm lý do khi rê chuột.
 */
function StaffRowMenu({
  staff: s,
  onEdit,
  onResend,
  onCancelInvite,
  onLock,
  onRemove,
}: {
  staff: StaffEmployee;
  onEdit: () => void;
  onResend: () => void;
  onCancelInvite?: () => void;
  onLock: () => void;
  onRemove?: () => void;
}) {
  const guard = useWriteGuard();
  const quotaGuard = useWriteGuard("accounts");
  const label = (text: string, testId: string, reason?: string | null) => (
    <span data-testid={testId} title={reason ?? undefined}>
      {text}
    </span>
  );
  const hasEmail = s.email.includes("@");
  const items: MenuProps["items"] = [
    { key: "edit", icon: <Pencil size={14} />, disabled: guard.disabled, label: label("Sửa", `staff-edit-${s.id}`, guard.reason), onClick: onEdit },
    hasEmail
      ? {
          key: "resend",
          icon: <KeyRound size={14} />,
          disabled: guard.disabled || s.invitationStatus === "CANCELLED" || s.status === "SUSPENDED",
          label: label("Gửi lại email", `staff-resend-${s.id}`, guard.reason),
          onClick: onResend,
        }
      : { key: "resend", icon: <KeyRound size={14} />, disabled: true, label: label("Quản lý toàn chuỗi quản lý mật khẩu", `staff-resend-${s.id}`) },
    ...(onCancelInvite
      ? [{ key: "cancel-invite", icon: <UserX size={14} />, danger: true, disabled: guard.disabled, label: label("Huỷ lời mời", `staff-cancel-invite-${s.id}`, guard.reason), onClick: onCancelInvite }]
      : []),
    s.status === "SUSPENDED"
      ? { key: "unlock", icon: <Unlock size={14} />, disabled: quotaGuard.disabled, label: label("Mở khoá", `staff-unlock-${s.id}`, quotaGuard.reason), onClick: onLock }
      : {
          key: "lock",
          icon: <Lock size={14} />,
          disabled: guard.disabled || s.invitationStatus === "CANCELLED",
          label: label("Khoá", `staff-lock-${s.id}`, guard.reason),
          onClick: onLock,
        },
    ...(onRemove
      ? [{ type: "divider" as const }, { key: "remove", icon: <Trash2 size={14} />, danger: true, disabled: guard.disabled, label: label("Xoá", `staff-remove-${s.id}`, guard.reason), onClick: onRemove }]
      : []),
  ];
  return (
    <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items }}>
      <Tooltip title="Thao tác">
        <Button size="small" type="text" icon={<MoreHorizontal size={16} />} aria-label={`Thao tác với ${staffName(s)}`} data-testid={`staff-actions-${s.id}`} />
      </Tooltip>
    </Dropdown>
  );
}
