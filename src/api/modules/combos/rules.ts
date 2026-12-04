/**
 * Quy tắc combo (BR-77, BR-78) cùng ngưỡng với BE (`combos.dto.ts`, `validateCombo` trong `combos.service.ts`) — MỘT nguồn cho form, real và mock.
 * Các hàm thuần, có test ở `combos.test.ts`.
 */
import type { Combo, ComboComponent, ComboInput, ComboOptionRule, MenuItem } from "../../../types";

export const MAX_COMBO_NAME = 150;
export const MAX_COMBO_DESCRIPTION = 2000;
export const MAX_COMBO_IMAGE_URL = 500;
export const MAX_COMPONENT_NAME = 100;
export const MIN_COMPONENTS = 2;
export const MAX_COMPONENTS = 6;
export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 5;
export const MIN_VARIANTS = 2;
export const MAX_VARIANTS = 10;
export const MAX_COMBO_PRICE = 99_999_999_999;

const wholeVnd = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_COMBO_PRICE;

/** Mọi lỗi của một thành phần (rỗng = hợp lệ). `label` để nêu vị trí, ví dụ "Thành phần 2". */
export function componentProblems(component: ComboComponent, label: string): string[] {
  const out: string[] = [];
  if (component.type === "CHOICE" && !component.name.trim()) out.push(`${label}: nhập tên nhóm`);
  if (component.name.length > MAX_COMPONENT_NAME) out.push(`${label}: tên tối đa ${MAX_COMPONENT_NAME} ký tự`);
  if (!Number.isInteger(component.quantity) || component.quantity < MIN_QUANTITY || component.quantity > MAX_QUANTITY) {
    out.push(`${label}: số lượng từ ${MIN_QUANTITY} đến ${MAX_QUANTITY}`);
  }
  const { choices } = component;
  if (component.type === "FIXED" && choices.length !== 1) out.push(`${label}: món cố định cần đúng 1 món`);
  if (component.type === "CHOICE" && (choices.length < MIN_VARIANTS || choices.length > MAX_VARIANTS)) {
    out.push(`${label}: nhóm biến thể cần từ ${MIN_VARIANTS} đến ${MAX_VARIANTS} món`);
  }
  if (choices.some((c) => !c.menuItemId)) out.push(`${label}: chọn món cho mọi dòng`);
  const ids = choices.map((c) => c.menuItemId).filter(Boolean);
  if (new Set(ids).size !== ids.length) out.push(`${label}: một món chỉ xuất hiện một lần trong nhóm`);
  if (choices.filter((c) => c.isDefault).length !== 1) out.push(`${label}: chọn đúng 1 món mặc định`);
  if (choices.some((c) => !wholeVnd(c.surcharge))) out.push(`${label}: phụ thu là số nguyên đồng, từ 0 trở lên`);
  return out;
}

/** Mọi lỗi của combo (rỗng = hợp lệ). Combo không chứa combo khác: thành phần chỉ chọn được món lẻ (BR-77). */
export function comboProblems(input: Pick<ComboInput, "name" | "categoryId" | "price" | "components"> & { description?: string | null; imageUrl?: string | null }): string[] {
  const out: string[] = [];
  const name = input.name.trim();
  if (!name) out.push("Nhập tên combo");
  if (name.length > MAX_COMBO_NAME) out.push(`Tên combo tối đa ${MAX_COMBO_NAME} ký tự`);
  if (!input.categoryId) out.push("Chọn danh mục hiển thị trên POS");
  if (!wholeVnd(input.price)) out.push("Giá combo là số nguyên đồng, từ 0 trở lên");
  if ((input.description?.length ?? 0) > MAX_COMBO_DESCRIPTION) out.push(`Mô tả tối đa ${MAX_COMBO_DESCRIPTION} ký tự`);
  if ((input.imageUrl?.length ?? 0) > MAX_COMBO_IMAGE_URL) out.push(`Địa chỉ ảnh tối đa ${MAX_COMBO_IMAGE_URL} ký tự`);
  if (input.components.length < MIN_COMPONENTS || input.components.length > MAX_COMPONENTS) {
    out.push(`Combo cần từ ${MIN_COMPONENTS} đến ${MAX_COMPONENTS} thành phần`);
  }
  input.components.forEach((component, index) => out.push(...componentProblems(component, `Thành phần ${index + 1}`)));
  return out;
}

/** Món mặc định của thành phần, hoặc undefined nếu chưa chọn. */
const defaultChoice = (component: ComboComponent) => component.choices.find((c) => c.isDefault);

/**
 * Giá mua lẻ theo giá chuỗi (mục 26.2): Σ (giá chuỗi của món mặc định × số lượng thành phần). KHÔNG cộng phụ thu: phụ thu thuộc phía combo
 * (xem `defaultSurchargeTotal`). Món chưa chọn/không tìm thấy bỏ qua. Chỉ để hiển thị so sánh, không chặn lưu.
 */
export function retailTotal(components: ComboComponent[], priceOf: (menuItemId: string) => number | undefined): number {
  return components.reduce((sum, component) => {
    const choice = defaultChoice(component);
    const price = choice ? priceOf(choice.menuItemId) : undefined;
    return price !== undefined ? sum + component.quantity * price : sum;
  }, 0);
}

/** Phụ thu của các món mặc định × số lượng thành phần: cộng vào phía combo khi so sánh với mua lẻ (mục 26.2). */
export function defaultSurchargeTotal(components: ComboComponent[]): number {
  return components.reduce((sum, component) => sum + component.quantity * (defaultChoice(component)?.surcharge ?? 0), 0);
}

/** Món thành phần đang tắt cấp chuỗi (cảnh báo cạnh thành phần). Trả tên món, theo thứ tự thành phần. */
export function disabledChoiceItems(component: ComboComponent, items: Pick<MenuItem, "id" | "name" | "isActive">[]): string[] {
  return component.choices.flatMap((choice) => {
    const item = items.find((x) => x.id === choice.menuItemId);
    return item && !item.isActive ? [item.name] : [];
  });
}

/**
 * BR-78: combo không hiện trên POS ở chi nhánh nếu món cố định chưa được gán cho chi nhánh, hoặc nhóm biến thể chưa có món nào được gán.
 * Trả danh sách lý do (rỗng = bán được ở chi nhánh về mặt gán món).
 */
export function branchGapReasons(
  components: ComboComponent[],
  items: Pick<MenuItem, "id" | "name" | "branches">[],
  branchId: string,
): string[] {
  const assigned = (menuItemId: string) =>
    items.find((x) => x.id === menuItemId)?.branches.some((b) => b.branchId === branchId && b.isEnabled) ?? false;
  const nameOf = (menuItemId: string) => items.find((x) => x.id === menuItemId)?.name ?? "món đã bị xoá";
  const out: string[] = [];
  for (const component of components) {
    if (component.type === "FIXED") {
      const choice = component.choices[0];
      if (choice && !assigned(choice.menuItemId)) out.push(`chưa gán món "${nameOf(choice.menuItemId)}"`);
    } else if (!component.choices.some((c) => assigned(c.menuItemId))) {
      out.push(`nhóm "${component.name}" chưa có món nào được gán`);
    }
  }
  return out;
}

/** Nhóm tuỳ chọn đang bật của một món, đủ để đặt quy tắc combo. */
export type ItemOptionGroup = { code: string; name: string; required: boolean; options: { code: string; name: string }[] };

const sameCode = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();

/**
 * Nhóm tuỳ chọn dùng chung cho mọi món của thành phần (khớp theo mã nhóm), với các lựa chọn mà mọi món đều có.
 * Món chưa nạp nhóm được bỏ qua; nhóm bắt buộc ở bất kỳ món nào thì coi là bắt buộc (không cho "Không áp dụng").
 */
export function commonOptionGroups(groupsByItem: Map<string, ItemOptionGroup[]>, menuItemIds: string[]): ItemOptionGroup[] {
  const lists = menuItemIds.map((id) => groupsByItem.get(id)).filter((x): x is ItemOptionGroup[] => !!x);
  if (lists.length === 0) return [];
  const [first, ...rest] = lists;
  return first.flatMap((group) => {
    const others = rest.map((list) => list.find((g) => sameCode(g.code, group.code)));
    if (others.some((g) => !g)) return [];
    return [{
      ...group,
      required: group.required || others.some((g) => g!.required),
      options: group.options.filter((o) => others.every((g) => g!.options.some((x) => x.code === o.code))),
    }];
  });
}

/** Bỏ các quy tắc không còn hợp lệ sau khi đổi món: nhóm không còn chung, lựa chọn cố định không còn, hoặc nhóm bắt buộc bị đặt "Không áp dụng". */
export function pruneOptionRules(rules: ComboOptionRule[], common: ItemOptionGroup[]): ComboOptionRule[] {
  return rules.filter((rule) => {
    const group = common.find((g) => sameCode(g.code, rule.groupCode));
    if (!group) return false;
    return rule.mode === "FIXED" ? group.options.some((o) => o.code === rule.optionCode) : !group.required;
  });
}

/** Tóm tắt một combo cho danh sách. */
export const componentCount = (combo: Pick<Combo, "components">): number => combo.components.length;
