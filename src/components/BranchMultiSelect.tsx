import { Select, Tooltip, type SelectProps } from "antd";
import { branchTitle } from "../lib/branchTitle";

type Branch = { id: string; name: string };

/** Bỏ tiền tố "Chi nhánh" khi liệt kê nhiều tên, để ô hẹp vẫn đọc được. */
const shortName = (name: string) => name.trim().replace(/^chi nhánh\s+/i, "");

/** Chữ tóm tắt các chi nhánh đã chọn: đủ hết thì "Tất cả chi nhánh", còn lại là tên theo thứ tự danh sách. */
export function branchSummary(branches: Branch[], selected: string[]): string {
  const picked = branches.filter((branch) => selected.includes(branch.id));
  if (picked.length > 1 && picked.length === branches.length) return "Tất cả chi nhánh";
  if (picked.length === 1) return branchTitle(picked[0].name);
  return picked.map((branch) => shortName(branch.name)).join(", ");
}

/**
 * Ô chọn nhiều chi nhánh cao một dòng. Thẻ mặc định của antd khi hẹp chỉ còn "+ 3 ..." nên ở đây hiện tên dạng chữ,
 * dài quá thì cắt bằng "…" và rê chuột để xem đủ. Bỏ chọn trong danh sách xổ xuống.
 */
export default function BranchMultiSelect({
  branches,
  value,
  ...rest
}: { branches: Branch[]; value: string[] } & Omit<SelectProps<string[]>, "value" | "options" | "mode" | "maxTagCount" | "maxTagPlaceholder" | "tagRender">) {
  const summary = branchSummary(branches, value);
  const names = branches.filter((branch) => value.includes(branch.id)).map((branch) => shortName(branch.name)).join(", ");
  return (
    <Select<string[]>
      {...rest}
      mode="multiple"
      value={value}
      optionFilterProp="label"
      options={branches.map((branch) => ({ value: branch.id, label: branchTitle(branch.name) }))}
      maxTagCount={0}
      maxTagPlaceholder={summary}
      tagRender={({ label }) => (
        <Tooltip title={names}>
          <span data-testid="branch-summary" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingInlineStart: 4 }}>
            {label}
          </span>
        </Tooltip>
      )}
    />
  );
}
