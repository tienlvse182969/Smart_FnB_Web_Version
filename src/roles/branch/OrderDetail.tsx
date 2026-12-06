import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, App, Button, Card, Descriptions, Space, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import { ArrowLeft } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ApiError, describeApiError, modeOf, orderApi, showApiError } from "../../api";
import { confirmErrorInfo, confirmableTransfer } from "../../api/modules/order/manualConfirm";
import { pendingRefundTotal } from "../../api/modules/order/paidCancel";
import ConfirmTransferModal from "./ConfirmTransferModal";
import AttentionActions from "./AttentionActions";
import { isAttentionOrder } from "../../api/modules/order/attention";
import { refundReasonText } from "../../api/modules/order/attentionActions";
import { useOrderRealtime } from "../../api/realtime/useOrderRealtime";
import RealtimeBadge from "../../components/RealtimeBadge";
import {
  attentionReasonInfo,
  type AttentionReasonKind,
  comboLineStatusInfo,
  orderItemStatusInfo,
  paymentFailureText,
  orderPaymentInfo,
  orderStatusInfo,
  paymentMethodInfo,
  paymentStatusInfo,
  refundMethodInfo,
  refundSourceInfo,
  refundStatusInfo,
} from "../../api/modules/order/codes";
import { SectionTitle } from "../../components/bits";
import { branchTitle } from "../../lib/branchTitle";
import { formatDateTime, formatVnd } from "../../lib/reportFormat";
import { useAppStore } from "../../store";
import { palette } from "../../theme";
import type {
  ConfirmPaymentInput,
  OrderDetail as OrderDetailData,
  OrderDetailLine,
  OrderPaymentRecord,
  OrderRefundRecord,
} from "../../types";
import { Chip } from "../admin/adminUi";
import RefundSlip, { hasRefundSlip } from "./RefundSlip";

/** Danh sách đặt `state.from` (chuỗi truy vấn đang lọc) khi mở chi tiết, để "Quay lại" về đúng bộ lọc và trang. */
export interface OrderDetailLocationState {
  from?: string;
}


const lineTotalExtras = (line: OrderDetailLine) => line.options.reduce((sum, o) => sum + o.priceDelta, 0);

/** Món nằm trong combo: giá đã tính ở dòng combo cha (BE để unitPrice = 0). */
const isComboComponent = (line: OrderDetailLine) => Boolean(line.parentId);

/** Cột bảng món; cần cả danh sách để dòng combo cha lấy trạng thái theo các món bên trong. */
const buildLineColumns = (lines: OrderDetailLine[]): ColumnsType<OrderDetailLine> => [
  {
    title: "Món",
    key: "name",
    render: (_: unknown, line) => {
      const extras = lineTotalExtras(line);
      return (
        <div data-testid="order-line" data-status={line.status}>
          <div style={{ fontWeight: 600 }}>{line.name}</div>
          {line.options.length > 0 && (
            <ul data-testid="order-line-options" style={{ margin: "4px 0 0", paddingLeft: 18, color: palette.textMuted, fontSize: 13 }}>
              {line.options.map((o, i) => (
                <li key={i}>
                  {o.groupName ? `${o.groupName}: ` : ""}
                  {o.name}
                  {o.priceDelta !== 0 && <span> (+{formatVnd(o.priceDelta)})</span>}
                </li>
              ))}
            </ul>
          )}
          {isComboComponent(line) ? (
            <div data-testid="order-line-in-combo" style={{ color: palette.textSubtle, fontSize: 12, marginTop: 2 }}>
              Đã tính trong giá combo
            </div>
          ) : (
            line.options.length > 0 && (
              <div style={{ color: palette.textSubtle, fontSize: 12, marginTop: 2 }}>
                Giá món {formatVnd(line.unitPrice - extras)} + tuỳ chọn {formatVnd(extras)}
              </div>
            )
          )}
          {line.note && <div style={{ color: palette.textMuted, fontSize: 13, marginTop: 2 }}>Ghi chú: {line.note}</div>}
          {line.cancellationReason && <div style={{ color: palette.textMuted, fontSize: 13, marginTop: 2 }}>Lý do huỷ dòng: {refundReasonText(line.cancellationReason)}</div>}
        </div>
      );
    },
  },
  { title: "SL", dataIndex: "quantity", align: "right", width: 70 },
  { title: "Giá lúc bán", dataIndex: "unitPrice", align: "right", width: 130, render: (v: number, line) => (isComboComponent(line) ? "—" : formatVnd(v)) },
  { title: "Thành tiền", dataIndex: "total", align: "right", width: 130, render: (v: number, line) => (isComboComponent(line) ? "—" : formatVnd(v)) },
  {
    title: "Trạng thái",
    dataIndex: "status",
    width: 130,
    render: (v: string, line) => {
      const children = lines.filter((l) => l.parentId === line.id);
      const info = children.length ? comboLineStatusInfo(children.map((c) => c.status)) : orderItemStatusInfo(v);
      return <Chip tone={info.tone}>{info.label}</Chip>;
    },
  },
];

const paymentColumns: ColumnsType<OrderPaymentRecord> = [
  { title: "Hình thức", dataIndex: "method", width: 160, render: (v: string) => paymentMethodInfo(v).label },
  { title: "Số tiền", dataIndex: "amount", align: "right", width: 130, render: (v: number) => formatVnd(v) },
  {
    title: "Trạng thái",
    key: "status",
    width: 160,
    render: (_: unknown, p) => {
      const info = paymentStatusInfo(p.status, p.method, p.expiresAt);
      return <Chip tone={info.tone}>{info.label}</Chip>;
    },
  },
  { title: "Thời điểm", key: "at", width: 150, render: (_: unknown, p) => formatDateTime(p.paidAt ?? p.confirmedAt ?? p.createdAt) },
  { title: "Người xử lý", dataIndex: "processedBy", width: 150, render: (v: string | null) => v ?? "—" },
  {
    title: "Chi tiết",
    key: "detail",
    render: (_: unknown, p) => {
      const bits: string[] = [];
      // #48: tiền mặt — khách đưa / tiền thối (BE `fb7cae9`).
      if (p.method === "CASH" && p.tenderedAmount != null) {
        bits.push(`Khách đưa: ${formatVnd(p.tenderedAmount)}${p.changeAmount != null ? ` · Tiền thối: ${formatVnd(p.changeAmount)}` : ""}`);
      }
      // #52: quầy thu tiền (BE chỉ lưu cho khoản QR; khoản tiền mặt chưa có).
      if (p.stationName) bits.push(`Quầy: ${p.stationName}`);
      // #50: hạn mã QR.
      if (p.method !== "CASH" && p.expiresAt) bits.push(`Mã QR hết hạn lúc: ${formatDateTime(p.expiresAt)}`);
      if (p.status === "REQUIRES_ATTENTION" && p.receivedAmount !== null) {
        bits.push(`Tiền nhận được sau khi QR hết hạn: ${formatVnd(p.receivedAmount)}`);
      }
      if (p.confirmationReason) {
        bits.push(`Xác nhận thủ công${p.processedBy ? ` bởi ${p.processedBy}` : ""}: ${p.confirmationReason}`);
        if (p.receivedAmount !== null) bits.push(`Số tiền thực nhận: ${formatVnd(p.receivedAmount)}`);
      } else if (p.status === "AMOUNT_MISMATCH" && p.receivedAmount !== null) {
        // Khoản "Lệch số tiền" (BR-28): số BE ghi nhận từ webhook/Kiểm tra lại, chưa phải số Manager đã xác nhận.
        bits.push(`Số tiền nhận được: ${formatVnd(p.receivedAmount)} (khác số cần nhận ${formatVnd(p.amount)})`);
      }
      if (p.transactionRef) bits.push(`Mã giao dịch: ${p.transactionRef}`);
      const failure = paymentFailureText(p.failureReason);
      if (failure) bits.push(p.status === "FAILED" ? `Lý do huỷ: ${failure}` : `Lý do lỗi: ${failure}`);
      return bits.length ? (
        <div data-testid="order-pay-detail" style={{ fontSize: 13, lineHeight: 1.6 }}>
          {bits.map((b) => (
            <div key={b}>{b}</div>
          ))}
        </div>
      ) : (
        "—"
      );
    },
  },
];

/** Vai trò BE ghi ở khoản hoàn (BE không trả tên người): hiện bằng tiếng Việt. */
const ROLE_LABEL: Record<string, string> = { MANAGER: "Store Manager", CASHIER: "Thu ngân", OWNER: "Chủ chuỗi", SYSTEM: "Hệ thống" };
const roleLabel = (role: string | null) => (role ? (ROLE_LABEL[role] ?? role) : "—");
/** #73 (BE `fb7cae9`): tên người kèm vai trò, "Họ tên (Quản lý chi nhánh)"; BE không trả tên (hoặc hệ thống) thì chỉ vai trò. */
const actorLabel = (name: string | null | undefined, role: string | null) => (name ? (role ? `${name} (${roleLabel(role)})` : name) : roleLabel(role));

type LoadError = { kind: "notfound" } | { kind: "other"; text: string };

/** Giải thích theo lý do "Cần xử lý" (QĐ 123); cách xử lý nằm ở khối "Xử lý đơn" ngay bên dưới (BM-05). */
function attentionText(kind: AttentionReasonKind, mismatch: OrderPaymentRecord | null, attentionAt: string | null): string {
  const since = attentionAt ? ` Ghi nhận lúc ${formatDateTime(attentionAt)}.` : "";
  switch (kind) {
    case "AMOUNT_MISMATCH":
      return mismatch && mismatch.receivedAmount !== null
        ? `Số tiền chuyển khoản nhận được (${formatVnd(mismatch.receivedAmount)}) khác tổng đơn (${formatVnd(mismatch.amount)}). Chỉ xác nhận khi đã kiểm tra tiền đã vào tài khoản của quán.`
        : "Khoản chuyển khoản lệch số tiền so với tổng đơn. Chỉ xác nhận khi đã kiểm tra tiền đã vào tài khoản của quán.";
    case "RECEIVED_AFTER_EXPIRY":
      return `Tiền chuyển khoản về sau khi mã QR đã hết hạn; đơn chưa được đưa xuống pha chế. Khách còn chờ: xác nhận thanh toán thủ công. Khách đã về: huỷ đơn và hoàn tiền mặt.${since}`;
    case "ITEM_OUT_OF_STOCK":
      return `Pha chế báo hết món trong đơn đã trả tiền. Hỏi khách: hoàn tiền mặt các món hết (món khác vẫn làm), chờ có hàng rồi làm tiếp, hoặc huỷ cả đơn.${since}`;
    case "OPTION_OUT_OF_STOCK":
      return `Một tuỳ chọn trong đơn đã trả tiền được báo hết. Hỏi khách: hoàn tiền mặt các món đó, chờ có hàng rồi làm tiếp, hoặc huỷ cả đơn.${since}`;
    case "RECEIVED_AFTER_CANCELLATION":
      return `Khách đã chuyển khoản nhưng tiền về sau khi đơn đã huỷ (hoặc sau khi quán đã thu tiền mặt). Trả lại khách số tiền này bằng tiền mặt.${since}`;
    default:
      return `Đơn đang ở trạng thái cần xử lý nhưng chưa rõ lý do. Kiểm tra với Thu ngân rồi đánh dấu đã xử lý.${since}`;
  }
}

/**
 * BM-04: chi tiết một đơn của chi nhánh (quyết định 63, 73). Real `GET /manager/orders/:id`. Hành động duy nhất: "Xác nhận thủ công"
 * (BM-05, quyết định 82–85) cho khoản chuyển khoản chờ/lệch số tiền; Huỷ đơn đã trả ở 7.6. Không có khối audit log (đặc tả loại trừ). Từ BE `fb7cae9` hiện khách đưa/tiền thối
 * (#48), hạn QR (#50), quầy khi có (#52, chỉ khoản QR), tên người ở khoản hoàn (#73). Xác nhận tay và huỷ đơn đã trả KHÔNG khoá khi
 * gói hết hạn (QĐ 122).
 */
export default function OrderDetail({ scope = "branch" }: { scope?: "branch" | "chain" } = {}) {
  /** "chain" = Brand Manager (GAP-310): đơn của chuỗi, chỉ xem — không xác nhận thủ công, không socket. */
  const isChain = scope === "chain";
  const { orderId = "" } = useParams();
  const chainId = useAppStore((s) => s.chainId);
  const branchId = useAppStore((s) => s.currentBranchId);
  const navigate = useNavigate();
  const location = useLocation();
  const listPath = isChain ? "/brand-manager/orders" : location.pathname.startsWith("/manager/") ? "/manager/orders" : "/store-manager/orders";
  const from = (location.state as OrderDetailLocationState | null)?.from ?? "";
  const { message } = App.useApp();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Bấm đúp nhanh chỉ gửi 1 request (state cập nhật bất đồng bộ nên giữ thêm ref).
  const inFlight = useRef(false);

  const [order, setOrder] = useState<OrderDetailData | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const seq = useRef(0);

  const load = useCallback(
    async (silent: boolean) => {
      if (!chainId || (!isChain && !branchId) || !orderId) return;
      const mine = ++seq.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const data = isChain ? await orderApi.getChainOrder(chainId, orderId) : await orderApi.getOrder({ chainId, branchId: branchId! }, orderId);
        if (mine !== seq.current) return;
        setOrder(data);
        setError(null);
      } catch (err) {
        if (mine !== seq.current) return;
        // Làm tươi ngầm lỗi thì giữ dữ liệu đang hiện (không dựng khối lỗi trên nội dung đã có).
        if (silent) return;
        setOrder(null);
        // 404: đơn không có trong chi nhánh; 400: id không phải UUID. Cả hai là "không tìm thấy đơn".
        const missing = err instanceof ApiError && (err.status === 404 || err.status === 400);
        setError(missing ? { kind: "notfound" } : { kind: "other", text: describeApiError(err) });
      } finally {
        if (mine === seq.current && !silent) setLoading(false);
      }
    },
    [chainId, branchId, isChain, orderId],
  );

  useEffect(() => {
    void load(false);
    return () => {
      seq.current++;
    };
  }, [load, nonce]);

  // Tự làm tươi qua socket (quyết định 74): chỉ khi sự kiện thuộc đơn này (hoặc payload không nêu đơn nào); tải lại bằng GET.
  const realtimeOn = !isChain && modeOf("order") === "real" && !!branchId && !!orderId;
  const realtime = useOrderRealtime(() => void load(true), { orderId, enabled: realtimeOn });

  // Quyết định 102: hộp xác nhận tay đang mở mà dữ liệu mới (socket/Thử lại) cho thấy đơn hết điều kiện xác nhận (webhook về, đã huỷ…)
  // → đóng hộp và nói rõ. Không chạy khi đang gửi (kết quả của chính request đó do `submitConfirm` xử lý).
  useEffect(() => {
    if (!confirmOpen || submitting || !order) return;
    if (confirmableTransfer(order)) return;
    setConfirmOpen(false);
    message.info(`Đơn vừa được cập nhật (${orderStatusInfo(order.status).label}), không cần xác nhận nữa.`);
  }, [confirmOpen, submitting, order, message]);

  const back =() => navigate(`${listPath}${from}`);

  /**
   * Xác nhận thủ công (quyết định 84): đúng 1 request; thành công → đóng hộp, thông báo, GET lại (KHÔNG vẽ từ phản hồi);
   * 409/404 → câu tiếng Việt, GET lại, đóng hộp; 400, 403, 5xx, mạng → báo và giữ hộp để sửa hoặc thử lại.
   */
  const submitConfirm = async (paymentId: string, input: ConfirmPaymentInput) => {
    if (inFlight.current || !chainId || !branchId) return;
    inFlight.current = true;
    setSubmitting(true);
    try {
      await orderApi.confirmPayment({ chainId, branchId }, paymentId, input);
      setConfirmOpen(false);
      message.success("Đã xác nhận thanh toán thủ công. Đơn chuyển sang Đã thanh toán và xuống pha chế.");
      await load(true);
    } catch (err) {
      showApiError(message.error, err, "Không xác nhận được thanh toán. Thử lại sau.");
      if (confirmErrorInfo(err).refresh) {
        setConfirmOpen(false);
        await load(true);
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  // Nút Quay lại nằm bên trái tiêu đề; nhãn "trực tiếp" (nếu có) vẫn ở bên phải.
  const backButton = (
    <Button icon={<ArrowLeft size={15} />} onClick={back} data-testid="order-detail-back">
      Quay lại
    </Button>
  );
  const realtimeBadge = realtimeOn ? <RealtimeBadge {...realtime} /> : undefined;

  if (!isChain && !branchId) return <Alert type="warning" showIcon message="Tài khoản chưa được gán chi nhánh nào" />;

  if (error?.kind === "notfound") {
    return (
      <>
        <SectionTitle large title="Chi tiết đơn" leading={backButton} extra={realtimeBadge} />
        <Alert
          data-testid="order-detail-notfound"
          type="warning"
          showIcon
          message="Không tìm thấy đơn"
          description={isChain ? "Đơn này không thuộc chuỗi của bạn hoặc đã bị xoá." : "Đơn này không có trong chi nhánh của bạn hoặc đã bị xoá."}
          action={
            <Button size="small" onClick={back} data-testid="order-detail-tolist">
              {isChain ? "Về Đơn hàng" : "Về Tra cứu đơn"}
            </Button>
          }
        />
      </>
    );
  }
  if (error?.kind === "other") {
    return (
      <>
        <SectionTitle large title="Chi tiết đơn" leading={backButton} extra={realtimeBadge} />
        <Alert
          data-testid="order-detail-error"
          type="error"
          showIcon
          message="Không tải được chi tiết đơn"
          description={error.text}
          action={
            <Button size="small" onClick={() => setNonce((n) => n + 1)} data-testid="order-detail-retry">
              Thử lại
            </Button>
          }
        />
      </>
    );
  }
  if (!order) {
    return (
      <>
        <SectionTitle large title="Chi tiết đơn" leading={backButton} extra={realtimeBadge} />
        <Card loading={loading} style={{ borderRadius: 14 }} />
      </>
    );
  }

  const status = orderStatusInfo(order.status);
  const payment = orderPaymentInfo(order);
  const cancelled = order.status === "CANCELLED";
  // Brand Manager chỉ xem: không có xác nhận chuyển khoản thủ công.
  const confirmable = isChain ? null : confirmableTransfer(order);
  const mismatch = order.payments.find((p) => p.status === "AMOUNT_MISMATCH");
  const attentionReason = attentionReasonInfo(order);
  const pendingTotal = pendingRefundTotal(order.refunds);

  const refundColumns: ColumnsType<OrderRefundRecord> = [
    { title: "Số tiền", dataIndex: "amount", align: "right", width: 130, render: (v: number) => <b>{formatVnd(v)}</b> },
    {
      title: "Trạng thái",
      key: "status",
      width: 150,
      render: (_: unknown, r) => {
        const info = refundStatusInfo(r.status);
        return <Chip tone={info.tone}>{info.label}</Chip>;
      },
    },
    { title: "Cách hoàn", dataIndex: "method", width: 150, render: (v: string) => refundMethodInfo(v).label },
    {
      title: "Chi tiết",
      key: "detail",
      render: (_: unknown, r) => (
        <div data-testid="order-refund-detail" style={{ fontSize: 13, lineHeight: 1.6 }}>
          <div>Nguồn: {refundSourceInfo(r.source).label}</div>
          <div>
            Lý do: {refundReasonText(r.reason)} · <span data-testid="refund-requested-by">{actorLabel(r.requestedByName, r.requestedByRole)}</span>, {formatDateTime(r.requestedAt)}
          </div>
          {r.lines.length > 0 && (
            <div>
              Món huỷ: {r.lines.length} dòng{r.lines.some((l) => l.isWastage) ? " (có món đã pha xong, tính hao hụt)" : ""}
            </div>
          )}
          {r.status === "COMPLETED" && (
            <div>
              Đã hoàn bởi <span data-testid="refund-completed-by">{actorLabel(r.completedByName, r.completedByRole)}</span>, {formatDateTime(r.completedAt)}
              {r.note ? ` · ${r.note}` : ""}
            </div>
          )}
          {hasRefundSlip(r) && <RefundSlip orderId={order.id} refundId={r.id} />}
        </div>
      ),
    },
  ];

  return (
    <div data-testid="order-detail">
      <SectionTitle large title={`Đơn số ${order.callNumber ?? "—"}`} sub={order.orderCode} leading={backButton} extra={realtimeBadge} />
      <Card style={{ borderRadius: 14, marginBottom: 16 }}>
        <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small">
          <Descriptions.Item label={isChain ? "STT đơn" : "Số gọi"}>
            <b data-testid="order-detail-call">{order.callNumber ?? "—"}</b>
          </Descriptions.Item>
          <Descriptions.Item label="Mã đơn">
            <span data-testid="order-detail-code" style={{ fontFamily: "monospace" }}>
              {order.orderCode}
            </span>
          </Descriptions.Item>
          {order.branch && (
            <Descriptions.Item label="Chi nhánh">
              <span data-testid="order-detail-branch">{branchTitle(order.branch.name)}</span>
            </Descriptions.Item>
          )}
          <Descriptions.Item label="Thu ngân tạo đơn">
            <span data-testid="order-detail-cashier">{order.cashierName ?? "—"}</span>
          </Descriptions.Item>
          <Descriptions.Item label="Thời gian đặt">
            <span data-testid="order-detail-placed">{formatDateTime(order.placedAt)}</span>
          </Descriptions.Item>
          <Descriptions.Item label="Thời gian thanh toán">
            <span data-testid="order-detail-paid-at">{formatDateTime(order.paidAt)}</span>
          </Descriptions.Item>
          <Descriptions.Item label="Trạng thái đơn">
            <span data-testid="order-detail-status">
              <Chip tone={status.tone}>{status.label}</Chip>
            </span>
          </Descriptions.Item>
          <Descriptions.Item label="Thanh toán">
            <span data-testid="order-detail-payment">
              <Chip tone={payment.tone}>{payment.label}</Chip>
            </span>
          </Descriptions.Item>
          {order.note && <Descriptions.Item label="Ghi chú đơn">{order.note}</Descriptions.Item>}
        </Descriptions>
      </Card>

      {isAttentionOrder(order) && (
        <Alert
          data-testid="order-detail-attention"
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message={`Đơn cần xử lý — ${attentionReason.label}`}
          description={
            <div data-testid="order-detail-attention-text">
              {attentionText(attentionReason.kind, mismatch ?? null, order.attentionAt ?? null)}
            </div>
          }
        />
      )}

      {!isChain && <AttentionActions order={order} hasConfirm={!!confirmable} onDone={() => load(true)} />}

      {cancelled && (
        <Alert
          data-testid="order-detail-cancel"
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Đơn đã huỷ"
          description={
            <div style={{ lineHeight: 1.7 }}>
              <div>
                Người huỷ: <b data-testid="order-detail-cancel-by">{order.cancelledBy ?? "—"}</b>
              </div>
              <div>
                Thời điểm: <span data-testid="order-detail-cancel-at">{formatDateTime(order.cancelledAt)}</span>
              </div>
              <div>
                Lý do: <span data-testid="order-detail-cancel-reason">{refundReasonText(order.cancellationReason) ?? "—"}</span>
              </div>
            </div>
          }
        />
      )}

      <Card title="Món đã đặt" style={{ borderRadius: 14, marginBottom: 16 }} styles={{ body: { padding: 0 } }}>
        <Table<OrderDetailLine>
          data-testid="order-detail-lines"
          rowKey="id"
          size="middle"
          columns={buildLineColumns(order.lines)}
          dataSource={order.lines}
          pagination={false}
          scroll={{ x: 640 }}
          locale={{ emptyText: "Đơn chưa có món" }}
        />
        <div data-testid="order-detail-totals" style={{ padding: "12px 16px", display: "grid", gap: 4, justifyContent: "end", textAlign: "right" }}>
          {(order.discount > 0 || order.tax > 0 || order.serviceCharge > 0) && <div>Tạm tính: {formatVnd(order.subtotal)}</div>}
          {order.discount > 0 && <div>Giảm giá: −{formatVnd(order.discount)}</div>}
          {order.tax > 0 && <div>Thuế: {formatVnd(order.tax)}</div>}
          {order.serviceCharge > 0 && <div>Phí dịch vụ: {formatVnd(order.serviceCharge)}</div>}
          <div style={{ fontSize: 16, fontWeight: 700 }}>
            Tổng tiền: <span data-testid="order-detail-total">{formatVnd(order.total)}</span>
          </div>
        </div>
      </Card>

      <Card
        title="Lịch sử thanh toán"
        style={{ borderRadius: 14 }}
        styles={{ body: { padding: 0 } }}
        extra={
          confirmable && (
            <Space>
              {confirmable && (
                <Button type="primary" data-testid="order-confirm-open" onClick={() => setConfirmOpen(true)}>
                  Xác nhận thủ công
                </Button>
              )}
            </Space>
          )
        }
      >
        <Table<OrderPaymentRecord>
          data-testid="order-detail-payments"
          rowKey={(p) => p.id || p.paymentCode}
          size="middle"
          columns={paymentColumns}
          dataSource={order.payments}
          pagination={false}
          scroll={{ x: 860 }}
          locale={{ emptyText: "Chưa có khoản thanh toán" }}
        />
      </Card>

      {order.refunds.length > 0 && (
        <Card
          title="Khoản phải hoàn"
          data-testid="order-refunds"
          style={{ borderRadius: 14, marginTop: 16 }}
          styles={{ body: { padding: 0 } }}
          extra={
            pendingTotal > 0 && (
              <span data-testid="order-refund-pending" style={{ color: palette.warning.text, fontWeight: 600 }}>
                Còn chờ hoàn {formatVnd(pendingTotal)}
              </span>
            )
          }
        >
          <Table<OrderRefundRecord>
            data-testid="order-refunds-table"
            rowKey="id"
            size="middle"
            columns={refundColumns}
            dataSource={order.refunds}
            pagination={false}
            scroll={{ x: 760 }}
          />
        </Card>
      )}

      {confirmable && (
        <ConfirmTransferModal
          open={confirmOpen}
          order={order}
          payment={confirmable}
          submitting={submitting}
          onCancel={() => setConfirmOpen(false)}
          onSubmit={(input) => void submitConfirm(confirmable.id, input)}
        />
      )}
    </div>
  );
}
