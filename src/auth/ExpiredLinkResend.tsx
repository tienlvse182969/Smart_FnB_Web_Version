import { Alert, Button } from "antd";
import { useEffect, useRef, useState } from "react";
import { ApiError, request } from "../api/http/client";
import { formatDateTime } from "../lib/reportFormat";

/** Mã lỗi của `POST activation/resend` mà màn kích hoạt phải chuyển sang màn riêng (không chỉ báo một dòng). */
export type ResendRedirect = "ALREADY_ACTIVATED" | "APPROVAL_EXPIRED" | "INVALID" | "CANCELLED";
const REDIRECTS: ResendRedirect[] = ["ALREADY_ACTIVATED", "APPROVAL_EXPIRED", "INVALID", "CANCELLED"];

/** BE trả `retryAfterSeconds`; trang đếm ngược theo phút, tối thiểu 1 phút. */
export function retryMinutes(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}

/** Câu báo cho từng mã 409 của `activation/resend`. Mã chưa biết dùng câu chung. */
export const RESEND_ERROR_TEXT: Record<string, string> = {
  PAYMENT_CHECK_PENDING: "Hệ thống đang kiểm tra thanh toán của bạn. Vui lòng thử lại sau ít phút.",
  PAYMENT_RECORDED: "Hệ thống đã ghi nhận khoản thanh toán và đang đối soát. Không thanh toán lại; vui lòng liên hệ hỗ trợ.",
  LINK_ALREADY_RENEWED: "Một liên kết mới đã được gửi tới email của bạn. Hãy mở liên kết trong email gần nhất.",
  LINK_STILL_VALID: "Liên kết hiện tại vẫn còn hiệu lực. Hãy tải lại trang hoặc mở liên kết trong email gần nhất.",
};
const GENERIC_ERROR = "Không gửi được liên kết mới. Vui lòng thử lại sau.";

type Sent = { maskedEmail: string; expiresAt: string };

/** Nút "Gửi liên kết mới tới b***@gmail.com" trên màn liên kết kích hoạt hết hạn. */
export default function ExpiredLinkResend({ token, maskedEmail, onRedirect }: { token: string; maskedEmail: string; onRedirect: (code: ResendRedirect) => void }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Sent>();
  const [error, setError] = useState("");
  const [retryUntil, setRetryUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const inFlight = useRef(false);

  useEffect(() => {
    if (!retryUntil) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= retryUntil) { setRetryUntil(0); window.clearInterval(timer); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryUntil]);

  const waitSeconds = retryUntil > now ? Math.ceil((retryUntil - now) / 1000) : 0;

  const resend = async () => {
    // Chặn bấm đúp trước cả khi React kịp vẽ lại trạng thái đang gửi.
    if (inFlight.current || waitSeconds > 0 || sent) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      setSent(await request<Sent>("/registration-applications/activation/resend", { method: "POST", body: { token }, anonymous: true }));
    } catch (err) {
      const code = err instanceof ApiError ? err.code : null;
      if (err instanceof ApiError && err.status === 429) {
        const seconds = Number((err.body as { retryAfterSeconds?: unknown } | null)?.retryAfterSeconds);
        const wait = Number.isFinite(seconds) && seconds > 0 ? seconds : 60;
        setRetryUntil(Date.now() + wait * 1000);
        setError("");
      } else if (code && (REDIRECTS as string[]).includes(code)) onRedirect(code as ResendRedirect);
      else setError((code && RESEND_ERROR_TEXT[code]) || GENERIC_ERROR);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (sent) {
    return <Alert type="success" showIcon style={{ marginTop: 12 }} message={`Đã gửi tới ${sent.maskedEmail}`} description={`Liên kết mới hết hạn lúc ${formatDateTime(sent.expiresAt)}. Hãy mở liên kết trong email mới nhất; liên kết cũ không còn dùng được.`} />;
  }
  return (
    <div style={{ marginTop: 12 }}>
      <Button type="primary" block loading={busy} disabled={waitSeconds > 0} onClick={() => void resend()}>
        Gửi liên kết mới tới {maskedEmail}
      </Button>
      {waitSeconds > 0 && <Alert type="warning" showIcon style={{ marginTop: 10 }} message={`Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau ${retryMinutes(waitSeconds)} phút.`} />}
      {error && <Alert type="error" showIcon style={{ marginTop: 10 }} message={error} />}
    </div>
  );
}
