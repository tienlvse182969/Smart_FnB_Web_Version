import { App, Card, Checkbox, Grid, Modal, Input, InputNumber, Pagination, Select, Steps, Switch, Table, Tag } from "antd";
import FormModal from "../../components/FormModal";
import StickyTop from "../../components/StickyTop";
import FillHeight from "../../components/FillHeight";
import BusinessSwitchLabel from "../../components/BusinessSwitchLabel";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ImageOff, Pencil, Plus, Store, Trash2, Upload, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { money } from "../../data";
import { branchTitle } from "../../lib/branchTitle";
import type { MenuCategory, MenuExtra, MenuItem, MenuItemInput, MenuItemPatch, OptionGroup } from "../../types";
import { describeApiError, extrasApi, menuApi, optionsApi, showApiError } from "../../api";
import { ApiError } from "../../api/http/errors";
import { MenuImportForm } from "./MenuImport";
import MoneyInput from "../../components/MoneyInput";
import { UNSAVED_PROMPT, useUnsavedGuard } from "../../lib/useUnsavedGuard";
import { modeOf } from "../../api/flags";
import BranchPriceNote from "./BranchPriceNote";
import ItemExtrasEditor, { itemExtrasKey, itemExtrasProblem, type ItemExtrasValue } from "./ItemExtrasEditor";
import PosItemPreview from "./PosItemPreview";
import ItemReview from "./ItemReview";
import ActionButton from "../../plan/ActionButton";
import BranchChecklist from "../../components/BranchChecklist";
import { useWriteGuard } from "../../plan/useReadOnly";
import { SectionTitle } from "../../components/bits";
import { useAppStore } from "../../store";
import { palette } from "../../theme";

type StatusFilter = "all" | "active" | "off";
const MENU_PAGE_SIZES = [20, 50, 100] as const;

/**
 * OW-02, OW-04: Owner quản menu toàn chuỗi qua `menuApi` (real). Một giá toàn chuỗi (BR-13); tắt cấp chuỗi thì mọi chi nhánh
 * không bán được (BR-12). Danh mục quản ở màn "Danh mục món".
 */
/** `embedded`: nằm trong tab của trang "Món & danh mục" (header thuộc trang), chỉ giữ thanh công cụ. */
export default function MenuTable({ embedded = false, header, tabs, leadingActions }: { embedded?: boolean; header?: ReactNode; tabs?: ReactNode; leadingActions?: ReactNode } = {}) {
  const { message, modal } = App.useApp();
  const chainId = useAppStore((s) => s.chainId);
  const branches = useAppStore((s) => s.branches);
  const writeGuard = useWriteGuard();

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [editing, setEditing] = useState<MenuItem | "new" | null>(null);
  const [excelOpen, setExcelOpen] = useState(false);
  const [assigning, setAssigning] = useState<MenuItem | null>(null);
  const [stickyHeight, setStickyHeight] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(MENU_PAGE_SIZES[0]);
  // Phân trang phía client (BE trả cả danh sách): đổi bộ lọc thì về trang 1; xoá bớt món thì kẹp lại trang cuối.
  const currentPage = Math.min(page, Math.max(1, Math.ceil(items.length / pageSize)));
  const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  useEffect(() => setPage(1), [categoryId, search, status]);

  const loadCategories = useCallback(async () => {
    if (!chainId) return;
    try {
      setCategories(await menuApi.listCategories(chainId));
    } catch (err) {
      showApiError(message.error, err, "Không tải được danh mục");
    }
  }, [chainId, message]);

  const loadItems = useCallback(async () => {
    if (!chainId) return;
    setLoading(true);
    try {
      setItems(await menuApi.listItems(chainId, { categoryId, search, isActive: status === "all" ? undefined : status === "active" }));
    } catch (err) {
      showApiError(message.error, err, "Không tải được danh sách món");
    } finally {
      setLoading(false);
    }
  }, [chainId, categoryId, search, status, message]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const toggleChain = async (item: MenuItem, isActive: boolean) => {
    if (!chainId) return;
    try {
      await menuApi.setItemActive(chainId, item.id, isActive);
      // Đang lọc theo trạng thái: giữ món vừa bật/tắt trong danh sách (không nạp lại) để còn bật lại được; đổi bộ lọc/tìm kiếm thì nạp theo bộ lọc như thường.
      if (status === "all") await loadItems();
      else setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, isActive } : i)));
      message.success(isActive ? "Đã bật món trên toàn chuỗi" : "Đã tắt món — mọi chi nhánh ngừng bán");
    } catch (err) {
      showApiError(message.error, err, "Không cập nhật được");
    }
  };

  const confirmDelete = (item: MenuItem) => {
    modal.confirm({
      title: `Xoá món "${item.name}"?`,
      content: "Món bị xoá khỏi menu và mọi chi nhánh ngừng bán. Đơn cũ vẫn giữ giá lúc bán.",
      okText: "Xoá món",
      okButtonProps: { danger: true },
      cancelText: "Huỷ",
      onOk: async () => {
        if (!chainId) return;
        try {
          await menuApi.deleteItem(chainId, item.id);
          message.success("Đã xoá món");
          await Promise.all([loadItems(), loadCategories()]);
        } catch (err) {
          showApiError(message.error, err, "Không xoá được món");
        }
      },
    });
  };

  const actions = (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, ...(embedded ? { marginLeft: "auto" } : {}) }} data-testid="menu-actions">
      {leadingActions}
      <ActionButton onClick={() => setExcelOpen(true)} icon={<Upload size={15} />}>Nhập Excel</ActionButton>
      <ActionButton type="primary" icon={<Plus size={15} />} onClick={() => setEditing("new")}>
        Thêm món
      </ActionButton>
    </div>
  );

  return (
    <FillHeight>
      {/* Tiêu đề trang + tab + bộ lọc cố định ở đầu vùng cuộn; chỉ danh sách món bên dưới cuộn (như màn Đơn hàng). */}
      <StickyTop testId="menu-sticky-header" onHeight={setStickyHeight}>
      {header}
      <Card style={{ borderRadius: 14 }} styles={{ body: { padding: embedded ? "8px 20px 16px" : 16 } }}>
      {embedded ? (
        tabs
      ) : (
        <SectionTitle
          title="Quản lý menu"
          sub="Bật/tắt kinh doanh ở cấp chuỗi — chi nhánh không bật lại được món đã tắt"
          extra={actions}
        />
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <Select
          allowClear
          placeholder="Tất cả danh mục"
          style={{ width: 200 }}
          value={categoryId}
          onChange={setCategoryId}
          options={categories.map((c) => ({ value: c.id, label: `${c.name} (${c.itemCount})` }))}
        />
        <Select<StatusFilter>
          style={{ width: 150 }}
          value={status}
          onChange={setStatus}
          options={[
            { value: "all", label: "Tất cả trạng thái" },
            { value: "active", label: "Đang bán" },
            { value: "off", label: "Đã tắt" },
          ]}
        />
        <Input.Search allowClear placeholder="Tìm theo tên hoặc SKU" style={{ maxWidth: 300 }} onSearch={setSearch} />
        {embedded && actions}
      </div>
      </Card>
      </StickyTop>

      <Card style={{ borderRadius: 14, flex: 1, display: "flex", flexDirection: "column" }} styles={{ body: { padding: 0, flex: 1, display: "flex", flexDirection: "column" } }}>
      <div style={{ flex: 1 }}>
      <Table<MenuItem>
        dataSource={pageItems}
        rowKey="id"
        loading={loading}
        pagination={false}
        size="middle"
        scroll={{ x: 1130 }}
        sticky={{ offsetHeader: stickyHeight }}
        locale={{ emptyText: "Chưa có món nào khớp bộ lọc" }}
        columns={[
          {
            title: "Món",
            width: 240,
            dataIndex: "name",
            render: (v: string, r) => (
              <div style={{ display: "flex", alignItems: "center", gap: 10, opacity: r.isActive ? 1 : 0.5 }}>
                <Thumb url={r.imageUrl} size={38} />
                <div>
                  <div style={{ fontWeight: 600 }}>{v}</div>
                  <div style={{ fontSize: 12, color: palette.textSubtle }}>{r.sku}</div>
                </div>
              </div>
            ),
          },
          { title: "Danh mục", dataIndex: "categoryName" },
          { title: "Giá", dataIndex: "price", align: "right", render: (v: number) => money(v) },
          {
            title: "Chi nhánh áp dụng",
            render: (_, r) => (
              <span data-testid="presence">
                {r.enabledBranchCount}/{branches.length} chi nhánh
              </span>
            ),
          },
          {
            title: "Kinh doanh",
            width: 190,
            dataIndex: "isActive",
            render: (a: boolean, r) => (
              <BusinessSwitchLabel checked={a}>
                <Switch checked={a} size="small" disabled={writeGuard.disabled} onChange={(c) => toggleChain(r, c)} />
              </BusinessSwitchLabel>
            ),
          },
          {
            title: "",
            align: "right",
            width: 340,
            render: (_, r) => (
              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                <ActionButton size="small" icon={<Store size={14} />} onClick={() => setAssigning(r)}>
                  Áp dụng chi nhánh
                </ActionButton>
                <ActionButton size="small" icon={<Pencil size={14} />} onClick={() => setEditing(r)}>
                  Sửa
                </ActionButton>
                <ActionButton size="small" danger icon={<Trash2 size={14} />} onClick={() => confirmDelete(r)}>
                  Xoá
                </ActionButton>
              </div>
            ),
          },
        ]}
      />

      </div>
      {/* Chân bảng dính đáy vùng cuộn: tổng số món (trái) và phân trang (phải) cùng một hàng, nền đặc để dòng cuộn qua không lộ. */}
      <div
        data-testid="menu-footer"
        style={{
          position: "sticky",
          bottom: 0,
          zIndex: 99,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "4px 16px",
          padding: "8px 16px",
          background: palette.surface,
          borderTop: "1px solid var(--ant-color-border-secondary)",
          borderRadius: "0 0 14px 14px",
        }}
      >
        <span data-testid="menu-total" style={{ fontSize: 13, color: palette.textMuted }}>
          {loading && items.length === 0 ? "Đang tải…" : `${items.length.toLocaleString("vi-VN")} món`}
        </span>
        <Pagination
          size="small"
          current={currentPage}
          pageSize={pageSize}
          total={items.length}
          showSizeChanger
          pageSizeOptions={MENU_PAGE_SIZES.map(String)}
          showTotal={(total, range) => `${range[0]}–${range[1]} / ${total}`}
          onChange={(next, size) => {
            if (size !== pageSize) {
              setPageSize(size);
              setPage(1);
            } else setPage(next);
          }}
        />
      </div>
      </Card>

      <Modal title="Nhập menu từ Excel" open={excelOpen} onCancel={() => setExcelOpen(false)}
        footer={null} width="min(1100px, 95vw)" styles={{ body: { maxHeight: "72vh", overflowY: "auto" } }}>
        <MenuImportForm key={chainId} excel onImported={() => {
          void Promise.all([loadItems(), loadCategories()]);
        }} />
      </Modal>
      <ItemDrawer
        item={editing}
        categories={categories}
        branches={branches}
        onClose={() => setEditing(null)}
        onSaved={async (text) => {
          setEditing(null);
          message.success(text);
          await Promise.all([loadItems(), loadCategories()]);
        }}
      />
      <AssignDrawer
        item={assigning}
        branches={branches}
        onClose={() => setAssigning(null)}
        onSaved={async () => {
          setAssigning(null);
          message.success("Đã cập nhật chi nhánh bán món");
          await loadItems();
        }}
      />
    </FillHeight>
  );
}

function Thumb({ url, size }: { url: string | null; size: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const box = { width: size, height: size, borderRadius: 8, background: palette.paper, display: "grid", placeItems: "center", overflow: "hidden", flexShrink: 0 } as const;
  return (
    <div style={box} data-testid={failed || !url ? "thumb-fallback" : "thumb-image"}>
      {url && !failed ? (
        <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={() => setFailed(true)} />
      ) : (
        <ImageOff size={Math.round(size / 2.4)} color={palette.textSubtle} />
      )}
    </div>
  );
}

function AssignDrawer({
  item,
  branches,
  onClose,
  onSaved,
}: {
  item: MenuItem | null;
  branches: { id: string; name: string; address: string }[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { message } = App.useApp();
  const chainId = useAppStore((s) => s.chainId);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(item?.branches.filter((b) => b.isEnabled).map((b) => b.branchId) ?? []);
  }, [item]);

  const save = async () => {
    if (!chainId || !item) return;
    setSaving(true);
    try {
      await menuApi.setItemBranches(chainId, item.id, selected);
      await onSaved();
    } catch (err) {
      showApiError(message.error, err, "Không lưu được chi nhánh bán món");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal title={item ? `Áp dụng chi nhánh · ${item.name}` : ""} open={!!item} onClose={onClose} width={420}
      footer={
        <ActionButton type="primary" loading={saving} onClick={save}>
        Lưu chi nhánh bán món
      </ActionButton>
      }
    >
      <div style={{ fontSize: 13, color: palette.textMuted, marginBottom: 14 }}>
        Chọn các chi nhánh bán món này. Chi nhánh bỏ chọn sẽ ngừng bán; chi nhánh mới chọn do quản lý cửa hàng bật "còn bán" mỗi ngày.
      </div>
      <BranchChecklist branches={branches} value={selected} onChange={setSelected} testId="item-branches" />

    </FormModal>
  );
}

function ItemDrawer({
  item,
  categories,
  branches,
  onClose,
  onSaved,
}: {
  item: MenuItem | "new" | null;
  categories: MenuCategory[];
  branches: { id: string; name: string; address: string }[];
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
}) {
  const { message, modal } = App.useApp();
  const chainId = useAppStore((s) => s.chainId);
  const isNew = item === "new";
  const existing = item && item !== "new" ? item : null;

  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [name, setName] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [createdItem, setCreatedItem] = useState<MenuItem | null>(null);
  const [prep, setPrep] = useState<number | null>(null);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  // Bước đang soạn của trình thêm/sửa món (0: thông tin, 1: ảnh & bán, 2: tuỳ chọn & topping).
  const [step, setStep] = useState(0);
  // Tuỳ chọn món (OW-03): nhóm gắn vào món lấy từ `optionsApi`.
  const [allGroups, setAllGroups] = useState<OptionGroup[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  // "Không gom món" = `!MenuItem.allowBatching`: MỘT nguồn (trường của món) cho mock lẫn real (quyết định 22, #17).
  const [noBatch, setNoBatch] = useState(false);
  // Danh sách nhóm đã lưu, để chỉ gửi lệnh khi có thay đổi (mỗi lệnh một request).
  const [savedGroupIds, setSavedGroupIds] = useState<string[]>([]);
  // Topping thêm của món (OW-15): thư viện của chuỗi + cấu hình gắn vào món, chỉ gửi khi đổi.
  const [extraLibrary, setExtraLibrary] = useState<MenuExtra[]>([]);
  const [extras, setExtras] = useState<ItemExtrasValue>({ links: [] });
  const [extrasServerError, setExtrasServerError] = useState<string | null>(null);
  const [savedExtrasKey, setSavedExtrasKey] = useState(itemExtrasKey({ links: [] }));

  useEffect(() => {
    if (!item || !chainId) return;
    const id = item !== "new" ? item.id : null;
    Promise.all([optionsApi.listGroups(chainId), optionsApi.listItemConfigs(chainId, id ? [id] : [])]).then(
      ([groups, configs]) => {
        const cfg = id ? configs.find((c) => c.menuItemId === id) : undefined;
        const ids = (cfg?.groupIds ?? []).filter((g) => groups.some((x) => x.id === g));
        setAllGroups(groups);
        setGroupIds(ids);
        setSavedGroupIds(ids);
      },
      (err) => showApiError(message.error, err, "Không tải được tuỳ chọn món"),
    );
  }, [item, chainId]);

  useEffect(() => {
    if (!item || !chainId) return;
    const id = item !== "new" ? item.id : null;
    Promise.all([extrasApi.listExtras(chainId), id ? extrasApi.getItemExtras(chainId, id) : null]).then(
      ([library, config]) => {
        const value: ItemExtrasValue = { links: config?.extras ?? [] };
        setExtraLibrary(library);
        setExtras(value);
        setSavedExtrasKey(itemExtrasKey(value));
      },
      (err) => showApiError(message.error, err, "Không tải được topping của món"),
    );
  }, [item, chainId]);

  useEffect(() => {
    if (!item) return;
    setCategoryId(existing?.categoryId ?? categories[0]?.id);
    setName(existing?.name ?? "");
    setPrice(existing?.price ?? null);
    setDescription(existing?.description ?? "");
    setImageUrl(existing?.imageUrl ?? "");
    setImageFile(null);
    setCreatedItem(null);
    setPrep(existing?.preparationMinutes ?? null);
    setNoBatch(existing ? !existing.allowBatching : false);
    // Tạo mới: mặc định chọn sẵn mọi chi nhánh và gửi branchIds tường minh.
    setBranchIds(branches.map((b) => b.id));
    setStep(0);
    setExtrasServerError(null);
  }, [item]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const chooseImage = (file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      message.error("Chỉ chọn ảnh JPEG, PNG hoặc WebP");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      message.error("Ảnh không được vượt quá 5 MB");
      return;
    }
    setImageFile(file);
  };

  const onName = (value: string) => {
    setName(value);
  };

  const infoValid = !!categoryId && !!name.trim() && price !== null && Number.isInteger(price) && price >= 0;
  const sellValid = !isNew || branchIds.length > 0;
  const extrasValid = !itemExtrasProblem(extras);
  const valid = infoValid && sellValid && extrasValid;

  /** Gắn nhóm tuỳ chọn cho món bằng MỘT lệnh `setItemGroups`, chỉ khi danh sách đổi. Cờ "không gom món" đi cùng lệnh lưu món (`allowBatching`). */
  const saveItemOptions = async (itemId: string, created: boolean) => {
    if (!chainId) return;
    const groupsChanged = created ? groupIds.length > 0 : groupIds.join(",") !== savedGroupIds.join(",");
    if (groupsChanged) await optionsApi.setItemGroups(chainId, itemId, groupIds);
  };

  // Còn thay đổi chưa lưu: cảnh báo khi đóng khung hoặc đóng tab.
  const dirty =
    !!item &&
    (name !== (existing?.name ?? "") ||
      price !== (existing?.price ?? null) ||
      description !== (existing?.description ?? "") ||
      imageUrl !== (existing?.imageUrl ?? "") ||
      !!imageFile ||
      groupIds.join(",") !== savedGroupIds.join(",") ||
      itemExtrasKey(extras) !== savedExtrasKey);
  useUnsavedGuard(dirty);
  const requestClose = () => {
    if (saving) return;
    if (!dirty) return onClose();
    modal.confirm({ title: "Bỏ thay đổi?", content: UNSAVED_PROMPT, okText: "Bỏ thay đổi", okButtonProps: { danger: true }, cancelText: "Ở lại", onOk: onClose });
  };

  /** Gắn topping cho món bằng MỘT lệnh `setItemExtras`, chỉ khi cấu hình đổi (món mới: chỉ khi có topping hoặc đổi tổng số phần). */
  const saveItemExtras = async (itemId: string) => {
    if (!chainId || itemExtrasKey(extras) === savedExtrasKey) return;
    try {
      await extrasApi.setItemExtras(chainId, itemId, {
        extras: extras.links.map((l) => ({ extraId: l.extraId, price: l.price, maxQuantity: l.maxQuantity })),
      });
    } catch (err) {
      // 400 của BE (vd. tổng phần vượt ngưỡng BE): hiện ngay tại ô topping; dữ liệu đang nhập giữ nguyên để sửa và lưu lại.
      if (err instanceof ApiError && err.status === 400) setExtrasServerError(describeApiError(err));
      throw err;
    }
    setExtrasServerError(null);
    setSavedExtrasKey(itemExtrasKey(extras));
  };

  const save = async () => {
    if (!chainId || !valid || !categoryId || price === null || saving) return;
    setSaving(true);
    let itemWasCreated = !!createdItem;
    try {
      const common = {
        categoryId,
        name: name.trim(),
        price,
        description: description.trim() || undefined,
        imageUrl: imageFile ? undefined : imageUrl.trim() || undefined,
        preparationMinutes: prep ?? undefined,
        // `UpdateMenuItemDto`/`CreateMenuItemDto` (menu.dto.ts:178-185, 112-119); luôn gửi tường minh.
        allowBatching: !noBatch,
      };
      if (isNew && !createdItem) {
        const input: MenuItemInput = { ...common, branchIds };
        const created = await menuApi.createItem(chainId, input);
        setCreatedItem(created);
        itemWasCreated = true;
        await saveItemOptions(created.id, true);
        await saveItemExtras(created.id);
        if (imageFile) await menuApi.uploadItemImage(chainId, created.id, imageFile);
        await onSaved("Đã thêm món vào menu chuỗi");
      } else if (existing || createdItem) {
        const current = existing ?? createdItem!;
        // Chỉ gọi BE khi trường của món thật sự đổi; đổi mỗi danh sách nhóm tuỳ chọn thì chỉ có lệnh `setItemGroups`, không PATCH món.
        const changed =
          common.allowBatching !== current.allowBatching ||
          categoryId !== current.categoryId ||
          common.name !== current.name ||
          price !== current.price ||
          (common.description ?? "") !== (current.description ?? "") ||
          (!imageFile && (common.imageUrl ?? "") !== (current.imageUrl ?? "")) ||
          (common.preparationMinutes ?? null) !== (current.preparationMinutes ?? null);
        if (changed) {
          const patch: MenuItemPatch = {
            ...common,
            imageUrl: !imageFile && common.imageUrl !== (current.imageUrl ?? "") ? common.imageUrl : undefined,
          };
          await menuApi.updateItem(chainId, current.id, patch);
        }
        await saveItemOptions(current.id, !!createdItem);
        await saveItemExtras(current.id);
        if (imageFile) await menuApi.uploadItemImage(chainId, current.id, imageFile);
        await onSaved(createdItem ? "Đã thêm món vào menu chuỗi" : "Đã cập nhật món");
      }
    } catch (err) {
      showApiError(message.error, err, itemWasCreated ? "Món đã tạo nhưng chưa lưu xong ảnh hoặc tùy chọn; bấm Lưu món để thử lại" : "Không lưu được món");
    } finally {
      setSaving(false);
    }
  };

  // Trình từng bước: bên trái Brand Manager thiết lập, bên phải xem trước thẻ món + bảng tuỳ chọn tại POS.
  const steps = [
    { title: "Thông tin món", description: "Danh mục, tên, giá", ok: infoValid },
    { title: "Ảnh & bán", description: isNew ? "Ảnh, pha chế, chi nhánh" : "Ảnh, pha chế", ok: sellValid },
    { title: "Tuỳ chọn & topping", description: "Bảng chọn khi gọi món", ok: extrasValid },
    { title: "Xem lại", description: "Tổng kết trước khi lưu", ok: true },
  ];
  const lastStep = steps.length - 1;
  // Món mới: chỉ sang bước sau khi các bước trước hợp lệ. Sửa món: nhảy tự do giữa các bước và lưu ở bước nào cũng được.
  const reachable = (target: number) => steps.slice(0, target).every((s) => s.ok);
  const goTo = (target: number) => {
    if (target < 0 || target > lastStep || !reachable(target)) return;
    setStep(target);
  };
  const screens = Grid.useBreakpoint();
  const wide = !!screens.lg;
  const groups = groupIds.flatMap((id) => allGroups.find((g) => g.id === id) ?? []);
  const categoryName = categories.find((c) => c.id === categoryId)?.name ?? null;
  const extrasProblem = itemExtrasProblem(extras);
  // Chỗ còn thiếu, hiện ở bước Xem lại (cùng điều kiện với `valid`).
  const problems = [
    !categoryId && "chưa chọn danh mục",
    !name.trim() && "chưa nhập tên món",
    (price === null || !Number.isInteger(price) || price < 0) && "giá chưa hợp lệ",
    !sellValid && "chưa chọn chi nhánh bán",
    extrasProblem && `topping: ${extrasProblem}`,
  ].filter((p): p is string => !!p);

  return (
    <FormModal
      title={<span data-testid="item-modal-title" style={{ fontSize: 20, fontWeight: 700 }}>{isNew ? "Thêm món" : `Sửa món · ${existing?.name ?? ""}`}</span>}
      open={!!item}
      onClose={requestClose}
      width={1080}
      testId="item-modal"
      // Màn rộng: cột thiết lập và cột xem trước cuộn riêng; màn hẹp xếp chồng nên cuộn chung cả thân.
      scrollBody={!wide}
      footer={
        <>
          {step > 0 && (
            <ActionButton icon={<ArrowLeft size={15} />} onClick={() => goTo(step - 1)} data-testid="item-back">
              Quay lại
            </ActionButton>
          )}
          {step < lastStep && (
            <ActionButton type={isNew ? "primary" : "default"} disabled={!steps[step].ok} onClick={() => goTo(step + 1)} data-testid="item-next">
              Tiếp theo <ArrowRight size={15} />
            </ActionButton>
          )}
          {(!isNew || step === lastStep) && (
            <ActionButton type="primary" loading={saving} disabled={!valid} onClick={save} data-testid="item-save">
              {isNew ? "Thêm món" : "Lưu món"}
            </ActionButton>
          )}
        </>
      }
    >
      <div
        style={
          wide
            ? { flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr) 380px", gap: 0 }
            : { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 28 }
        }
      >
        <div style={wide ? { minHeight: 0, display: "flex", flexDirection: "column", paddingRight: 24 } : undefined}>
          <Steps
            size="small"
            current={step}
            onChange={goTo}
            data-testid="item-steps"
            style={{ marginBottom: 22, flexShrink: 0 }}
            items={steps.map((s, i) => ({
              title: s.title,
              content: s.description,
              disabled: !reachable(i),
              status: i === step ? "process" : i < step ? (s.ok ? "finish" : "error") : "wait",
            }))}
          />

          {/* Các bước giữ cố định ở đầu cột; chỉ phần ô nhập bên dưới cuộn. */}
          <div data-testid="item-setup-scroll" style={wide ? { flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 8 } : undefined}>
            {step === 0 && (
              <div data-testid="item-step-info">
                <Field label="Danh mục">
                  <Select
                    style={{ width: "100%" }}
                    value={categoryId}
                    onChange={setCategoryId}
                    placeholder={categories.length ? "Chọn danh mục" : "Chưa có danh mục — tạo ở tab Danh mục"}
                    options={categories.map((c) => ({ value: c.id, label: c.isActive ? c.name : `${c.name} (đang ẩn)` }))}
                  />
                </Field>
                <Field label="Tên món">
                  <Input value={name} maxLength={150} onChange={(e) => onName(e.target.value)} placeholder="VD: Trà sữa trân châu" />
                </Field>
                {/* SKU do hệ thống tự sinh từ tên món khi tạo; chỉ hiện để tra cứu khi sửa. */}
                {existing && (
                  <Field label="SKU (hệ thống tự tạo)">
                    <Input value={existing.sku} disabled />
                  </Field>
                )}
                <Field label="Giá (₫, số nguyên)">
                  <MoneyInput value={price} onChange={setPrice} />
                  {existing && <BranchPriceNote type="ITEM" productId={existing.id} chainPrice={existing.price} />}
                </Field>
                <Field label="Mô tả (tuỳ chọn)">
                  <Input.TextArea value={description} maxLength={2000} rows={3} onChange={(e) => setDescription(e.target.value)} />
                </Field>
              </div>
            )}

            {step === 1 && (
              <div data-testid="item-step-sell">
                <Field label="Ảnh món">
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <Thumb url={imagePreview || imageUrl.trim() || null} size={56} />
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", border: `1px solid ${palette.textSubtle}`, borderRadius: 8, cursor: "pointer" }}>
                      <Upload size={15} /> {imageFile ? "Đổi ảnh" : "Tải ảnh từ máy"}
                      <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={(e) => { chooseImage(e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                    {imageFile && <ActionButton size="small" onClick={() => setImageFile(null)}>Bỏ chọn</ActionButton>}
                  </div>
                  <div style={{ fontSize: 12, color: palette.textSubtle, marginTop: 6 }}>JPEG, PNG hoặc WebP · tối đa 5 MB · nên dùng ảnh vuông (thẻ món ở POS cắt ảnh vuông). Ảnh được tải lên khi lưu món.</div>
                  <Input value={imageUrl} maxLength={500} disabled={!!imageFile} onChange={(e) => setImageUrl(e.target.value)} placeholder="Hoặc dán URL ảnh https://…" style={{ marginTop: 8 }} />
                </Field>
                <Field label="Thời gian pha (phút, tuỳ chọn)">
                  <InputNumber value={prep} onChange={setPrep} style={{ width: "100%" }} min={0} max={1440} precision={0} />
                </Field>
                {isNew && (
                  <Field label="Chi nhánh bán món">
                    <BranchChecklist branches={branches.map(({ id, name }) => ({ id, name }))} value={branchIds} onChange={setBranchIds} gap={8} testId="new-item-branches" />
                    {!sellValid && <div style={{ fontSize: 12, color: palette.error.text, marginTop: 6 }}>Chọn ít nhất một chi nhánh bán món.</div>}
                  </Field>
                )}
              </div>
            )}

            {step === 2 && (
              <div data-testid="item-step-options">
                <Field label="Tuỳ chọn món">
                  <ItemOptions allGroups={allGroups} groupIds={groupIds} onGroups={setGroupIds} noBatch={noBatch} onNoBatch={setNoBatch} />
                </Field>
                <Field label="Topping">
                  <ItemExtrasEditor
                    library={extraLibrary}
                    value={extras}
                    onChange={(next) => {
                      setExtras(next);
                      setExtrasServerError(null);
                    }}
                    serverError={extrasServerError}
                  />
                </Field>
              </div>
            )}

            {step === 3 && (
              <ItemReview
                onEdit={goTo}
                saveLabel={isNew ? "Thêm món" : "Lưu món"}
                data={{
                  isNew,
                  categoryName,
                  name: name.trim(),
                  sku: existing?.sku ?? null,
                  price,
                  description: description.trim(),
                  imageUrl: imagePreview || imageUrl.trim() || null,
                  prepMinutes: prep,
                  noBatch,
                  branches: isNew ? { chosen: branches.filter((b) => branchIds.includes(b.id)).map((b) => branchTitle(b.name)), total: branches.length } : null,
                  enabledBranchCount: existing?.enabledBranchCount ?? null,
                  groups,
                  extras: extras.links,
                  problems,
                }}
              />
            )}
          </div>
        </div>

        <div
          data-testid="item-preview-scroll"
          style={
            wide
              ? { minHeight: 0, overflowY: "auto", paddingLeft: 24, paddingRight: 8, borderLeft: `1px solid ${palette.lineSubtle}` }
              : { paddingTop: 20, borderTop: `1px solid ${palette.lineSubtle}` }
          }
        >
          <PosItemPreview
            name={name.trim()}
            price={price}
            description={description.trim()}
            imageUrl={imagePreview || imageUrl.trim() || null}
            categoryName={categoryName}
            isNew={isNew}
            discontinued={!!existing && !existing.isActive}
            groups={groups}
            extras={extras.links}
          />
        </div>
      </div>
    </FormModal>
  );
}

function ItemOptions({
  allGroups,
  groupIds,
  onGroups,
  noBatch,
  onNoBatch,
}: {
  allGroups: OptionGroup[];
  groupIds: string[];
  onGroups: (ids: string[]) => void;
  noBatch: boolean;
  onNoBatch: (v: boolean) => void;
}) {
  const chosen =groupIds.flatMap((id) => allGroups.find((g) => g.id === id) ?? []);
  const move = (i: number, d: -1 | 1) => {
    const next = [...groupIds];
    const t = i + d;
    if (t < 0 || t >= next.length) return;
    [next[i], next[t]] = [next[t], next[i]];
    onGroups(next);
  };
  return (
    <div data-testid="item-options">
      <div style={{ display: "grid", gap: 6, marginBottom: 8 }}>
        {chosen.map((g, i) => (
          <div key={g.id} data-testid={`item-group-${g.code}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <ActionButton size="small" aria-label="Lên" icon={<ArrowUp size={13} />} disabled={i === 0} onClick={() => move(i, -1)} />
            <ActionButton size="small" aria-label="Xuống" icon={<ArrowDown size={13} />} disabled={i === chosen.length - 1} onClick={() => move(i, 1)} />
            <span style={{ flex: 1 }}>
              {g.name}
              {g.options.length === 0 && (
                <Tag color="warning" style={{ marginLeft: 8 }}>
                  Chưa có tuỳ chọn
                </Tag>
              )}
            </span>
            <ActionButton size="small" aria-label="Gỡ nhóm" icon={<X size={13} />} onClick={() => onGroups(groupIds.filter((id) => id !== g.id))} />
          </div>
        ))}
      </div>
      <Select
        style={{ width: "100%" }}
        placeholder={allGroups.length ? "Thêm nhóm tuỳ chọn…" : "Chưa có nhóm — tạo ở màn Tuỳ chọn món"}
        value={null}
        onChange={(id: string) => onGroups([...groupIds, id])}
        // Nhóm chưa có tuỳ chọn không gắn được cho món (quyết định 12): hiện nhưng khoá, ghi lý do.
        options={allGroups
          .filter((g) => !groupIds.includes(g.id))
          .map((g) => ({ value: g.id, label: g.options.length === 0 ? `${g.name} (chưa có tuỳ chọn — thêm tuỳ chọn ở màn Tuỳ chọn món)` : g.name, disabled: g.options.length === 0 }))}
        data-testid="item-group-add"
      />
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
        <Switch size="small" checked={noBatch} onChange={onNoBatch} data-testid="item-nobatch" aria-label="Không gom món" />
        <span style={{ fontSize: 13 }}>Không gom món khi pha</span>
      </div>
      <div data-testid="item-options-note" style={{ fontSize: 12, color: palette.textSubtle, marginTop: 6 }}>
        {modeOf("options") === "mock"
          ? "Chế độ Mock: nhóm tuỳ chọn được lưu trong dữ liệu thử nghiệm của trình duyệt."
          : "Gắn nhóm và cờ \"Không gom món\" lưu thẳng lên máy chủ khi bấm Lưu món."}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  );
}
