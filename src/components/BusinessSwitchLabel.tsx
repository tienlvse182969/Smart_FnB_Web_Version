import type { ReactNode } from "react";
import { palette } from "../theme";

/**
 * Cột "Kinh doanh" của các bảng Brand Manager: công tắc kèm chữ trạng thái đứng ngay bên cạnh
 * ("Đang kinh doanh" khi bật, "Ngừng kinh doanh" khi tắt).
 */
export default function BusinessSwitchLabel({ checked, children }: { checked: boolean; children: ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, whiteSpace: "nowrap" }}>
      {children}
      <span data-testid="business-switch-label" style={{ fontSize: 13, color: checked ? palette.success.text : palette.textMuted }}>
        {checked ? "Đang kinh doanh" : "Ngừng kinh doanh"}
      </span>
    </span>
  );
}
