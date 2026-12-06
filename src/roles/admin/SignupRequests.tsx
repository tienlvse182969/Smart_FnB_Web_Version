import WorkQueue from "../platform-staff/WorkQueue";
import { Alert, App, Card, Input, Select, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import FormModal from "../../components/FormModal";

import { CheckCircle2, UserPlus, X } from "lucide-react";

import { useCallback, useEffect, useState } from "react";

import type {
  Paginated,
  RegistrationApplication,
  RegistrationDetail,
  RegistrationStatus,
} from "../../types";

import { adminApi, showApiError } from "../../api";
import { platformStaffApi, changeApprovedPlan, resendActivation } from "../../api/platformStaff";
import { useAppStore } from "../../store";
import type { ServicePlan } from "../../types";

import ActionButton from "../../plan/ActionButton";

import { EmptyState, SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import StickyTop from "../../components/StickyTop";
import TableCard from "../../components/ListPaging";

import { formatDateTime, formatVnd } from "../../lib/reportFormat";

import { palette } from "../../theme";

import { Field, RegistrationChip, dash, dateLabel } from "./adminUi";
import AwaitingActivationTable from "../platform-staff/AwaitingActivation";

const PAGE_SIZE = 10;

const STATUS_OPTIONS: { value: RegistrationStatus | "ALL"; label: string }[] = [
  { value: "PENDING", label: "Chờ duyệt" },

  { value: "APPROVED", label: "Đã duyệt · chờ kích hoạt" },
  { value: "ACTIVATED", label: "Đã kích hoạt" },

  { value: "REJECTED", label: "Bị từ chối" },

  { value: "ALL", label: "Tất cả" },
];

/**
 * PA-01→PA-03: duyệt hồ sơ sẽ cấp TRIAL 14 ngày; từ chối bắt buộc lý do (BR-04).
 */

export default function SignupRequests({ embedded = false }: { /** Nằm trong khối của Tổng quan Admin: giữ dạng thẻ nhỏ như cũ; mặc định là trang riêng theo khuôn danh sách chuẩn. */ embedded?: boolean }) {
  const { message, modal } = App.useApp();
  const isStaff = useAppStore((s) => s.currentUser?.role === "platform-staff");
  const reviewApi = isStaff ? platformStaffApi : adminApi;
  const basePath = isStaff ? "/platform-staff" : "/admin";
  const [stickyHeight, setStickyHeight] = useState(0);
  const [plans, setPlans] = useState<ServicePlan[]>([]);
  const [supportPlanId, setSupportPlanId] = useState<string>();
  const [supportNote, setSupportNote] = useState("");
  const [supportSaving, setSupportSaving] = useState(false);

  useEffect(() => { void reviewApi.listPlans().then(setPlans).catch((err) => showApiError(message.error, err, "Không tải được gói dịch vụ")); }, [isStaff, message]);

  const [status, setStatus] = useState<RegistrationStatus | "ALL">("PENDING");

  const [search, setSearch] = useState("");

  const [page, setPage] = useState(1);

  const [data, setData] = useState<Paginated<RegistrationApplication> | null>(
    null,
  );

  const [loading, setLoading] = useState(false);
  const [awaitingReload, setAwaitingReload] = useState(0);

  const [openId, setOpenId] = useState<string | null>(null);

  const [detail, setDetail] = useState<RegistrationDetail | null>(null);

  const [approving, setApproving] = useState(false);

  const [rejecting, setRejecting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);

    try {
      setData(
        await reviewApi.listRegistrations({
          page,

          limit: PAGE_SIZE,

          search,

          status: status === "ALL" ? undefined : status,
        }),
      );
    } catch (err) {
      showApiError(message.error, err, "Không tải được danh sách hồ sơ");
    } finally {
      setLoading(false);
    }
  }, [page, search, status, message, isStaff]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSupportPlanId(undefined);
    setSupportNote("");
    if (!openId) {
      setDetail(null);

      return;
    }

    let cancelled = false;

    reviewApi

      .getRegistration(openId)

      .then((d) => !cancelled && setDetail(d))

      .catch(
        (err) =>
          !cancelled &&
          showApiError(message.error, err, "Không tải được chi tiết hồ sơ"),
      );

    return () => {
      cancelled = true;
    };
  }, [openId, message, isStaff]);

  const support = async (action: "plan" | "resend") => {
    if (!detail) return;
    if (supportNote.trim().length < 3) { message.warning("Nhập ghi chú ít nhất 3 ký tự"); return; }
    if (action === "plan" && !supportPlanId) { message.warning("Chọn gói dịch vụ"); return; }
    setSupportSaving(true);
    try {
      const updated = action === "plan"
        ? await changeApprovedPlan(basePath, detail.id, supportPlanId!, supportNote)
        : await resendActivation(basePath, detail.id, supportNote);
      await afterReview(updated);
      setSupportNote("");
      setSupportPlanId(undefined);
      message.success(action === "plan" ? "Đã đổi gói và xếp email kích hoạt mới" : "Đã xếp email kích hoạt mới");
    } catch (err) { showApiError(message.error, err, "Không thực hiện được yêu cầu hỗ trợ"); }
    finally { setSupportSaving(false); }
  };

  const afterReview = async (updated: RegistrationDetail) => {
    setDetail(updated);
    setAwaitingReload((n) => n + 1);

    await load();
  };

  const columns: ColumnsType<RegistrationApplication> = [
          {
            title: "Doanh nghiệp",

            render: (_, r) => (
              <div>
                <div style={{ fontWeight: 600 }}>{r.businessName}</div>
                <div style={{ fontSize: 12, color: palette.textSubtle }}>
                  {r.applicationCode}
                </div>
              </div>
            ),
          },

          {
            title: "Người đại diện",

            render: (_, r) => (
              <div>
                <div>{r.representativeName}</div>
                <div style={{ fontSize: 12, color: palette.textSubtle }}>
                  {r.representativeEmail}
                </div>
              </div>
            ),
          },

          {
            title: "Gói được duyệt",
            render: (_, r) => r.approvedPlan?.name ?? r.requestedPlan?.name ?? "Chưa chọn",
          },

          {
            title: "Ngày nộp",
            dataIndex: "createdAt",
            render: (v: string) => dateLabel(v),
          },

          {
            title: "Trạng thái",
            dataIndex: "status",
            render: (s: RegistrationStatus) => <RegistrationChip status={s} />,
          },
        ];

  const dialogs = (
    <>
      <FormModal
        title={detail?.businessName ?? "Chi tiết hồ sơ"}
        open={!!openId}
        onClose={() => setOpenId(null)}
        width={460}
        cancelText="Đóng"
        footer={
          detail?.status === "PENDING" ? (
            <>
              <ActionButton danger icon={<X size={15} />} onClick={() => setRejecting(true)}>
                Từ chối
              </ActionButton>
              <ActionButton type="primary" icon={<CheckCircle2 size={15} />} onClick={() => setApproving(true)}>
                Duyệt
              </ActionButton>
            </>
          ) : null
        }
      >
        {detail && (
          <>
            <div style={{ marginBottom: 14 }}>
              <RegistrationChip status={detail.status} />
            </div>
            <Field label="Mã hồ sơ">{detail.applicationCode}</Field>
            <Field label="Mã số thuế">{dash(detail.taxCode)}</Field>
            <TaxCodeWarning matches={detail.taxCodeMatches} />
            <Field label="Địa chỉ trụ sở">
              {dash(detail.headquartersAddress)}
            </Field>
            <Field label="Người đại diện">{detail.representativeName}</Field>
            <Field label="Email">{detail.representativeEmail}</Field>
            <Field label="Điện thoại">{detail.representativePhone}</Field>
            {detail.status === "PENDING" && (
              <Field label="Gói mong muốn">{detail.requestedPlan?.name ?? "Chưa chọn"}</Field>
            )}
            {detail.requestedPlan && (
              <Field label="Gói từng yêu cầu">
                {`${detail.requestedPlan.name} · ${formatVnd(detail.requestedPlan.monthlyPrice)}/tháng`}
              </Field>
            )}
            {detail.approvedPlan && <Field label="Gói đã duyệt">{`${detail.approvedPlan.name} · ${formatVnd(detail.approvedPlan.monthlyPrice)}/tháng`}</Field>}
            {detail.activationExpiresAt && detail.status === "APPROVED" && <Field label="Link hết hạn">{formatDateTime(detail.activationExpiresAt)}</Field>}
            <Field label="Ngày nộp">{formatDateTime(detail.createdAt)}</Field>
            {detail.reviewedAt && (
              <Field label="Xử lý lúc">
                {formatDateTime(detail.reviewedAt)}
              </Field>
            )}
            {detail.reviewedByEmail && (
              <Field label="Người xử lý">{detail.reviewedByEmail}</Field>
            )}
            {detail.status === "REJECTED" && (
              <Field label="Lý do từ chối">
                {dash(detail.rejectionReason)}
              </Field>
            )}
            {detail.approved && (
              <>
                <Field label="Doanh nghiệp đã tạo">{`${detail.approved.chainName} (${detail.approved.chainCode})`}</Field>
                <Field label="Gói">{dash(detail.approved.planName)}</Field>
                <Field label="Hết hạn">
                  {dateLabel(detail.approved.expiresAt)}
                </Field>
                <Field label="Tài khoản Brand Manager">
                  {dash(detail.approved.ownerEmail)}
                </Field>
              </>
            )}
            {detail.status === "APPROVED" && <div style={{ marginTop: 20, display: "grid", gap: 10 }}>
              <strong>Hỗ trợ kích hoạt</strong>
              {detail.hasFirstPeriodInvoice
                ? <span>Hồ sơ đã tạo hoá đơn kỳ đầu. Sau khi kích hoạt, có thể đăng ký đổi gói cho kỳ kế tiếp.</span>
                : <Select placeholder="Đổi gói đã duyệt" value={supportPlanId} onChange={setSupportPlanId} options={plans.filter((p) => p.isActive && p.id !== detail.approvedPlan?.id).map((p) => ({ value: p.id, label: p.code === "TRIAL" ? p.name : `${p.name} · ${formatVnd(p.monthlyPrice)}/tháng` }))} />}
              <Input.TextArea placeholder="Ghi chú hỗ trợ bắt buộc" value={supportNote} onChange={(e) => setSupportNote(e.target.value)} maxLength={1000} rows={2} />
              {!detail.hasFirstPeriodInvoice && <ActionButton disabled={!supportPlanId || supportNote.trim().length < 3} loading={supportSaving} onClick={() => void support("plan")}>Đổi gói được duyệt</ActionButton>}
              <ActionButton loading={supportSaving} onClick={() => void support("resend")}>Gửi lại link kích hoạt</ActionButton>
            </div>}
            {detail.supportActions.length > 0 && <div style={{ marginTop: 20 }}><strong>Lịch sử hỗ trợ</strong>{detail.supportActions.map((entry) => <div key={entry.id} style={{ padding: "8px 0", borderBottom: `1px solid ${palette.line}`, fontSize: 12 }}>{formatDateTime(entry.createdAt)} · {entry.actor.email}<br />{entry.note}</div>)}</div>}

          </>
        )}
      </FormModal>

      {detail && (
        <ApproveModal
          open={approving}
          application={detail}
          plans={plans}
          approve={(planId) => reviewApi.approveRegistration(detail.id, { planId })}
          onClose={() => setApproving(false)}
          onDone={async (updated) => {
            setApproving(false);

            await afterReview(updated);

            modal.success({
              title: `Đã duyệt "${updated.businessName}"`,

              content: `Đã xếp email kích hoạt 7 ngày tới ${updated.representativeEmail}.`,
            });
          }}
        />
      )}
      {detail && (
        <RejectModal
          open={rejecting}
          application={detail}
          reject={(reason) => reviewApi.rejectRegistration(detail.id, reason)}
          onClose={() => setRejecting(false)}
          onDone={async (updated) => {
            setRejecting(false);

            await afterReview(updated);

            message.success(
              `Đã từ chối hồ sơ "${updated.businessName}" và xếp email thông báo`,
            );
          }}
        />
      )}
    </>
  );

  if (embedded) {
    return (
      <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 20 } }}>
        <SectionTitle
          title="Hồ sơ đăng ký"
          sub="Duyệt gói và gửi liên kết kích hoạt; doanh nghiệp được tạo khi người đăng ký chọn dùng thử hoặc thanh toán"
        />

        {isStaff && <WorkQueue key={awaitingReload} select={next => { setStatus(next); setSearch(""); setPage(1); }} />}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <Select
            value={status}
            style={{ width: 150 }}
            options={STATUS_OPTIONS}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
          />
          <Input.Search
            allowClear
            placeholder="Tìm theo mã hồ sơ, tên, người đại diện, email, MST"
            style={{ maxWidth: 380 }}
            onSearch={(v) => {
              setSearch(v);
              setPage(1);
            }}
          />
        </div>

        {status === "APPROVED" ? <AwaitingActivationTable search={search} reloadKey={awaitingReload} onOpen={setOpenId} /> : <Table<RegistrationApplication>
          rowKey="id"
          size="middle"
          loading={loading}
          dataSource={data?.items ?? []}
          scroll={{ x: 760 }}
          pagination={{
            current: data?.pagination.page ?? page,
            pageSize: PAGE_SIZE,
            total: data?.pagination.total ?? 0,
            showSizeChanger: false,
            onChange: setPage,
          }}
          onRow={(r) => ({
              onClick: () => setOpenId(r.id),
              style: { cursor: "pointer" },
            })}
          locale={{ emptyText: "Không có hồ sơ nào" }}
          columns={columns}
        />}
        {dialogs}
      </Card>
    );
  }

  return (
    <FillHeight>
      <StickyTop onHeight={setStickyHeight}>
        <SectionTitle
          large
          title="Hồ sơ đăng ký"
          sub="Duyệt gói và gửi liên kết kích hoạt; doanh nghiệp được tạo khi người đăng ký chọn dùng thử hoặc thanh toán"
        />
        <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <Select
            value={status}
            style={{ width: 150 }}
            options={STATUS_OPTIONS}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
          />
          <Input.Search
            allowClear
            placeholder="Tìm theo mã hồ sơ, tên, người đại diện, email, MST"
            style={{ maxWidth: 380 }}
            onSearch={(v) => {
              setSearch(v);
              setPage(1);
            }}
          />
        </div>
        </Card>
      </StickyTop>

      {isStaff && <WorkQueue key={awaitingReload} select={next => { setStatus(next); setSearch(""); setPage(1); }} />}

      {status === "APPROVED" ? (
        <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
          <AwaitingActivationTable search={search} reloadKey={awaitingReload} onOpen={setOpenId} />
        </Card>
      ) : (
        <TableCard
          testId="signups"
          unit="hồ sơ"
          fixedSize
          loading={loading}
          paging={{ total: data?.pagination.total ?? 0, current: data?.pagination.page ?? page, pageSize: PAGE_SIZE, onChange: (next) => setPage(next) }}
        >
          <Table<RegistrationApplication>
            rowKey="id"
            size="middle"
            loading={loading}
            dataSource={data?.items ?? []}
            scroll={{ x: 760 }}
            pagination={false}
            sticky={{ offsetHeader: stickyHeight }}
            onRow={(r) => ({
              onClick: () => setOpenId(r.id),
              style: { cursor: "pointer" },
            })}
            locale={{
              emptyText: search ? (
                "Chưa có hồ sơ nào khớp"
              ) : (
                <EmptyState icon={<UserPlus size={24} />} title="Không có hồ sơ nào" />
              ),
            }}
            columns={columns}
          />
        </TableCard>
      )}
      {dialogs}
    </FillHeight>
  );
}

function ApproveModal({
  open,

  application,
  plans,
  approve,

  onClose,

  onDone,
}: {
  open: boolean;

  application: RegistrationDetail;
  plans: ServicePlan[];
  approve: (planId: string) => Promise<RegistrationDetail>;

  onClose: () => void;

  onDone: (updated: RegistrationDetail) => void | Promise<void>;
}) {
  const { message } = App.useApp();

  const [saving, setSaving] = useState(false);

  const [planId, setPlanId] = useState<string | undefined>(application.requestedPlan?.id);
  useEffect(() => { if (open) setPlanId(application.requestedPlan?.id); }, [open, application.id, application.requestedPlan?.id]);

  const submit = async () => {
    setSaving(true);

    try {
      if (!planId) { message.warning("Chọn gói dịch vụ"); return; }
      await onDone(await approve(planId));
    } catch (err) {
      showApiError(message.error, err, "Không duyệt được hồ sơ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      title={`Duyệt hồ sơ · ${application.businessName}`}
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      closable={!saving}
      maskClosable={!saving}
      destroyOnHidden
      footer={
        <ActionButton type="primary" loading={saving} onClick={submit}>
          Duyệt và gửi link kích hoạt
        </ActionButton>
      }
    >
      <p>{application.requestedPlan ? `Người đăng ký đã chọn ${application.requestedPlan.name}. Sau khi duyệt, họ sẽ nhận link ${application.requestedPlan.code === "TRIAL" ? "kích hoạt dùng thử" : "thanh toán kỳ đầu qua PayOS"}.` : "Hồ sơ cũ chưa chọn gói: hãy chọn gói trả phí trước khi duyệt."} Doanh nghiệp và Brand Manager được tạo khi kích hoạt.</p>
      {application.requestedPlan ? <div style={{ fontWeight: 600 }}>{application.requestedPlan.name}{application.requestedPlan.code !== "TRIAL" ? ` · ${formatVnd(application.requestedPlan.monthlyPrice)}/tháng` : " · Miễn phí 14 ngày"}</div> : <Select style={{ width: "100%" }} placeholder="Gói dịch vụ" value={planId} onChange={setPlanId} options={plans.filter((p) => p.isActive && p.code !== "TRIAL").map((p) => ({ value: p.id, label: `${p.name} · ${formatVnd(p.monthlyPrice)}/tháng` }))} />}
      <div
        style={{
          marginTop: 12,
          padding: "10px 14px",
          background: palette.paperSubtle,
          borderRadius: 10,
          fontSize: 13.5,
        }}
      >
        Link kích hoạt có hiệu lực 7 ngày kể từ khi duyệt.
      </div>
    </FormModal>
  );
}

function RejectModal({
  open,

  application,
  reject,

  onClose,

  onDone,
}: {
  open: boolean;

  application: RegistrationDetail;
  reject: (reason: string) => Promise<RegistrationDetail>;

  onClose: () => void;

  onDone: (updated: RegistrationDetail) => void | Promise<void>;
}) {
  const { message } = App.useApp();

  const [reason, setReason] = useState("");

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  const submit = async () => {
    setSaving(true);

    try {
      await onDone(
        await reject(reason.trim()),
      );
    } catch (err) {
      showApiError(message.error, err, "Không từ chối được hồ sơ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      title={`Từ chối hồ sơ · ${application.businessName}`}
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      closable={!saving}
      maskClosable={!saving}
      destroyOnHidden
      footer={
        <ActionButton danger type="primary" loading={saving} disabled={!reason.trim()} onClick={submit}>
          Từ chối hồ sơ
        </ActionButton>
      }
    >
      <div
        style={{
          fontSize: 12.5,
          fontWeight: 600,
          color: palette.textMuted,
          margin: "8px 0 6px",
        }}
      >
        Lý do (bắt buộc)
      </div>
      <Input.TextArea
        rows={3}
        maxLength={1000}
        showCount
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </FormModal>
  );
}

const REGISTRATION_STATUS_TEXT: Record<string, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  ACTIVATED: "Đã kích hoạt",
  REJECTED: "Đã từ chối",
};

/** PA01-02: cảnh báo hồ sơ trùng mã số thuế với hồ sơ/doanh nghiệp khác. Chỉ cảnh báo, không chặn duyệt. */
export function TaxCodeWarning({ matches }: { matches?: RegistrationDetail["taxCodeMatches"] }) {
  const apps = matches?.applications ?? [];
  const businesses = matches?.businesses ?? [];
  if (!apps.length && !businesses.length) return null;
  return (
    <Alert
      data-testid="tax-code-duplicate"
      type="warning"
      showIcon
      style={{ margin: "4px 0 14px" }}
      message="Mã số thuế trùng với dữ liệu đã có"
      description={
        <div style={{ display: "grid", gap: 2, fontSize: 13 }}>
          {apps.map((a) => (
            <div key={a.id}>{`Hồ sơ ${a.applicationCode} · ${a.businessName} (${REGISTRATION_STATUS_TEXT[a.status] ?? a.status})`}</div>
          ))}
          {businesses.map((b) => (
            <div key={b.id}>{`Doanh nghiệp ${b.code} · ${b.name}`}</div>
          ))}
          <div style={{ color: palette.textMuted }}>Kiểm tra kỹ trước khi duyệt. Bạn vẫn có thể duyệt nếu hợp lệ.</div>
        </div>
      }
    />
  );
}
