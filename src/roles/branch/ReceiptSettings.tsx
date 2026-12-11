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
  wifiQrPayload,
  type ReceiptSettings as Saved,
  type ReceiptSettingsInput,
} from "../../api";
import ActionButton from "../../plan/ActionButton";
import RECEIPT_LOGO from "../../assets/brand/receipt-logo.png";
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
        large
        title="Tuỳ biến hoá đơn"
        sub="Thông tin in thêm ở cuối hoá đơn của chi nhánh. Ô nào để trống thì hoá đơn không in dòng đó."
      />
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <Card style={{ borderRadius: 14, flex: "1 1 420px", minWidth: 320 }} styles={{ body: { padding: 20 } }}>
          <Form layout="vertical" requiredMark={false} onFinish={() => void save()}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Wifi cho khách</div>
            <div style={{ color: palette.textMuted, fontSize: 12.5, marginBottom: 12 }} data-testid="receipt-wifi-hint">
              Hoá đơn in kèm mã QR để khách quét là vào wifi (cần có tên wifi). Nên dùng mạng dành cho khách (guest),
              tách khỏi mạng của máy thu ngân và máy in để khách không truy cập được các thiết bị này.
            </div>
            <Form.Item
              label="Tên wifi"
              {...field(
                "wifiName",
                wifiNameAccent
                  ? "Tên có dấu: máy in chế độ chữ sẽ in thành chữ không dấu và không in mã QR wifi."
                  : undefined,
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

type SampleLine = {
  name: string;
  quantity: number;
  unitPrice: number;
  /** khung size cạnh tên món, vd. "Kích cỡ L" */
  size?: string;
  /** tuỳ chọn + topping, mỗi cái một dòng gạch đầu dòng */
  details?: string[];
  note?: string;
  /** món con của combo: số phần trong MỘT combo */
  parts?: { name: string; quantity: number; size?: string; details?: string[] }[];
};

/** Đơn mẫu của bản xem trước: món có size + tuỳ chọn, món có topping + ghi chú + nhiều phần, và một combo. */
const SAMPLE_ITEMS: SampleLine[] = [
  { name: "Cà phê sữa đá", quantity: 1, unitPrice: 29_000, size: "Kích cỡ L", details: ["Đá: Ít đá"] },
  {
    name: "Trà đào cam sả",
    quantity: 2,
    unitPrice: 45_000,
    size: "Kích cỡ M",
    details: ["Đường: Ít", "Thêm Trân châu"],
    note: "Ít ngọt",
  },
  {
    name: "Combo Sáng",
    quantity: 1,
    unitPrice: 59_000,
    parts: [
      { name: "Bạc xỉu", quantity: 1, size: "Kích cỡ M" },
      { name: "Bánh mì", quantity: 2 },
    ],
  },
];

const vnd = (value: number) => value.toLocaleString("vi-VN");

/** Khung size cạnh tên món, vd. [Kích cỡ M] — như giỏ hàng. */
function SizeBox({ label }: { label: string }) {
  return (
    <span
      style={{
        border: `1px solid ${palette.ink}`,
        borderRadius: 3,
        padding: "0 3px",
        fontSize: 9.5,
        fontWeight: 700,
        whiteSpace: "nowrap",
        lineHeight: 1.3,
      }}
    >
      {label}
    </span>
  );
}

function Bullets({ lines, size = 10.5 }: { lines?: string[]; size?: number }) {
  return (lines ?? []).map((line) => (
    <div key={line} style={{ display: "flex", gap: 4, fontSize: size }}>
      <span>•</span>
      <span>{line}</span>
    </div>
  ));
}

/**
 * Bảng món giống bill PDF (BE `receipt-pdf.service.ts` → `itemsTable`) và bill giấy của app thu ngân (`BillSheet`), theo
 * kiểu giỏ hàng: số phần + tên món đậm ("2× Trà đào cam sả"; 1 phần thì chỉ tên) + khung size, thành tiền bên phải; tuỳ chọn / topping gạch đầu dòng; combo liệt kê món con
 * sau vạch dọc; ghi chú là dòng gạch đầu dòng "• Ghi chú: Ít ngọt". Đơn vị ₫ ghi ở tiêu đề cột.
 */
function ItemsTable() {
  return (
    <div data-testid="preview-items">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontWeight: 700,
          paddingBottom: 3,
          borderBottom: `1px solid ${palette.ink}`,
        }}
      >
        <span>Món</span>
        <span>Thành tiền (₫)</span>
      </div>
      {SAMPLE_ITEMS.map((item, index) => (
        <div
          key={item.name}
          data-testid="preview-item"
          style={{
            padding: "4px 0",
            borderBottom: index < SAMPLE_ITEMS.length - 1 ? `1px solid ${palette.line}` : undefined,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
              <span style={{ fontWeight: 700 }}>
                {item.quantity > 1 ? `${item.quantity}× ` : ""}
                {item.name}
              </span>
              {item.size ? <SizeBox label={item.size} /> : null}
            </div>
            <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{vnd(item.unitPrice * item.quantity)}</span>
          </div>
          {item.parts ? (
            <div style={{ borderLeft: `2px solid ${palette.ink}`, paddingLeft: 6, margin: "2px 0" }}>
              {item.parts.map((part) => (
                <div key={part.name}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, fontSize: 11 }}>
                    <span style={{ fontWeight: 700 }}>
                      {part.quantity > 1 ? `${part.quantity}× ` : ""}
                      {part.name}
                    </span>
                    {part.size ? <SizeBox label={part.size} /> : null}
                  </div>
                  <Bullets lines={part.details} size={10} />
                </div>
              ))}
            </div>
          ) : (
            <Bullets lines={item.details} />
          )}
          {item.note ? <Bullets lines={[`Ghi chú: ${item.note}`]} /> : null}
        </div>
      ))}
    </div>
  );
}

/** Tổng của đơn mẫu, tính từ `SAMPLE_ITEMS` để luôn khớp bảng món. */
const SAMPLE_TOTAL = SAMPLE_ITEMS.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
/** Khách đưa tiền mặt (mẫu) để xem trước có dòng tiền khách đưa / tiền thừa như bill thật. */
const SAMPLE_TENDERED = 200_000;

/**
 * Logo dọc / vuông (tỉ lệ rộng / cao ≤ 1,6) nằm bên trái, thông tin quán bên phải; logo ngang vẫn để trên cùng, chữ canh
 * giữa — giống `header` của bill PDF (BE) và `SellerHeader` của bill giấy (app thu ngân).
 */
const WIDE_LOGO_RATIO = 1.6;
/** Tỉ lệ logo mặc định (BE `assets/invoice/logo.png` 927 × 1310) — biết trước để lần vẽ đầu không bị nhảy bố cục. */
const RECEIPT_LOGO_RATIO = 927 / 1310;

/** Bản xem trước phiếu in: đơn mẫu cố định, phần cuối lấy theo form đang nhập. */
function ReceiptPreview({ input, branch }: { input: ReceiptSettingsInput; branch: ApiBranchDetail | null }) {
  const wifiName = input.wifiName.trim();
  const wifiPassword = input.wifiPassword.trim();
  const reviewUrl = input.reviewUrl.trim();
  const note = input.footerNote.trim() || "Cảm ơn quý khách!";
  const wifiQr = wifiQrPayload(wifiName, wifiPassword);
  // mã Wi-Fi + mã đánh giá: có cả hai thì đặt cạnh nhau như bill PDF (BE `receipt-pdf.service.ts` → `qrCodes`)
  const codes = [
    ...(wifiQr ? [{ testId: "preview-wifi-qr", value: wifiQr, label: "Quét để vào Wi-Fi" }] : []),
    ...(reviewUrl && isGoogleReviewUrl(reviewUrl)
      ? [{ testId: "preview-review-qr", value: reviewUrl, label: "Quét để đánh giá quán" }]
      : []),
  ];
  const brand = useBrand();
  const logo = brand.logo ?? RECEIPT_LOGO;
  // tỉ lệ logo riêng của quán chỉ biết khi ảnh tải xong; chưa biết thì tạm để logo trên cùng
  const [loaded, setLoaded] = useState<{ src: string; ratio: number } | null>(null);
  const ratio = brand.logo ? (loaded?.src === logo ? loaded.ratio : undefined) : RECEIPT_LOGO_RATIO;
  const side = ratio !== undefined && ratio <= WIDE_LOGO_RATIO;
  const shopName = brand.custom ? brand.displayName : branch?.chain.name ?? "Tên quán";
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
      {/* logo của chuỗi; chuỗi chưa đặt logo thì bill PDF in logo mặc định của nền tảng (BE `assets/invoice/logo.png`,
          cùng ảnh với `receipt-logo.png`) nên xem trước cũng vậy */}
      <div
        data-testid="preview-header"
        data-layout={side ? "side" : "stacked"}
        style={side ? { display: "flex", alignItems: "center", gap: 8 } : { textAlign: "center" }}
      >
        <img
          src={logo}
          alt={brand.logo ? "Logo quán" : "Logo Smart F&B"}
          data-testid="preview-logo"
          onLoad={(event) => {
            const { naturalWidth: w, naturalHeight: h } = event.currentTarget;
            if (w > 0 && h > 0) setLoaded({ src: event.currentTarget.getAttribute("src") ?? "", ratio: w / h });
          }}
          style={
            side
              ? { display: "block", width: 72, maxHeight: 96, flex: "0 0 auto", objectFit: "contain" }
              : { display: "block", maxWidth: 200, maxHeight: 60, margin: "0 auto 6px", objectFit: "contain" }
          }
        />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.25 }}>{shopName}</div>
          <div>{branch?.name ?? "Chi nhánh"}</div>
          {address ? <div style={{ fontSize: 10.5 }}>{address}</div> : null}
          {branch?.phone ? <div style={{ fontSize: 10.5 }}>ĐT: {branch.phone}</div> : null}
        </div>
      </div>
      {dash}
      {/* từ đây xuống cuối phiếu theo đúng thứ tự, chữ và cách ghi tiền của bill PDF (BE `receipt-pdf.service.ts` → `render`) */}
      <div style={{ textAlign: "center" }}>
        <div style={{ fontWeight: 700, fontSize: 13 }}>HÓA ĐƠN</div>
        <div>SỐ BÀN</div>
        <div style={{ fontWeight: 900, fontSize: 34, lineHeight: 1.1 }}>12</div>
      </div>
      <div data-testid="preview-meta">
        <div>Mã đơn: CTR-0042</div>
        <div>Thời gian: 08:30:00 28/11/2026</div>
        <div>Quầy thu ngân: Quầy 1</div>
        <div>Thu ngân: Nguyễn Lan</div>
      </div>
      {dash}
      <ItemsTable />
      {dash}
      <div style={{ fontSize: 13 }}>{row("TỔNG CỘNG", `${vnd(SAMPLE_TOTAL)} ₫`, true)}</div>
      {row("Thanh toán", "Tiền mặt")}
      {row("Tiền khách đưa", `${vnd(SAMPLE_TENDERED)} ₫`)}
      {row("Tiền thừa", `${vnd(SAMPLE_TENDERED - SAMPLE_TOTAL)} ₫`)}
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
      {codes.length ? (
        <>
          {dash}
          <div style={{ display: "flex", justifyContent: "center" }}>
            {codes.map((code) => (
              <div
                key={code.testId}
                data-testid={code.testId}
                style={{ flex: 1, display: "grid", justifyItems: "center", gap: 4, textAlign: "center" }}
              >
                <QRCodeSVG value={code.value} size={codes.length > 1 ? 92 : 104} marginSize={1} />
                <div style={{ fontSize: codes.length > 1 ? 10 : undefined }}>{code.label}</div>
              </div>
            ))}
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
