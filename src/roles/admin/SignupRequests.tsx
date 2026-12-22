import { planPriceLabel } from "../../lib/planPrice";
import WorkQueue from "../platform-staff/WorkQueue";
import { Alert, App, Card, Checkbox, Input, Select, Table, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import FormModal from "../../components/FormModal";

import { CheckCircle2, Eye, FileQuestion, UserPlus, X } from "lucide-react";

import { useCallback, useEffect, useState } from "react";

import type {
  ApprovalChecklist,
  Paginated,
  RegistrationApplication,
  RegistrationDetail,
  RegistrationDocumentType,
  RegistrationStatus,
} from "../../types";

import { adminApi, showApiError } from "../../api";
import { ApiError } from "../../api/http/client";
import { DOCUMENT_LABEL, DOCUMENT_TYPES, reviewDocumentsApi } from "../../api/registration";
import EvidenceViewer from "../../components/registration/EvidenceViewer";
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
import { approvalIsOver, filterToQuery, type RegistrationFilter } from "../../lib/registrationStatus";
import AwaitingActivationTable from "../platform-staff/AwaitingActivation";

const PAGE_SIZE = 10;

const STATUS_OPTIONS: { value: RegistrationFilter; label: string }[] = [
  { value: "PENDING", label: "Chờ duyệt" },
  { value: "NEEDS_INFO", label: "Cần bổ sung" },

  { value: "APPROVED", label: "Đã duyệt · chờ kích hoạt" },
  { value: "ACTIVATED", label: "Đã kích hoạt" },

  { value: "REJECTED", label: "Bị từ chối" },
  { value: "CANCELLED", label: "Đã hủy" },
  { value: "EXPIRED_NEEDS_INFO", label: "Hết hạn bổ sung" },
  { value: "EXPIRED_APPROVAL", label: "Hết hạn duyệt" },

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

  const [status, setStatus] = useState<RegistrationFilter>("PENDING");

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
  const [requestingInfo, setRequestingInfo] = useState(false);
  const [viewing, setViewing] = useState<{ applicationId: string; documentId: string; title: string } | null>(null);
  const viewerName = useAppStore((s) => s.currentUser?.name || s.currentUser?.email || "Nhân viên nền tảng");

  const load = useCallback(async () => {
    setLoading(true);

    try {
      setData(
        await reviewApi.listRegistrations({
          page,

          limit: PAGE_SIZE,

          search,

          ...filterToQuery(status),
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
    } catch (err) {
      if (err instanceof ApiError && err.code === "APPROVAL_EXPIRED") {
        // BE là bên quyết định hạn duyệt: tải lại để màn hiện đúng trạng thái đã khoá.
        message.warning("Hồ sơ đã quá hạn duyệt (30 ngày) nên không thể gửi lại link hay đổi gói.");
        try { setDetail(await reviewApi.getRegistration(detail.id)); } catch { /* giữ nguyên */ }
      } else if (err instanceof ApiError && err.code === "LINK_ALREADY_RENEWED") {
        const body = err.body as { issuedAt?: string } | null;
        message.warning(`Vừa có liên kết mới lúc ${body?.issuedAt ? formatDateTime(body.issuedAt) : "vài phút trước"}. Đã tải lại hồ sơ.`);
        try { setDetail(await reviewApi.getRegistration(detail.id)); } catch { /* giữ nguyên */ }
      } else showApiError(message.error, err, "Không thực hiện được yêu cầu hỗ trợ");
    }
    finally { setSupportSaving(false); }
  };

  /** Hai người xử lý cùng lúc: tải lại hồ sơ và nói rõ ai đã xử lý; các lỗi khác báo như thường. */
  const reviewError = async (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.code === "ALREADY_HANDLED") {
      const body = err.body as { handledBy?: string | null } | null;
      message.warning(`Đã được ${body?.handledBy ?? "người khác"} xử lý. Đã tải lại hồ sơ.`);
      if (detail) { try { setDetail(await reviewApi.getRegistration(detail.id)); } catch { /* giữ nguyên */ } }
      setApproving(false); setRejecting(false); setRequestingInfo(false);
      await load();
      setAwaitingReload((n) => n + 1);
      return;
    }
    showApiError(message.error, err, fallback);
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
            render: (s: RegistrationStatus, row: RegistrationApplication) => <RegistrationChip status={s} expiredReason={row.expiredReason} />,
          },
        ];

  /** Quá hạn duyệt: BE từ chối gửi lại link và đổi gói (409 APPROVAL_EXPIRED), nên màn khoá luôn hai việc đó. */
  const approvalOver = detail?.status === "APPROVED" && approvalIsOver(detail.approvalExpiresAt);

  const dialogs = (
    <>
      <FormModal
        title={detail?.businessName ?? "Chi tiết hồ sơ"}
        open={!!openId}
        onClose={() => setOpenId(null)}
        width={720}
        cancelText="Đóng"
        footer={
          detail?.status === "PENDING" ? (
            <>
              <ActionButton danger icon={<X size={15} />} onClick={() => setRejecting(true)}>
                Từ chối
              </ActionButton>
              <ActionButton icon={<FileQuestion size={15} />} onClick={() => setRequestingInfo(true)}>
                Yêu cầu bổ sung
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
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
              <RegistrationChip status={detail.status} expiredReason={detail.expiredReason} />
              <span style={{ fontSize: 12.5, color: palette.textMuted }}>Nộp lúc {formatDateTime(detail.createdAt)}</span>
            </div>
            <DetailSection title="Doanh nghiệp">
              <Field label="Mã hồ sơ">{detail.applicationCode}</Field>
              <Field label="Mã số thuế">{dash(detail.taxCode)}</Field>
              <Field label="Loại hình">{detail.businessType === "HOUSEHOLD" ? "Hộ kinh doanh" : detail.businessType === "ENTERPRISE" ? "Doanh nghiệp" : "—"}</Field>
              {detail.expectedBranchCount ? <Field label="Số chi nhánh dự kiến">{detail.expectedBranchCount}</Field> : null}
              <Field label={detail.status === "PENDING" ? "Gói mong muốn" : "Gói đã yêu cầu"}>
                {detail.requestedPlan ? `${detail.requestedPlan.name} · ${planPriceLabel(detail.requestedPlan)}` : "Chưa chọn"}
              </Field>
              {detail.approvedPlan && <Field label="Gói đã duyệt">{`${detail.approvedPlan.name} · ${planPriceLabel(detail.approvedPlan)}`}</Field>}
              <Field label="Địa chỉ trụ sở" wide>{dash(detail.headquartersAddress)}</Field>
            </DetailSection>
            <TaxCodeWarning matches={detail.taxCodeMatches} />
            <PhoneInUseWarning inUse={detail.phoneInUse} />
            <DetailSection title="Người đại diện">
              <Field label="Họ tên">{detail.representativeName}</Field>
              <Field label="Điện thoại">{detail.representativePhone}</Field>
              <Field label="Email" wide>{detail.representativeEmail}</Field>
            </DetailSection>
            {detail.activationExpiresAt && detail.status === "APPROVED" && <Field label="Link hết hạn">{formatDateTime(detail.activationExpiresAt)}</Field>}
            {detail.approvalExpiresAt && detail.status === "APPROVED" && <Field label="Hạn duyệt">{formatDateTime(detail.approvalExpiresAt)}</Field>}
            {detail.needsInfo && (
              <Alert
                type="warning"
                showIcon
                style={{ margin: "10px 0" }}
                message={`Đang chờ người nộp bổ sung: ${detail.needsInfo.documentTypes.map((type) => DOCUMENT_LABEL[type]).join(", ")}`}
                description={<div><div style={{ whiteSpace: "pre-wrap" }}>{detail.needsInfo.note}</div>{detail.needsInfo.expiresAt && <div>Hạn: {formatDateTime(detail.needsInfo.expiresAt)}</div>}</div>}
              />
            )}
            <EvidenceList detail={detail} onView={(document) => setViewing({ applicationId: detail.id, documentId: document.id, title: DOCUMENT_LABEL[document.type] })} />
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
                <Field label="Tài khoản quản lý toàn chuỗi">
                  {dash(detail.approved.ownerEmail)}
                </Field>
              </>
            )}
            {detail.status === "APPROVED" && <div style={{ marginTop: 20, display: "grid", gap: 10 }}>
              <strong>Hỗ trợ kích hoạt</strong>
              {approvalOver && <Alert type="warning" showIcon message="Hồ sơ đã quá hạn duyệt" description={"Đã quá 30 ngày kể từ khi duyệt mà chưa kích hoạt nên không gửi lại link hay đổi gói được. Hệ thống sẽ tự chuyển hồ sơ sang \"Hết hạn duyệt\"."} />}
              {approvalOver ? null : detail.hasFirstPeriodInvoice
                ? <span>Hồ sơ đã tạo hoá đơn kỳ đầu. Sau khi kích hoạt, có thể đăng ký đổi gói cho kỳ kế tiếp.</span>
                : <Select placeholder="Đổi gói đã duyệt" value={supportPlanId} onChange={setSupportPlanId} options={plans.filter((p) => p.isActive && p.code !== "TRIAL" && p.id !== detail.approvedPlan?.id).map((p) => ({ value: p.id, label: `${p.name} · ${formatVnd(p.monthlyPrice)}/tháng` }))} />}
              {!approvalOver && <Input.TextArea placeholder="Ghi chú hỗ trợ bắt buộc" value={supportNote} onChange={(e) => setSupportNote(e.target.value)} maxLength={1000} rows={2} />}
              {!approvalOver && !detail.hasFirstPeriodInvoice && <ActionButton disabled={!supportPlanId || supportNote.trim().length < 3} loading={supportSaving} onClick={() => void support("plan")}>Đổi gói được duyệt</ActionButton>}
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {!approvalOver && <ActionButton disabled={supportNote.trim().length < 3} loading={supportSaving} onClick={() => void support("resend")}>Gửi lại link kích hoạt</ActionButton>}
                {detail.emailDeliveryStatus === "FAILED" && <Tag color="error" style={{ margin: 0 }}>Chưa gửi được email</Tag>}
                {detail.emailDeliveryStatus === "PENDING" && <Tag style={{ margin: 0 }}>Email đang chờ gửi</Tag>}
              </div>
            </div>}
            {detail.supportActions.length > 0 && <div style={{ marginTop: 20 }}><GroupLabel>Lịch sử hỗ trợ</GroupLabel>{detail.supportActions.map((entry) => <div key={entry.id} style={{ padding: "8px 0", borderBottom: `1px solid ${palette.line}`, fontSize: 12 }}>{formatDateTime(entry.createdAt)} · {entry.actor?.email ?? (entry.actorType === "APPLICANT" ? "Người nộp hồ sơ" : "Hệ thống")}<br />{entry.note}</div>)}</div>}

          </>
        )}
      </FormModal>

      {detail && (
        <ApproveModal
          open={approving}
          application={detail}
          plans={plans}
          approve={(planId, checklist) => reviewApi.approveRegistration(detail.id, { planId, checklist })}
          onError={(err) => reviewError(err, "Không duyệt được hồ sơ")}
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
        <RequestInfoModal
          open={requestingInfo}
          application={detail}
          submit={(types, note) => reviewDocumentsApi.requestInfo(basePath, detail.id, types, note)}
          onError={(err) => reviewError(err, "Không gửi được yêu cầu bổ sung")}
          onClose={() => setRequestingInfo(false)}
          onDone={async () => {
            setRequestingInfo(false);
            await afterReview(await reviewApi.getRegistration(detail.id));
            message.success("Đã gửi yêu cầu bổ sung tới người nộp hồ sơ");
          }}
        />
      )}
      <EvidenceViewer target={viewing} viewerName={viewerName} onClose={() => setViewing(null)} />
      {detail && (
        <RejectModal
          open={rejecting}
          application={detail}
          reject={(reason) => reviewApi.rejectRegistration(detail.id, reason)}
          onError={(err) => reviewError(err, "Không từ chối được hồ sơ")}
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
        <AwaitingActivationTable search={search} reloadKey={awaitingReload} onOpen={setOpenId} stickyHeight={stickyHeight} />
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

export const CHECKLIST_ITEMS: { key: keyof ApprovalChecklist; label: string; hint: string }[] = [
  { key: "mstActive", label: "Mã số thuế đang hoạt động", hint: "Tra cứu trên cổng thông tin thuế, trạng thái đang hoạt động." },
  { key: "businessNameMatches", label: "Tên doanh nghiệp khớp giấy chứng nhận", hint: "Tên đã nhập giống tên trên giấy chứng nhận đăng ký." },
  { key: "representativeMatchesId", label: "Tên người đại diện khớp CCCD", hint: "Họ tên người đại diện giống họ tên trên CCCD." },
  { key: "idCardValid", label: "CCCD hợp lệ", hint: "Còn hạn, không bị chỉnh sửa, hai mặt thuộc cùng một thẻ." },
  { key: "noDuplicateConcern", label: "Không có nghi vấn trùng lặp", hint: "Đã xem cảnh báo trùng mã số thuế và không thấy dấu hiệu gian lận." },
];
const EMPTY_CHECKLIST: ApprovalChecklist = { mstActive: false, businessNameMatches: false, representativeMatchesId: false, idCardValid: false, noDuplicateConcern: false };
export const checklistComplete = (checklist: ApprovalChecklist) => CHECKLIST_ITEMS.every((item) => checklist[item.key]);

/** Danh sách minh chứng của hồ sơ; chỉ bấm "Xem" mới xin link ký (BR-97). */
function GroupLabel({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 0.4, textTransform: "uppercase", color: palette.textMuted, margin: "4px 0 6px" }}>{children}</div>;
}

/** Nhóm thông tin hai cột trong hộp chi tiết; mục `wide` chiếm cả hàng. */
function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 14 }}>
      <GroupLabel>{title}</GroupLabel>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", columnGap: 32, borderTop: `1px solid ${palette.line}` }}>{children}</div>
    </div>
  );
}

function EvidenceList({ detail, onView }: { detail: RegistrationDetail; onView: (document: RegistrationDetail["documents"][number]) => void }) {
  return (
    <div style={{ margin: "18px 0 4px" }}>
      <GroupLabel>Minh chứng</GroupLabel>
      {detail.documents.length === 0 && (
        <div style={{ fontSize: 13, color: palette.textMuted, marginTop: 6 }}>
          Hồ sơ này chưa có minh chứng (nộp trước khi có quy định mới). Dùng "Yêu cầu bổ sung" để người nộp tải đủ 3 loại.
        </div>
      )}
      {detail.documents.map((document) => (
        <div key={document.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: `1px solid ${palette.line}`, fontSize: 13 }}>
          <span>{DOCUMENT_LABEL[document.type]} · bản {document.version}</span>
          {document.deletedAt
            ? <span style={{ color: palette.textMuted }}>Đã xoá theo hạn lưu trữ</span>
            : <ActionButton size="small" icon={<Eye size={14} />} onClick={() => onView(document)}>Xem</ActionButton>}
        </div>
      ))}
    </div>
  );
}

function ApproveModal({
  open,
  application,
  plans,
  approve,
  onError,
  onClose,
  onDone,
}: {
  open: boolean;
  application: RegistrationDetail;
  plans: ServicePlan[];
  approve: (planId: string, checklist: ApprovalChecklist) => Promise<RegistrationDetail>;
  onError: (err: unknown) => void | Promise<void>;
  onClose: () => void;
  onDone: (updated: RegistrationDetail) => void | Promise<void>;
}) {
  const { message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [checklist, setChecklist] = useState<ApprovalChecklist>(EMPTY_CHECKLIST);
  const [planId, setPlanId] = useState<string | undefined>(application.requestedPlan?.id);
  useEffect(() => {
    if (open) { setPlanId(application.requestedPlan?.id); setChecklist(EMPTY_CHECKLIST); }
  }, [open, application.id, application.requestedPlan?.id]);

  const ready = checklistComplete(checklist) && Boolean(planId);

  const submit = async () => {
    if (!ready || saving) return;
    setSaving(true);
    try {
      if (!planId) { message.warning("Chọn gói dịch vụ"); return; }
      await onDone(await approve(planId, checklist));
    } catch (err) {
      await onError(err);
    } finally {
      setSaving(false);
    }
  };

  const requested = application.requestedPlan;
  const asksTrial = requested?.code === "TRIAL";
  const paidPlan = requested && !asksTrial ? requested : null;
  // Hồ sơ chọn dùng thử: mặc định duyệt dùng thử; chỉ đổi sang gói trả phí khi BE báo không dùng thử được.
  const choices = [
    ...(asksTrial ? [{ value: requested.id, label: `${requested.name} · ${planPriceLabel(requested)}` }] : []),
    ...plans.filter((p) => p.isActive && p.code !== "TRIAL").map((p) => ({ value: p.id, label: `${p.name} · ${planPriceLabel(p)}` })),
  ];

  return (
    <FormModal
      title={`Duyệt hồ sơ · ${application.businessName}`}
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      closable={!saving}
      maskClosable={!saving}
      destroyOnHidden
      footer={
        <ActionButton type="primary" loading={saving} disabled={!ready} onClick={submit}>
          Duyệt và gửi link kích hoạt
        </ActionButton>
      }
    >
      <p>
        {requested ? `Người đăng ký chọn gói ${requested.name}.` : "Hồ sơ chưa chọn gói: hãy chọn gói trước khi duyệt."}{" "}
        {asksTrial && planId === requested.id ? "Email duyệt sẽ có link bắt đầu dùng thử, không cần thanh toán." : "Email duyệt sẽ nêu giá tháng và hai cách kích hoạt (trả tháng đầu hoặc dùng thử 14 ngày miễn phí)."} Doanh nghiệp và quản lý toàn chuỗi được tạo khi kích hoạt.
      </p>
      {paidPlan
        ? <div style={{ fontWeight: 600 }}>{paidPlan.name} · {planPriceLabel(paidPlan)}</div>
        : <Select style={{ width: "100%" }} placeholder="Gói dịch vụ" value={planId} onChange={setPlanId} options={choices} data-testid="approve-plan" />}
      {asksTrial && <div style={{ marginTop: 6, fontSize: 12.5, color: palette.textMuted }}>Mỗi mã số thuế chỉ dùng thử một lần. Nếu không duyệt dùng thử được, liên hệ người nộp rồi chọn gói trả phí.</div>}
      <div style={{ margin: "16px 0 6px", fontSize: 12.5, fontWeight: 600, color: palette.textMuted }}>Xác nhận đã kiểm tra (bắt buộc đủ 5 mục)</div>
      <div style={{ display: "grid", gap: 10 }}>
        {CHECKLIST_ITEMS.map((item) => (
          <Checkbox key={item.key} checked={checklist[item.key]} disabled={saving} onChange={(event) => setChecklist((prev) => ({ ...prev, [item.key]: event.target.checked }))}>
            <span style={{ fontWeight: 500 }}>{item.label}</span>
            <span style={{ display: "block", fontSize: 12.5, color: palette.textMuted }}>{item.hint}</span>
          </Checkbox>
        ))}
      </div>
      <div style={{ marginTop: 12, padding: "10px 14px", background: palette.paperSubtle, borderRadius: 10, fontSize: 13.5 }}>
        Link kích hoạt có hiệu lực 7 ngày kể từ khi duyệt. Kết quả kiểm tra được lưu cùng nhật ký duyệt.
      </div>
    </FormModal>
  );
}

function RequestInfoModal({
  open,
  application,
  submit,
  onError,
  onClose,
  onDone,
}: {
  open: boolean;
  application: RegistrationDetail;
  submit: (types: RegistrationDocumentType[], note: string) => Promise<unknown>;
  onError: (err: unknown) => void | Promise<void>;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [types, setTypes] = useState<RegistrationDocumentType[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setTypes([]); setNote(""); } }, [open]);
  const noteOk = note.trim().length >= 3;
  const ready = types.length > 0 && noteOk;

  const send = async () => {
    if (!ready || saving) return;
    setSaving(true);
    try {
      await submit(types, note);
      await onDone();
    } catch (err) {
      await onError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      title={`Yêu cầu bổ sung · ${application.businessName}`}
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      closable={!saving}
      maskClosable={!saving}
      destroyOnHidden
      footer={<ActionButton type="primary" loading={saving} disabled={!ready} onClick={send}>Gửi yêu cầu bổ sung</ActionButton>}
    >
      <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, margin: "4px 0 8px" }}>Loại minh chứng cần nộp lại</div>
      <Checkbox.Group value={types} onChange={(values) => setTypes(values as RegistrationDocumentType[])} style={{ display: "grid", gap: 8 }}>
        {DOCUMENT_TYPES.map((type) => <Checkbox key={type} value={type}>{DOCUMENT_LABEL[type]}</Checkbox>)}
      </Checkbox.Group>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, margin: "16px 0 6px" }}>Ghi chú cho người nộp (tối thiểu 3 ký tự)</div>
      <Input.TextArea rows={3} maxLength={1000} showCount value={note} status={note.length > 0 && !noteOk ? "error" : undefined} onChange={(event) => setNote(event.target.value)} />
      {note.length > 0 && !noteOk && <div role="alert" style={{ marginTop: 4, fontSize: 12.5, color: palette.error.text }}>Nhập ít nhất 3 ký tự</div>}
      <div style={{ marginTop: 12, padding: "10px 14px", background: palette.paperSubtle, borderRadius: 10, fontSize: 13.5 }}>
        Người nộp nhận email kèm link theo dõi, có 7 ngày để bổ sung. Quá hạn, hồ sơ tự đóng.
      </div>
    </FormModal>
  );
}

function RejectModal({
  open,
  application,
  reject,
  onError,
  onClose,
  onDone,
}: {
  open: boolean;
  application: RegistrationDetail;
  reject: (reason: string) => Promise<RegistrationDetail>;
  onError: (err: unknown) => void | Promise<void>;
  onClose: () => void;
  onDone: (updated: RegistrationDetail) => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  const reasonOk = reason.trim().length >= 3;

  const submit = async () => {
    if (!reasonOk || saving) return;
    setSaving(true);
    try {
      await onDone(await reject(reason.trim()));
    } catch (err) {
      await onError(err);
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
        <ActionButton danger type="primary" loading={saving} disabled={!reasonOk} onClick={submit}>
          Từ chối hồ sơ
        </ActionButton>
      }
    >
      <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, margin: "8px 0 6px" }}>
        Lý do (bắt buộc, tối thiểu 3 ký tự)
      </div>
      <Input.TextArea rows={3} maxLength={1000} showCount value={reason} status={reason.length > 0 && !reasonOk ? "error" : undefined} onChange={(e) => setReason(e.target.value)} />
      {reason.length > 0 && !reasonOk && <div role="alert" style={{ marginTop: 4, fontSize: 12.5, color: palette.error.text }}>Nhập ít nhất 3 ký tự</div>}
    </FormModal>
  );
}

const REGISTRATION_STATUS_TEXT: Record<string, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  ACTIVATED: "Đã kích hoạt",
  REJECTED: "Bị từ chối",
  NEEDS_INFO: "Cần bổ sung",
  CANCELLED: "Đã hủy",
  EXPIRED: "Hết hạn",
};

export const PHONE_IN_USE_REJECT_REASON = "Số điện thoại đã được dùng cho một tài khoản, vui lòng nộp hồ sơ mới với số khác";

/** BR-139: số điện thoại đã thuộc một tài khoản. Cùng kiểu với cảnh báo mã số thuế, nhưng hồ sơ này không duyệt được. */
export function PhoneInUseWarning({ inUse }: { inUse?: boolean }) {
  if (!inUse) return null;
  return (
    <Alert
      data-testid="phone-duplicate"
      type="warning"
      showIcon
      style={{ margin: "4px 0 14px" }}
      message="Số điện thoại đã thuộc về một tài khoản"
      description={
        <div style={{ display: "grid", gap: 2, fontSize: 13 }}>
          <div>Không duyệt được hồ sơ này. Hãy Từ chối với lý do:</div>
          <div style={{ color: palette.textMuted }}>{`“${PHONE_IN_USE_REJECT_REASON}”`}</div>
        </div>
      }
    />
  );
}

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
