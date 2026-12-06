import { Avatar } from "antd";
import { IdCardLanyard } from "lucide-react";
import type { ReactNode } from "react";
import { palette } from "../theme";

/**
 * Ô "Tài khoản" trong các bảng tài khoản: avatar mặc định (icon nhân viên, giống avatar ở thanh trên)
 * đứng trước tên và email. `children` hiện dưới email (vd. tag "Chưa gửi được email").
 * Không có `name` (tài khoản chỉ có email, vd. Platform Staff): email là dòng chính, đậm, không có dòng phụ.
 */
export default function AccountIdentity({ name, email, children }: { name?: ReactNode; email: string; children?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
      <Avatar
        data-testid="account-row-avatar"
        size={36}
        icon={<IdCardLanyard size={18} />}
        style={{ flexShrink: 0, background: palette.brandPrimary, color: palette.onBrand }}
      />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{name ?? email}</div>
        {name != null && <div style={{ fontSize: 12, color: palette.textSubtle, overflowWrap: "anywhere" }}>{email}</div>}
        {children}
      </div>
    </div>
  );
}
