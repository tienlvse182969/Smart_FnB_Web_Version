import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, App, Button, Card, Descriptions, Input, InputNumber, Radio, Segmented, Select, Space, Spin, Switch, Table, Tabs } from "antd";
import type { ColumnsType } from "antd/es/table";
import { HandCoins, RefreshCw, ShieldAlert, TriangleAlert, Wallet } from "lucide-react";
import { cashDrawerApi, modeOf } from "../../api";
import type { ChainBranchDrawers, ChainCashDrawerOverview, ChainCountFilter, ChainDrawerCount, DrawerPolicy, Resolution } from "../../api/modules/cashDrawer";
import { EmptyState, SectionTitle, StatCard } from "../../components/bits";
import FormModal from "../../components/FormModal";
import TableCard, { useListPaging } from "../../components/ListPaging";
import FillHeight from "../../components/FillHeight";
import StickyTop from "../../components/StickyTop";
import { formatDateTime, formatVnd } from "../../lib/reportFormat";
import { useWriteGuard } from "../../plan/useReadOnly";
import { useAppStore } from "../../store";
import { palette } from "../../theme";
import { Chip } from "../admin/adminUi";
import { COUNT_DESC_STYLES, RESOLUTION_LABEL, attemptLines } from "../branch/cashDrawer/labels";

type Tab = "branches" | "counts" | "policy";

const ALL = "all";
const signed = (amount: number) => `${amount < 0 ? "−" : "+"}${formatVnd(Math.abs(amount))}`;
const vndFormatter = (value: number | string | undefined) => `${value ?? ""}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const vndParser = (value: string | undefined) => Number((value ?? "").replace(/\D/g, "")) || 0;
const isOpen = (c: ChainDrawerCount) => c.varianceStatus === "NEEDS_EXPLANATION" || c.varianceStatus === "EXPLAINED";
const samePolicy = (a: DrawerPolicy, b: DrawerPolicy) =>
  a.blindCount === b.blindCount &&
  a.defaultKeep === b.defaultKeep &&
  a.cashierSpendLimit === b.cashierSpendLimit &&
  a.autoAcceptVariance === b.autoAcceptVariance &&
  a.recountThreshold === b.recountThreshold &&
  a.minChangeFloat === b.minChangeFloat;

function VarianceText({ count, tolerance }: { count: ChainDrawerCount; tolerance: number }) {
  if (count.variance === 0) return <span style={{ color: palette.success.text, fontWeight: 600 }}>Khớp</span>;
  const over = Math.abs(count.variance) > tolerance;
  return <span style={{ color: over ? palette.error.text : palette.textMuted, fontWeight: 600 }}>{signed(count.variance)}</span>;
}

function StatusChip({ count }: { count: ChainDrawerCount }) {
  if (count.varianceStatus === "OK") return <Chip tone="success">Khớp / trong mức</Chip>;
  if (count.varianceStatus === "NEEDS_EXPLANATION") return <Chip tone="error">Chưa có giải trình</Chip>;
  if (count.varianceStatus === "EXPLAINED") return <Chip tone="warning">Đã giải trình, chờ xử lý</Chip>;
  return <Chip tone="neutral">{count.resolution ? RESOLUTION_LABEL[count.resolution].label : "Đã xử lý"}</Chip>;
}

/** Một ô chính sách: tên, giải thích ngắn bằng lời thường, ô nhập. */
function PolicyField({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 16, alignItems: "center", padding: "12px 0", borderTop: `1px solid ${palette.lineSubtle}` }}>
      <div>
        <div style={{ fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 12.5, color: palette.textMuted, marginTop: 2 }}>{hint}</div>
      </div>
      <div style={{ justifySelf: "end", width: "100%", display: "flex", justifyContent: "flex-end" }}>{children}</div>
    </div>
  );
}

/**
 * Két tiền mặt của cả chuỗi (Brand Manager): tình hình két từng chi nhánh, các lần chốt còn chênh lệch,
 * xử lý lần chốt do chính Store Manager đứng quầy (Store Manager không tự duyệt được), và chính sách két áp dụng cho mọi chi nhánh.
 * Dữ liệu từ module `cash_drawer` (`/restaurant-chains/:chainId/cash-drawers`). Sổ chỉ ghi thêm: xử lý chỉ ghi nhận quyết định.
 */
export default function ChainCashDrawers() {
  const { message } = App.useApp();
  const chainId = useAppStore((s) => s.chainId);
  const writeGuard = useWriteGuard();
  const [data, setData] = useState<ChainCashDrawerOverview | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("counts");
  const [filter, setFilter] = useState<ChainCountFilter>("all");
  const [branchFilter, setBranchFilter] = useState<string>(ALL);
  const [draft, setDraft] = useState<DrawerPolicy | null>(null);
  const [resolving, setResolving] = useState<ChainDrawerCount | null>(null);
  const [resolution, setResolution] = useState<Resolution>("ACCEPT_LOSS");
  const [resolveNote, setResolveNote] = useState("");
  const [detail, setDetail] = useState<ChainDrawerCount | null>(null);
  const seq = useRef(0);
  // phân trang phía client như các màn khác; đổi bộ lọc thì về trang 1
  const countsPaging = useListPaging(data?.counts ?? [], `${filter}|${branchFilter}`);
  const branchesPaging = useListPaging(data?.branches ?? []);
  const [stickyHeight, setStickyHeight] = useState(0);

  /** Tải lại; trả về false khi lỗi (lần tải bị lần sau thay thế thì coi như không lỗi). */
  const reload = useCallback(async () => {
    if (!chainId) return true;
    const mine = ++seq.current;
    setLoading(true);
    try {
      const overview = await cashDrawerApi.getChainOverview(chainId, { filter, ...(branchFilter === ALL ? {} : { branchId: branchFilter }) });
      if (mine !== seq.current) return true;
      setData(overview);
      setDraft((prev) => prev ?? overview.policy);
      setLoadFailed(false);
      return true;
    } catch {
      if (mine === seq.current) setLoadFailed(true);
      return mine !== seq.current;
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [chainId, filter, branchFilter]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Nút Làm mới: tải lại số liệu, bảng lần chốt và chi nhánh; lỗi thì giữ số liệu cũ và báo
  const refresh = async () => {
    if (!(await reload())) message.error("Không tải lại được dữ liệu két, thử lại sau");
  };

  if (!chainId) {
    return (
      <FillHeight testId="chain-cash-drawers">
        <SectionTitle large title="Két tiền mặt" />
        <EmptyState icon={<Wallet size={24} />} title="Chưa chọn chuỗi" description="Chọn chuỗi để xem két tiền mặt của các chi nhánh." />
      </FillHeight>
    );
  }

  if (!data) {
    return (
      <FillHeight testId="chain-cash-drawers">
        <SectionTitle large title="Két tiền mặt" sub="Két tiền mặt của các chi nhánh trong chuỗi." />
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

  const totals = data.branches.reduce(
    (sum, b) => ({
      cash: sum.cash + b.cashInDrawers,
      open: sum.open + b.openVariances,
      escalated: sum.escalated + b.escalated,
      handover: sum.handover + b.handoverPendingAmount,
      handoverCount: sum.handoverCount + b.handoverPendingCount,
    }),
    { cash: 0, open: 0, escalated: 0, handover: 0, handoverCount: 0 },
  );
  const tolerance = data.policy.autoAcceptVariance;

  const openCountsOf = (branch: ChainBranchDrawers) => {
    setBranchFilter(branch.id);
    setFilter("open");
    setTab("counts");
  };

  const startResolve = (count: ChainDrawerCount) => {
    setResolving(count);
    setResolution("ACCEPT_LOSS");
    setResolveNote("");
  };

  const submitResolve = async () => {
    if (!resolving) return;
    if (resolveNote.trim().length < 3) return void message.error("Nhập ghi chú xử lý (ít nhất 3 ký tự)");
    const ok = await run(() => cashDrawerApi.resolveChainCount(chainId, resolving.id, resolution, resolveNote.trim()), `Đã xử lý: ${RESOLUTION_LABEL[resolution].label}`);
    if (ok) setResolving(null);
  };

  const savePolicy = async () => {
    if (!draft) return;
    if (draft.recountThreshold < draft.autoAcceptVariance) return void message.error("Mức bắt đếm lại không được nhỏ hơn mức tự chấp nhận");
    await run(() => cashDrawerApi.updateChainPolicy(chainId, draft), "Đã lưu chính sách két cho cả chuỗi");
  };

  const branchColumns: ColumnsType<ChainBranchDrawers> = [
    { title: "Chi nhánh", dataIndex: "name", render: (v: string) => <b>{v}</b> },
    { title: "Két", key: "drawers", width: 120, render: (_, b) => `${b.drawerCount}/${b.stationCount} quầy` },
    { title: "Tiền trong két", dataIndex: "cashInDrawers", align: "right", width: 150, render: (v: number) => <b>{formatVnd(v)}</b> },
    { title: "Chờ nộp về", key: "handover", align: "right", width: 150, render: (_, b) => (b.handoverPendingCount ? formatVnd(b.handoverPendingAmount) : "—") },
    {
      title: "Cần chú ý",
      key: "attention",
      render: (_, b) => (
        <Space size={6} wrap>
          {b.escalated > 0 && <Chip tone="error">{b.escalated} chờ bạn xử lý</Chip>}
          {b.openVariances - b.escalated > 0 && <Chip tone="warning">{b.openVariances - b.escalated} chênh lệch quản lý cửa hàng xử lý</Chip>}
          {b.overdueCount > 0 && <Chip tone="warning">{b.overdueCount} két quên chốt</Chip>}
          {b.lowFloatCount > 0 && <Chip tone="warning">{b.lowFloatCount} két sắp hết tiền lẻ</Chip>}
          {b.drawerCount < b.stationCount && <Chip tone="neutral">{b.stationCount - b.drawerCount} quầy chưa có két</Chip>}
          {/* chi nhánh chưa có quầy thì không có két để đánh giá */}
          {b.stationCount === 0 && <Chip tone="neutral">Chưa có quầy</Chip>}
          {b.stationCount > 0 && b.escalated + b.openVariances + b.overdueCount + b.lowFloatCount === 0 && b.drawerCount === b.stationCount && <Chip tone="success">Hoạt động bình thường</Chip>}
        </Space>
      ),
    },
    {
      title: "",
      key: "actions",
      width: 130,
      render: (_, b) => (
        <Button size="small" onClick={() => openCountsOf(b)}>
          Xem lần chốt
        </Button>
      ),
    },
  ];

  const countColumns: ColumnsType<ChainDrawerCount> = [
    { title: "Chốt lúc", dataIndex: "countedAt", width: 140, render: (v: string) => formatDateTime(v) },
    { title: "Chi nhánh · quầy", key: "where", render: (_, c) => `${c.branchName} · ${c.stationName}` },
    {
      title: "Người chốt",
      key: "by",
      width: 200,
      render: (_, c) => (
        <Space direction="vertical" size={2}>
          <span>{c.countedBy ?? "—"}</span>
          {c.escalated && <Chip tone="info">Quản lý cửa hàng tự chốt</Chip>}
        </Space>
      ),
    },
    { title: "Dự kiến", dataIndex: "expected", align: "right", width: 120, render: (v: number) => formatVnd(v) },
    { title: "Đếm được", dataIndex: "counted", align: "right", width: 120, render: (v: number) => formatVnd(v) },
    { title: "Chênh lệch", key: "variance", align: "right", width: 120, render: (_, c) => <VarianceText count={c} tolerance={tolerance} /> },
    { title: "Trạng thái", key: "status", width: 200, render: (_, c) => <StatusChip count={c} /> },
    // Không có cột thao tác: bấm dòng mở chi tiết, nút Xử lý chênh lệch nằm ở chân chi tiết.
  ];

  const branchesTab = (
    <TableCard paging={branchesPaging.paging} unit="chi nhánh" testId="chain-drawer-branches">
      <Table<ChainBranchDrawers>
        rowKey="id"
        size="middle"
        columns={branchColumns}
        dataSource={branchesPaging.pageItems}
        pagination={false}
        sticky={{ offsetHeader: stickyHeight }}
        locale={{ emptyText: <span style={{ color: palette.textMuted }}>Chuỗi chưa có chi nhánh</span> }}
      />
    </TableCard>
  );

  // bộ lọc lần chốt nằm cùng hàng với thanh tab (bên phải)
  const countsBar = (
    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
      <Segmented<ChainCountFilter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: "Tất cả" },
          { value: "escalated", label: `Chờ bạn xử lý (${totals.escalated})` },
          { value: "open", label: `Còn chênh lệch (${totals.open})` },
        ]}
      />
      <Select
        aria-label="Lọc theo chi nhánh"
        value={branchFilter}
        onChange={setBranchFilter}
        style={{ minWidth: 220 }}
        options={[{ value: ALL, label: "Tất cả chi nhánh" }, ...data.branches.map((b) => ({ value: b.id, label: b.name }))]}
      />
    </div>
  );

  const countsTab = (
    <TableCard
      paging={countsPaging.paging}
      unit="lần chốt"
      testId="chain-drawer-counts"
      loading={loading}
      hint={{
        id: "chain-drawer-escalated",
        content: <>Lần chốt <b>Chờ bạn xử lý</b> là lần do chính quản lý cửa hàng đứng quầy: quản lý cửa hàng không tự duyệt chênh lệch của mình, nên chỉ bạn xử lý được.</>,
      }}
    >
      <Table<ChainDrawerCount>
        rowKey="id"
        size="middle"
        loading={loading}
        columns={countColumns}
        dataSource={countsPaging.pageItems}
        pagination={false}
        sticky={{ offsetHeader: stickyHeight }}
        scroll={{ x: 1100 }}
        onRow={(c) => ({ onClick: () => setDetail(c), style: { cursor: "pointer" } })}
        locale={{ emptyText: <span style={{ color: palette.textMuted }}>{filter === "escalated" ? "Không có lần chốt nào chờ bạn xử lý" : "Không có lần chốt nào"}</span> }}
      />
    </TableCard>
  );

  const policyTab = draft && (
    <Card style={{ borderRadius: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", marginBottom: 8 }}>
        <div style={{ fontSize: 13, color: palette.textMuted }}>Áp dụng cho mọi chi nhánh trong chuỗi, từ lần đếm và khoản chi tiếp theo.</div>
        {data.policyIsDefault ? <Chip tone="neutral">Đang dùng mặc định</Chip> : data.policyUpdatedAt && <Chip tone="neutral">Cập nhật {formatDateTime(data.policyUpdatedAt)}</Chip>}
      </div>
      {/* lưới 2 cột (1 cột khi màn hẹp) để 6 mục vừa một màn hình */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(440px, 1fr))", columnGap: 40 }}>
        <PolicyField label="Ẩn số tiền trong két khi thu ngân đếm" hint="Thu ngân không thấy két phải có bao nhiêu tiền cho tới khi nhập xong số đếm, để số đếm là số thật.">
          <Switch aria-label="Ẩn số tiền trong két khi thu ngân đếm" checked={draft.blindCount} onChange={(v) => setDraft({ ...draft, blindCount: v })} />
        </PolicyField>
        <PolicyField label="Mức để lại gợi ý" hint="Gợi ý khi quản lý cửa hàng khởi tạo két; mỗi quầy vẫn chỉnh riêng được.">
          <InputNumber<number> aria-label="Mức để lại gợi ý" min={0} step={50_000} value={draft.defaultKeep} formatter={vndFormatter} parser={vndParser} addonAfter="₫" onChange={(v) => setDraft({ ...draft, defaultKeep: v ?? 0 })} style={{ width: 220 }} />
        </PolicyField>
        <PolicyField label="Hạn mức chi của thu ngân" hint="Khoản chi lớn hơn mức này phải chờ quản lý cửa hàng duyệt.">
          <InputNumber<number> aria-label="Hạn mức chi của thu ngân" min={0} step={10_000} value={draft.cashierSpendLimit} formatter={vndFormatter} parser={vndParser} addonAfter="₫" onChange={(v) => setDraft({ ...draft, cashierSpendLimit: v ?? 0 })} style={{ width: 220 }} />
        </PolicyField>
        <PolicyField label="Tiền lẻ tối thiểu trong két" hint="Két còn ít hơn mức này thì thu ngân và quản lý cửa hàng được báo sắp hết tiền thối.">
          <InputNumber<number> aria-label="Tiền lẻ tối thiểu trong két" min={0} step={50_000} value={draft.minChangeFloat} formatter={vndFormatter} parser={vndParser} addonAfter="₫" onChange={(v) => setDraft({ ...draft, minChangeFloat: v ?? 0 })} style={{ width: 220 }} />
        </PolicyField>
        <PolicyField label="Lệch bao nhiêu thì tự chấp nhận" hint="Lệch trong khoảng ± này thì không cần giải trình.">
          <InputNumber<number> aria-label="Lệch bao nhiêu thì tự chấp nhận" min={0} step={1_000} value={draft.autoAcceptVariance} formatter={vndFormatter} parser={vndParser} addonBefore="±" addonAfter="₫" onChange={(v) => setDraft({ ...draft, autoAcceptVariance: v ?? 0 })} style={{ width: 220 }} />
        </PolicyField>
        <PolicyField label="Lệch bao nhiêu thì bắt đếm lại" hint="Lần đếm đầu lệch quá mức này, thu ngân phải đếm lại một lần. Không nhỏ hơn mức tự chấp nhận.">
          <InputNumber<number> aria-label="Lệch bao nhiêu thì bắt đếm lại" min={0} step={1_000} value={draft.recountThreshold} formatter={vndFormatter} parser={vndParser} addonBefore="±" addonAfter="₫" onChange={(v) => setDraft({ ...draft, recountThreshold: v ?? 0 })} style={{ width: 220 }} />
        </PolicyField>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 16, borderTop: `1px solid ${palette.lineSubtle}` }}>
        <Button disabled={busy || samePolicy(draft, data.defaultPolicy)} onClick={() => setDraft(data.defaultPolicy)}>
          Dùng mức mặc định
        </Button>
        <Button
          type="primary"
          loading={busy}
          disabled={writeGuard.disabled || samePolicy(draft, data.policy)}
          title={writeGuard.reason ?? undefined}
          onClick={() => void savePolicy()}
        >
          Lưu chính sách
        </Button>
      </div>
    </Card>
  );

  return (
    <FillHeight testId="chain-cash-drawers">
      <SectionTitle
        large
        title="Két tiền mặt"
        sub="Tiền mặt trong két của các chi nhánh, chênh lệch cần xử lý và chính sách két của chuỗi."
        extra={
          <Button icon={<RefreshCw size={15} />} loading={loading} onClick={() => void refresh()} data-testid="chain-cash-drawers-refresh">
            Làm mới
          </Button>
        }
      />
      {modeOf("cash_drawer") === "mock" && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Dữ liệu mẫu" description="Đang chạy với VITE_API_CASH_DRAWER=mock: thao tác chỉ thay đổi dữ liệu mẫu trong trình duyệt." />
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, marginBottom: 24 }}>
        <StatCard label="Tiền mặt trong các két" value={formatVnd(totals.cash)} hint={`${data.branches.length} chi nhánh`} icon={<Wallet size={18} />} emphasis />
        <StatCard label="Chờ bạn xử lý" value={totals.escalated} hint="lần quản lý cửa hàng tự chốt" icon={<ShieldAlert size={18} />} />
        <StatCard label="Chênh lệch chưa xử lý" value={totals.open} hint="lần chốt két" icon={<TriangleAlert size={18} />} />
        <StatCard label="Tiền nộp về chờ nhận" value={formatVnd(totals.handover)} hint={`${totals.handoverCount} lần chốt`} icon={<HandCoins size={18} />} />
      </div>
      <StickyTop onHeight={setStickyHeight}>
        <Tabs
          activeKey={tab}
          onChange={(key) => setTab(key as Tab)}
          tabBarStyle={{ marginBottom: 0 }}
          tabBarExtraContent={tab === "counts" ? countsBar : undefined}
          items={[
            { key: "counts", label: "Lần chốt két" },
            { key: "branches", label: "Chi nhánh" },
            { key: "policy", label: "Chính sách" },
          ]}
        />
      </StickyTop>
      {tab === "counts" && countsTab}
      {tab === "branches" && branchesTab}
      {tab === "policy" && policyTab}

      <FormModal
        open={!!resolving}
        onClose={() => setResolving(null)}
        title="Xử lý chênh lệch"
        footer={
          <Button type="primary" danger={resolution === "REJECT"} loading={busy} onClick={() => void submitResolve()}>
            Xác nhận
          </Button>
        }
      >
        {resolving && (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <Descriptions column={2} size="small" bordered styles={COUNT_DESC_STYLES}>
              <Descriptions.Item label="Chi nhánh" span={2}>
                {resolving.branchName} · {resolving.stationName}
              </Descriptions.Item>
              <Descriptions.Item label="Người chốt">{resolving.countedBy ?? "—"}</Descriptions.Item>
              <Descriptions.Item label="Chênh lệch">
                <VarianceText count={resolving} tolerance={tolerance} />
              </Descriptions.Item>
              <Descriptions.Item label="Giải trình" span={2}>
                {resolving.explanation ?? <span style={{ color: palette.textMuted }}>Chưa có giải trình</span>}
              </Descriptions.Item>
            </Descriptions>
            <Radio.Group value={resolution} onChange={(e) => setResolution(e.target.value as Resolution)} style={{ width: "100%" }}>
              <Space direction="vertical" size={8} style={{ width: "100%" }}>
                {(Object.keys(RESOLUTION_LABEL) as Resolution[]).map((key) => (
                  <Radio key={key} value={key}>
                    <b>{RESOLUTION_LABEL[key].label}</b>
                    <div style={{ fontSize: 12.5, color: palette.textMuted }}>{RESOLUTION_LABEL[key].hint}</div>
                  </Radio>
                ))}
              </Space>
            </Radio.Group>
            <Input.TextArea aria-label="Ghi chú xử lý" rows={2} maxLength={500} showCount value={resolveNote} onChange={(e) => setResolveNote(e.target.value)} placeholder="Bắt buộc: vd. đã trừ lương tháng này" />
          </Space>
        )}
      </FormModal>

      <FormModal
        open={!!detail}
        onClose={() => setDetail(null)}
        title="Chi tiết lần chốt két"
        width={620}
        cancelText="Đóng"
        footer={
          detail && isOpen(detail) ? (
            <Button
              type="primary"
              disabled={busy || writeGuard.disabled}
              title={writeGuard.reason ?? undefined}
              onClick={() => {
                const count = detail;
                setDetail(null);
                startResolve(count);
              }}
            >
              Xử lý chênh lệch
            </Button>
          ) : undefined
        }
      >
        {detail && (
          <Descriptions column={2} size="small" bordered styles={COUNT_DESC_STYLES}>
            <Descriptions.Item label="Chi nhánh" span={2}>
              {detail.branchName} · {detail.stationName}
            </Descriptions.Item>
            <Descriptions.Item label="Chốt lúc">{formatDateTime(detail.countedAt)}</Descriptions.Item>
            <Descriptions.Item label="Người chốt">{detail.countedBy ?? "—"}</Descriptions.Item>
            <Descriptions.Item label="Dự kiến">{formatVnd(detail.expected)}</Descriptions.Item>
            <Descriptions.Item label="Đếm được">{formatVnd(detail.counted)}</Descriptions.Item>
            <Descriptions.Item label="Các lần đếm" span={2}>
              <span style={{ whiteSpace: "pre-line" }}>{attemptLines(detail.attempts)}</span>
            </Descriptions.Item>
            <Descriptions.Item label="Để lại">{detail.kept === null ? "—" : formatVnd(detail.kept)}</Descriptions.Item>
            <Descriptions.Item label="Nộp về">{detail.handover === null ? "—" : formatVnd(detail.handover)}</Descriptions.Item>
            <Descriptions.Item label="Người nhận tiền" span={2}>
              {detail.handoverReceivedBy ? `${detail.handoverReceivedBy} · ${formatVnd(detail.handoverReceived ?? 0)}` : detail.closed ? "Chưa nhận" : "Người chốt chưa hoàn tất"}
            </Descriptions.Item>
            <Descriptions.Item label="Giải trình" span={2}>
              {detail.explanation ?? "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Xử lý" span={2}>
              {detail.resolution
                ? `${RESOLUTION_LABEL[detail.resolution].label}: ${detail.resolutionNote ?? ""}${detail.resolvedBy ? ` (${detail.resolvedBy}${detail.resolvedByBrandManager ? ", quản lý toàn chuỗi" : ""})` : ""}`
                : "—"}
            </Descriptions.Item>
          </Descriptions>
        )}
      </FormModal>
    </FillHeight>
  );
}
