import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Spin } from "antd";
import FormModal from "../FormModal";
import { palette } from "../../theme";
import { reviewDocumentsApi } from "../../api/registration";
import { formatDateTime } from "../../lib/reportFormat";

type Target = { applicationId: string; documentId: string; title: string } | null;

type LinkState = { url: string; mimeType: string; expiresAt: number } | null;

/**
 * Xem minh chứng của hồ sơ (chỉ nhân viên và Admin). Link ký chỉ được xin khi bấm xem, không giữ lại:
 * hết hạn (tối đa 5 phút) hoặc đóng khung thì bỏ link, muốn xem tiếp phải xin link mới. Mỗi lần xin BE ghi một dòng nhật ký.
 * Tên người xem và thời điểm mở được phủ lên khung xem để răn đe việc chụp màn hình.
 */
export default function EvidenceViewer({ target, viewerName, onClose }: { target: Target; viewerName: string; onClose: () => void }) {
  const [link, setLink] = useState<LinkState>(null);
  const [openedAt, setOpenedAt] = useState(() => new Date());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);

  const request = useCallback(async () => {
    if (!target) return;
    setLoading(true);
    setError("");
    setExpired(false);
    setLink(null);
    try {
      const result = await reviewDocumentsApi.viewLink(target.applicationId, target.documentId);
      setLink({ url: result.url, mimeType: result.mimeType, expiresAt: Date.parse(result.expiresAt) });
      setOpenedAt(new Date());
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      setError(code === "DOCUMENT_DELETED" ? "Tệp đã bị xoá theo thời hạn lưu trữ 30 ngày." : "Không mở được minh chứng. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [target]);

  // Mỗi lần mở một tệp: xin link mới. Đóng khung thì bỏ link.
  useEffect(() => {
    if (!target) { setLink(null); setError(""); setExpired(false); return; }
    void request();
  }, [target, request]);

  // Hết hạn link thì gỡ khung xem, không để link cũ nằm lại trong trang.
  useEffect(() => {
    if (!link) return;
    const wait = Math.max(0, link.expiresAt - Date.now());
    const timer = window.setTimeout(() => { setLink(null); setExpired(true); }, wait);
    return () => window.clearTimeout(timer);
  }, [link]);

  const stamp = `${viewerName} · ${formatDateTime(openedAt.toISOString())}`;
  const isPdf = link?.mimeType === "application/pdf";

  // Đóng là gỡ hẳn khung (không chờ hiệu ứng mờ dần) để link ký không nằm lại trong trang.
  if (!target) return null;

  return (
    <FormModal open onClose={onClose} title={target.title} width={820} cancelText="Đóng" destroyOnHidden scrollBody={false}>
      <div style={{ position: "relative", height: "calc(100vh - 260px)", minHeight: 320, background: palette.paperSubtle, borderRadius: 10, overflow: "hidden" }}>
        {loading && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}><Spin /></div>}
        {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void request()}>Thử lại</Button>} />}
        {expired && (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}>
            <div>
              <p style={{ marginBottom: 12 }}>Liên kết xem đã hết hạn để bảo vệ giấy tờ.</p>
              <Button type="primary" onClick={() => void request()}>Xin liên kết mới</Button>
            </div>
          </div>
        )}
        {link && (
          <>
            {isPdf
              ? <iframe title={target.title} src={link.url} referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", border: 0 }} />
              : <img src={link.url} alt={target.title} referrerPolicy="no-referrer" draggable={false} onContextMenu={(event) => event.preventDefault()} style={{ width: "100%", height: "100%", objectFit: "contain", userSelect: "none" }} />}
            <div aria-hidden="true" data-testid="evidence-watermark" style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
              <div style={{ position: "absolute", inset: "-40%", display: "flex", flexWrap: "wrap", alignContent: "space-around", justifyContent: "space-around", transform: "rotate(-24deg)", color: palette.ink, opacity: 0.16, fontSize: 15, fontWeight: 600, gap: 40 }}>
                {Array.from({ length: 60 }, (_, index) => <span key={index} style={{ whiteSpace: "nowrap" }}>{stamp}</span>)}
              </div>
            </div>
          </>
        )}
      </div>
    </FormModal>
  );
}
