/** Hằng và hàm dùng chung còn lại sau khi gỡ dữ liệu mock v7. */
import type { RoleKey } from "./types";

/** Nhãn và mô tả phạm vi chung của từng vai trò (không chứa tên doanh nghiệp/chi nhánh cụ thể). */
export const roleMeta: Record<RoleKey, { label: string; scope: string }> = {
  admin: { label: "Quản trị viên", scope: "Nền tảng" },
  "platform-staff": { label: "Nhân viên hỗ trợ", scope: "Nền tảng" },
  // Nhãn đã nói rõ phạm vi nên không có dòng phạm vi riêng (tránh lặp "Toàn chuỗi · Toàn chuỗi").
  owner: { label: "Quản lý toàn chuỗi", scope: "" },
  manager: { label: "Quản lý chi nhánh", scope: "Một chi nhánh" },
  cashier: { label: "Thu ngân", scope: "Ứng dụng tablet" },
  barista: { label: "Pha chế", scope: "Ứng dụng tablet" },
};

export const money = (v: number) =>
  v.toLocaleString("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
