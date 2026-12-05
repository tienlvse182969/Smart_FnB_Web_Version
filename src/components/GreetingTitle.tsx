import { roleMeta } from "../data";
import { useAppStore } from "../store";
import { palette } from "../theme";

/** Lời chào theo giờ: 5–10h sáng, 11–12h trưa, 13–17h chiều, còn lại tối. */
export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 11) return "Chào buổi sáng";
  if (hour >= 11 && hour < 13) return "Chào buổi trưa";
  if (hour >= 13 && hour < 18) return "Chào buổi chiều";
  return "Chào buổi tối";
}

/**
 * Tiêu đề lớn đầu trang Tổng quan: "Chào buổi sáng! <tên tài khoản>". Admin luôn hiện nhãn vai trò
 * "Quản trị viên" (tài khoản nền tảng không có hồ sơ họ tên); các vai trò khác dùng tên của tài khoản đang đăng nhập.
 */
export default function GreetingTitle({ now = new Date() }: { now?: Date }) {
  const user = useAppStore((s) => s.currentUser);
  const name = user?.role === "admin" ? roleMeta.admin.label : user?.name || (user ? roleMeta[user.role].label : "");
  return (
    <div
      data-testid="greeting-title"
      style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.25, color: palette.ink, marginBottom: 16, overflowWrap: "anywhere" }}
    >
      {greetingFor(now.getHours())}!{name ? ` ${name}` : ""}
    </div>
  );
}
