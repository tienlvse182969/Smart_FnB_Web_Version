/**
 * Kiểu dùng chung của store. `AppState` là hợp của mọi slice — mỗi slice nằm
 * trong một file riêng theo domain, nhưng vẫn gộp thành MỘT `useAppStore` để
 * các hành động liên domain (đăng nhập → nạp phạm vi → nạp dữ liệu) tiếp tục
 * gọi nhau qua `get()` như trước.
 */
import type { StateCreator } from "zustand";
import type { AuthSlice } from "./slices/auth";
import type { BrandingSlice } from "./slices/branding";
import type { PlanSlice } from "./slices/plan";
import type { BranchSlice } from "./slices/branches";
import type { MenuSlice } from "./slices/menu";
import type { RefreshSlice } from "./slices/refresh";

export type ScopeStatus = "idle" | "loading" | "ready" | "error";

/** Địa chỉ gửi lên backend theo hai cấp: không còn `district`. */
export interface BranchFormData {
  /** Mã chi nhánh do hệ thống tự sinh; form không còn ô nhập. */
  code?: string;
  name: string;
  addressLine1: string;
  ward: string;
  city: string;
  phone: string;
  openTime?: string;
  closeTime?: string;
  /** Chỉ khi tạo: bán ngay toàn bộ menu và combo của chuỗi ở chi nhánh mới. */
  assignWholeMenu?: boolean;
  /** Ảnh mới chọn từ máy; tải lên sau khi chi nhánh đã lưu. */
  imageFile?: File | null;
  /** Chỉ khi sửa: xoá ảnh hiện tại (bỏ qua nếu đã chọn `imageFile`). */
  removeImage?: boolean;
}

/** Kết quả lưu chi nhánh: chi nhánh luôn đã lưu; `imageError` có mặt khi riêng bước tải/xoá ảnh bị lỗi. */
export interface BranchSaveResult {
  imageError?: unknown;
}

export type AppState = AuthSlice &
  BrandingSlice &
  PlanSlice &
  BranchSlice &
  MenuSlice &
  RefreshSlice;

/** Hàm tạo một slice — nhìn thấy toàn bộ `AppState` qua `get()`. */
export type SliceCreator<T> = StateCreator<AppState, [], [], T>;
