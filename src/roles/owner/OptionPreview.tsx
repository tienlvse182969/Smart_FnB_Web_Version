import { Check, Minus, Plus, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ItemExtraLink, OptionGroup } from "../../types";
import { defaultSelection, toggleOption, unitPrice, validateSelection } from "../../api/modules/options/rules";
import { formatVnd } from "../../lib/reportFormat";
import { inkAlpha, palette } from "../../theme";

/**
 * Lựa chọn chọn sẵn khi mở dialog, giống app thu ngân (`defaultSelection` của app): tuỳ chọn mặc định đang bán;
 * nhóm bắt buộc mà không có mặc định thì chọn sẵn tuỳ chọn đầu tiên đang bán.
 */
export const posDefaultSelection = (g: OptionGroup): string[] => {
  const defaults = defaultSelection(g);
  if (defaults.length || !g.isRequired) return defaults;
  const first = g.options.find((o) => o.isActive);
  return first ? [first.id] : [];
};

/** Gợi ý cạnh tên nhóm, như dialog chọn món của thu ngân: "Bắt buộc" / "Chọn tối đa N" / không ghi gì. */
const groupHint = (g: OptionGroup): string | undefined => (g.isRequired ? "Bắt buộc" : g.maxSelections > 1 ? `Chọn tối đa ${g.maxSelections}` : undefined);

/**
 * Xem trước dialog chọn món tại POS (bản web của `ItemOptionsDialog` + `AppModal` trong app thu ngân, đặc tả 12.4):
 * ảnh + tên + mô tả ở đầu, từng nhóm tuỳ chọn dạng ô chọn (tròn = chọn một, vuông = chọn nhiều) với mặc định chọn sẵn,
 * topping chọn số phần bằng bộ tăng giảm, số lượng, ghi chú, rồi nút Huỷ / "Thêm · tổng tiền".
 * Nhóm bắt buộc chưa đủ thì khoá nút thêm; giá một ly = giá món + Σ giá cộng thêm (12.3). Chỉ để thử cấu hình — không tạo đơn.
 */
export default function OptionPreview({
  itemName,
  itemPrice,
  groups,
  extras = [],
  description,
  imageUrl,
}: {
  itemName: string;
  itemPrice: number;
  groups: OptionGroup[];
  extras?: ItemExtraLink[];
  description?: string;
  imageUrl?: string | null;
}) {
  // Cấu trúc nhóm đổi (thêm/bớt nhóm, đổi quy tắc, bật/tắt tuỳ chọn) thì chọn lại từ mặc định.
  const shape = JSON.stringify(groups);
  const initial = useMemo(() => Object.fromEntries(groups.map((g) => [g.id, posDefaultSelection(g)])), [shape]);
  const [selected, setSelected] = useState<Record<string, string[]>>(initial);
  useEffect(() => setSelected(initial), [initial]);
  // Topping: số phần mỗi loại; cấu hình topping đổi thì bỏ chọn hết.
  const extrasShape = JSON.stringify(extras);
  const [extraQty, setExtraQty] = useState<Record<string, number>>({});
  useEffect(() => setExtraQty({}), [extrasShape]);

  const errors = groups.flatMap((g) => validateSelection(g, selected[g.id] ?? []));
  const price =
    unitPrice(itemPrice, groups, groups.map((g) => ({ groupId: g.id, optionIds: selected[g.id] ?? [] }))) + extrasPrice(extras, extraQty);

  return (
    <PosDialogShell testId="option-preview" title={itemName} placeholderTitle="Tên món" description={description} imageUrl={imageUrl} unitPrice={price} errors={errors}>
      {groups.map((g) => (
        <OptionGroupBlock key={g.id} group={g} selected={selected[g.id] ?? []} onToggle={(id) => setSelected((cur) => ({ ...cur, [g.id]: toggleOption(g, cur[g.id] ?? [], id) }))} />
      ))}
      <ExtrasBlock extras={extras} qty={extraQty} onChange={(id, q) => setExtraQty((cur) => ({ ...cur, [id]: q }))} />
    </PosDialogShell>
  );
}

/** Tiền topping đã chọn (chỉ topping đang bán). */
export const extrasPrice = (extras: ItemExtraLink[], qty: Record<string, number>): number =>
  extras.filter((e) => e.libraryActive).reduce((sum, e) => sum + e.price * (qty[e.extraId] ?? 0), 0);

/**
 * Khung dialog của POS (`AppModal`): nền màn phủ tối nhẹ, dialog bo 24; đầu là ảnh + tên + mô tả; cuối là số lượng,
 * ghi chú cho bếp & pha chế và nút Huỷ / "Thêm · tổng". Mã thử nghiệm của các phần dùng tiền tố `testPrefix`.
 */
export function PosDialogShell({
  testId,
  testPrefix = "preview",
  title,
  placeholderTitle,
  description,
  imageUrl,
  unitPrice: unit,
  errors,
  children,
}: {
  testId: string;
  testPrefix?: string;
  title: string;
  placeholderTitle: string;
  description?: string | null;
  imageUrl?: string | null;
  unitPrice: number;
  errors: string[];
  children: ReactNode;
}) {
  const [qty, setQty] = useState(1);
  return (
    // Nền màn POS phủ tối nhẹ phía sau dialog, như lớp backdrop của AppModal.
    <div style={{ background: inkAlpha(22), borderRadius: 14, padding: 14 }}>
      <div data-testid={testId} style={{ background: palette.surface, borderRadius: 24, border: `1px solid ${palette.lineSubtle}`, boxShadow: `0 12px 32px ${inkAlpha(18)}`, padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <DialogItemImage url={imageUrl ?? null} />
          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 2 }}>
            <div data-testid={`${testPrefix}-title`} style={{ fontSize: 22, lineHeight: "28px", fontWeight: 700, color: title ? palette.ink : palette.textSubtle, wordBreak: "break-word" }}>
              {title || placeholderTitle}
            </div>
            {description && (
              <div
                data-testid={`${testPrefix}-description`}
                style={{ fontSize: 12.5, color: palette.textSubtle, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}
              >
                {description}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          {children}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0" }}>
            <span style={{ fontWeight: 600 }}>Số lượng</span>
            <QtyStepper value={qty} min={1} max={99} testId={`${testPrefix}-qty`} onChange={setQty} />
          </div>

          <div>
            <div style={{ fontSize: 13, color: palette.textMuted, marginBottom: 6 }}>Ghi chú cho bếp &amp; pha chế</div>
            <div style={{ border: `1px solid ${palette.line}`, borderRadius: 8, padding: "9px 12px", fontSize: 14, color: palette.textSubtle }}>Ví dụ: ít ngọt, không hành…</div>
          </div>
        </div>

        {errors.length > 0 && (
          <div data-testid={`${testPrefix}-errors`} style={{ fontSize: 12, color: palette.error.text, marginTop: 12 }}>
            {errors.join(" · ")}
          </div>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <span style={{ ...buttonBase, border: `1px solid ${palette.line}`, color: palette.ink }}>Huỷ</span>
          <button
            type="button"
            data-testid={`${testPrefix}-add`}
            disabled={errors.length > 0}
            style={{
              ...buttonBase,
              border: "none",
              cursor: errors.length ? "not-allowed" : "default",
              background: errors.length ? palette.line : palette.brandPrimary,
              color: errors.length ? palette.textSubtle : palette.onBrand,
            }}
          >
            Thêm · <span data-testid={`${testPrefix}-price`}>{formatVnd(unit * qty)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Một dòng chọn của dialog POS (`OptionRow` của app): ô tròn (chọn một) hoặc vuông (chọn nhiều), nhãn, chữ "Hết" khi khoá. */
export function OptionRowButton({
  label,
  checked,
  multiple,
  disabled,
  onClick,
  testId,
}: {
  label: string;
  checked: boolean;
  multiple: boolean;
  disabled: boolean;
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      data-selected={checked}
      disabled={disabled}
      onClick={onClick}
      style={{ ...rowReset, opacity: disabled ? 0.4 : 1, cursor: disabled ? "not-allowed" : "pointer", padding: "7px 0" }}
    >
      <span
        style={{
          width: 20,
          height: 20,
          flexShrink: 0,
          display: "grid",
          placeItems: "center",
          border: `1.5px solid ${checked ? palette.brandPrimary : palette.textSubtle}`,
          borderRadius: multiple ? 2 : 999,
          background: checked ? palette.brandPrimary : "transparent",
          color: palette.onBrand,
        }}
      >
        {checked && <Check size={12} strokeWidth={3} />}
      </span>
      <span style={{ flex: 1 }}>{label}</span>
      {disabled && <span style={{ fontSize: 12, color: palette.textSubtle }}>Hết</span>}
    </button>
  );
}

/** Một nhóm tuỳ chọn trong dialog POS: tên nhóm + gợi ý quy tắc, rồi từng tuỳ chọn. */
export function OptionGroupBlock({ group: g, selected, onToggle, testPrefix = "preview" }: { group: OptionGroup; selected: string[]; onToggle: (optionId: string) => void; testPrefix?: string }) {
  return (
    <div data-testid={`${testPrefix}-group-${g.code}`} style={{ display: "grid", gap: 2 }}>
      <GroupTitle name={g.name} hint={groupHint(g)} />
      {g.options.map((o) => (
        <OptionRowButton
          key={o.id}
          testId={`${testPrefix}-option-${g.code}:${o.code}`}
          label={o.priceDelta ? `${o.name}  (+${formatVnd(o.priceDelta)})` : o.name}
          checked={selected.includes(o.id)}
          multiple={g.maxSelections > 1}
          disabled={!o.isActive}
          onClick={() => onToggle(o.id)}
        />
      ))}
    </div>
  );
}

/** Khối topping của dialog POS: mỗi topping một bộ tăng giảm số phần (tối đa theo cấu hình); topping đang tắt hiện mờ chữ "Hết". */
export function ExtrasBlock({ extras, qty, onChange, testPrefix = "preview" }: { extras: ItemExtraLink[]; qty: Record<string, number>; onChange: (extraId: string, qty: number) => void; testPrefix?: string }) {
  if (!extras.length) return null;
  return (
    <div data-testid={`${testPrefix}-extras`} style={{ display: "grid", gap: 2 }}>
      <GroupTitle name="Topping" />
      {extras.map((e) => {
        const value = qty[e.extraId] ?? 0;
        return (
          <div key={e.extraId} data-testid={`${testPrefix}-extra-${e.extraId}`} data-qty={value} style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0", opacity: e.libraryActive ? 1 : 0.4 }}>
            <span style={{ flex: 1, fontSize: 14 }}>{`${e.name}  (+${formatVnd(e.price)})`}</span>
            {e.libraryActive ? (
              <QtyStepper size="sm" value={value} min={0} max={e.maxQuantity} testId={`${testPrefix}-extra-${e.extraId}`} onChange={(q) => onChange(e.extraId, q)} />
            ) : (
              <span style={{ fontSize: 12, color: palette.textSubtle }}>Hết</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

const rowReset = { display: "flex", alignItems: "center", gap: 10, width: "100%", border: "none", background: "transparent", textAlign: "left", fontSize: 14, color: "inherit" } as const;
const buttonBase = { display: "inline-flex", alignItems: "center", gap: 4, minHeight: 42, padding: "0 16px", borderRadius: 8, fontWeight: 600, fontSize: 14 } as const;

/** Tên nhóm đậm, quy tắc chọn chữ nhỏ mờ bên cạnh (GroupTitle của app). */
export function GroupTitle({ name, hint }: { name: string; hint?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: 6, marginTop: 8, marginBottom: 2 }}>
      <span style={{ fontSize: 16, fontWeight: 700 }}>{name}</span>
      {hint && <span style={{ fontSize: 12, color: palette.textSubtle }}>· {hint}</span>}
    </div>
  );
}

/** Ảnh món bên trái tên (DialogItemImage của app); chưa có ảnh thì khung rỗng có biểu tượng. */
export function DialogItemImage({ url, size = 64 }: { url: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.16), flexShrink: 0, background: palette.paper } as const;
  if (!url || failed) {
    return (
      <div style={{ ...box, display: "grid", placeItems: "center" }}>
        <UtensilsCrossed size={Math.round(size * 0.38)} strokeWidth={1.4} color={palette.textSubtle} />
      </div>
    );
  }
  return <img src={url} alt="" onError={() => setFailed(true)} style={{ ...box, objectFit: "cover" }} />;
}

/** Bộ tăng giảm của app (Stepper): hai nút vuông bo 8 viền mảnh, số ở giữa. */
export function QtyStepper({ value, min, max, onChange, size = "md", testId }: { value: number; min: number; max: number; onChange: (v: number) => void; size?: "md" | "sm"; testId: string }) {
  const s = size === "sm" ? 30 : 36;
  const step = (delta: number, icon: ReactNode, label: string, disabled: boolean, id: string) => (
    <button
      type="button"
      aria-label={label}
      data-testid={`${testId}-${id}`}
      disabled={disabled}
      onClick={() => onChange(value + delta)}
      style={{
        width: s,
        height: s,
        display: "grid",
        placeItems: "center",
        borderRadius: 8,
        border: `1px solid ${palette.line}`,
        background: "transparent",
        color: palette.ink,
        opacity: disabled ? 0.3 : 1,
        cursor: disabled ? "not-allowed" : "pointer",
        padding: 0,
      }}
    >
      {icon}
    </button>
  );
  return (
    <div style={{ display: "flex", alignItems: "center", width: size === "sm" ? 96 : 116, justifyContent: "space-between" }}>
      {step(-1, <Minus size={14} />, "Bớt", value <= min, "minus")}
      <span style={{ fontSize: size === "sm" ? 15 : 17, minWidth: 20, textAlign: "center" }}>{value}</span>
      {step(1, <Plus size={14} />, "Thêm", value >= max, "plus")}
    </div>
  );
}
