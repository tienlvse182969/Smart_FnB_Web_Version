import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { App, Card, Input, Switch, Table, Tabs, Tag, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { Layers, ListChecks, Plus, UtensilsCrossed } from "lucide-react";
import { formatVnd } from "../../lib/reportFormat";
import type { BranchMenuItem, BranchOptionRow } from "../../types";
import { EmptyState, SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import ProductThumb from "../../components/ProductThumb";
import StickyTop from "../../components/StickyTop";
import TableCard, { useListPaging } from "../../components/ListPaging";
import { branchOptionsApi, groupBranchOptions, showApiError } from "../../api";
import { useAppStore } from "../../store";
import { ActionSwitch } from "../../plan/ActionButton";
import { palette } from "../../theme";
import {
  listBranchCombos, listBranchExtras,
  setBranchComboAvailability, setBranchExtraAvailability,
  type BranchCombo, type BranchExtra,
} from "../../api/modules/branchMenuAvailability";

/** Gộp hoa/thường và dấu để tìm theo tên. */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

const OWNER_OFF_HINT = "Quản lý toàn chuỗi đã tắt, chi nhánh không bật lại được";
/** Dòng bị Brand Manager tắt: nền xám, mờ (giữ như trước). */
const ownerRowStyle = { background: palette.paperSubtle, opacity: 0.7 };

/** Công tắc của dòng bị Owner tắt: luôn khoá, tooltip nêu lý do, không gọi API. */
function OwnerLockedSwitch({ testId }: { testId: string }) {
  return (
    <Tooltip title={OWNER_OFF_HINT}>
      <span style={{ display: "inline-block" }}>
        <Switch size="small" data-testid={testId} checked={false} disabled />
      </span>
    </Tooltip>
  );
}

/**
 * Ô công tắc kinh doanh: chữ đổi theo trạng thái công tắc (`on`). Khối bám mép phải ô (thẳng với tiêu đề cột);
 * chữ nằm trong khung rộng cố định, căn trái, không xuống dòng để chữ và công tắc của mọi dòng thẳng hàng.
 */
function SwitchCell({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, verticalAlign: "middle" }}>
      <span style={{ width: 120, textAlign: "left", whiteSpace: "nowrap" }}>{on ? "Đang kinh doanh" : "Ngừng kinh doanh"}</span>
      <span style={{ display: "inline-flex", width: 28, justifyContent: "flex-end" }}>{children}</span>
    </span>
  );
}

/**
 * Món và tuỳ chọn tại chi nhánh (BM-02, BR-12) — tên/giá/ảnh thuộc Owner, chi nhánh chỉ bật/tắt "còn bán hôm nay".
 * Hai tab dùng state cục bộ (không đổi URL: không có lý do liên kết thẳng vào một tab) và dùng chung ô tìm kiếm.
 * Món — real: BE chỉ trả món Owner đang bật nên dòng "Owner đã tắt" chỉ có ở mock (api-contract-plan #19); web chỉ gửi `isAvailable`.
 * Tuỳ chọn — `branchOptionsApi` (real `/manager/menu-options`): Owner tắt = tuỳ chọn hoặc nhóm bị tắt; BE vẫn lưu cờ nếu gửi, nên web khoá công tắc.
 */
export default function BranchMenu() {
  const { message, modal } = App.useApp();
  const branchMenu = useAppStore((s) => s.branchMenu);
  const toggleMenuItemAvailability = useAppStore((s) => s.toggleMenuItemAvailability);
  const currentBranchId = useAppStore((s) => s.currentBranchId);
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<BranchOptionRow[]>([]);
  const [extras, setExtras] = useState<BranchExtra[]>([]);
  const [combos, setCombos] = useState<BranchCombo[]>([]);

  const loadExtraCombos = useCallback(async () => {
    if (!currentBranchId) { setExtras([]); setCombos([]); return; }
    const [extraResult, comboResult] = await Promise.allSettled([listBranchExtras(), listBranchCombos()]);
    if (extraResult.status === "fulfilled") setExtras(extraResult.value);
    else showApiError(message.error, extraResult.reason, "Không tải được topping tại chi nhánh");
    if (comboResult.status === "fulfilled") setCombos(comboResult.value);
    else showApiError(message.error, comboResult.reason, "Không tải được combo tại chi nhánh");
  }, [currentBranchId, message]);

  const loadOptions = useCallback(async () => {
    if (!currentBranchId) {
      setOptions([]);
      return;
    }
    try {
      setOptions(await branchOptionsApi.listBranchStates(currentBranchId));
    } catch (err) {
      showApiError(message.error, err, "Không tải được tuỳ chọn");
    }
  }, [currentBranchId, message]);

  useEffect(() => {
    void loadOptions();
    void loadExtraCombos();
  }, [loadOptions, loadExtraCombos]);

  const needle = fold(search.trim());

  const itemGroups = useMemo(() => {
    const byCategory = new Map<string, BranchMenuItem[]>();
    for (const item of branchMenu) {
      if (needle && !fold(item.name).includes(needle)) continue;
      byCategory.set(item.categoryName, [...(byCategory.get(item.categoryName) ?? []), item]);
    }
    return [...byCategory.entries()];
  }, [branchMenu, needle]);

  const optionGroups = useMemo(
    () => groupBranchOptions(options).map((g) => ({ ...g, options: g.options.filter((o) => !needle || fold(o.name).includes(needle) || fold(g.groupName).includes(needle)) })).filter((g) => g.options.length > 0),
    [options, needle],
  );

  const writeItem = async (item: BranchMenuItem, on: boolean) => {
    try {
      await toggleMenuItemAvailability(item.menuItemId, on);
      message.success(on ? "Đã bật bán món hôm nay" : "Đã tạm ngừng bán món hôm nay");
    } catch (err) {
      showApiError(message.error, err, "Không cập nhật được");
    }
  };

  const toggleItem = (item: BranchMenuItem, on: boolean) => {
    if (on) {
      void writeItem(item, true);
      return;
    }
    modal.confirm({
      title: `Tắt bán "${item.name}"?`,
      content: <span data-testid="confirm-menu-off">Món sẽ ẩn khỏi POS của chi nhánh ngay.</span>,
      okText: "Tắt bán",
      okButtonProps: { danger: true },
      cancelText: "Huỷ",
      onOk: () => writeItem(item, false),
    });
  };

  const writeOption = async (row: BranchOptionRow, on: boolean) => {
    if (!currentBranchId || row.ownerDisabled) return; // dòng Owner tắt không bao giờ gọi API
    try {
      const result = await branchOptionsApi.setBranchOptionAvailable(currentBranchId, row.optionId, on);
      if (on) message.success("Đã bật bán tuỳ chọn hôm nay");
      else message.success(result.affectedOrderCount > 0 ? `Đã tắt. ${result.affectedOrderCount} đơn đã thanh toán chuyển Hết món.` : "Đã tắt.");
    } catch (err) {
      showApiError(message.error, err, "Không cập nhật được");
    }
    await loadOptions();
  };

  const toggleOption = (row: BranchOptionRow, on: boolean) => {
    if (on) {
      void writeOption(row, true);
      return;
    }
    modal.confirm({
      title: `Tắt bán "${row.name}"?`,
      content: (
        <span data-testid="confirm-option-off">
          Tuỳ chọn sẽ ẩn khỏi POS của chi nhánh ngay. Đơn đã thanh toán có tuỳ chọn này sẽ chuyển Hết món.
        </span>
      ),
      okText: "Tắt bán",
      okButtonProps: { danger: true },
      cancelText: "Huỷ",
      onOk: () => writeOption(row, false),
    });
  };

  const ownerTag = (
    <Tag style={{ marginLeft: 8 }} data-testid="owner-disabled-tag">
      Quản lý toàn chuỗi đã tắt
    </Tag>
  );

  const toggleExtra = (extra: BranchExtra, on: boolean) => {
    const save = async () => {
      try {
        await setBranchExtraAvailability(extra.id, on);
        message.success(on ? "Đã bật bán topping" : "Đã tắt bán topping tại chi nhánh");
        await loadExtraCombos();
      } catch (failure) { showApiError(message.error, failure, "Không cập nhật được topping"); }
    };
    if (on) void save();
    else modal.confirm({ title: `Tắt bán topping "${extra.name}"?`, content: "Topping sẽ ẩn khỏi POS của chi nhánh.", okText: "Tắt bán", okButtonProps: { danger: true }, onOk: save });
  };

  const toggleCombo = (row: BranchCombo, on: boolean) => {
    const save = async () => {
      try {
        await setBranchComboAvailability(row.comboId, on);
        message.success(on ? "Đã bật bán combo" : "Đã tắt bán combo tại chi nhánh");
        await loadExtraCombos();
      } catch (failure) { showApiError(message.error, failure, "Không cập nhật được combo"); }
    };
    if (on) void save();
    else modal.confirm({ title: `Tắt bán combo "${row.combo.name}"?`, content: "Combo sẽ ẩn khỏi POS của chi nhánh.", okText: "Tắt bán", okButtonProps: { danger: true }, onOk: save });
  };

  type MenuTab = "items" | "options" | "extras" | "combos";
  interface Row {
    key: string;
    testId: string;
    ownerDisabled: boolean;
    name: ReactNode;
    group?: string;
    price: ReactNode;
    sw: ReactNode;
  }
  const [tab, setTab] = useState<MenuTab>("items");

  const nameCell = (text: string, ownerDisabled: boolean, imageUrl?: string | null) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
      {imageUrl !== undefined && <ProductThumb url={imageUrl} size={40} />}
      <span>
        <span style={{ fontWeight: 600 }}>{text}</span>
        {ownerDisabled && ownerTag}
      </span>
    </div>
  );
  const priceCell = (text: string) => <span style={{ color: palette.textSubtle }}>{text}</span>;

  const itemRows: Row[] = itemGroups.flatMap(([category, items]) =>
    items.map((item) => ({
      key: item.menuItemId,
      testId: "branch-menu-row",
      ownerDisabled: item.ownerDisabled,
      name: nameCell(item.name, item.ownerDisabled, item.imageUrl ?? null),
      group: category,
      price: priceCell(formatVnd(item.price)),
      sw: (
        <SwitchCell on={!item.ownerDisabled && item.isAvailable}>
          {item.ownerDisabled ? (
            <OwnerLockedSwitch testId="branch-menu-switch" />
          ) : (
            <ActionSwitch size="small" data-testid="branch-menu-switch" checked={item.isAvailable} onChange={(on) => toggleItem(item, on)} />
          )}
        </SwitchCell>
      ),
    })),
  );

  const optionRows: Row[] = optionGroups.flatMap((g) =>
    g.options.map((o) => ({
      key: o.optionId,
      testId: "branch-option-row",
      ownerDisabled: o.ownerDisabled,
      name: nameCell(o.name, o.ownerDisabled),
      group: g.groupName,
      price: priceCell(o.priceDelta === 0 ? "Không cộng thêm" : `+${formatVnd(o.priceDelta)}`),
      sw: (
        <SwitchCell on={!o.ownerDisabled && o.isAvailable}>
          {o.ownerDisabled ? (
            <OwnerLockedSwitch testId="branch-option-switch" />
          ) : (
            <ActionSwitch size="small" data-testid="branch-option-switch" checked={o.isAvailable} onChange={(on) => toggleOption(o, on)} />
          )}
        </SwitchCell>
      ),
    })),
  );

  const extraRows: Row[] = extras
    .filter((extra) => !needle || fold(extra.name).includes(needle))
    .map((extra) => ({
      key: extra.id,
      testId: "branch-extra-row",
      ownerDisabled: !extra.chainAvailable,
      name: nameCell(extra.name, !extra.chainAvailable, extra.imageUrl ?? null),
      price: priceCell(formatVnd(Number(extra.price))),
      sw: (
        <SwitchCell on={extra.chainAvailable && extra.branchAvailable}>
          {extra.chainAvailable ? (
            <ActionSwitch size="small" checked={extra.branchAvailable} onChange={(on) => toggleExtra(extra, on)} />
          ) : (
            <OwnerLockedSwitch testId="branch-extra-locked" />
          )}
        </SwitchCell>
      ),
    }));

  const comboRows: Row[] = combos
    .filter((row) => !needle || fold(row.combo.name).includes(needle))
    .map((row) => ({
      key: row.comboId,
      testId: "branch-combo-row",
      ownerDisabled: !row.combo.isActive,
      name: nameCell(row.combo.name, !row.combo.isActive, row.combo.imageUrl ?? null),
      price: priceCell(formatVnd(Number(row.combo.price))),
      sw: (
        <SwitchCell on={row.combo.isActive && row.isAvailable}>
          {row.combo.isActive ? (
            <ActionSwitch size="small" checked={row.isAvailable} onChange={(on) => toggleCombo(row, on)} />
          ) : (
            <OwnerLockedSwitch testId="branch-combo-locked" />
          )}
        </SwitchCell>
      ),
    }));

  const TAB_INFO: Record<MenuTab, { rows: Row[]; unit: string; nameTitle: string; groupTitle?: string; emptyTitle: string; noMatch: string; icon: ReactNode }> = {
    items: { rows: itemRows, unit: "món", nameTitle: "Món", groupTitle: "Danh mục", emptyTitle: "Chi nhánh chưa có món", noMatch: "Chưa có món nào khớp", icon: <UtensilsCrossed size={24} /> },
    options: { rows: optionRows, unit: "tuỳ chọn", nameTitle: "Tuỳ chọn", groupTitle: "Nhóm", emptyTitle: "Chuỗi chưa có tuỳ chọn", noMatch: "Chưa có tuỳ chọn nào khớp", icon: <ListChecks size={24} /> },
    extras: { rows: extraRows, unit: "topping", nameTitle: "Topping", emptyTitle: "Chưa có topping", noMatch: "Chưa có topping nào khớp", icon: <Plus size={24} /> },
    combos: { rows: comboRows, unit: "combo", nameTitle: "Combo", emptyTitle: "Chưa có combo", noMatch: "Chưa có combo nào khớp", icon: <Layers size={24} /> },
  };
  const info = TAB_INFO[tab];
  // Về trang 1 chỉ khi đổi tab hoặc từ khoá; bật/tắt công tắc làm đổi dữ liệu nhưng không đổi khoá nên giữ nguyên trang.
  const { pageItems, paging } = useListPaging(info.rows, `${tab}|${needle}`);
  const [stickyHeight, setStickyHeight] = useState(0);

  const columns: ColumnsType<Row> = [
    { title: info.nameTitle, key: "name", render: (_, r) => r.name },
    ...(info.groupTitle ? [{ title: info.groupTitle, key: "group", width: 200, render: (_: unknown, r: Row) => r.group }] : []),
    { title: tab === "options" ? "Giá cộng thêm" : "Giá", key: "price", align: "right" as const, width: 160, render: (_, r) => r.price },
    { title: "Kinh doanh", key: "sw", align: "right" as const, width: 220, render: (_, r) => r.sw },
  ];

  return (
    <FillHeight>
      <StickyTop onHeight={setStickyHeight}>
        <SectionTitle large title="Món tại chi nhánh" />
        <Card style={{ borderRadius: 14 }} styles={{ body: { padding: "8px 20px 16px" } }}>
          <Tabs
            activeKey={tab}
            onChange={(key) => setTab(key as MenuTab)}
            tabBarStyle={{ marginBottom: 12 }}
            items={[
              { key: "items", label: "Món" },
              { key: "options", label: "Tuỳ chọn" },
              { key: "extras", label: "Topping" },
              { key: "combos", label: "Combo" },
            ]}
          />
          <Input.Search
            allowClear
            data-testid="branch-menu-search"
            placeholder="Tìm theo tên"
            style={{ maxWidth: 300 }}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Card>
      </StickyTop>
      <TableCard
        paging={paging}
        unit={info.unit}
        testId="branch-menu"
        hint={{ id: "branch-menu", content: "Bật/tắt chỉ áp dụng cho chi nhánh này trong ngày. Tên, giá, ảnh do quản lý toàn chuỗi đặt." }}
      >
        <Table<Row>
          rowKey="key"
          size="middle"
          columns={columns}
          dataSource={pageItems}
          pagination={false}
          sticky={{ offsetHeader: stickyHeight }}
          scroll={{ x: 760 }}
          onRow={(r) => ({ "data-testid": r.testId, "data-owner-disabled": r.ownerDisabled, style: r.ownerDisabled ? ownerRowStyle : undefined }) as React.HTMLAttributes<HTMLElement>}
          locale={{ emptyText: search.trim() ? info.noMatch : <EmptyState icon={info.icon} title={info.emptyTitle} /> }}
        />
      </TableCard>
    </FillHeight>
  );
}
