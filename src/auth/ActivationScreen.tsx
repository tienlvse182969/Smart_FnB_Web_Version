import { planPriceLabel } from "../lib/planPrice";
import { Alert, Button, Card, Spin, Typography } from "antd";
import { palette } from "../theme";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError, request } from "../api/http/client";
import { formatVnd } from "../lib/reportFormat";
import ExpiredLinkResend from "./ExpiredLinkResend";

type Activation = {
  businessName: string;
  representativeEmail: string;
  approvedPlan: { name: string; code: string; monthlyPrice: string | number };
  expiresAt: string;
  /** `paid` = false khi hồ sơ được duyệt gói dùng thử (không có gì để trả); `trial` = false khi mã số thuế đã từng dùng thử (BR-68) hoặc nền tảng tắt gói dùng thử (`TRIAL_NOT_OFFERED`). */
  options: { paid: boolean; trial: boolean };
  trialAvailable: boolean;
  trialUnavailableReason: string | null;
  trialDays: number;
};
type MailStatus = "SENT" | "PENDING" | "FAILED";
/** Mỗi lần hỏi, BE tự kiểm tra trực tiếp với PayOS (không chờ webhook), nên chuyển khoản xong là kích hoạt sau vài giây. */
export const ACTIVATION_POLL_MS = 3000;
type Checkout = { emailStatus?: MailStatus; id: string; checkoutUrl: string | null; status: "PENDING" | "PAID" | "FAILED" | "NEEDS_REVIEW"; reviewReason?: string | null };

/** BR-113: email/số điện thoại của hồ sơ đã thuộc tài khoản khác; dùng cho cả trả phí và dùng thử. */
export const ACCOUNT_INFO_IN_USE_MESSAGE = "Thông tin đăng ký đã được dùng cho một tài khoản khác. Vui lòng liên hệ nền tảng để được hỗ trợ.";

/** Mã lỗi `GET activation` của BE → màn lỗi riêng. */
export type ActivationFailure = "INVALID" | "EXPIRED" | "APPROVAL_EXPIRED" | "ALREADY_ACTIVATED" | "CANCELLED" | "UNKNOWN";
export function activationFailure(error: unknown): ActivationFailure {
  const code = error instanceof ApiError ? error.code : null;
  return code === "INVALID" || code === "EXPIRED" || code === "APPROVAL_EXPIRED" || code === "ALREADY_ACTIVATED" || code === "CANCELLED" ? code : "UNKNOWN";
}

/** `GET activation` của link hết hạn kèm email che bớt; `canResend` = false khi hồ sơ có khoản thanh toán đang đối soát. */
export type ExpiredInfo = { maskedEmail?: string; canResend?: boolean };
export function expiredInfo(error: unknown): ExpiredInfo {
  const body = error instanceof ApiError ? (error.body as ExpiredInfo | null) : null;
  return { maskedEmail: typeof body?.maskedEmail === "string" ? body.maskedEmail : undefined, canResend: body?.canResend === true };
}

const FAILURE_VIEW: Record<ActivationFailure, { type: "error" | "warning" | "info" | "success"; title: string; body: string; login?: boolean }> = {
  INVALID: { type: "error", title: "Liên kết không hợp lệ", body: "Liên kết sai hoặc đã được thay bằng liên kết mới hơn. Hãy mở liên kết trong email gần nhất mà chúng tôi gửi cho bạn." },
  EXPIRED: { type: "warning", title: "Liên kết đã hết hạn", body: "Liên kết kích hoạt chỉ có hiệu lực 7 ngày. Vui lòng liên hệ nền tảng Smart F&B để được gửi liên kết mới." },
  APPROVAL_EXPIRED: { type: "warning", title: "Hồ sơ đã hết hạn kích hoạt", body: "Hồ sơ đã quá 30 ngày kể từ khi được duyệt mà chưa kích hoạt. Vui lòng nộp hồ sơ mới." },
  ALREADY_ACTIVATED: { type: "success", title: "Doanh nghiệp đã được kích hoạt", body: "Bạn không cần kích hoạt lần nữa. Hãy đăng nhập bằng tài khoản quản lý toàn chuỗi.", login: true },
  CANCELLED: { type: "info", title: "Hồ sơ đã được hủy", body: "Hồ sơ đăng ký này đã bị hủy nên liên kết không còn dùng được. Bạn có thể nộp hồ sơ mới." },
  UNKNOWN: { type: "warning", title: "Chưa mở được liên kết", body: "Có lỗi khi tải trang. Vui lòng tải lại hoặc liên hệ bộ phận hỗ trợ nếu lỗi tiếp diễn." },
};

export default function ActivationScreen() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const checkoutId = params.get("checkout");
  const [activation, setActivation] = useState<Activation>();
  const [checkout, setCheckout] = useState<Checkout>();
  const [failure, setFailure] = useState<ActivationFailure>();
  const [expired, setExpired] = useState<ExpiredInfo>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mailStatus, setMailStatus] = useState<MailStatus>();
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) { setFailure("INVALID"); setLoading(false); return; }
    let active = true;
    const load = async () => {
      try {
        if (checkoutId) {
          const state = await request<Checkout>(`/registration-applications/activation/checkouts/${checkoutId}?token=${encodeURIComponent(token)}`, { anonymous: true });
          if (!active) return;
          setCheckout(state);
          setMailStatus(state.emailStatus);
          if (state.status === "PAID") { setDone(true); setLoading(false); return; }
          if (state.status === "NEEDS_REVIEW") return;
        }
        const details = await request<Activation>(`/registration-applications/activation?token=${encodeURIComponent(token)}`, { anonymous: true });
        if (active) setActivation(details);
      } catch (err) { if (active) { setExpired(expiredInfo(err)); setFailure(activationFailure(err)); } }
      finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [token, checkoutId]);

  useEffect(() => {
    if (!checkoutId || !token || done || checkout?.status !== "PENDING") return;
    const timer = window.setInterval(async () => {
      try {
        const state = await request<Checkout>(`/registration-applications/activation/checkouts/${checkoutId}?token=${encodeURIComponent(token)}`, { anonymous: true });
        setCheckout(state);
        setMailStatus(state.emailStatus);
        if (state.status === "PAID") setDone(true);
      } catch { /* Giữ trạng thái hiện tại khi mạng chập chờn. */ }
    }, ACTIVATION_POLL_MS);
    return () => window.clearInterval(timer);
  }, [checkoutId, token, done, checkout?.status]);

  const chooseTrial = async () => {
    setBusy(true); setError("");
    try {
      const result = await request<{ emailStatus?: MailStatus }>("/registration-applications/activation/trial", { method: "POST", body: { token }, anonymous: true });
      setMailStatus(result?.emailStatus);
      setDone(true);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : null;
      if (code === "ACCOUNT_INFO_IN_USE") setError(ACCOUNT_INFO_IN_USE_MESSAGE);
      else if (code === "TRIAL_ALREADY_USED") {
        setActivation((prev) => prev && { ...prev, trialAvailable: false, options: { ...prev.options, trial: false }, trialUnavailableReason: "TAX_CODE_ALREADY_TRIED" });
        setError(`Mã số thuế này đã từng dùng thử nên không thể dùng thử lần nữa.${activation?.options.paid === false ? "" : " Bạn có thể trả tháng đầu để kích hoạt."}`);
      } else if (code === "TRIAL_NOT_OFFERED") {
        setActivation((prev) => prev && { ...prev, trialAvailable: false, options: { ...prev.options, trial: false }, trialUnavailableReason: "TRIAL_NOT_OFFERED" });
      } else if (activationFailure(err) !== "UNKNOWN") { setExpired(expiredInfo(err)); setFailure(activationFailure(err)); }
      else setError("Không kích hoạt được gói dùng thử. Vui lòng tải lại trang hoặc liên hệ hỗ trợ.");
    } finally { setBusy(false); }
  };

  const choosePaid = async () => {
    setBusy(true); setError("");
    try {
      const result = await request<Checkout>("/registration-applications/activation/checkout", { method: "POST", body: { token }, anonymous: true });
      if (!result.checkoutUrl) throw new Error("Missing checkout URL");
      window.location.assign(result.checkoutUrl);
    } catch (err) {
      if (err instanceof ApiError && err.code === "ACCOUNT_INFO_IN_USE") setError(ACCOUNT_INFO_IN_USE_MESSAGE);
      else if (err instanceof ApiError && activationFailure(err) !== "UNKNOWN") { setExpired(expiredInfo(err)); setFailure(activationFailure(err)); }
      else setError(err instanceof ApiError && err.status === 409 ? err.message : "Không tạo được liên kết PayOS. Vui lòng thử lại sau.");
      setBusy(false);
    }
  };

  const failureView = failure ? FAILURE_VIEW[failure] : undefined;
  // BE cũ luôn trả paid = true; chỉ ẩn thanh toán khi BE nói rõ là không có.
  const paid = activation?.options.paid !== false;
  const pendingOrReview = checkout?.status === "PENDING" || checkout?.status === "NEEDS_REVIEW";

  return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: palette.paper }}>
    <Card style={{ width: "min(100%, 520px)", borderRadius: 16 }}>
      <Typography.Title level={3}>Kích hoạt Smart F&B</Typography.Title>
      {loading ? <Spin /> : failureView ? (
        <Alert
          type={failureView.type}
          showIcon
          message={failureView.title}
          description={<span>{failure === "EXPIRED" && expired.canResend && expired.maskedEmail ? "Liên kết kích hoạt chỉ có hiệu lực 7 ngày. Bạn có thể nhận liên kết mới qua email đã đăng ký." : failureView.body}{failureView.login && <> <Link to="/login"><Button type="primary" size="small" style={{ marginTop: 8 }}>Đăng nhập</Button></Link></>}{(failure === "CANCELLED" || failure === "APPROVAL_EXPIRED") && <> <Link to="/signup"><Button type={failure === "APPROVAL_EXPIRED" ? "primary" : "link"} size="small" style={failure === "APPROVAL_EXPIRED" ? { marginTop: 8 } : undefined}>Nộp hồ sơ mới</Button></Link></>}{failure === "EXPIRED" && expired.canResend && expired.maskedEmail && <ExpiredLinkResend token={token} maskedEmail={expired.maskedEmail} onRedirect={setFailure} />}</span>}
        />
      ) : done ? <Alert type="success" showIcon message="Doanh nghiệp đã được kích hoạt" description={<span>{mailStatus === "SENT" ? "Email đặt mật khẩu quản lý toàn chuỗi đã được gửi." : mailStatus === "FAILED" ? "Chưa gửi được email đặt mật khẩu. Vui lòng liên hệ hỗ trợ để nhận link mới." : "Email đặt mật khẩu đang chờ gửi."} Sau khi đặt mật khẩu, bạn có thể <Link to="/login">đăng nhập</Link>.</span>} /> : <>
        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
        {checkout?.status === "NEEDS_REVIEW" && <Alert type="warning" showIcon message="Hệ thống đã ghi nhận khoản thu và đang đối soát" description="Vui lòng liên hệ hỗ trợ. Không thanh toán lại." />}
        {activation && <>
          <Typography.Paragraph><strong>{activation.businessName}</strong><br />Email quản lý toàn chuỗi: {activation.representativeEmail}</Typography.Paragraph>
          <Typography.Paragraph>Gói đã duyệt: <strong>{activation.approvedPlan.name}</strong> · {planPriceLabel(activation.approvedPlan)}</Typography.Paragraph>
          <Typography.Paragraph type="secondary">{paid ? "Chọn một cách kích hoạt." : "Bạn không cần thanh toán. 14 ngày tính từ lúc kích hoạt."} Sau khi kích hoạt, bạn sẽ nhận email đặt mật khẩu quản lý toàn chuỗi.</Typography.Paragraph>
          {paid && <Button type="primary" block size="large" loading={busy} disabled={checkout?.status === "NEEDS_REVIEW"} onClick={() => void choosePaid()}>
            Trả tháng đầu · {formatVnd(Number(activation.approvedPlan.monthlyPrice))} qua PayOS
          </Button>}
          {activation.options.trial && activation.trialAvailable ? (
            <Button type={paid ? "default" : "primary"} block size="large" loading={busy} disabled={pendingOrReview} onClick={() => void chooseTrial()} style={{ marginTop: 10 }}>
              {paid ? "Dùng thử" : "Bắt đầu dùng thử"} {activation.trialDays} ngày miễn phí
            </Button>
          ) : (
            <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
              {activation.trialUnavailableReason === "TRIAL_NOT_OFFERED"
                ? `Nền tảng hiện tạm ngừng dùng thử.${paid ? " Bạn trả tháng đầu để kích hoạt." : ""}`
                : `Dùng thử ${activation.trialDays} ngày không áp dụng vì mã số thuế của doanh nghiệp đã từng dùng thử.`}
              {!paid && " Vui lòng liên hệ nền tảng để đổi sang gói trả phí."}
            </Typography.Paragraph>
          )}
          {checkout?.status === "PENDING" && <Alert type="info" showIcon style={{ marginTop: 16 }} message="Đang kiểm tra thanh toán với PayOS…" description={checkout.checkoutUrl ? <a href={checkout.checkoutUrl}>Mở lại trang thanh toán</a> : undefined} />}
        </>}
      </>}
    </Card>
  </main>;
}
