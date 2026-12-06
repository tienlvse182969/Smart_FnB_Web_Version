import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, App, Grid, Input, InputNumber, Radio, Segmented, Select, Steps, Switch, Tag } from "antd";
import FormModal from "../../components/FormModal";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2, X } from "lucide-react";
import type { Combo, ComboComponent, ComboOptionRule, ItemExtraLink, MenuCategory, MenuItem, OptionGroup } from "../../types";
import { combosApi, extrasApi, optionsApi, showApiError } from "../../api";
import {
  MAX_COMBO_DESCRIPTION,
  MAX_COMBO_NAME,
  MAX_COMPONENTS,
  MAX_COMPONENT_NAME,
  MAX_QUANTITY,
  MAX_VARIANTS,
  MIN_COMPONENTS,
  MIN_QUANTITY,
  comboProblems,
  componentProblems,
  commonOptionGroups,
  defaultSurchargeTotal,
  disabledChoiceItems,
  pruneOptionRules,
  retailTotal,
  type ItemOptionGroup,
} from "../../api/modules/combos/rules";
import ImageUploadField from "../../components/ImageUploadField";
import MoneyInput from "../../components/MoneyInput";
import ProductThumb from "../../components/ProductThumb";
import BranchPriceNote from "./BranchPriceNote";
import { money } from "../../data";
import { UNSAVED_PROMPT, useUnsavedGuard } from "../../lib/useUnsavedGuard";
import ActionButton from "../../plan/ActionButton";
import { useAppStore } from "../../store";
import { palette } from "../../theme";
import ComboPosPreview from "./ComboPosPreview";
import { Banner, ReviewImage, Row, Section } from "./ItemReview";

/** Thành phần đang soạn: dòng món có thể chưa chọn (`menuItemId` rỗng). `key` chỉ để React phân biệt. */
interface Draft extends ComboComponent {
  key: string;
}

let seq = 0;
const newKey = () => `c${++seq}`;
const blankChoice = (isDefault: boolean) => ({ menuItemId: "", surcharge: 0, isDefault });
const blankFixed = (): Draft => ({ key: newKey(), type: "FIXED", name: "", quantity: 1, optionRules: [], choices: [blankChoice(true)] });
const blankChoiceComponent = (): Draft => ({
  key: newKey(),
  type: "CHOICE",
  name: "",
  quantity: 1,
  optionRules: [],
  choices: [blankChoice(true), blankChoice(false)],
});
const toDrafts = (combo: Combo | null): Draft[] => (combo ? combo.components.map((c) => ({ ...structuredClone(c), key: newKey() })) : [blankFixed(), blankFixed()]);

/** Chuẩn hoá thành thân gửi: thành phần cố định lấy tên của món; bỏ quy tắc không còn hợp lệ với món đang chọn. */
const toComponents = (drafts: Draft[], items: MenuItem[], groups: Map<string, ItemOptionGroup[]>): ComboComponent[] =>
  drafts.map(({ key: _key, ...c }) => ({
    ...c,
    optionRules: pruneOptionRules(c.optionRules, commonOptionGroups(groups, c.choices.map((x) => x.menuItemId).filter(Boolean))),
    name: c.type === "FIXED" ? (items.find((x) => x.id === c.choices[0]?.menuItemId)?.name ?? c.name).slice(0, MAX_COMPONENT_NAME) : c.name,
  }));

interface Props {
  /** `"new"` = tạo mới; `Combo` = sửa; `null` = đóng. */
  target: Combo | "new" | null;
  categories: MenuCategory[];
  items: MenuItem[];
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
}

/**
 * OW-14 (mục 26, BR-77): soạn combo — thông tin chung, 2–6 thành phần (món cố định hoặc nhóm biến thể 2–10 món, mỗi món một phụ thu và đúng
 * một món mặc định), quy tắc tuỳ chọn (cố định / khách chọn / không áp dụng) cho nhóm chung của các món, không chọn combo làm thành phần. Hiện so sánh giá combo với mua lẻ (theo giá chuỗi)
 * và cảnh báo món thành phần đang tắt cấp chuỗi. Ảnh combo giống ảnh món: tải từ máy (lên sau khi lưu combo) hoặc dán URL.
 */
export default function ComboEditor({ target, categories, items, onClose, onSaved }: Props) {
  const { message, modal } = App.useApp();
  const chainId = useAppStore((s) => s.chainId);
  const isNew = target === "new";
  const existing = target && target !== "new" ? target : null;

  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState<number | null>(null);
  const [isActive, setIsActive] = useState(true);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [imageUrl, setImageUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  /** Combo mới đã tạo nhưng ảnh chưa tải lên được: lần Lưu sau sửa combo này, không tạo thêm. */
  const [createdCombo, setCreatedCombo] = useState<Combo | null>(null);
  const [saving, setSaving] = useState(false);
  const [initialKey, setInitialKey] = useState("");
  /** Nhóm tuỳ chọn đang bật của từng món, nạp khi món được chọn. */
  const [groups, setGroups] = useState<Map<string, ItemOptionGroup[]>>(new Map());
  const requested = useRef(new Set<string>());
  /** Nhóm tuỳ chọn đầy đủ (giá cộng thêm, mặc định) và topping của từng món: cho khung xem trước dialog POS. */
  const [fullGroups, setFullGroups] = useState<Map<string, OptionGroup[]>>(new Map());
  const [extrasByItem, setExtrasByItem] = useState<Map<string, ItemExtraLink[]>>(new Map());
  // Bước đang soạn (0: thông tin, 1: ảnh & kinh doanh, 2: thành phần, 3: xem lại).
  const [step, setStep] = useState(0);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const snapshot = (parts: { categoryId?: string; name: string; description: string; price: number | null; isActive: boolean; imageUrl: string; drafts: Draft[] }) =>
    JSON.stringify([parts.categoryId, parts.name, parts.description, parts.price, parts.isActive, parts.imageUrl.trim(), parts.drafts.map(({ key: _k, ...c }) => c)]);

  useEffect(() => {
    if (!target) return;
    const start = {
      categoryId: existing?.categoryId ?? categories[0]?.id,
      name: existing?.name ?? "",
      description: existing?.description ?? "",
      price: existing?.price ?? null,
      isActive: existing?.isActive ?? true,
      imageUrl: existing?.imageUrl ?? "",
      drafts: toDrafts(existing),
    };
    setCategoryId(start.categoryId);
    setName(start.name);
    setDescription(start.description);
    setPrice(start.price);
    setIsActive(start.isActive);
    setImageUrl(start.imageUrl);
    setImageFile(null);
    setCreatedCombo(null);
    setDrafts(start.drafts);
    setInitialKey(snapshot(start));
    setStep(0);
    // Chỉ khởi tạo lại khi mở một combo khác.
  }, [target]);

  const chosenIds = useMemo(() => [...new Set(drafts.flatMap((d) => d.choices.map((c) => c.menuItemId)).filter(Boolean))], [drafts]);

  // Nạp size của các món vừa được chọn (một lần cho mỗi món).
  useEffect(() => {
    if (!chainId) return;
    const missing = chosenIds.filter((id) => !requested.current.has(id));
    if (!missing.length) return;
    missing.forEach((id) => requested.current.add(id));
    void Promise.all(
      missing.map(async (id) => {
        try {
          const [list, extras] = await Promise.all([
            optionsApi.listItemGroups(chainId, id),
            // Topping chỉ để xem trước: lỗi tải thì coi như món không có topping.
            extrasApi.getItemExtras(chainId, id).then((x) => x.extras, () => [] as ItemExtraLink[]),
          ]);
          const enabled = list.filter((g) => g.isActive);
          const active: ItemOptionGroup[] = enabled.map((g) => ({ code: g.code, name: g.name, required: g.isRequired || g.minSelections > 0, options: g.options.filter((o) => o.isActive).map((o) => ({ code: o.code, name: o.name })) }));
          return [id, active, enabled, extras] as const;
        } catch {
          requested.current.delete(id);
          return null;
        }
      }),
    ).then((rows) => {
      const merge = <T,>(pick: (row: NonNullable<(typeof rows)[number]>) => T) => (cur: Map<string, T>) => {
        const next = new Map(cur);
        for (const row of rows) if (row) next.set(row[0], pick(row));
        return next;
      };
      setGroups(merge((row) => [...row[1]]));
      setFullGroups(merge((row) => [...row[2]]));
      setExtrasByItem(merge((row) => [...row[3]]));
    });
  }, [chosenIds, chainId]);

  const components = useMemo(() => toComponents(drafts, items, groups), [drafts, items, groups]);
  // Danh mục không còn chọn trên form (combo ở POS nằm tab "Combo" riêng) nhưng BE vẫn cần categoryId:
  // combo mới tự gán danh mục đầu tiên, combo cũ giữ danh mục đang có. Chuỗi chưa có danh mục nào thì báo cách xử lý.
  const problems = comboProblems({ name, categoryId: categoryId ?? "", price: price ?? Number.NaN, components, description }).map((p) =>
    p === "Chọn danh mục hiển thị trên POS" ? "Chuỗi chưa có danh mục món nào — tạo một danh mục ở tab Danh mục trước khi thêm combo" : p,
  );
  const dirty = !!target && (snapshot({ categoryId, name, description, price, isActive, imageUrl, drafts }) !== initialKey || !!imageFile);
  useUnsavedGuard(dirty);

  const itemPrice = (id: string) => items.find((x) => x.id === id)?.price;
  const retail = retailTotal(components, itemPrice);
  // Phụ thu của món mặc định tính ở phía combo, không cộng vào mua lẻ (mục 26.2).
  const surcharge = defaultSurchargeTotal(components);
  const full = price !== null && retail > 0 ? { retail, surcharge, comboTotal: price + surcharge, diff: retail - (price + surcharge) } : null;

  const patchDraft = (key: string, change: Partial<Draft>) => setDrafts((cur) => cur.map((d) => (d.key === key ? { ...d, ...change } : d)));
  const moveDraft = (index: number, delta: -1 | 1) =>
    setDrafts((cur) => {
      const to = index + delta;
      if (to < 0 || to >= cur.length) return cur;
      const next = [...cur];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });

  const requestClose = () => {
    if (saving) return;
    if (!dirty) return onClose();
    modal.confirm({ title: "Bỏ thay đổi?", content: UNSAVED_PROMPT, okText: "Bỏ thay đổi", okButtonProps: { danger: true }, cancelText: "Ở lại", onOk: onClose });
  };

  const save = async () => {
    if (!chainId || saving || problems.length || price === null || !categoryId) return;
    setSaving(true);
    let wasCreated = !!createdCombo;
    try {
      const common = { categoryId, name: name.trim(), description: description.trim() || null, price, isActive, components };
      const current = existing ?? createdCombo;
      // URL ảnh chỉ gửi khi đổi và không chọn tệp; ảnh từ máy tải lên sau khi combo đã có id.
      const nextUrl = imageUrl.trim();
      const urlPatch = !imageFile && nextUrl !== (current?.imageUrl ?? "") ? { imageUrl: nextUrl || null } : {};
      let saved: Combo;
      if (current) saved = await combosApi.updateCombo(chainId, current.id, { ...common, ...urlPatch });
      else {
        saved = await combosApi.createCombo(chainId, { ...common, ...urlPatch });
        setCreatedCombo(saved);
        wasCreated = true;
      }
      if (imageFile) await combosApi.uploadComboImage(chainId, saved.id, imageFile);
      await onSaved(existing ? "Đã cập nhật combo" : "Đã tạo combo — mặc định bán ở mọi chi nhánh đang hoạt động");
    } catch (err) {
      showApiError(message.error, err, wasCreated ? "Combo đã tạo nhưng chưa tải được ảnh; bấm Lưu combo để thử lại" : "Không lưu được combo");
    } finally {
      setSaving(false);
    }
  };

  const itemOptions = (taken: string[]) =>
    items.map((x) => ({
      value: x.id,
      disabled: taken.includes(x.id),
      label: `${x.name} · ${money(x.price)}${x.isActive ? "" : " (đang tắt)"}`,
    }));

  // So sánh giá combo với mua lẻ (dùng ở bước Thành phần và bước Xem lại).
  const compareText = full ? (
          <>
            Combo <b>{money(full.comboTotal)}</b>{full.surcharge > 0 ? <> (giá {money(price ?? 0)} + phụ thu món mặc định {money(full.surcharge)})</> : null} · Mua lẻ theo giá chuỗi (món mặc định) <b>{money(full.retail)}</b> ·{" "}
            {full.diff > 0 ? (
              <Tag color="success" style={{ margin: 0 }}>Rẻ hơn mua lẻ {money(full.diff)}</Tag>
            ) : full.diff < 0 ? (
              <Tag color="warning" style={{ margin: 0 }}>Cao hơn mua lẻ {money(-full.diff)}</Tag>
            ) : (
              <Tag style={{ margin: 0 }}>Bằng giá mua lẻ</Tag>
            )}
          </>
        ) : (
          "Chọn món và nhập giá để so sánh với giá mua lẻ."
        );
  const compareNode = <div data-testid="combo-review-compare" style={{ fontSize: 13 }}>{compareText}</div>;
  const componentsBlock = (
    <>
        <div style={{ fontSize: 14, fontWeight: 700, margin: "4px 0 8px" }}>
          Thành phần ({drafts.length}/{MAX_COMPONENTS}, tối thiểu {MIN_COMPONENTS})
        </div>
        <div style={{ display: "grid", gap: 12, marginBottom: 12 }}>
          {drafts.map((draft, index) => {
            const taken = draft.choices.map((c) => c.menuItemId).filter(Boolean);
            const common = commonOptionGroups(groups, taken);
            const offNames = disabledChoiceItems(draft, items);
            return (
              <div key={draft.key} data-testid={`combo-component-${index}`} style={{ border: `1px solid ${palette.line}`, borderRadius: 12, padding: 12, display: "grid", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <b>Thành phần {index + 1}</b>
                  <Segmented
                    size="small"
                    value={draft.type}
                    onChange={(type) =>
                      patchDraft(draft.key, type === "FIXED"
                        ? { type: "FIXED", choices: [{ ...(draft.choices[0] ?? blankChoice(true)), isDefault: true, surcharge: 0 }] }
                        : { type: "CHOICE", choices: draft.choices.length >= 2 ? draft.choices : [...draft.choices, blankChoice(false)] })
                    }
                    options={[
                      { label: "Món cố định", value: "FIXED" },
                      { label: "Nhóm biến thể", value: "CHOICE" },
                    ]}
                  />
                  <span style={{ flex: 1 }} />
                  <ActionButton size="small" aria-label="Lên" icon={<ArrowUp size={13} />} disabled={index === 0} onClick={() => moveDraft(index, -1)} />
                  <ActionButton size="small" aria-label="Xuống" icon={<ArrowDown size={13} />} disabled={index === drafts.length - 1} onClick={() => moveDraft(index, 1)} />
                  <ActionButton size="small" danger aria-label={`Xoá thành phần ${index + 1}`} icon={<Trash2 size={13} />} onClick={() => setDrafts((cur) => cur.filter((d) => d.key !== draft.key))} />
                </div>

                {offNames.length > 0 && (
                  <Alert type="warning" showIcon data-testid={`combo-component-off-${index}`} message={`Món đang tắt cấp chuỗi: ${offNames.join(", ")}. Combo sẽ không bán được phần này.`} />
                )}

                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <label style={{ fontSize: 12.5, color: palette.textMuted, display: "flex", gap: 6, alignItems: "center" }}>
                    Số lượng
                    <InputNumber size="small" min={MIN_QUANTITY} max={MAX_QUANTITY} precision={0} value={draft.quantity} onChange={(v) => patchDraft(draft.key, { quantity: v ?? MIN_QUANTITY })} aria-label={`Số lượng thành phần ${index + 1}`} style={{ width: 60 }} />
                  </label>
                  {draft.type === "CHOICE" && (
                    <Input
                      size="small"
                      style={{ flex: 1, minWidth: 160 }}
                      maxLength={MAX_COMPONENT_NAME}
                      value={draft.name}
                      onChange={(e) => patchDraft(draft.key, { name: e.target.value })}
                      placeholder="Tên nhóm, VD: Đồ uống"
                      aria-label={`Tên nhóm thành phần ${index + 1}`}
                    />
                  )}
                </div>

                {draft.choices.map((choice, ci) => (
                  <div key={ci} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <Select
                      showSearch
                      optionFilterProp="label"
                      style={{ flex: 1, minWidth: 200 }}
                      placeholder="Chọn món"
                      value={choice.menuItemId || undefined}
                      options={itemOptions(taken.filter((id) => id !== choice.menuItemId))}
                      onChange={(id: string) =>
                        patchDraft(draft.key, { choices: draft.choices.map((c, i) => (i === ci ? { ...c, menuItemId: id } : c)) })
                      }
                      aria-label={`Món ${ci + 1} của thành phần ${index + 1}`}
                    />
                    {draft.type === "CHOICE" && (
                      <>
                        <span style={{ width: 190 }}>
                          <MoneyInput
                            size="small"
                            prefix={<span style={{ fontSize: 12, color: palette.textMuted }}>Phụ thu</span>}
                            suffix="đ"
                            value={choice.surcharge}
                            onChange={(v) => patchDraft(draft.key, { choices: draft.choices.map((c, i) => (i === ci ? { ...c, surcharge: v ?? 0 } : c)) })}
                            aria-label={`Phụ thu món ${ci + 1} của thành phần ${index + 1}`}
                          />
                        </span>
                        <Radio
                          checked={choice.isDefault}
                          onChange={() => patchDraft(draft.key, { choices: draft.choices.map((c, i) => ({ ...c, isDefault: i === ci })) })}
                          aria-label={`Món mặc định ${ci + 1} của thành phần ${index + 1}`}
                        >
                          Mặc định
                        </Radio>
                        <ActionButton
                          size="small"
                          aria-label={`Gỡ món ${ci + 1} của thành phần ${index + 1}`}
                          icon={<X size={13} />}
                          disabled={draft.choices.length <= 2}
                          onClick={() => {
                            const rest = draft.choices.filter((_, i) => i !== ci);
                            // Gỡ món mặc định thì chọn món đầu còn lại làm mặc định mới, để luôn có đúng 1 mặc định.
                            patchDraft(draft.key, { choices: rest.some((c) => c.isDefault) ? rest : rest.map((c, i) => ({ ...c, isDefault: i === 0 })) });
                          }}
                        />
                      </>
                    )}
                  </div>
                ))}

                {draft.type === "CHOICE" && (
                  <div>
                    <ActionButton
                      size="small"
                      icon={<Plus size={13} />}
                      disabled={draft.choices.length >= MAX_VARIANTS}
                      onClick={() => patchDraft(draft.key, { choices: [...draft.choices, blankChoice(false)] })}
                    >
                      Thêm món vào nhóm ({draft.choices.length}/{MAX_VARIANTS})
                    </ActionButton>
                  </div>
                )}

                <OptionRulesEditor
                  index={index}
                  common={common}
                  rules={draft.optionRules}
                  onChange={(optionRules) => patchDraft(draft.key, { optionRules })}
                />
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <ActionButton size="small" icon={<Plus size={13} />} disabled={drafts.length >= MAX_COMPONENTS} onClick={() => setDrafts((cur) => [...cur, blankFixed()])}>
            Thêm món cố định
          </ActionButton>
          <ActionButton size="small" icon={<Plus size={13} />} disabled={drafts.length >= MAX_COMPONENTS} onClick={() => setDrafts((cur) => [...cur, blankChoiceComponent()])}>
            Thêm nhóm biến thể
          </ActionButton>
        </div>
        <div style={{ fontSize: 12, color: palette.textSubtle, marginBottom: 12 }}>Combo không chứa combo khác: danh sách chỉ có món lẻ.</div>

        <div data-testid="combo-compare" style={{ background: palette.paperSubtle, borderRadius: 10, padding: "10px 12px", marginBottom: 12, fontSize: 13 }}>
          {compareText}
        </div>

    </>
  );

  // Trình từng bước giống modal món: trái thiết lập, phải xem trước thẻ combo + dialog chọn combo tại POS.
  // Lỗi của bước Thành phần = lỗi từng thành phần + lỗi số thành phần ("Combo cần…"); còn lại thuộc bước Thông tin.
  const componentIssues = components.flatMap((c, i) => componentProblems(c, `Thành phần ${i + 1}`));
  const partProblems = problems.filter((p) => componentIssues.includes(p) || p.startsWith("Combo cần"));
  const infoProblems = problems.filter((p) => !partProblems.includes(p));
  const steps = [
    { title: "Thông tin combo", description: "Tên, danh mục, giá", ok: infoProblems.length === 0 },
    { title: "Ảnh & kinh doanh", description: "Ảnh, bật/tắt bán", ok: true },
    { title: "Thành phần", description: "Món cố định, nhóm biến thể", ok: partProblems.length === 0 },
    { title: "Xem lại", description: "Tổng kết trước khi lưu", ok: true },
  ];
  const lastStep = steps.length - 1;
  // Combo mới: chỉ sang bước sau khi các bước trước hợp lệ. Sửa combo: nhảy tự do và lưu ở bước nào cũng được.
  const reachable = (to: number) => steps.slice(0, to).every((s) => s.ok);
  const goTo = (to: number) => {
    if (to < 0 || to > lastStep || !reachable(to)) return;
    setStep(to);
  };
  const screens = Grid.useBreakpoint();
  const wide = !!screens.lg;
  const shownImage = imagePreview || imageUrl.trim() || null;
  const stepProblems = step === 0 ? infoProblems : step === 2 ? partProblems : [];

  return (
    <FormModal
      title={<span style={{ fontSize: 20, fontWeight: 700 }}>{isNew ? "Thêm combo" : `Sửa combo · ${existing?.name ?? ""}`}</span>}
      open={!!target}
      onClose={requestClose}
      maskClosable={false}
      width={1080}
      testId="combo-editor"
      scrollBody={!wide}
      footer={
        <>
          {step > 0 && (
            <ActionButton icon={<ArrowLeft size={15} />} onClick={() => goTo(step - 1)} data-testid="combo-back">
              Quay lại
            </ActionButton>
          )}
          {step < lastStep && (
            <ActionButton type={isNew ? "primary" : "default"} disabled={!steps[step].ok} onClick={() => goTo(step + 1)} data-testid="combo-next">
              Tiếp theo <ArrowRight size={15} />
            </ActionButton>
          )}
          {(!isNew || step === lastStep) && (
            <ActionButton type="primary" loading={saving} disabled={problems.length > 0} onClick={() => void save()} data-testid="combo-save">
              {isNew ? "Thêm combo" : "Lưu combo"}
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
            data-testid="combo-steps"
            style={{ marginBottom: 22, flexShrink: 0 }}
            items={steps.map((s, i) => ({
              title: s.title,
              content: s.description,
              disabled: !reachable(i),
              status: i === step ? "process" : i < step ? (s.ok ? "finish" : "error") : "wait",
            }))}
          />

          {/* Các bước giữ cố định ở đầu cột; chỉ phần ô nhập bên dưới cuộn. */}
          <div data-testid="combo-setup-scroll" style={wide ? { flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 8 } : undefined}>
            {step === 0 && (
              <div data-testid="combo-step-info">
                <Field label="Tên combo">
                  <Input value={name} maxLength={MAX_COMBO_NAME} onChange={(e) => setName(e.target.value)} placeholder="VD: Combo Sáng" data-testid="combo-name" />
                </Field>
                <Field label="Giá combo (₫, số nguyên) — giá chuỗi">
                  <MoneyInput value={price} onChange={setPrice} data-testid="combo-price" />
                  {existing && <BranchPriceNote type="COMBO" productId={existing.id} chainPrice={existing.price} />}
                </Field>
                <Field label="Mô tả (tuỳ chọn)">
                  <Input.TextArea value={description} maxLength={MAX_COMBO_DESCRIPTION} rows={3} onChange={(e) => setDescription(e.target.value)} />
                </Field>
              </div>
            )}

            {step === 1 && (
              <div data-testid="combo-step-image">
                <Field label="Ảnh combo">
                  <ImageUploadField
                    label="Ảnh combo"
                    file={imageFile}
                    onFileChange={setImageFile}
                    url={imageUrl}
                    onUrlChange={setImageUrl}
                    hint="JPEG, PNG hoặc WebP · tối đa 5 MB · nên dùng ảnh vuông (thẻ ở POS cắt ảnh vuông). Ảnh được tải lên khi lưu combo."
                  />
                </Field>
                <Field label="Kinh doanh">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Switch size="small" checked={isActive} onChange={setIsActive} aria-label="Kinh doanh combo" />
                    <span style={{ fontSize: 13 }}>{isActive ? "Đang kinh doanh (cấp chuỗi)" : "Đang tắt — mọi chi nhánh ngừng bán"}</span>
                  </div>
                </Field>
              </div>
            )}

            {step === 2 && (
              <div data-testid="combo-step-components">
                {componentsBlock}
              </div>
            )}

            {step === 3 && (
              <ComboReview
                onEdit={goTo}
                saveLabel={isNew ? "Thêm combo" : "Lưu combo"}
                problems={problems}
                name={name.trim()}
                price={price}
                description={description.trim()}
                imageUrl={shownImage}
                isActive={isActive}
                components={components}
                items={items}
                groups={groups}
                compare={compareNode}
              />
            )}

            {stepProblems.length > 0 && (
              <Alert type="info" showIcon style={{ marginTop: 4 }} data-testid="combo-problems" message="Cần hoàn thiện trước khi sang bước sau" description={<ul style={{ margin: 0, paddingLeft: 18 }}>{stepProblems.map((p) => <li key={p}>{p}</li>)}</ul>} />
            )}
          </div>
        </div>

        <div
          data-testid="combo-preview-scroll"
          style={
            wide
              ? { minHeight: 0, overflowY: "auto", paddingLeft: 24, paddingRight: 8, borderLeft: `1px solid ${palette.lineSubtle}` }
              : { paddingTop: 20, borderTop: `1px solid ${palette.lineSubtle}` }
          }
        >
          <ComboPosPreview
            name={name.trim()}
            price={price}
            description={description.trim()}
            imageUrl={shownImage}
            isActive={isActive}
            components={components}
            items={items}
            itemGroups={fullGroups}
            itemExtras={extrasByItem}
          />
        </div>
      </div>
    </FormModal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  );
}

const CUSTOMER = "__CUSTOMER__";
const BLOCKED = "__BLOCKED__";

/**
 * Quy tắc tuỳ chọn của một thành phần: với mỗi nhóm tuỳ chọn mà mọi món của thành phần đều có, chọn
 * "Khách tự chọn" (tính phụ thu như món lẻ), "Luôn dùng <lựa chọn>" (đã gồm trong giá combo) hoặc "Không cho chọn" (chỉ nhóm không bắt buộc).
 */
function OptionRulesEditor({ index, common, rules, onChange }: { index: number; common: ItemOptionGroup[]; rules: ComboOptionRule[]; onChange: (rules: ComboOptionRule[]) => void }) {
  const ruleOf = (code: string) => rules.find((r) => r.groupCode.toUpperCase() === code.toUpperCase());
  const setRule = (group: ItemOptionGroup, value: string) => {
    const rest = rules.filter((r) => r.groupCode.toUpperCase() !== group.code.toUpperCase());
    if (value === CUSTOMER) onChange(rest);
    else if (value === BLOCKED) onChange([...rest, { groupCode: group.code, mode: "BLOCKED" }]);
    else onChange([...rest, { groupCode: group.code, mode: "FIXED", optionCode: value }]);
  };
  return (
    <div data-testid={`combo-option-rules-${index}`} style={{ display: "grid", gap: 6 }}>
      <div style={{ fontSize: 12.5, color: palette.textMuted }}>Tuỳ chọn trong combo</div>
      {common.length === 0 ? (
        <span style={{ fontSize: 12, color: palette.textSubtle }}>Các món của thành phần chưa có nhóm tuỳ chọn chung.</span>
      ) : (
        common.map((group) => {
          const rule = ruleOf(group.code);
          const value = !rule ? CUSTOMER : rule.mode === "BLOCKED" ? BLOCKED : rule.optionCode;
          return (
            <label key={group.code} style={{ fontSize: 12.5, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ minWidth: 110 }}>{group.name}</span>
              <Select
                size="small"
                style={{ minWidth: 300 }}
                value={value}
                onChange={(v: string) => setRule(group, v)}
                aria-label={`${group.name} thành phần ${index + 1}`}
                options={[
                  { value: CUSTOMER, label: "Khách tự chọn (tính phụ thu như món lẻ)" },
                  ...group.options.map((o) => ({ value: o.code, label: `Luôn dùng ${o.name} (đã gồm trong giá combo)` })),
                  ...(group.required ? [] : [{ value: BLOCKED, label: "Không cho chọn" }]),
                ]}
              />
            </label>
          );
        })
      )}
      <span style={{ fontSize: 12, color: palette.textSubtle }}>
        "Luôn dùng" = combo luôn lấy lựa chọn đó, không tính phụ thu và POS ẩn nhóm này. "Không cho chọn" = POS ẩn nhóm này. Chỉ hiện nhóm mà mọi món của thành phần đều có.
      </span>
    </div>
  );
}

/** Quy tắc tuỳ chọn của thành phần, dạng chữ theo tên nhóm/lựa chọn (chưa nạp được tên thì dùng mã): "Size: luôn dùng M · Lượng đường: không cho chọn". */
const rulesText = (rules: ComboOptionRule[], groups: ItemOptionGroup[]) =>
  rules
    .map((r) => {
      const group = groups.find((g) => g.code.toUpperCase() === r.groupCode.toUpperCase());
      const groupName = group?.name ?? r.groupCode;
      if (r.mode === "BLOCKED") return `${groupName}: không cho chọn`;
      const option = group?.options.find((o) => o.code.toUpperCase() === r.optionCode.toUpperCase());
      return `${groupName}: luôn dùng ${option?.name ?? r.optionCode} (đã gồm trong giá combo)`;
    })
    .join(" · ");

/**
 * Bước cuối của trình thêm/sửa combo: tổng kết thông tin, ảnh & kinh doanh, từng thành phần (món, phụ thu, mặc định, quy tắc tuỳ chọn)
 * và so sánh giá mua lẻ; mỗi khối có nút "Sửa" quay về đúng bước.
 */
function ComboReview({
  onEdit,
  saveLabel,
  problems,
  name,
  price,
  description,
  imageUrl,
  isActive,
  components,
  items,
  groups,
  compare,
}: {
  onEdit: (step: number) => void;
  saveLabel: string;
  problems: string[];
  name: string;
  price: number | null;
  description: string;
  imageUrl: string | null;
  isActive: boolean;
  components: ComboComponent[];
  items: MenuItem[];
  /** Nhóm tuỳ chọn của từng món, để ghi quy tắc theo tên. */
  groups: Map<string, ItemOptionGroup[]>;
  compare: React.ReactNode;
}) {
  const empty = (text: string) => <span style={{ color: palette.textSubtle }}>{text}</span>;
  const itemOf = (id: string) => items.find((x) => x.id === id);
  return (
    <div data-testid="combo-step-review" style={{ display: "grid", gap: 14 }}>
      {problems.length === 0 ? (
        <Banner tone="ok" testId="combo-review-ready">
          Thiết lập đã đủ. Kiểm tra lại lần cuối rồi bấm <b>{saveLabel}</b> để lưu.
        </Banner>
      ) : (
        <Banner tone="error" testId="combo-review-problems">
          Còn {problems.length} chỗ cần sửa trước khi lưu: {problems.join(" · ")}
        </Banner>
      )}

      <Section testPrefix="combo-review" title="1. Thông tin combo" step={0} onEdit={onEdit}>
        <Row label="Tên combo">{name || empty("Chưa nhập")}</Row>
        <Row label="Giá combo">{price === null ? empty("Chưa nhập") : <b>{money(price)}</b>}</Row>
        <Row label="Mô tả">{description || empty("Không có")}</Row>
      </Section>

      <Section testPrefix="combo-review" title="2. Ảnh & kinh doanh" step={1} onEdit={onEdit}>
        <Row label="Ảnh combo">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <ReviewImage url={imageUrl} />
            {!imageUrl && empty("Chưa có ảnh — POS hiện ô giữ chỗ")}
          </div>
        </Row>
        <Row label="Kinh doanh">{isActive ? "Đang kinh doanh (cấp chuỗi)" : <span style={{ color: palette.error.text }}>Đang tắt — mọi chi nhánh ngừng bán</span>}</Row>
      </Section>

      <Section testPrefix="combo-review" title="3. Thành phần" step={2} onEdit={onEdit}>
        <div data-testid="combo-review-components" style={{ display: "grid", gap: 10 }}>
          {components.map((c, i) => {
            const fixedItem = c.type === "FIXED" ? itemOf(c.choices[0]?.menuItemId ?? "") : undefined;
            const title = c.type === "CHOICE" ? c.name || "Nhóm chưa đặt tên" : (fixedItem?.name ?? "Chưa chọn món");
            const chosen = c.choices.filter((x) => x.menuItemId);
            return (
              <div key={i} style={{ fontSize: 13.5 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {/* món cố định: ảnh món đứng trước tên */}
                  {c.type === "FIXED" && <ProductThumb url={fixedItem?.imageUrl} size={32} />}
                  <b>
                    {i + 1}. {title}
                    {c.quantity > 1 ? ` ×${c.quantity}` : ""}
                  </b>
                  <Tag style={{ marginInlineEnd: 0 }}>{c.type === "CHOICE" ? "Nhóm biến thể" : "Món cố định"}</Tag>
                </div>
                {c.type === "CHOICE" &&
                  (chosen.length ? (
                    // nhóm biến thể: mỗi món một dòng, ảnh món đứng trước tên
                    <div style={{ display: "grid", gap: 6, marginTop: 6, color: palette.textStrong }}>
                      {chosen.map((x) => {
                        const it = itemOf(x.menuItemId);
                        return (
                          <div key={x.menuItemId} data-testid={`combo-review-choice-${i}:${x.menuItemId}`} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <ProductThumb url={it?.imageUrl} size={28} />
                            <span>
                              {it?.name ?? "Món đã bị xoá"}
                              {x.surcharge ? ` (+${money(x.surcharge)})` : ""}
                              {x.isDefault ? " — mặc định" : ""}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ marginTop: 2 }}>{empty("Chưa chọn món")}</div>
                  ))}
                {c.optionRules.length > 0 && (
                  <div data-testid={`combo-review-rules-${i}`} style={{ fontSize: 12.5, color: palette.textSubtle, marginTop: 2 }}>
                    Tuỳ chọn trong combo: {rulesText(c.optionRules, commonOptionGroups(groups, c.choices.map((x) => x.menuItemId).filter(Boolean)))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div style={{ background: palette.paperSubtle, borderRadius: 10, padding: "10px 12px" }}>{compare}</div>
      </Section>
    </div>
  );
}
