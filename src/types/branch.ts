/** Kiểu dữ liệu Chi nhánh. */

/** Trạng thái hoạt động của chi nhánh. */
export type BranchStatus = "open" | "closed" | "suspended";

/** Chi nhánh thuộc một tenant. */
export type Branch = {
  id: string;
  tenantId: string;
  name: string;
  address: string;
  /** Số điện thoại chi nhánh. */
  phone: string;
  /** Giờ mở cửa dạng "HH:MM". */
  openTime: string;
  /** Giờ đóng cửa dạng "HH:MM". */
  closeTime: string;
  status: BranchStatus;
  /** Ảnh đại diện chi nhánh (URL tuyệt đối); chưa có thì rỗng. */
  imageUrl?: string | null;
};


// ---------------------------------------------------------------------------
// Kiểu dữ liệu API chuỗi/chi nhánh — bám response thật của backend (api/v1).
// Swagger không khai báo schema cho response 200 của nhóm này; các trường lấy từ
// payload thực tế đã kiểm chứng.
// ---------------------------------------------------------------------------

export type ApiBranchStatus = "ACTIVE" | "INACTIVE" | "MAINTENANCE";

export interface ApiChainRef {
  id: string;
  code: string;
  name: string;
  status: string;
}

export interface ApiBranch {
  id: string;
  chainId: string;
  code: string;
  name: string;
  phone: string | null;
  email: string | null;
  addressLine1: string;
  addressLine2: string | null;
  ward: string | null;
  district: string | null;
  city: string;
  country: string | null;
  timezone: string | null;
  status: ApiBranchStatus;
  /** Đường dẫn tương đối `/uploads/branches/…` (hoặc URL ngoài); thiếu/null = chưa có ảnh (BE cũ không trả trường này). */
  imageUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  chain: ApiChainRef;
}

export interface ApiOperatingHour {
  dayOfWeek: number;
  openTime: string | null;
  closeTime: string | null;
  isClosed: boolean;
}

export interface ApiSpecialHour {
  date: string;
  openTime: string | null;
  closeTime: string | null;
  isClosed: boolean;
  note: string | null;
}

export type ApiBranchAreaType = "DINING" | "KITCHEN" | "BAR" | "CASHIER" | "PICKUP";
export type ApiBranchAreaStatus = "ACTIVE" | "INACTIVE";

export interface ApiBranchArea {
  id: string;
  branchId: string;
  code: string;
  name: string;
  type: ApiBranchAreaType;
  floor: number;
  status: ApiBranchAreaStatus;
}

export type ApiHourInput = { isClosed: boolean; openTime?: string; closeTime?: string };
export type ApiSpecialHourInput = ApiHourInput & { note?: string };
export type ApiBranchAreaInput = Pick<ApiBranchArea, "code" | "name" | "type" | "floor">;

export interface ApiBranchDetail extends ApiBranch {
  operatingHours: ApiOperatingHour[];
  specialHours: ApiSpecialHour[];
  areas: ApiBranchArea[];
}

export interface ApiPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthlyPrice: string;
  maxBranches: number;
  maxAccounts: number;
  /** Cờ tính năng của gói, `GET /restaurant-chains` → `subscription.plan` (BE `dfe8100`). Thiếu = BE cũ → suy từ mã gói. */
  brandingEnabled?: boolean;
  multiBranchComparisonEnabled?: boolean;
}

export interface ApiQuota {
  /** `tables` là dữ liệu v7 BE còn trả; web LỌC BỎ khi dựng hạn mức (`plan/real.ts`, test `bỏ "tables"`), không bao giờ hiện. */
  resource: "branches" | "accounts" | "tables";
  used: number;
  limit: number;
  remaining: number;
}

/**
 * Gói đang dùng của một chuỗi, BE `de4f55c` (`plan-quota.service.ts` `getSubscriptionSnapshot`): `GET /restaurant-chains` (Owner, trường
 * `subscription`) và `GET /restaurant-chains/:chainId/subscription` (Owner, Manager, bọc trong `{ subscription }`). `status` là enum
 * `BusinessSubscriptionStatus` (`ACTIVE` | `SUSPENDED` | `EXPIRED`; BE tự đổi `ACTIVE` quá hạn thành `EXPIRED`). BE cũ không có `status`/`expiresAt`.
 */
export interface ApiSubscription {
  status?: string;
  expiresAt?: string;
  plan: ApiPlan;
  nextPlan?: ApiPlan | null;
  quotas: ApiQuota[];
  /** Hạn mức và cờ tính năng ĐANG CÓ HIỆU LỰC (kỳ đã trả chứa thời điểm hiện tại, BE v17.1). */
  effective?: {
    source: "PERIOD" | "PLAN";
    planCode: string;
    planName: string;
    extraBranches: number;
    accountPacks: number;
    branchLimit: number;
    accountLimit: number;
    brandingEnabled: boolean;
    multiBranchComparisonEnabled: boolean;
    periodStartsAt: string;
    periodEndsAt: string;
  };
  accountUsage?: { owners: number; employees: number; pendingInvitations: number };
  nextRegistration?: { registeredByRole: string | null; registeredAt: string | null } | null;
  pendingStartsAt?: string | null;
}

export interface ApiChain {
  id: string;
  code: string;
  name: string;
  logoUrl: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  taxCode: string | null;
  headquartersAddress: string | null;
  timezone: string | null;
  currency: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  _count: { branches: number };
  subscription: ApiSubscription | null;
}

export interface CreateBranchInput {
  /** Không gửi: BE tự sinh mã chi nhánh (CN-XXXXXX). */
  code?: string;
  name: string;
  addressLine1: string;
  city: string;
  phone?: string;
  email?: string;
  addressLine2?: string;
  ward?: string;
  district?: string;
  country?: string;
  timezone?: string;
  openTime?: string;
  closeTime?: string;
  /** Bán ngay toàn bộ món và combo của chuỗi ở chi nhánh mới (BE `assignWholeMenu`, chỉ lúc tạo). */
  assignWholeMenu?: boolean;
}

export type UpdateBranchInput = Partial<Omit<CreateBranchInput, "openTime" | "closeTime" | "assignWholeMenu">>;
