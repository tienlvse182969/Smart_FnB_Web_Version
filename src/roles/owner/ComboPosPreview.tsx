import { Info } from "lucide-react";
import { useState } from "react";
import type { ComboComponent, ItemExtraLink, MenuItem, OptionGroup } from "../../types";
import { toggleOption, validateSelection } from "../../api/modules/options/rules";
import { formatVnd } from "../../lib/reportFormat";
import { palette } from "../../theme";
import { DialogItemImage, ExtrasBlock, OptionGroupBlock, OptionRowButton, PosDialogShell, extrasPrice, posDefaultSelection } from "./OptionPreview";
import { PosItemCard, PosMenuFrame } from "./PosItemPreview";

type Props = {
  name: string;
  price: number | null;
  description: string;
  imageUrl: string | null;
  isActive: boolean;
  components: ComboComponent[];
  items: MenuItem[];
  /** Nhóm tuỳ chọn đang bật của từng món (đủ giá cộng thêm, mặc định). */
  itemGroups: Map<string, OptionGroup[]>;
  /** Topping gắn với từng món. */
  itemExtras: Map<string, ItemExtraLink[]>;
};

/**
 * Xem trước combo tại POS khi Brand Manager thêm/sửa combo: thẻ combo nằm ở tab "Combo" của màn menu thu ngân (cùng thẻ món),
 * rồi dialog chọn combo (bản web của `ComboOptionsDialog` trong app): mỗi thành phần một khung có ảnh món đang chọn, tên
 * (×số lượng), danh sách món để chọn với nhóm biến thể, rồi tuỳ chọn + topping của món đó. Nhóm có quy tắc trong combo (cố định
 * hoặc không áp dụng) không hiện cho khách chọn. Giá = giá combo + (phụ thu + tuỳ chọn + topping) × số lượng của thành phần.
 */
export default function ComboPosPreview(props: Props) {
  const { name, price, imageUrl, isActive } = props;
  // Cấu trúc combo hoặc dữ liệu tuỳ chọn đổi thì dựng lại dialog từ lựa chọn mặc định.
  const shape = JSON.stringify([props.components, [...props.itemGroups.entries()], [...props.itemExtras.entries()], props.items.map((x) => [x.id, x.isActive])]);
  return (
    <div data-testid="combo-pos-preview" style={{ display: "grid", gap: 14 }}>
      <div>
        <div style={{ fontWeight: 700 }}>Xem trước tại POS</div>
        <div style={{ fontSize: 12, color: palette.textSubtle }}>Thẻ combo trên màn menu của thu ngân, cập nhật theo từng bước bạn nhập.</div>
      </div>
      <PosMenuFrame tabLabel="Combo">
        <PosItemCard name={name} price={price} imageUrl={imageUrl} isNew={false} discontinued={!isActive} />
      </PosMenuFrame>
      <div style={{ fontSize: 12, color: palette.textSubtle, marginTop: -6 }}>Combo hiện ở tab "Combo" trên POS, kèm trong "Tất cả".</div>
      <div>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 6 }}>Khi thu ngân bấm vào combo: dialog chọn món</div>
        <ComboDialogPreview key={shape} {...props} />
      </div>
    </div>
  );
}

type PartState = { menuItemId: string; options: Record<string, string[]>; extras: Record<string, number> };

const isRuled = (component: ComboComponent, code: string) => component.optionRules.some((r) => r.groupCode.toUpperCase() === code.toUpperCase());

function ComboDialogPreview({ name, price, description, imageUrl, components, items, itemGroups, itemExtras }: Props) {
  const itemOf = (id: string) => items.find((x) => x.id === id);
  // Nhóm khách chọn được trong combo: bỏ nhóm có quy tắc (cố định / không áp dụng).
  const groupsFor = (component: ComboComponent, menuItemId: string) => (itemGroups.get(menuItemId) ?? []).filter((g) => !isRuled(component, g.code));
  const partFor = (component: ComboComponent, menuItemId: string): PartState => ({
    menuItemId,
    options: Object.fromEntries(groupsFor(component, menuItemId).map((g) => [g.id, posDefaultSelection(g)])),
    extras: {},
  });
  // Món chọn sẵn: món mặc định nếu đang bán, không thì món đầu đang bán, cuối cùng là món đầu (như `initialChoice` của app).
  const initialChoice = (component: ComboComponent) => {
    const real = component.choices.filter((c) => c.menuItemId && itemOf(c.menuItemId));
    return (real.find((c) => c.isDefault && itemOf(c.menuItemId)?.isActive) ?? real.find((c) => itemOf(c.menuItemId)?.isActive) ?? real[0])?.menuItemId ?? "";
  };
  const [parts, setParts] = useState<PartState[]>(() => components.map((c) => partFor(c, initialChoice(c))));
  const update = (index: number, patch: Partial<PartState>) => setParts((cur) => cur.map((p, i) => (i === index ? { ...p, ...patch } : p)));

  let total = price ?? 0;
  const errors: string[] = [];
  components.forEach((c, i) => {
    const part = parts[i];
    const choice = c.choices.find((x) => x.menuItemId && x.menuItemId === part?.menuItemId);
    const item = choice ? itemOf(choice.menuItemId) : undefined;
    const label = c.type === "CHOICE" ? c.name || `Thành phần ${i + 1}` : `Thành phần ${i + 1}`;
    if (!part || !choice || !item) {
      errors.push(`${label}: chưa chọn món`);
      return;
    }
    if (!item.isActive) errors.push(`${label}: "${item.name}" đang tắt`);
    const groups = groupsFor(c, item.id);
    errors.push(...groups.flatMap((g) => validateSelection(g, part.options[g.id] ?? [])));
    const deltas = groups.reduce((sum, g) => sum + g.options.filter((o) => (part.options[g.id] ?? []).includes(o.id)).reduce((s, o) => s + o.priceDelta, 0), 0);
    total += (choice.surcharge + deltas + extrasPrice(itemExtras.get(item.id) ?? [], part.extras)) * c.quantity;
  });

  return (
    <PosDialogShell testId="combo-preview" testPrefix="combo-preview" title={name} placeholderTitle="Tên combo" description={description} imageUrl={imageUrl} unitPrice={total} errors={errors}>
      {components.map((c, i) => {
        const part = parts[i];
        const item = part ? itemOf(part.menuItemId) : undefined;
        const title = c.type === "CHOICE" ? c.name || "Tên nhóm" : (itemOf(c.choices[0]?.menuItemId ?? "")?.name ?? "Chọn món");
        const prefix = `combo-preview-${i}`;
        return (
          <div key={i} data-testid={`combo-preview-component-${i}`} style={{ display: "flex", alignItems: "flex-start", gap: 12, border: `1px solid ${palette.line}`, borderRadius: 8, padding: 10 }}>
            <DialogItemImage url={item?.imageUrl ?? null} size={56} />
            <div style={{ flex: 1, minWidth: 0, minHeight: 56, display: "grid", alignContent: "center", gap: 4 }}>
              <div style={{ fontSize: 18, fontWeight: 600, lineHeight: "24px" }}>
                {title}
                {c.quantity > 1 ? ` ×${c.quantity}` : ""}
              </div>
              {c.type === "CHOICE" && (
                <div style={{ display: "grid", gap: 2 }}>
                  {c.choices
                    .filter((x) => x.menuItemId)
                    .map((x) => {
                      const choiceItem = itemOf(x.menuItemId);
                      const label = choiceItem?.name ?? "Món đã bị xoá";
                      return (
                        <OptionRowButton
                          key={x.menuItemId}
                          testId={`combo-preview-choice-${i}:${x.menuItemId}`}
                          label={x.surcharge ? `${label}  (+${formatVnd(x.surcharge)})` : label}
                          checked={part?.menuItemId === x.menuItemId}
                          multiple={false}
                          disabled={!choiceItem?.isActive}
                          onClick={() => update(i, partFor(c, x.menuItemId))}
                        />
                      );
                    })}
                </div>
              )}
              {item && part && (
                <>
                  <RuleNotes component={c} groups={itemGroups.get(item.id) ?? []} testPrefix={prefix} />
                  {groupsFor(c, item.id).map((g) => (
                    <OptionGroupBlock
                      key={g.id}
                      testPrefix={prefix}
                      group={g}
                      selected={part.options[g.id] ?? []}
                      onToggle={(optionId) => update(i, { options: { ...part.options, [g.id]: toggleOption(g, part.options[g.id] ?? [], optionId) } })}
                    />
                  ))}
                  <ExtrasBlock testPrefix={prefix} extras={itemExtras.get(item.id) ?? []} qty={part.extras} onChange={(extraId, q) => update(i, { extras: { ...part.extras, [extraId]: q } })} />
                </>
              )}
            </div>
          </div>
        );
      })}
    </PosDialogShell>
  );
}

/**
 * Nhóm đã đặt quy tắc trong combo bị ẩn ở POS (giống app). Khung xem trước ghi thêm một dòng mờ để Brand Manager biết vì sao
 * nhóm biến mất — dòng này chỉ có ở bản xem trước, app thu ngân không hiện.
 */
function RuleNotes({ component, groups, testPrefix }: { component: ComboComponent; groups: OptionGroup[]; testPrefix: string }) {
  const notes = component.optionRules.flatMap((rule) => {
    const group = groups.find((g) => g.code.toUpperCase() === rule.groupCode.toUpperCase());
    if (!group) return [];
    if (rule.mode === "BLOCKED") return [{ code: group.code, text: `${group.name}: không cho chọn trong combo` }];
    const option = group.options.find((o) => o.code.toUpperCase() === rule.optionCode.toUpperCase());
    return [{ code: group.code, text: `${group.name}: luôn ${option?.name ?? rule.optionCode} (đã gồm trong giá combo)` }];
  });
  if (!notes.length) return null;
  return (
    <div style={{ display: "grid", gap: 2, marginTop: 4 }}>
      {notes.map((n) => (
        <div key={n.code} data-testid={`${testPrefix}-rule-${n.code}`} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontStyle: "italic", color: palette.textSubtle }}>
          <Info size={13} style={{ flexShrink: 0 }} />
          {n.text}
        </div>
      ))}
      <div style={{ fontSize: 11.5, color: palette.textSubtle }}>Dòng giải thích này chỉ có trong bản xem trước, POS không hiện.</div>
    </div>
  );
}
