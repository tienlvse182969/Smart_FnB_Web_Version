import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert, App, Button, Card, Descriptions, Input, InputNumber, Radio, Segmented, Space, Spin, Table, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Banknote, ClipboardCheck, HandCoins, TriangleAlert, Vault, Wallet } from "lucide-react";
import { EmptyState, SectionTitle, StatCard } from "../../../components/bits";
import FormModal from "../../../components/FormModal";
import { formatDateTime, formatVnd } from "../../../lib/reportFormat";
import { palette } from "../../../theme";
import { Chip } from "../../admin/adminUi";
import { cashDrawerApi, modeOf } from "../../../api";
import type {
  CashDrawerOverview,
  CashReason,
  DrawerActivities,
  DrawerCount,
  DrawerMovement,
  DrawerRequest,
  DrawerStation,
  MovementKind,
  Resolution,
} from "../../../api/modules/cashDrawer";

const REASON_LABEL: Record<CashReason, string> = {
  OPERATING: "Chi vận hành",
  SAFE_DROP: "Rút cất két sắt",
  CHANGE_FLOAT: "Nạp tiền lẻ",
  BACKFILL: "Ghi bù",
  OTHER: "Khác",
};

/** Cách xử lý chỉ ghi nhận quyết định; không sửa số đã chốt (sổ chỉ ghi thêm). */
const RESOLUTION_LABEL: Record<Resolution, { label: string; hint: string }> = {
  BACKFILL: { label: "Duyệt ghi bù", hint: "Khoản lệch là một khoản chi có thật mà Thu ngân quên ghi (vd. tiền mua đá)." },
  STAFF_COMPENSATION: { label: "Nhân viên bù tiền", hint: "Thu ngân nộp lại phần thiếu cho bạn." },
  ACCEPT_LOSS: { label: "Chấp nhận hao hụt", hint: "Ghi nhận khoản lệch là hao hụt của quán." },
  REJECT: { label: "Không chấp nhận giải trình", hint: "Khoản lệch được ghi nhận cho Thu ngân đã chốt két." },
};

const movementSign = (kind: MovementKind) => (kind === "SALE" || kind === "CASH_IN" ? 1 : -1);

type Tab = "stations" | "counts" | "requests" | "settings";
type CountFilter = "todo" | "handover" | "all";
/** Thao tác tiền của Store Manager trên một quầy. */
type CashOp = { station: DrawerStation; kind: "INIT" | "CHANGE_FLOAT" | "SAFE_DROP" };

/** Quầy chưa chốt két quá mốc này thì nhắc. */
const OVERDUE_MS = 24 * 60 * 60 * 1000;

const signed = (amount: number) => `${amount < 0 ? "−" : "+"}${formatVnd(Math.abs(amount))}`;
const vndFormatter = (value: number | string | undefined) => `${value ?? ""}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const vndParser = (value: string | undefined) => Number((value ?? "").replace(/\D/g, "")) || 0;

const needsAction = (c: DrawerCount) => c.varianceStatus === "NEEDS_EXPLANATION" || c.varianceStatus === "EXPLAINED";
const awaitingHandover = (c: DrawerCount) => c.closed && (c.handover ?? 0) > 0 && c.handoverReceived === null;

function VarianceText({ count, tolerance }: { count: DrawerCount; tolerance: number }) {
  const diff = count.variance;
  if (diff === 0) return <span style={{ color: palette.success.text, fontWeight: 600 }}>Khớp</span>;
  const over = Math.abs(diff) > tolerance;
  return <span style={{ color: over ? palette.error.text : palette.textMuted, fontWeight: 600 }}>{signed(diff)}</span>;
}

function VarianceChip({ count }: { count: DrawerCount }) {
  if (count.varianceStatus === "OK") return <Chip tone="success">Khớp / trong mức</Chip>;
  if (count.varianceStatus === "NEEDS_EXPLANATION") return <Chip tone="error">Chưa có giải trình</Chip>;
  if (count.varianceStatus === "EXPLAINED") return <Chip tone="warning">Chờ bạn xử lý</Chip>;
  return <Chip tone="neutral">{count.resolution ? RESOLUTION_LABEL[count.resolution].label : "Đã xử lý"}</Chip>;
}

function HandoverChip({ count }: { count: DrawerCount }) {
  if (!count.closed) return <Chip tone="neutral">Thu ngân chưa hoàn tất</Chip>;
  if (!count.handover) return <Chip tone="neutral">Không nộp</Chip>;
  if (count.handoverReceived === null) return <Chip tone="warning">Chờ nhận tiền</Chip>;
  const diff = count.handoverReceived - count.handover;
  return diff === 0 ? <Chip tone="success">Đã nhận đủ</Chip> : <Chip tone="error">Nhận lệch {signed(diff)}</Chip>;
}

function movementTitle(m: DrawerMovement) {
  if (m.kind === "SALE") return `Thu đơn #${String(m.callNumber ?? 0).padStart(3, "0")}`;
  if (m.kind === "REFUND") return `Hoàn đơn #${String(m.callNumber ?? 0).padStart(3, "0")}`;
  const base = m.kind === "CASH_IN" ? "Nạp tiền" : "Chi ra";
  return m.reason ? `${base} · ${REASON_LABEL[m.reason]}` : base;
}

const movementColumns: ColumnsType<DrawerMovement> = [
  { title: "Thời điểm", dataIndex: "at", width: 150, render: (v: string) => formatDateTime(v) },
  { title: "Giao dịch", key: "title", render: (_, m) => movementTitle(m) },
  { title: "Người thao tác", dataIndex: "actorName", width: 150, render: (v: string | null) => v ?? "—" },
  { title: "Ghi chú / mã đơn", key: "note", render: (_, m) => m.note ?? m.orderCode ?? "—" },
  {
    title: "Số tiền",
    key: "amount",
    align: "right",
    width: 130,
    render: (_, m) => (
      <span style={{ fontWeight: 600, color: movementSign(m.kind) < 0 ? palette.error.text : palette.success.text }}>{signed(movementSign(m.kind) * m.amount)}</span>
    ),
  },
];

function Line({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: strong ? 14 : 13, padding: "2px 0" }}>
      <span style={{ color: strong ? palette.ink : palette.textMuted, fontWeight: strong ? 600 : 400 }}>{label}</span>
      <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </div>
  );
}

/**
 * Két tiền mặt theo quầy (Store Manager): số dư từng két, nhận tiền nộp về sau khi Thu ngân chốt két, xử lý chênh lệch,
 * duyệt khoản chi vượt hạn mức, và đặt mức để lại cho từng quầy.
 * Sổ quỹ chỉ ghi thêm: mọi xử lý đều sinh bản ghi mới, không sửa số đã chốt.
 * Dữ liệu từ module `cash_drawer` (`/manager/cash-drawers`); lỗi API do lớp `define.ts` báo, màn hình chỉ dừng thao tác.
 */
export default function CashDrawers() {
  const { message, modal } = App.useApp();
  const [data, setData] = useState<CashDrawerOverview | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activities, setActivities] = useState<DrawerActivities | null>(null);
  const [rejecting, setRejecting] = useState<DrawerRequest | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [tab, setTab] = useState<Tab>("stations");
  const [countFilter, setCountFilter] = useState<CountFilter>("todo");
  const [viewing, setViewing] = useState<DrawerStation | null>(null);
  const [cashOp, setCashOp] = useState<CashOp | null>(null);
  const [opAmount, setOpAmount] = useState(0);
  const [opNote, setOpNote] = useState("");
  const [receiving, setReceiving] = useState<DrawerCount | null>(null);
  const [received, setReceived] = useState(0);
  const [resolving, setResolving] = useState<DrawerCount | null>(null);
  const [resolution, setResolution] = useState<Resolution>("ACCEPT_LOSS");
  const [resolveNote, setResolveNote] = useState("");
  const [detail, setDetail] = useState<DrawerCount | null>(null);
  const [keepDraft, setKeepDraft] = useState<Record<string, number>>({});

  const reload = useCallback(async () => {
    try {
      setData(await cashDrawerApi.getOverview());
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (!data) {
    return (
      <div data-testid="cash-drawers">
        <SectionTitle large title="Két tiền mặt" sub="Tiền mặt trong két của từng quầy." />
        {loadFailed ? (
          <EmptyState icon={<Wallet size={24} />} title="Không tải được két tiền mặt" description="Kiểm tra kết nối rồi thử lại." action={{ label: "Thử lại", onClick: () => void reload() }} />
        ) : (
          <div style={{ padding: 48, textAlign: "center" }}>
            <Spin />
          </div>
        )}
      </div>
    );
  }

  /** Chạy một thao tác ghi rồi tải lại; trả false nếu API báo lỗi (lỗi đã được lớp API hiển thị). */
  const run = async (action: () => Promise<void>, success: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      message.success(success);
      await reload();
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  };

  const cashInDrawers = data.stations.reduce((sum, s) => sum + (s.totals?.expected ?? 0), 0);
  const handoverRows = data.counts.filter(awaitingHandover);
  const todoRows = data.counts.filter(needsAction);
  const pendingRequests = data.requests;
  const countTodo = data.counts.filter((c) => needsAction(c) || awaitingHandover(c)).length;

  const shownCounts = data.counts.filter((c) => (countFilter === "todo" ? needsAction(c) || awaitingHandover(c) : countFilter === "handover" ? awaitingHandover(c) : true));

  const openActivities = async (station: DrawerStation) => {
    setViewing(station);
    setActivities(null);
    try {
      setActivities(await cashDrawerApi.getActivities(station.id));
    } catch {
      setViewing(null);
    }
  };

  const openCashOp = (op: CashOp) => {
    setCashOp(op);
    setOpAmount(op.kind === "INIT" ? op.station.defaultKeep : 0);
    setOpNote("");
  };

  const submitCashOp = async () => {
    if (!cashOp) return;
    const { station, kind } = cashOp;
    if (kind === "INIT") {
      if (opAmount < 0) return void message.error("Nhập số tiền đang có trong két");
      if (await run(() => cashDrawerApi.initDrawer(station.id, opAmount, station.defaultKeep), `Đã khởi tạo két ${station.name} với ${formatVnd(opAmount)}`)) setCashOp(null);
      return;
    }
    if (opAmount <= 0) return void message.error("Nhập số tiền lớn hơn 0");
    if (opNote.trim().length < 3) return void message.error("Nhập ghi chú cho khoản này (ít nhất 3 ký tự)");
    if (kind === "SAFE_DROP" && opAmount > (station.totals?.expected ?? 0)) return void message.error("Không rút nhiều hơn số tiền dự kiến trong két");
    const ok = await run(
      () => cashDrawerApi.addMovement(station.id, { kind: kind === "CHANGE_FLOAT" ? "CASH_IN" : "CASH_OUT", reason: kind, amount: opAmount, note: opNote.trim() }),
      kind === "CHANGE_FLOAT" ? `Đã nạp ${formatVnd(opAmount)} vào ${station.name}` : `Đã rút ${formatVnd(opAmount)} từ ${station.name} cất két sắt`,
    );
    if (ok) setCashOp(null);
  };

  const submitReceive = async () => {
    if (!receiving) return;
    const diff = received - (receiving.handover ?? 0);
    const ok = await run(
      () => cashDrawerApi.receiveHandover(receiving.id, received),
      diff === 0 ? `Đã nhận đủ ${formatVnd(received)}` : `Đã ghi nhận ${formatVnd(received)}, lệch khi bàn giao ${signed(diff)}`,
    );
    if (ok) setReceiving(null);
  };

  const openResolve = (count: DrawerCount) => {
    setResolving(count);
    setResolution(count.explanation ? "BACKFILL" : "ACCEPT_LOSS");
    setResolveNote("");
  };

  const submitResolve = async () => {
    if (!resolving) return;
    if (resolveNote.trim().length < 3) return void message.error("Nhập ghi chú xử lý (ít nhất 3 ký tự)");
    if (await run(() => cashDrawerApi.resolveCount(resolving.id, resolution, resolveNote.trim()), `Đã xử lý: ${RESOLUTION_LABEL[resolution].label}`)) setResolving(null);
  };

  const approveRequest = (request: DrawerRequest) => {
    modal.confirm({
      title: "Duyệt khoản chi?",
      content: `${request.stationName} · ${formatVnd(request.amount)} · ${request.note}. Khoản này trừ vào két ngay khi duyệt.`,
      okText: "Duyệt",
      cancelText: "Huỷ",
      onOk: () => run(() => cashDrawerApi.reviewRequest(request.id, true), "Đã duyệt"),
    });
  };

  const submitReject = async () => {
    if (!rejecting) return;
    if (!rejectNote.trim()) return void message.error("Nhập lý do từ chối");
    if (await run(() => cashDrawerApi.reviewRequest(rejecting.id, false, rejectNote.trim()), "Đã từ chối")) setRejecting(null);
  };

  const saveKeep = async (station: DrawerStation) => {
    const value = keepDraft[station.id] ?? station.defaultKeep;
    const ok = await run(() => cashDrawerApi.updateKeep(station.id, value), `Đã lưu mức để lại ${formatVnd(value)} cho ${station.name}`);
    if (ok) setKeepDraft((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => id !== station.id)));
  };

  const countColumns: ColumnsType<DrawerCount> = [
    { title: "Chốt lúc", dataIndex: "countedAt", width: 140, render: (v: string) => formatDateTime(v) },
    { title: "Quầy", dataIndex: "stationName", width: 110 },
    { title: "Người chốt", dataIndex: "countedBy", width: 140, render: (v: string | null) => v ?? "—" },
    { title: "Dự kiến", dataIndex: "expected", align: "right", width: 120, render: (v: number) => formatVnd(v) },
    {
      title: "Đếm được",
      key: "counted",
      align: "right",
      width: 140,
      render: (_, c) => (
        <span>
          {formatVnd(c.counted)}
          {c.attempts.length > 1 && <div style={{ fontSize: 11.5, color: palette.textMuted }}>đã đếm lại</div>}
        </span>
      ),
    },
    { title: "Chênh lệch", key: "variance", align: "right", width: 110, render: (_, c) => <VarianceText count={c} tolerance={data.policy.autoAcceptVariance} /> },
    { title: "Để lại", dataIndex: "kept", align: "right", width: 110, render: (v: number | null) => (v === null ? "—" : formatVnd(v)) },
    { title: "Nộp về", dataIndex: "handover", align: "right", width: 110, render: (v: number | null) => (v === null ? "—" : formatVnd(v)) },
    { title: "Nhận tiền", key: "handoverState", width: 150, render: (_, c) => <HandoverChip count={c} /> },
    { title: "Chênh lệch két", key: "varianceState", width: 160, render: (_, c) => <VarianceChip count={c} /> },
    {
      title: "Thao tác",
      key: "actions",
      fixed: "right",
      width: 260,
      render: (_, c) => (
        <Space wrap size={6}>
          {awaitingHandover(c) && (
            <Button
              type="primary"
              size="small"
              onClick={() => {
                setReceiving(c);
                setReceived(c.handover ?? 0);
              }}
            >
              Nhận tiền
            </Button>
          )}
          {needsAction(c) && (
            <Button size="small" onClick={() => openResolve(c)}>
              Xử lý chênh lệch
            </Button>
          )}
          <Button size="small" type="text" onClick={() => setDetail(c)}>
            Chi tiết
          </Button>
        </Space>
      ),
    },
  ];

  const requestColumns: ColumnsType<DrawerRequest> = [
    { title: "Gửi lúc", dataIndex: "requestedAt", width: 140, render: (v: string) => formatDateTime(v) },
    { title: "Quầy", dataIndex: "stationName", width: 110 },
    { title: "Thu ngân", dataIndex: "requestedBy", width: 140, render: (v: string | null) => v ?? "—" },
    { title: "Loại", key: "kind", width: 200, render: (_, r) => `${r.kind === "CASH_OUT" ? "Chi ra" : "Nạp vào"} · ${REASON_LABEL[r.reason]}` },
    { title: "Nội dung", dataIndex: "note" },
    { title: "Số tiền", dataIndex: "amount", align: "right", width: 120, render: (v: number) => <b>{formatVnd(v)}</b> },
    {
      title: "Thao tác",
      key: "actions",
      width: 180,
      render: (_, r) => (
        <Space size={6}>
          <Button type="primary" size="small" disabled={busy} onClick={() => approveRequest(r)}>
            Duyệt
          </Button>
          <Button
            danger
            size="small"
            disabled={busy}
            onClick={() => {
              setRejecting(r);
              setRejectNote("");
            }}
          >
            Từ chối
          </Button>
        </Space>
      ),
    },
  ];

  const stationsTab = (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16 }}>
      {data.stations.map((station) => {
        const totals = station.totals;
        const overdue = station.periodStartedAt ? Date.now() - new Date(station.periodStartedAt).getTime() > OVERDUE_MS : false;
        const lastCount = data.counts.filter((c) => c.stationId === station.id).sort((a, b) => b.countedAt.localeCompare(a.countedAt))[0];
        return (
          <Card key={station.id} style={{ borderRadius: 14 }} styles={{ body: { padding: 18, display: "flex", flexDirection: "column", gap: 10, height: "100%" } }} data-testid={`drawer-station-${station.id}`}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 16, fontWeight: 700 }}>{station.name}</span>
              {!station.initialized ? <Chip tone="neutral">Chưa khởi tạo két</Chip> : overdue ? <Chip tone="error">Chưa chốt két hơn 1 ngày</Chip> : <Chip tone="success">Đang dùng</Chip>}
            </div>
            {station.initialized && totals ? (
              <>
                <div>
                  <div style={{ fontSize: 12.5, color: palette.textMuted }}>Tiền dự kiến trong két</div>
                  <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{formatVnd(totals.expected)}</div>
                </div>
                <div>
                  <Line label="Đầu kỳ (để lại lần chốt trước)" value={formatVnd(station.openingAmount)} />
                  <Line label="Thu tiền mặt" value={signed(totals.sales)} />
                  <Line label="Hoàn tiền mặt" value={signed(-totals.refunds)} />
                  <Line label="Nạp ngoài đơn" value={signed(totals.cashIn)} />
                  <Line label="Chi ngoài đơn" value={signed(-totals.cashOut)} />
                </div>
                <div style={{ fontSize: 12.5, color: palette.textMuted }}>
                  Kỳ bắt đầu {formatDateTime(station.periodStartedAt)}
                  {lastCount ? ` · lần chốt trước do ${lastCount.countedBy}` : ""}
                </div>
                {station.recountPending && <Chip tone="warning">Thu ngân đang đếm lại két</Chip>}
                <Space wrap size={8} style={{ marginTop: "auto" }}>
                  <Button onClick={() => void openActivities(station)}>Giao dịch ({station.activityCount})</Button>
                  <Button icon={<Banknote size={15} />} onClick={() => openCashOp({ station, kind: "CHANGE_FLOAT" })}>
                    Nạp tiền lẻ
                  </Button>
                  <Button icon={<Vault size={15} />} onClick={() => openCashOp({ station, kind: "SAFE_DROP" })}>
                    Rút cất két sắt
                  </Button>
                </Space>
              </>
            ) : (
              <>
                <div style={{ fontSize: 13, color: palette.textMuted, lineHeight: 1.6 }}>Quầy chưa có số tiền ban đầu. Khởi tạo két để Thu ngân thu tiền mặt và chốt két ở quầy này.</div>
                <Button type="primary" icon={<Wallet size={15} />} style={{ marginTop: "auto", alignSelf: "flex-start" }} onClick={() => openCashOp({ station, kind: "INIT" })}>
                  Khởi tạo két
                </Button>
              </>
            )}
          </Card>
        );
      })}
    </div>
  );

  const countsTab = (
    <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
      <div style={{ marginBottom: 12 }}>
        <Segmented
          value={countFilter}
          onChange={(v) => setCountFilter(v as CountFilter)}
          options={[
            { label: `Cần xử lý (${countTodo})`, value: "todo" },
            { label: `Chờ nhận tiền (${handoverRows.length})`, value: "handover" },
            { label: "Tất cả", value: "all" },
          ]}
        />
      </div>
      <Table
        rowKey="id"
        columns={countColumns}
        dataSource={shownCounts}
        pagination={false}
        scroll={{ x: 1500 }}
        locale={{ emptyText: <EmptyState icon={<ClipboardCheck size={24} />} title="Không có lần chốt két cần xử lý" description="Lần chốt bị lệch hoặc còn tiền nộp về chưa nhận sẽ hiện ở đây." /> }}
      />
    </Card>
  );

  const requestsTab = (
    <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
      <div style={{ fontSize: 12.5, color: palette.textMuted, marginBottom: 12 }}>
        Thu ngân tự ghi khoản chi đến {formatVnd(data.policy.cashierSpendLimit)}. Khoản lớn hơn cần bạn duyệt; khi duyệt, khoản đó mới trừ vào két.
      </div>
      <Table rowKey="id" columns={requestColumns} dataSource={data.requests} pagination={false} scroll={{ x: 1100 }} locale={{ emptyText: "Không có yêu cầu nào" }} />
    </Card>
  );

  const settingsTab = (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16, alignItems: "start" }}>
      <Card title="Chính sách của chuỗi" extra={<span style={{ fontSize: 12.5, color: palette.textMuted }}>Brand Manager đặt</span>} style={{ borderRadius: 14 }}>
        <Descriptions column={1} size="small">
          <Descriptions.Item label="Đếm mù">{data.policy.blindCount ? "Bật: Thu ngân không thấy số dự kiến trước khi xác nhận số đếm" : "Tắt"}</Descriptions.Item>
          <Descriptions.Item label="Hạn mức chi của Thu ngân">{formatVnd(data.policy.cashierSpendLimit)} / khoản</Descriptions.Item>
          <Descriptions.Item label="Tự chấp nhận chênh lệch">±{formatVnd(data.policy.autoAcceptVariance)}</Descriptions.Item>
          <Descriptions.Item label="Bắt đếm lại khi lệch quá">±{formatVnd(data.policy.recountThreshold)}</Descriptions.Item>
        </Descriptions>
      </Card>
      <Card title="Mức để lại trong két khi chốt" style={{ borderRadius: 14 }}>
        <div style={{ fontSize: 12.5, color: palette.textMuted, marginBottom: 12 }}>Số tiền lẻ giữ lại cho kỳ sau; phần còn lại Thu ngân nộp về cho bạn. Đặt 0 nếu quán rút hết tiền mỗi tối.</div>
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={data.stations}
          columns={[
            { title: "Quầy", dataIndex: "name" },
            {
              title: "Mức để lại",
              key: "keep",
              width: 180,
              render: (_, s: DrawerStation) => (
                <InputNumber<number>
                  aria-label={`Mức để lại của ${s.name}`}
                  min={0}
                  step={50_000}
                  value={keepDraft[s.id] ?? s.defaultKeep}
                  formatter={vndFormatter}
                  parser={vndParser}
                  addonAfter="₫"
                  onChange={(v) => setKeepDraft((prev) => ({ ...prev, [s.id]: v ?? 0 }))}
                  style={{ width: "100%" }}
                />
              ),
            },
            {
              title: "",
              key: "save",
              width: 80,
              render: (_, s: DrawerStation) => (
                <Button size="small" disabled={busy || !s.initialized || (keepDraft[s.id] ?? s.defaultKeep) === s.defaultKeep} onClick={() => void saveKeep(s)}>
                  Lưu
                </Button>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );

  const receiveDiff = receiving ? received - (receiving.handover ?? 0) : 0;

  return (
    <div data-testid="cash-drawers">
      <SectionTitle large title="Két tiền mặt" sub="Tiền mặt trong két của từng quầy: nhận tiền nộp về sau khi Thu ngân chốt két, xử lý chênh lệch và duyệt khoản chi." />
      {modeOf("cash_drawer") === "mock" && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Dữ liệu mẫu" description="Đang chạy với VITE_API_CASH_DRAWER=mock: thao tác chỉ thay đổi dữ liệu mẫu trong trình duyệt." />
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 16 }}>
        <StatCard label="Tiền mặt trong các két" value={formatVnd(cashInDrawers)} icon={<Wallet size={18} />} emphasis />
        <StatCard label="Tiền nộp về chờ nhận" value={formatVnd(handoverRows.reduce((s, c) => s + (c.handover ?? 0), 0))} hint={`${handoverRows.length} lần chốt`} icon={<HandCoins size={18} />} />
        <StatCard label="Chênh lệch cần xử lý" value={todoRows.length} hint="lần chốt két" icon={<TriangleAlert size={18} />} />
        <StatCard label="Yêu cầu chờ duyệt" value={pendingRequests.length} hint="khoản chi vượt hạn mức" icon={<ClipboardCheck size={18} />} />
      </div>

      <Tabs
        activeKey={tab}
        onChange={(key) => setTab(key as Tab)}
        items={[
          { key: "stations", label: "Két theo quầy", children: stationsTab },
          { key: "counts", label: `Lần chốt két${countTodo ? ` (${countTodo})` : ""}`, children: countsTab },
          { key: "requests", label: `Yêu cầu chờ duyệt${pendingRequests.length ? ` (${pendingRequests.length})` : ""}`, children: requestsTab },
          { key: "settings", label: "Cấu hình", children: settingsTab },
        ]}
      />

      <FormModal open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `Giao dịch trong kỳ · ${viewing.name}` : ""} width={860} cancelText="Đóng">
        {viewing && !activities && (
          <div style={{ padding: 32, textAlign: "center" }}>
            <Spin />
          </div>
        )}
        {viewing && activities && (
          <>
            <div style={{ fontSize: 12.5, color: palette.textMuted, marginBottom: 10 }}>
              Từ {formatDateTime(activities.periodStartedAt)} · đầu kỳ {formatVnd(activities.openingAmount)} · dự kiến hiện tại <b>{formatVnd(activities.totals.expected)}</b>
            </div>
            <Table rowKey="id" size="small" columns={movementColumns} dataSource={activities.movements} pagination={false} locale={{ emptyText: "Chưa có giao dịch tiền mặt trong kỳ" }} />
          </>
        )}
      </FormModal>

      <FormModal
        open={!!cashOp}
        onClose={() => setCashOp(null)}
        title={cashOp ? `${cashOp.kind === "INIT" ? "Khởi tạo két" : cashOp.kind === "CHANGE_FLOAT" ? "Nạp tiền lẻ vào két" : "Rút tiền cất két sắt"} · ${cashOp.station.name}` : ""}
        footer={
          <Button type="primary" loading={busy} onClick={() => void submitCashOp()}>
            {cashOp?.kind === "INIT" ? "Khởi tạo" : cashOp?.kind === "CHANGE_FLOAT" ? "Ghi khoản nạp" : "Ghi khoản rút"}
          </Button>
        }
      >
        {cashOp && (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <div style={{ fontSize: 13, color: palette.textMuted, lineHeight: 1.6 }}>
              {cashOp.kind === "INIT"
                ? "Đếm số tiền lẻ bạn bỏ vào két và nhập ở đây. Đây là số dư đầu kỳ đầu tiên của quầy."
                : cashOp.kind === "CHANGE_FLOAT"
                  ? "Bạn lấy tiền từ két sắt bỏ vào két của quầy. Sổ quỹ ghi một khoản nạp."
                  : `Bạn lấy bớt tiền khỏi két cho an toàn. Sổ quỹ ghi một khoản chi. Dự kiến trong két hiện có ${formatVnd(cashOp.station.totals?.expected ?? 0)}.`}
            </div>
            <InputNumber<number> aria-label="Số tiền" min={0} step={50_000} value={opAmount} formatter={vndFormatter} parser={vndParser} addonAfter="₫" onChange={(v) => setOpAmount(v ?? 0)} style={{ width: "100%" }} />
            {cashOp.kind !== "INIT" && (
              <Input.TextArea aria-label="Ghi chú" rows={2} maxLength={200} showCount value={opNote} onChange={(e) => setOpNote(e.target.value)} placeholder="Bắt buộc: vd. đổi tiền lẻ 10k, rút cất két sắt giữa ngày" />
            )}
          </Space>
        )}
      </FormModal>

      <FormModal
        open={!!receiving}
        onClose={() => setReceiving(null)}
        title="Nhận tiền nộp về"
        footer={
          <Button type="primary" loading={busy} onClick={() => void submitReceive()}>
            Xác nhận đã nhận {formatVnd(received)}
          </Button>
        }
      >
        {receiving && (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="Quầy">{receiving.stationName}</Descriptions.Item>
              <Descriptions.Item label="Thu ngân">{receiving.countedBy ?? "—"}</Descriptions.Item>
              <Descriptions.Item label="Chốt lúc">{formatDateTime(receiving.countedAt)}</Descriptions.Item>
              <Descriptions.Item label="Thu ngân khai nộp">
                <b>{formatVnd(receiving.handover ?? 0)}</b>
              </Descriptions.Item>
            </Descriptions>
            <div style={{ fontSize: 13 }}>Đếm lại số tiền Thu ngân giao và nhập số bạn đếm được:</div>
            <InputNumber<number> aria-label="Số tiền nhận được" min={0} value={received} formatter={vndFormatter} parser={vndParser} addonAfter="₫" onChange={(v) => setReceived(v ?? 0)} style={{ width: "100%" }} />
            {receiveDiff !== 0 && (
              <Alert
                type="warning"
                showIcon
                message={`Lệch khi bàn giao ${signed(receiveDiff)}`}
                description="Khoản lệch này được ghi riêng cho bước giao nhận giữa Thu ngân và bạn, không tính vào chênh lệch của két."
              />
            )}
          </Space>
        )}
      </FormModal>

      <FormModal
        open={!!resolving}
        onClose={() => setResolving(null)}
        title="Xử lý chênh lệch két"
        width={600}
        footer={
          <Button type="primary" danger={resolution === "REJECT"} loading={busy} disabled={!!resolving?.countedBySelf} onClick={() => void submitResolve()}>
            {RESOLUTION_LABEL[resolution].label}
          </Button>
        }
      >
        {resolving && (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Descriptions column={2} size="small" bordered>
              <Descriptions.Item label="Quầy">{resolving.stationName}</Descriptions.Item>
              <Descriptions.Item label="Người chốt">{resolving.countedBy ?? "—"}</Descriptions.Item>
              <Descriptions.Item label="Dự kiến">{formatVnd(resolving.expected)}</Descriptions.Item>
              <Descriptions.Item label="Đếm được">{formatVnd(resolving.counted)}</Descriptions.Item>
              <Descriptions.Item label="Các lần đếm">{resolving.attempts.map((a) => `Lần ${a.attempt}: ${formatVnd(a.amount)}`).join(" · ")}</Descriptions.Item>
              <Descriptions.Item label="Chênh lệch">
                <VarianceText count={resolving} tolerance={data.policy.autoAcceptVariance} />
              </Descriptions.Item>
            </Descriptions>
            <Card size="small" style={{ background: palette.paperSubtle }}>
              <div style={{ fontSize: 12.5, color: palette.textMuted }}>Giải trình của Thu ngân</div>
              <div style={{ marginTop: 4 }}>{resolving.explanation ?? "Thu ngân chưa gửi giải trình."}</div>
            </Card>
            {resolving.countedBySelf ? (
              <Alert type="warning" showIcon message="Bạn là người chốt lần này" description="Store Manager không tự duyệt chênh lệch của lần chốt do chính mình đứng quầy. Brand Manager sẽ xử lý lần chốt này." />
            ) : (
              <>
                <Radio.Group value={resolution} onChange={(e) => setResolution(e.target.value as Resolution)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {(Object.keys(RESOLUTION_LABEL) as Resolution[]).map((key) => (
                    <Radio key={key} value={key}>
                      <b>{RESOLUTION_LABEL[key].label}</b>
                      <div style={{ fontSize: 12.5, color: palette.textMuted }}>{RESOLUTION_LABEL[key].hint}</div>
                    </Radio>
                  ))}
                </Radio.Group>
                <Input.TextArea aria-label="Ghi chú xử lý" rows={3} maxLength={500} showCount value={resolveNote} onChange={(e) => setResolveNote(e.target.value)} placeholder="Bắt buộc: lý do quyết định, vd. đã xem camera, xác nhận thối nhầm" />
              </>
            )}
          </Space>
        )}
      </FormModal>

      <FormModal open={!!detail} onClose={() => setDetail(null)} title="Chi tiết lần chốt két" width={760} cancelText="Đóng">
        {detail && (
          <Space direction="vertical" size={14} style={{ width: "100%" }}>
            <Descriptions column={2} size="small" bordered>
              <Descriptions.Item label="Quầy">{detail.stationName}</Descriptions.Item>
              <Descriptions.Item label="Người chốt">{detail.countedBy ?? "—"}</Descriptions.Item>
              <Descriptions.Item label="Chốt lúc">{formatDateTime(detail.countedAt)}</Descriptions.Item>
              <Descriptions.Item label="Các lần đếm">{detail.attempts.map((a) => `Lần ${a.attempt}: ${formatVnd(a.amount)}`).join(" · ")}</Descriptions.Item>
              <Descriptions.Item label="Dự kiến">{formatVnd(detail.expected)}</Descriptions.Item>
              <Descriptions.Item label="Chênh lệch">
                <VarianceText count={detail} tolerance={data.policy.autoAcceptVariance} />
              </Descriptions.Item>
              <Descriptions.Item label="Để lại">{detail.kept === null ? "—" : formatVnd(detail.kept)}</Descriptions.Item>
              <Descriptions.Item label="Nộp về">
                {detail.handover === null ? "—" : formatVnd(detail.handover)} <HandoverChip count={detail} />
              </Descriptions.Item>
              <Descriptions.Item label="Người nhận tiền" span={2}>
                {detail.handoverReceivedBy ? `${detail.handoverReceivedBy} · ${formatDateTime(detail.handoverReceivedAt)}` : "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Giải trình" span={2}>
                {detail.explanation ?? "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Xử lý" span={2}>
                {detail.resolution ? `${RESOLUTION_LABEL[detail.resolution].label}: ${detail.resolutionNote ?? ""}${detail.resolvedBy ? ` (${detail.resolvedBy})` : ""}` : "—"}
              </Descriptions.Item>
            </Descriptions>
          </Space>
        )}
      </FormModal>

      <FormModal
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title="Từ chối khoản chi"
        footer={
          <Button danger type="primary" loading={busy} onClick={() => void submitReject()}>
            Từ chối
          </Button>
        }
      >
        {rejecting && (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <div style={{ fontSize: 13 }}>
              {rejecting.stationName} · {rejecting.requestedBy ?? "Thu ngân"} · <b>{formatVnd(rejecting.amount)}</b> · {rejecting.note}
            </div>
            <Input.TextArea aria-label="Lý do từ chối" rows={2} maxLength={500} showCount value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="Bắt buộc: vd. không có hoá đơn mua hàng" />
          </Space>
        )}
      </FormModal>
    </div>
  );
}
