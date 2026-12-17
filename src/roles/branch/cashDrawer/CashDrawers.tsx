import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert, App, Button, Card, Descriptions, Dropdown, Input, InputNumber, Radio, Segmented, Space, Spin, Table, Tabs } from "antd";
import type { MenuProps } from "antd";
import { useSearchParams } from "react-router-dom";
import type { ColumnsType } from "antd/es/table";
import { ArrowLeft, Banknote, CircleCheck, ClipboardCheck, Coins, EyeOff, HandCoins, History, Monitor, MoreHorizontal, RefreshCw, RotateCcw, TriangleAlert, Vault, Wallet } from "lucide-react";
import { EmptyState, SectionTitle, StatCard } from "../../../components/bits";
import FormModal from "../../../components/FormModal";
import TableCard, { useListPaging } from "../../../components/ListPaging";
import FillHeight from "../../../components/FillHeight";
import StickyTop from "../../../components/StickyTop";
import { formatDateTime, formatVnd } from "../../../lib/reportFormat";
import { palette } from "../../../theme";
import { Chip } from "../../admin/adminUi";
import { cashDrawerApi, modeOf } from "../../../api";
import { COUNT_DESC_STYLES, REASON_LABEL, RESOLUTION_LABEL, attemptLines } from "./labels";
import type {
  CashDrawerOverview,
  DrawerActivities,
  DrawerCount,
  DrawerMovement,
  DrawerRequest,
  DrawerStation,
  MovementKind,
  Resolution,
} from "../../../api/modules/cashDrawer";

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
  // số đơn nằm ở cột "STT đơn" riêng, không ghép vào tên giao dịch
  if (m.kind === "SALE") return "Thu đơn";
  if (m.kind === "REFUND") return "Hoàn đơn";
  const base = m.kind === "CASH_IN" ? "Nạp tiền" : "Chi ra";
  return m.reason ? `${base} · ${REASON_LABEL[m.reason]}` : base;
}

const movementColumns: ColumnsType<DrawerMovement> = [
  { title: "Thời điểm", dataIndex: "at", width: 150, render: (v: string) => formatDateTime(v) },
  // vừa đủ cho tên dài nhất ("Chi ra · Rút cất két sắt"); phần còn lại nhường cho cột ghi chú
  { title: "Giao dịch", key: "title", width: 190, render: (_, m) => movementTitle(m) },
  { title: "STT đơn", dataIndex: "callNumber", width: 90, render: (v: number | null) => v ?? "—" },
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
  const [rejecting, setRejecting] = useState<DrawerRequest | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [tab, setTab] = useState<Tab>("stations");
  const [countFilter, setCountFilter] = useState<CountFilter>("all");
  const [cashOp, setCashOp] = useState<CashOp | null>(null);
  // Chi tiết két của một quầy mở bằng ?station=<id>, để nút Back của trình duyệt quay về danh sách
  const [searchParams, setSearchParams] = useSearchParams();
  const openStationId = searchParams.get("station");
  const [stationActs, setStationActs] = useState<{ id: string; data: DrawerActivities | null; failed: boolean } | null>(null);
  const [opAmount, setOpAmount] = useState(0);
  const [opNote, setOpNote] = useState("");
  const [receiving, setReceiving] = useState<DrawerCount | null>(null);
  const [received, setReceived] = useState(0);
  const [resolving, setResolving] = useState<DrawerCount | null>(null);
  const [resolution, setResolution] = useState<Resolution>("ACCEPT_LOSS");
  const [resolveNote, setResolveNote] = useState("");
  const [detail, setDetail] = useState<DrawerCount | null>(null);
  const [keepDraft, setKeepDraft] = useState<Record<string, number>>({});
  const shownCounts = (data?.counts ?? []).filter((c) => (countFilter === "todo" ? needsAction(c) || awaitingHandover(c) : countFilter === "handover" ? awaitingHandover(c) : true));
  const countsPaging = useListPaging(shownCounts, countFilter);
  const [listSticky, setListSticky] = useState(0);
  const requestsPaging = useListPaging(data?.requests ?? []);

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

  // Nút Làm mới: tải lại tổng quan; trang chi tiết két tự tải lại giao dịch theo tổng quan mới
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      setData(await cashDrawerApi.getOverview());
    } catch {
      message.error("Không tải lại được dữ liệu két, thử lại sau");
    } finally {
      setRefreshing(false);
    }
  };
  const refreshButton = (
    <Button icon={<RefreshCw size={15} />} loading={refreshing} onClick={() => void refresh()} data-testid="cash-drawers-refresh">
      Làm mới
    </Button>
  );

  // Tải giao dịch của két đang mở; tải lại mỗi khi tổng quan đổi (sau nạp tiền lẻ, rút cất két sắt…)
  useEffect(() => {
    if (!openStationId || !data) return;
    let alive = true;
    cashDrawerApi
      .getActivities(openStationId)
      .then((acts) => alive && setStationActs({ id: openStationId, data: acts, failed: false }))
      .catch(() => alive && setStationActs({ id: openStationId, data: null, failed: true }));
    return () => {
      alive = false;
    };
  }, [openStationId, data]);

  if (!data) {
    return (
      <FillHeight testId="cash-drawers">
        <SectionTitle large title="Két tiền mặt" sub="Tiền mặt trong két của từng quầy." />
        {loadFailed ? (
          <EmptyState icon={<Wallet size={24} />} title="Không tải được két tiền mặt" description="Kiểm tra kết nối rồi thử lại." action={{ label: "Thử lại", onClick: () => void reload() }} />
        ) : (
          <div style={{ padding: 48, textAlign: "center" }}>
            <Spin />
          </div>
        )}
      </FillHeight>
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


  const openStation = (id: string) =>
    setSearchParams((p) => {
      p.set("station", id);
      return p;
    });
  const closeStation = () =>
    setSearchParams((p) => {
      p.delete("station");
      return p;
    });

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
  ];
  // Bảng không có cột thao tác: bấm dòng mở chi tiết, nút Nhận tiền nộp về / Xử lý chênh lệch nằm ở chân chi tiết.

  const startResolveFromDetail = (c: DrawerCount) => {
    setDetail(null);
    openResolve(c);
  };

  const startReceive = (c: DrawerCount) => {
    setDetail(null);
    setReceiving(c);
    setReceived(c.handover ?? 0);
  };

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
        // Giao dịch, nạp tiền lẻ, rút cất két sắt gom vào menu 3 chấm để card chỉ còn số tiền dự kiến
        const actions: MenuProps["items"] = [
          { key: "activities", icon: <History size={15} />, label: `Giao dịch (${station.activityCount})`, onClick: () => openStation(station.id) },
          { key: "float", icon: <Banknote size={15} />, label: "Nạp tiền lẻ", onClick: () => openCashOp({ station, kind: "CHANGE_FLOAT" }) },
          { key: "safe", icon: <Vault size={15} />, label: "Rút cất két sắt", onClick: () => openCashOp({ station, kind: "SAFE_DROP" }) },
        ];
        const ready = station.initialized && !!totals;
        // bấm card (két đã khởi tạo) mở chi tiết két; nút ⋯ và menu chặn lan sự kiện để không mở chi tiết
        return (
          <Card
            key={station.id}
            hoverable={ready}
            onClick={ready ? () => openStation(station.id) : undefined}
            style={{ borderRadius: 14, cursor: ready ? "pointer" : undefined }}
            styles={{ body: { padding: 18, display: "flex", flexDirection: "column", gap: 10, height: "100%" } }}
            data-testid={`drawer-station-${station.id}`}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "4px 10px", minWidth: 0 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700 }}>
                  <Monitor size={18} color={palette.textMuted} />
                  {station.name}
                </span>
                {!station.initialized ? <Chip tone="neutral">Chưa khởi tạo két</Chip> : overdue ? <Chip tone="error">Chưa chốt két hơn 1 ngày</Chip> : <Chip tone="success">Đang dùng</Chip>}
              </div>
              {ready ? (
                <span onClick={(e) => e.stopPropagation()}>
                <Dropdown menu={{ items: actions }} trigger={["click"]} placement="bottomRight">
                  <Button
                    type="text"
                    size="small"
                    aria-label={`Thao tác két ${station.name}`}
                    data-testid={`drawer-menu-${station.id}`}
                    icon={<MoreHorizontal size={20} />}
                    style={{ flexShrink: 0 }}
                  />
                </Dropdown>
                </span>
              ) : null}
            </div>
            {station.initialized && totals ? (
              <>
                <div>
                  <div style={{ fontSize: 12.5, color: palette.textMuted }}>Tiền dự kiến trong két</div>
                  <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{formatVnd(totals.expected)}</div>
                </div>
                {station.recountPending && <Chip tone="warning">Thu ngân đang đếm lại két</Chip>}
                {station.lowFloat && <Chip tone="error">Sắp hết tiền lẻ, nên nạp thêm</Chip>}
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

  // bộ lọc lần chốt nằm cùng hàng với thanh tab (bên phải)
  const countsBar = (
    <Segmented
      value={countFilter}
      onChange={(v) => setCountFilter(v as CountFilter)}
      options={[
        { label: "Tất cả", value: "all" },
        { label: `Cần xử lý (${countTodo})`, value: "todo" },
        { label: `Chờ nhận tiền (${handoverRows.length})`, value: "handover" },
      ]}
    />
  );

  const countsTab = (
    <TableCard paging={countsPaging.paging} unit="lần chốt" testId="drawer-counts">
      <Table<DrawerCount>
        rowKey="id"
        size="middle"
        columns={countColumns}
        dataSource={countsPaging.pageItems}
        pagination={false}
        sticky={{ offsetHeader: listSticky }}
        scroll={{ x: 1300 }}
        onRow={(c) => ({ onClick: () => setDetail(c), style: { cursor: "pointer" } })}
        locale={{ emptyText: <EmptyState icon={<ClipboardCheck size={24} />} title="Không có lần chốt két cần xử lý" description="Lần chốt bị lệch hoặc còn tiền nộp về chưa nhận sẽ hiện ở đây." /> }}
      />
    </TableCard>
  );

  const requestsTab = (
    <TableCard
      paging={requestsPaging.paging}
      unit="yêu cầu"
      testId="drawer-requests"
      // ghi chú hạn mức chi nằm sau icon i ở chân bảng, tự bật khi vào trang, có "Không hiện lại"
      hint={{
        id: "drawer-requests-limit",
        content: `Thu ngân tự ghi khoản chi đến ${formatVnd(data.policy.cashierSpendLimit)}. Khoản lớn hơn cần bạn duyệt; khi duyệt, khoản đó mới trừ vào két.`,
      }}
    >
      <Table<DrawerRequest>
        rowKey="id"
        size="middle"
        columns={requestColumns}
        dataSource={requestsPaging.pageItems}
        pagination={false}
        sticky={{ offsetHeader: listSticky }}
        scroll={{ x: 1100 }}
        locale={{ emptyText: <span style={{ color: palette.textMuted }}>Không có yêu cầu nào</span> }}
      />
    </TableCard>
  );

  // Hai card giãn tới đáy màn hình, cùng chiều cao; nội dung dài thì cuộn trong card
  const settingsCard = { borderRadius: 14, height: "100%", display: "flex", flexDirection: "column" as const };
  const settingsBody = { flex: 1, minHeight: 0, overflow: "auto" };
  const settingsTab = (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16, flex: 1, minHeight: 0, paddingBottom: 8 }}>
      <Card
        title="Chính sách của chuỗi"
        extra={<span style={{ fontSize: 12.5, color: palette.textMuted }}>Quản lý toàn chuỗi đặt</span>}
        style={settingsCard}
        styles={{ body: settingsBody }}
      >
        {/* mỗi chính sách là một ô có icon; giá trị canh lề phải */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            { icon: <EyeOff size={18} />, label: "Ẩn số tiền trong két khi thu ngân đếm", value: data.policy.blindCount ? "Đang ẩn" : "Không đang ẩn" },
            { icon: <HandCoins size={18} />, label: "Hạn mức chi của Thu ngân", value: `${formatVnd(data.policy.cashierSpendLimit)} / khoản` },
            { icon: <CircleCheck size={18} />, label: "Tự chấp nhận chênh lệch", value: `±${formatVnd(data.policy.autoAcceptVariance)}` },
            { icon: <RotateCcw size={18} />, label: "Bắt đếm lại khi lệch quá", value: `±${formatVnd(data.policy.recountThreshold)}` },
            { icon: <Coins size={18} />, label: "Báo sắp hết tiền lẻ khi dưới", value: formatVnd(data.policy.minChangeFloat) },
          ].map((item) => (
            <div
              key={item.label}
              style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", border: `1px solid ${palette.lineSubtle}`, borderRadius: 12, background: palette.surface }}
            >
              <span
                style={{ width: 36, height: 36, borderRadius: 10, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: palette.paperSubtle, color: palette.textStrong }}
              >
                {item.icon}
              </span>
              <span style={{ flex: 1, minWidth: 0, color: palette.textMuted }}>{item.label}</span>
              <span style={{ fontWeight: 600, color: palette.textStrong, textAlign: "right", whiteSpace: "nowrap" }}>{item.value}</span>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Mức để lại trong két khi chốt" style={settingsCard} styles={{ body: settingsBody }}>
        <div style={{ fontSize: 12.5, color: palette.textMuted, marginBottom: 12 }}>Số tiền lẻ giữ lại cho kỳ sau; phần còn lại Thu ngân nộp về cho bạn. Đặt 0 nếu quán rút hết tiền mỗi tối.</div>
        <Table
          rowKey="id"
          size="middle"
          pagination={false}
          dataSource={data.stations}
          columns={[
            {
              title: "Quầy",
              dataIndex: "name",
              render: (name: string) => (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <Monitor size={16} color={palette.textMuted} />
                  {name}
                </span>
              ),
            },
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

  const shownStation = openStationId ? data.stations.find((st) => st.id === openStationId && st.initialized && st.totals) : undefined;
  const acts = stationActs && stationActs.id === openStationId ? stationActs : null;

  return (
    <FillHeight testId="cash-drawers">
      {shownStation ? (
        <StationDrawerPage
          station={shownStation}
          counts={data.counts}
          activities={acts?.data ?? null}
          failed={acts?.failed ?? false}
          onBack={closeStation}
          onCashOp={(kind) => openCashOp({ station: shownStation, kind })}
          refreshButton={refreshButton}
        />
      ) : (
      <>
      <SectionTitle
        large
        title="Két tiền mặt"
        sub="Tiền mặt trong két của từng quầy: nhận tiền nộp về sau khi Thu ngân chốt két, xử lý chênh lệch và duyệt khoản chi."
        extra={refreshButton}
      />
      {modeOf("cash_drawer") === "mock" && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Dữ liệu mẫu" description="Đang chạy với VITE_API_CASH_DRAWER=mock: thao tác chỉ thay đổi dữ liệu mẫu trong trình duyệt." />
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 24 }}>
        <StatCard label="Tiền mặt trong các két" value={formatVnd(cashInDrawers)} icon={<Wallet size={18} />} emphasis />
        <StatCard label="Tiền nộp về chờ nhận" value={formatVnd(handoverRows.reduce((s, c) => s + (c.handover ?? 0), 0))} hint={`${handoverRows.length} lần chốt`} icon={<HandCoins size={18} />} />
        <StatCard label="Chênh lệch cần xử lý" value={todoRows.length} hint="lần chốt két" icon={<TriangleAlert size={18} />} />
        <StatCard label="Yêu cầu chờ duyệt" value={pendingRequests.length} hint="khoản chi vượt hạn mức" icon={<ClipboardCheck size={18} />} />
      </div>

      <StickyTop onHeight={setListSticky}>
        <Tabs
          activeKey={tab}
          onChange={(key) => setTab(key as Tab)}
          tabBarStyle={{ marginBottom: 0 }}
          tabBarExtraContent={tab === "counts" ? countsBar : undefined}
          items={[
            { key: "stations", label: "Két theo quầy" },
            { key: "counts", label: `Lần chốt két${countTodo ? ` (${countTodo})` : ""}` },
            { key: "requests", label: `Yêu cầu chờ duyệt${pendingRequests.length ? ` (${pendingRequests.length})` : ""}` },
            { key: "settings", label: "Cấu hình" },
          ]}
        />
      </StickyTop>
      {tab === "stations" && stationsTab}
      {tab === "counts" && countsTab}
      {tab === "requests" && requestsTab}
      {tab === "settings" && settingsTab}
      </>
      )}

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
            <Descriptions column={2} size="small" bordered styles={COUNT_DESC_STYLES}>
              <Descriptions.Item label="Quầy">{resolving.stationName}</Descriptions.Item>
              <Descriptions.Item label="Người chốt">{resolving.countedBy ?? "—"}</Descriptions.Item>
              <Descriptions.Item label="Dự kiến">{formatVnd(resolving.expected)}</Descriptions.Item>
              <Descriptions.Item label="Đếm được">{formatVnd(resolving.counted)}</Descriptions.Item>
              <Descriptions.Item label="Các lần đếm">
                <span style={{ whiteSpace: "pre-line" }}>{attemptLines(resolving.attempts)}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Chênh lệch">
                <VarianceText count={resolving} tolerance={data.policy.autoAcceptVariance} />
              </Descriptions.Item>
            </Descriptions>
            <Card size="small" style={{ background: palette.paperSubtle }}>
              <div style={{ fontSize: 12.5, color: palette.textMuted }}>Giải trình của Thu ngân</div>
              <div style={{ marginTop: 4 }}>{resolving.explanation ?? "Thu ngân chưa gửi giải trình."}</div>
            </Card>
            {resolving.countedBySelf ? (
              <Alert type="warning" showIcon message="Bạn là người chốt lần này" description="Quản lý cửa hàng không tự duyệt chênh lệch của lần chốt do chính mình đứng quầy. Quản lý toàn chuỗi sẽ xử lý lần chốt này." />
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

      <FormModal
        open={!!detail}
        onClose={() => setDetail(null)}
        title="Chi tiết lần chốt két"
        width={760}
        cancelText="Đóng"
        footer={
          detail && (awaitingHandover(detail) || needsAction(detail)) ? (
            <Space size={8}>
              {needsAction(detail) && (
                <Button icon={<TriangleAlert size={15} />} onClick={() => startResolveFromDetail(detail)}>
                  Xử lý chênh lệch
                </Button>
              )}
              {awaitingHandover(detail) && (
                <Button type="primary" icon={<HandCoins size={15} />} onClick={() => startReceive(detail)}>
                  Nhận tiền nộp về
                </Button>
              )}
            </Space>
          ) : undefined
        }
      >
        {detail && (
          <Space direction="vertical" size={14} style={{ width: "100%" }}>
            <Descriptions column={2} size="small" bordered styles={COUNT_DESC_STYLES}>
              <Descriptions.Item label="Quầy">{detail.stationName}</Descriptions.Item>
              <Descriptions.Item label="Người chốt">{detail.countedBy ?? "—"}</Descriptions.Item>
              <Descriptions.Item label="Chốt lúc">{formatDateTime(detail.countedAt)}</Descriptions.Item>
              <Descriptions.Item label="Các lần đếm">
                <span style={{ whiteSpace: "pre-line" }}>{attemptLines(detail.attempts)}</span>
              </Descriptions.Item>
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
    </FillHeight>
  );
}

/** Trang chi tiết két của một quầy: tiền dự kiến, cách ra số đó, mốc của kỳ và bảng giao dịch trong kỳ. */
function StationDrawerPage({
  station,
  counts,
  activities,
  failed,
  onBack,
  onCashOp,
  refreshButton,
}: {
  station: DrawerStation;
  counts: DrawerCount[];
  activities: DrawerActivities | null;
  failed: boolean;
  onBack: () => void;
  onCashOp: (kind: "CHANGE_FLOAT" | "SAFE_DROP") => void;
  refreshButton: ReactNode;
}) {
  const totals = station.totals!;
  const movementsPaging = useListPaging(activities?.movements ?? [], station.id);
  const [stickyHeight, setStickyHeight] = useState(0);
  const overdue = station.periodStartedAt ? Date.now() - new Date(station.periodStartedAt).getTime() > OVERDUE_MS : false;
  const lastCount = counts.filter((c) => c.stationId === station.id).sort((a, b) => b.countedAt.localeCompare(a.countedAt))[0];
  return (
    <div data-testid="drawer-detail" style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <StickyTop onHeight={setStickyHeight}>
      <SectionTitle
        large
        title={`Két · ${station.name}`}
        sub={`Kỳ bắt đầu ${formatDateTime(station.periodStartedAt)}${lastCount ? ` · lần chốt trước do ${lastCount.countedBy}` : ""}`}
        leading={
          <Button icon={<ArrowLeft size={15} />} onClick={onBack} data-testid="drawer-detail-back">
            Quay lại
          </Button>
        }
        extra={
          <Space wrap size={8}>
            {refreshButton}
            <Button icon={<Banknote size={15} />} onClick={() => onCashOp("CHANGE_FLOAT")}>
              Nạp tiền lẻ
            </Button>
            <Button icon={<Vault size={15} />} onClick={() => onCashOp("SAFE_DROP")}>
              Rút cất két sắt
            </Button>
          </Space>
        }
      />

      <Space wrap size={8} style={{ marginBottom: 12 }}>
        {overdue ? <Chip tone="error">Chưa chốt két hơn 1 ngày</Chip> : <Chip tone="success">Đang dùng</Chip>}
        {station.recountPending && <Chip tone="warning">Thu ngân đang đếm lại két</Chip>}
        {station.lowFloat && <Chip tone="error">Sắp hết tiền lẻ, nên nạp thêm</Chip>}
      </Space>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 16 }}>
        <StatCard label="Tiền dự kiến trong két" value={formatVnd(totals.expected)} icon={<Wallet size={18} />} emphasis />
        <StatCard label={lastCount ? "Để lại từ lần chốt trước" : "Tiền ban đầu"} value={formatVnd(station.openingAmount)} />
        <StatCard label="Thu tiền mặt" value={signed(totals.sales)} />
        <StatCard label="Hoàn tiền mặt" value={signed(-totals.refunds)} />
        <StatCard label="Nạp ngoài đơn" value={signed(totals.cashIn)} />
        <StatCard label="Chi ngoài đơn" value={signed(-totals.cashOut)} />
      </div>

      <div style={{ fontSize: 16, fontWeight: 700 }}>Giao dịch trong kỳ</div>
      </StickyTop>
      <TableCard paging={movementsPaging.paging} unit="giao dịch" testId="drawer-movements" loading={!activities && !failed}>
        <Table<DrawerMovement>
          rowKey="id"
          size="middle"
          columns={movementColumns}
          dataSource={movementsPaging.pageItems}
          loading={!activities && !failed}
          pagination={false}
          sticky={{ offsetHeader: stickyHeight }}
          scroll={{ x: 960 }}
          locale={{ emptyText: <span style={{ color: palette.textMuted }}>{failed ? "Không tải được giao dịch" : "Chưa có giao dịch tiền mặt trong kỳ"}</span> }}
        />
      </TableCard>
    </div>
  );
}
