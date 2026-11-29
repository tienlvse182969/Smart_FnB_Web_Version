import { Alert, App, Button, Card, Form, Input, Spin, Tooltip } from "antd";
import { ExternalLink } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useMemo, useState } from "react";
import {
  branchApi,
  hasNonAscii,
  isGoogleReviewUrl,
  receiptSettingsApi,
  RECEIPT_LIMITS,
  showApiError,
  validateReceiptSettings,
  type ReceiptSettings as Saved,
  type ReceiptSettingsInput,
} from "../../api";
import ActionButton from "../../plan/ActionButton";
import { PLATFORM_LOGO } from "../../components/brand/PlatformLogo";
import { SectionTitle } from "../../components/bits";
import { formatDateTime } from "../../lib/reportFormat";
import { useAppStore } from "../../store";
import { inkAlpha, palette, useBrand } from "../../theme";
import type { ApiBranchDetail } from "../../types";

const EMPTY_INPUT: ReceiptSettingsInput = { wifiName: "", wifiPassword: "", reviewUrl: "", footerNote: "" };

const toInput = (saved: Saved): ReceiptSettingsInput => ({
  wifiName: saved.wifiName ?? "",
  wifiPassword: saved.wifiPassword ?? "",
  reviewUrl: saved.reviewUrl ?? "",
  footerNote: saved.footerNote ?? "",
});

const same = (a: ReceiptSettingsInput, b: ReceiptSettingsInput) =>
  (Object.keys(a) as (keyof ReceiptSettingsInput)[]).every((key) => a[key].trim() === b[key].trim());

/**
 * BM-08: Store Manager tuỳ biến hoá đơn của chi nhánh — tên/mật khẩu wifi, link đánh giá Google Maps (in thành mã QR cuối
 * phiếu) và lời nhắn cuối phiếu. Bên phải là bản xem trước khổ 58mm cập nhật theo từng phím gõ. Hết hạn gói thì chỉ đọc.
 */
export default function ReceiptSettings() {
  const { message } = App.useApp();
  const branchId = useAppStore((s) => s.currentBranchId);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [input, setInput] = useState<ReceiptSettingsInput>(EMPTY_INPUT);
  const [branch, setBranch] = useState<ApiBranchDetail | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    receiptSettingsApi
      .getReceiptSettings()
      .then((data) => {
        if (cancelled) return;
        setSaved(data);
        setInput(toInput(data));
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  // Chỉ để phần đầu bản xem trước giống phiếu thật; không tải được thì dùng tên mẫu.
  useEffect(() => {
    if (!branchId) return;
    let cancelled = false;
    branchApi
      .getBranch(branchId)
      .then((data) => !cancelled && setBranch(data))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [branchId]);

  const errors = useMemo(() => validateReceiptSettings(input), [input]);
  const dirty = saved ? !same(input, toInput(saved)) : false;
  const set = (key: keyof ReceiptSettingsInput) => (event: { target: { value: string } }) =>
    setInput((prev) => ({ ...prev, [key]: event.target.value }));

  const save = async () => {
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      const next = await receiptSettingsApi.updateReceiptSettings(input);
      setSaved(next);
      setInput(toInput(next));
      message.success("Đã lưu. Hoá đơn in từ bây giờ sẽ có thông tin mới.");
    } catch (err) {
      showApiError(message.error, err, "Không lưu được tuỳ biến hoá đơn");
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <Alert
        type="error"
        showIcon
        message="Không tải được tuỳ biến hoá đơn"
        action={
          <ActionButton size="small" onClick={() => setNonce((n) => n + 1)}>
            Thử lại
          </ActionButton>
        }
      />
    );
  }
  if (!saved) {
    return (
      <div style={{ display: "grid", placeItems: "center", padding: 60 }}>
        <Spin />
      </div>
    );
  }

  const wifiNameAccent = input.wifiName.trim() && hasNonAscii(input.wifiName);
  const reviewUrlValid = Boolean(input.reviewUrl.trim()) && isGoogleReviewUrl(input.reviewUrl);
  const field = (key: keyof ReceiptSettingsInput, help?: string) => ({
    validateStatus: errors[key] ? ("error" as const) : undefined,
    help: errors[key] ?? help,
  });

  return (
    <div>
      <SectionTitle
        title="Tuỳ biến hoá đơn"
        sub="Thông tin in thêm ở cuối hoá đơn của chi nhánh. Ô nào để trống thì hoá đơn không in dòng đó."
      />
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <Card style={{ borderRadius: 14, flex: "1 1 420px", minWidth: 320 }} styles={{ body: { padding: 20 } }}>
          <Form layout="vertical" requiredMark={false} onFinish={() => void save()}>
            <div style={{ fontWeight: 700, marginBottom: 12 }}>Wifi cho khách</div>
            <Form.Item
              label="Tên wifi"
              {...field(
                "wifiName",
                wifiNameAccent ? "Tên có dấu: máy in chế độ chữ sẽ in thành chữ không dấu." : undefined,
              )}
            >
              <Input
                value={input.wifiName}
                onChange={set("wifiName")}
                maxLength={RECEIPT_LIMITS.wifiName}
                showCount
                placeholder="Ví dụ: CaPhe_Guest"
                data-testid="receipt-wifi-name"
              />
            </Form.Item>
            <Form.Item label="Mật khẩu wifi" {...field("wifiPassword")}>
              <Input
                value={input.wifiPassword}
                onChange={set("wifiPassword")}
                maxLength={RECEIPT_LIMITS.wifiPassword}
                placeholder="Để trống nếu wifi không có mật khẩu"
                autoComplete="off"
                data-testid="receipt-wifi-password"
              />
            </Form.Item>

            <div style={{ fontWeight: 700, margin: "8px 0 12px" }}>Mã QR đánh giá quán</div>
            <Form.Item
              label="Link đánh giá trên Google Maps"
              {...field(
                "reviewUrl",
                "Mở Google Maps → hồ sơ quán → Chia sẻ (hoặc “Xin đánh giá” trong Google Business Profile) rồi dán link vào đây.",
              )}
            >
              <Input
                value={input.reviewUrl}
                onChange={set("reviewUrl")}
                placeholder="https://g.page/r/…/review"
                inputMode="url"
                data-testid="receipt-review-url"
                // luôn giữ `suffix` (chỉ đổi trạng thái nút) để antd không dựng lại ô nhập và làm mất con trỏ khi đang gõ
                suffix={
                  <Tooltip title={reviewUrlValid ? "Mở link trong tab mới để chắc chắn dẫn tới đúng quán" : undefined}>
                    <Button
                      type="link"
                      size="small"
                      icon={<ExternalLink size={14} />}
                      href={reviewUrlValid ? input.reviewUrl.trim() : undefined}
                      target="_blank"
                      rel="noreferrer"
                      disabled={!reviewUrlValid}
                      data-testid="receipt-review-open"
                      style={{ paddingInline: 4, height: "auto" }}
                    >
                      Mở thử
                    </Button>
                  </Tooltip>
                }
              />
            </Form.Item>

            <div style={{ fontWeight: 700, margin: "8px 0 12px" }}>Lời nhắn cuối hoá đơn</div>
            <Form.Item {...field("footerNote", "Để trống thì in “Cảm ơn quý khách!”.")}>
              <Input.TextArea
                value={input.footerNote}
                onChange={set("footerNote")}
                maxLength={RECEIPT_LIMITS.footerNote}
                showCount
                autoSize={{ minRows: 2, maxRows: 4 }}
                placeholder="Ví dụ: Hẹn gặp lại quý khách!"
                data-testid="receipt-footer-note"
              />
            </Form.Item>

            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <ActionButton
                type="primary"
                htmlType="submit"
                loading={saving}
                disabled={!dirty || Object.keys(errors).length > 0}
                data-testid="receipt-save"
              >
                Lưu thay đổi
              </ActionButton>
              {dirty ? (
                <ActionButton onClick={() => setInput(toInput(saved))} disabled={saving}>
                  Huỷ thay đổi
                </ActionButton>
              ) : null}
              {saved.updatedAt ? (
                <span style={{ color: palette.textMuted, fontSize: 12.5 }}>
                  Cập nhật lần cuối {formatDateTime(saved.updatedAt)}
                </span>
              ) : null}
            </div>
          </Form>
        </Card>

        <div style={{ flex: "0 0 auto" }}>
          <div style={{ fontSize: 13, color: palette.textMuted, marginBottom: 8 }}>Xem trước (khổ 58mm)</div>
          <ReceiptPreview input={input} branch={branch} />
        </div>
      </div>
    </div>
  );
}

/** Món mẫu của bản xem trước: tên, số lượng, đơn giá, dòng phụ (tuỳ chọn/ghi chú). */
const SAMPLE_ITEMS = [
  { name: "Cà phê sữa đá", quantity: 1, unitPrice: 29_000, extras: ["Size L, Ít đá"] },
  { name: "Trà đào cam sả", quantity: 2, unitPrice: 45_000, extras: ["+1 Trân châu", "Ghi chú: Ít ngọt"] },
];

const vnd = (value: number) => value.toLocaleString("vi-VN");

/**
 * Bảng món 2 cột giống bill PDF (BE `receipt-pdf.service.ts`): trái là tên món, "SL: 2 × 45.000" và dòng phụ; phải là
 * thành tiền ngang hàng tên món, đơn vị ₫ ghi ở tiêu đề cột.
 */
function ItemsTable() {
  const cell = { padding: "3px 0", verticalAlign: "top" } as const;
  return (
    <table data-testid="preview-items" style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ borderBottom: `1px solid ${palette.ink}` }}>
          <th style={{ ...cell, textAlign: "left" }}>Món</th>
          <th style={{ ...cell, textAlign: "right", whiteSpace: "nowrap" }}>Thành tiền (₫)</th>
        </tr>
      </thead>
      <tbody>
        {SAMPLE_ITEMS.map((item, index) => (
          <tr
            key={item.name}
            style={index < SAMPLE_ITEMS.length - 1 ? { borderBottom: `1px solid ${palette.line}` } : undefined}
          >
            <td style={cell}>
              <div style={{ fontWeight: 700 }}>{item.name}</div>
              <div style={{ fontSize: 10.5 }}>
                SL: {item.quantity} × {vnd(item.unitPrice)}
              </div>
              {item.extras.map((extra) => (
                <div key={extra} style={{ fontSize: 10.5 }}>
                  {extra}
                </div>
              ))}
            </td>
            <td style={{ ...cell, textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>
              {vnd(item.unitPrice * item.quantity)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Bản xem trước phiếu in: đơn mẫu cố định, phần cuối lấy theo form đang nhập. */
function ReceiptPreview({ input, branch }: { input: ReceiptSettingsInput; branch: ApiBranchDetail | null }) {
  const wifiName = input.wifiName.trim();
  const wifiPassword = input.wifiPassword.trim();
  const reviewUrl = input.reviewUrl.trim();
  const note = input.footerNote.trim() || "Cảm ơn quý khách!";
  const brand = useBrand();
  const address = branch
    ? [branch.addressLine1, branch.addressLine2, branch.ward, branch.district, branch.city].filter((p) => p?.trim()).join(", ")
    : "";
  const dash = <div style={{ borderTop: `1px dashed ${palette.ink}`, margin: "8px 0" }} />;
  const row = (left: string, right: string, strong = false) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: strong ? 700 : 400 }}>
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );

  return (
    <div
      data-testid="receipt-preview"
      style={{
        width: 240,
        background: palette.surface,
        color: palette.ink,
        padding: "14px 12px",
        borderRadius: 4,
        boxShadow: `0 1px 6px ${inkAlpha(12)}`,
        fontSize: 11.5,
        lineHeight: 1.45,
      }}
    >
      <div style={{ textAlign: "center" }}>
        {/* logo của chuỗi in trên tên quán; chuỗi chưa đặt logo thì bill PDF in logo mặc định của nền tảng
            (BE `assets/invoice/logo.png`, cùng ảnh với PLATFORM_LOGO.wordmark.dark) nên xem trước cũng vậy */}
        <img
          src={brand.logo ?? PLATFORM_LOGO.wordmark.dark}
          alt={brand.logo ? "Logo quán" : "Logo Smart F&B"}
          data-testid="preview-logo"
          style={{ display: "block", maxWidth: 200, maxHeight: 60, margin: "0 auto 6px", objectFit: "contain" }}
        />
        <div style={{ fontWeight: 700, fontSize: 14 }}>
          {brand.custom ? brand.displayName : branch?.chain.name ?? "Tên quán"}
        </div>
        <div>{branch?.name ?? "Chi nhánh"}</div>
        {address ? <div style={{ fontSize: 10.5 }}>{address}</div> : null}
        {branch?.phone ? <div style={{ fontSize: 10.5 }}>ĐT: {branch.phone}</div> : null}
      </div>
      {dash}
      <div style={{ textAlign: "center" }}>
        <div style={{ fontWeight: 700, fontSize: 13 }}>HÓA ĐƠN</div>
        <div style={{ marginTop: 4 }}>SỐ BÀN</div>
        <div style={{ fontWeight: 900, fontSize: 34, lineHeight: 1.1 }}>12</div>
      </div>
      {row("Mã đơn", "CTR-0042")}
      {row("Thời gian", "08:30 28/11")}
      {dash}
      <ItemsTable />
      {dash}
      <div style={{ fontSize: 13 }}>{row("TỔNG CỘNG", "119.000 ₫", true)}</div>
      {row("Thanh toán", "Tiền mặt")}
      {wifiName || wifiPassword ? (
        <>
          {dash}
          <div style={{ textAlign: "center" }} data-testid="preview-wifi">
            <div style={{ fontWeight: 700 }}>WIFI</div>
            {wifiName ? <div>Tên: {wifiName}</div> : null}
            {wifiPassword ? <div style={{ wordBreak: "break-all" }}>Mật khẩu: {wifiPassword}</div> : null}
          </div>
        </>
      ) : null}
      {reviewUrl && isGoogleReviewUrl(reviewUrl) ? (
        <>
          {dash}
          <div style={{ display: "grid", justifyItems: "center", gap: 4 }} data-testid="preview-review-qr">
            <QRCodeSVG value={reviewUrl} size={104} marginSize={1} />
            <div>Quét mã để đánh giá quán</div>
          </div>
        </>
      ) : null}
      {dash}
      <div style={{ textAlign: "center", fontSize: 10.5 }}>Phiếu thanh toán nội bộ – không phải hóa đơn điện tử.</div>
      <div style={{ textAlign: "center", whiteSpace: "pre-wrap" }}>{note}</div>
      {/* dòng cuối của mọi bill (BE `POWERED_BY` trong receipt-pdf.service.ts) */}
      <div data-testid="preview-powered-by" style={{ textAlign: "center", fontSize: 9.5, marginTop: 6 }}>
        Powered by Smart F&amp;B Platform
      </div>
    </div>
  );
}
