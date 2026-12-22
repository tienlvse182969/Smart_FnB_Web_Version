import { planPriceLabel } from "../../lib/planPrice";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Modal, Progress, Spin, Steps, Typography } from "antd";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { ApiError } from "../../api/http/client";
import { DOCUMENT_LABEL, DOCUMENT_TYPES, registrationApi, type TrackingView } from "../../api/registration";
import { palette } from "../../theme";
import { formatDateTime, formatVnd } from "../../lib/reportFormat";
import type { RegistrationDocumentType, RegistrationStatus } from "../../types";
import EvidenceField from "./EvidenceField";
import { DEFAULT_MAX_BYTES, apiCode } from "./registrationRules";

const BUSINESS_TYPE_TEXT = { ENTERPRISE: "Doanh nghiệp", HOUSEHOLD: "Hộ kinh doanh" } as const;

/** Nội dung riêng cho từng kết cục: link sai/đã thay, và từng trạng thái cuối. */
const CLOSED_TEXT: Record<string, { type: "success" | "info" | "warning" | "error"; title: string; body: string }> = {
  ACTIVATED: { type: "success", title: "Hồ sơ đã được kích hoạt", body: "Doanh nghiệp của bạn đã sẵn sàng. Hãy đăng nhập bằng tài khoản quản lý toàn chuỗi đã được gửi qua email." },
  REJECTED: { type: "error", title: "Hồ sơ không được duyệt", body: "Lý do đã được gửi tới email của bạn. Bạn có thể nộp hồ sơ mới sau khi chuẩn bị lại giấy tờ." },
  CANCELLED: { type: "info", title: "Hồ sơ đã được hủy", body: "Hồ sơ này không còn hiệu lực. Nếu cần, bạn có thể nộp hồ sơ mới." },
  EXPIRED: { type: "warning", title: "Hồ sơ đã hết hạn", body: "Hồ sơ không được bổ sung trong 7 ngày nên đã đóng. Bạn có thể nộp hồ sơ mới." },
};

/** Hồ sơ hết hạn vì hai lý do khác nhau; `expiredReason` từ BE (`TRACKING_CLOSED`) quyết định câu nói. */
export function closedText(status: string, expiredReason?: string | null) {
  if (status === "EXPIRED" && expiredReason === "APPROVAL_TIMEOUT") {
    return { type: "warning" as const, title: "Hồ sơ đã hết hạn kích hoạt", body: "Hồ sơ đã quá 30 ngày kể từ khi được duyệt mà chưa kích hoạt. Bạn có thể nộp hồ sơ mới." };
  }
  return CLOSED_TEXT[status] ?? { type: "info" as const, title: "Hồ sơ đã kết thúc", body: "Liên kết theo dõi này không còn dùng được." };
}

export function trackingStepIndex(status: RegistrationStatus): number {
  if (status === "APPROVED") return 2;
  if (status === "ACTIVATED") return 3;
  return 1;
}

type Load = { state: "loading" } | { state: "ready"; view: TrackingView } | { state: "closed"; status: string; expiredReason?: string | null } | { state: "invalid" } | { state: "failed"; message: string };

/** Trang người nộp theo dõi hồ sơ qua link trong email. Không hiện tệp hay link tệp. */
export default function TrackingScreen() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [files, setFiles] = useState<Partial<Record<RegistrationDocumentType, File>>>({});
  const [fileErrors, setFileErrors] = useState<Partial<Record<RegistrationDocumentType, string>>>({});
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Link chứa mã bí mật: không để trình duyệt gửi nó đi dưới dạng Referer.
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.appendChild(meta);
    return () => { meta.remove(); };
  }, []);

  const fetchView = useCallback(async () => {
    if (!token) { setLoad({ state: "invalid" }); return; }
    setLoad({ state: "loading" });
    try {
      setLoad({ state: "ready", view: await registrationApi.tracking(token) });
    } catch (error) {
      if (error instanceof ApiError && error.code === "TRACKING_CLOSED") {
        const body = error.body as { status?: string; expiredReason?: string | null } | null;
        setLoad({ state: "closed", status: String(body?.status ?? ""), expiredReason: body?.expiredReason ?? null });
      } else if (error instanceof ApiError && error.status === 404) setLoad({ state: "invalid" });
      else setLoad({ state: "failed", message: error instanceof ApiError && error.status === 0 ? error.message : "Không tải được hồ sơ. Vui lòng thử lại." });
    }
  }, [token]);

  useEffect(() => { void fetchView(); }, [fetchView]);

  const view = load.state === "ready" ? load.view : undefined;
  const requested = view?.needsInfo?.documentTypes ?? [];
  const allProvided = requested.length > 0 && requested.every((type) => files[type]);

  const supplement = async () => {
    if (uploading || !allProvided) return;
    setUploading(true);
    setActionError("");
    setProgress(0);
    try {
      await registrationApi.supplement(token, files, setProgress);
      setFiles({});
      setNotice("Đã nhận phần bổ sung. Hồ sơ của bạn đang được xem xét lại.");
      await fetchView();
    } catch (error) {
      if (error instanceof ApiError && error.code === "TRACKING_CLOSED") { await fetchView(); return; }
      setActionError(error instanceof ApiError && error.message ? error.message : "Không gửi được phần bổ sung. Vui lòng thử lại.");
      if (/^DOCUMENT_/.test(apiCode(error) ?? "")) setFileErrors({});
    } finally {
      setUploading(false);
    }
  };

  const cancel = async () => {
    setCancelling(true);
    setActionError("");
    try {
      await registrationApi.cancel(token);
      setConfirmCancel(false);
      setNotice("");
      setLoad({ state: "closed", status: "CANCELLED" });
    } catch (error) {
      setConfirmCancel(false);
      if (error instanceof ApiError && (error.code === "TRACKING_CLOSED" || error.status === 404)) await fetchView();
      else setActionError(error instanceof ApiError && error.message ? error.message : "Không hủy được hồ sơ. Vui lòng thử lại.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: palette.paper }}>
      <Card style={{ width: "min(100%, 640px)", borderRadius: 16 }}>
        <Typography.Title level={3} style={{ marginTop: 0 }}>Theo dõi hồ sơ đăng ký</Typography.Title>

        {load.state === "loading" && <div style={{ textAlign: "center", padding: 24 }}><Spin /></div>}

        {load.state === "invalid" && (
          <Alert type="error" showIcon message="Liên kết không hợp lệ" description="Liên kết sai hoặc đã được thay bằng một liên kết mới hơn. Hãy mở liên kết trong email gần nhất mà chúng tôi gửi cho bạn." />
        )}

        {load.state === "failed" && (
          <Alert type="warning" showIcon message={load.message} action={<Button size="small" onClick={() => void fetchView()}>Thử lại</Button>} />
        )}

        {load.state === "closed" && (() => {
          const text = closedText(load.status, load.expiredReason);
          return (
            <Alert
              type={text.type}
              showIcon
              message={text.title}
              description={<span>{text.body}{load.status === "ACTIVATED" && <> <Link to="/login">Đăng nhập</Link></>}{load.status !== "ACTIVATED" && <> <Link to="/signup">Nộp hồ sơ mới</Link></>}</span>}
            />
          );
        })()}

        {view && (
          <>
            <Steps
              size="small"
              current={trackingStepIndex(view.status)}
              status={view.status === "NEEDS_INFO" ? "error" : "process"}
              items={[
                { title: "Đã nộp" },
                { title: view.status === "NEEDS_INFO" ? "Cần bổ sung" : "Đang xét duyệt" },
                { title: "Đã duyệt" },
                { title: "Kích hoạt" },
              ]}
              style={{ margin: "8px 0 20px" }}
            />

            {notice && <Alert type="success" showIcon message={notice} closable onClose={() => setNotice("")} style={{ marginBottom: 16 }} />}
            {view.status === "APPROVED" && <Alert type="success" showIcon style={{ marginBottom: 16 }} message="Hồ sơ đã được duyệt" description={`Chúng tôi đã gửi email kèm link kích hoạt. Mở email đó để ${view.requestedPlan?.code === "TRIAL" ? "bắt đầu dùng thử 14 ngày miễn phí" : "trả tháng đầu hoặc dùng thử 14 ngày miễn phí"}. Nếu link đã hết hạn, mở lại link đó và bấm "Gửi liên kết mới".${view.approvalExpiresAt ? ` Hồ sơ cần được kích hoạt trước ${formatDateTime(view.approvalExpiresAt)}.` : ""}`} />}
            {view.status === "PENDING" && <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Hồ sơ đang chờ xét duyệt" description="Nhân viên nền tảng sẽ kiểm tra giấy tờ và báo kết quả qua email." />}

            {view.status === "NEEDS_INFO" && view.needsInfo && (
              <section style={{ marginBottom: 20 }}>
                <Alert
                  type="warning"
                  showIcon
                  message="Hồ sơ cần bổ sung"
                  description={<div><div style={{ whiteSpace: "pre-wrap" }}>{view.needsInfo.note}</div><div style={{ marginTop: 6 }}>Hạn bổ sung: <strong>{formatDateTime(view.needsInfo.expiresAt)}</strong>. Quá hạn, hồ sơ sẽ tự đóng.</div></div>}
                />
                <div style={{ display: "grid", gap: 16, marginTop: 16 }}>
                  {requested.map((type) => (
                    <EvidenceField
                      key={type}
                      id={`supplement-${type}`}
                      label={DOCUMENT_LABEL[type]}
                      hint="Tải lại đúng tệp được yêu cầu. Tệp cũ sẽ được thay thế."
                      file={files[type]}
                      maxBytes={DEFAULT_MAX_BYTES}
                      disabled={uploading}
                      externalError={fileErrors[type]}
                      onChange={(file) => setFiles((prev) => ({ ...prev, [type]: file }))}
                    />
                  ))}
                </div>
                {uploading && <Progress percent={progress} size="small" style={{ marginTop: 12 }} />}
                <Button type="primary" block loading={uploading} disabled={!allProvided} onClick={() => void supplement()} style={{ marginTop: 16 }}>
                  Gửi bổ sung
                </Button>
              </section>
            )}

            <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "8px 20px", margin: 0, fontSize: 14 }}>
              <Row label="Mã hồ sơ" value={view.applicationCode} />
              <Row label="Doanh nghiệp" value={view.businessName} />
              <Row label="Loại hình" value={view.businessType ? BUSINESS_TYPE_TEXT[view.businessType] : "—"} />
              <Row label="Mã số thuế" value={view.taxCode ?? "—"} />
              <Row label="Người đại diện" value={view.representativeName} />
              <Row label="Email" value={view.representativeEmail} />
              {view.expectedBranchCount ? <Row label="Chi nhánh dự kiến" value={String(view.expectedBranchCount)} /> : null}
              <Row label="Gói mong muốn" value={view.requestedPlan ? `${view.requestedPlan.name} · ${planPriceLabel(view.requestedPlan)}` : "—"} />
              <Row label="Nộp lúc" value={formatDateTime(view.submittedAt)} />
            </dl>

            <section style={{ marginTop: 20 }}>
              <strong>Minh chứng đã nộp</strong>
              <ul style={{ listStyle: "none", padding: 0, margin: "8px 0 0", display: "grid", gap: 6 }}>
                {DOCUMENT_TYPES.map((type) => {
                  const sent = view.documents.find((doc) => doc.type === type);
                  return (
                    <li key={type} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: sent ? undefined : palette.textMuted }}>
                      <CheckCircle2 size={16} aria-hidden="true" style={{ color: sent ? palette.success.text : palette.line }} />
                      {DOCUMENT_LABEL[type]}{sent ? ` · bản ${sent.version}` : " · chưa có"}
                    </li>
                  );
                })}
              </ul>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>Vì lý do bảo mật, trang này không hiển thị lại ảnh hoặc tệp đã nộp.</Typography.Text>
            </section>

            {actionError && <Alert type="error" showIcon message={actionError} style={{ marginTop: 16 }} />}

            {view.canCancel && (
              <div style={{ marginTop: 24, paddingTop: 16, borderTop: `1px solid ${palette.line}` }}>
                <Button danger onClick={() => setConfirmCancel(true)} disabled={uploading}>Hủy hồ sơ</Button>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal
        open={confirmCancel}
        title="Hủy hồ sơ đăng ký?"
        okText="Hủy hồ sơ"
        cancelText="Giữ hồ sơ"
        okButtonProps={{ danger: true, loading: cancelling }}
        cancelButtonProps={{ disabled: cancelling }}
        closable={!cancelling}
        maskClosable={!cancelling}
        onOk={() => void cancel()}
        onCancel={() => setConfirmCancel(false)}
      >
        <p>Việc hủy <strong>không thể hoàn tác</strong>. Nếu muốn đăng ký lại, bạn phải nộp hồ sơ mới.</p>
        {view?.status === "APPROVED" && <p>Hồ sơ đã được duyệt: link kích hoạt trong email sẽ mất hiệu lực và mọi mã QR thanh toán đang chờ sẽ bị hủy.</p>}
      </Modal>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt style={{ color: palette.textMuted }}>{label}</dt>
      <dd style={{ margin: 0, fontWeight: 500, overflowWrap: "anywhere" }}>{value}</dd>
    </>
  );
}
