/**
 * Module cash_drawer — két tiền mặt theo quầy (Store Manager) và theo chuỗi (Brand Manager). Két gắn với quầy, không có ca: số dư chạy liên tục,
 * mỗi lần Thu ngân chốt két mở một kỳ đối soát mới. Sổ chỉ ghi thêm, không sửa số đã chốt.
 * Cờ `VITE_API_CASH_DRAWER=mock` dùng dữ liệu mẫu trong trình duyệt.
 */
import { defineApi } from "../../define";
import { cashDrawerMock } from "./mock";
import { cashDrawerReal } from "./real";

export type MovementKind = "SALE" | "REFUND" | "CASH_IN" | "CASH_OUT";
export type CashReason = "OPERATING" | "SAFE_DROP" | "CHANGE_FLOAT" | "BACKFILL" | "OTHER";
export type VarianceStatus = "OK" | "NEEDS_EXPLANATION" | "EXPLAINED" | "RESOLVED";
export type Resolution = "BACKFILL" | "STAFF_COMPENSATION" | "ACCEPT_LOSS" | "REJECT";

export interface DrawerTotals {
  sales: number;
  refunds: number;
  cashIn: number;
  cashOut: number;
  expected: number;
}

export interface DrawerMovement {
  id: string;
  kind: MovementKind;
  amount: number;
  at: string;
  actorName: string | null;
  orderCode: string | null;
  callNumber: number | null;
  reason: CashReason | null;
  note: string | null;
}

export interface DrawerStation {
  id: string;
  name: string;
  /** Chưa khởi tạo két: Store Manager khai báo tiền ban đầu trước khi quầy dùng tiền mặt. */
  initialized: boolean;
  periodStartedAt: string | null;
  openingAmount: number;
  /** Mức để lại mặc định khi chốt két ở quầy này. */
  defaultKeep: number;
  totals: DrawerTotals | null;
  activityCount: number;
  /** Thu ngân đã đếm lần 1 bị lệch, đang chờ đếm lại. */
  recountPending: boolean;
  /** Dự kiến trong két dưới mức tiền lẻ tối thiểu. */
  lowFloat: boolean;
}

export interface DrawerCount {
  id: string;
  stationId: string;
  stationName: string;
  countedAt: string;
  countedBy: string | null;
  /** Store Manager tự đứng quầy và chốt → không được tự duyệt chênh lệch, chuyển Brand Manager. */
  countedBySelf: boolean;
  expected: number;
  counted: number;
  variance: number;
  attempts: { attempt: number; amount: number }[];
  /** null khi Thu ngân đã đếm nhưng chưa chọn số để lại. */
  kept: number | null;
  handover: number | null;
  closed: boolean;
  /** Số tiền Store Manager đếm được khi nhận tiền nộp về; null = chưa nhận. */
  handoverReceived: number | null;
  handoverReceivedAt: string | null;
  handoverReceivedBy: string | null;
  varianceStatus: VarianceStatus;
  explanation: string | null;
  resolution: Resolution | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
}

/** Khoản chi vượt hạn mức của Thu ngân, chờ Store Manager duyệt. */
export interface DrawerRequest {
  id: string;
  stationId: string;
  stationName: string;
  kind: "CASH_IN" | "CASH_OUT";
  reason: CashReason;
  requestedAt: string;
  requestedBy: string | null;
  amount: number;
  note: string;
}

export interface DrawerPolicy {
  blindCount: boolean;
  defaultKeep: number;
  cashierSpendLimit: number;
  autoAcceptVariance: number;
  recountThreshold: number;
  /** Dự kiến trong két dưới mức này thì báo sắp hết tiền lẻ. */
  minChangeFloat: number;
}

export interface CashDrawerOverview {
  policy: DrawerPolicy;
  stations: DrawerStation[];
  counts: DrawerCount[];
  requests: DrawerRequest[];
}

export interface DrawerActivities {
  periodStartedAt: string;
  openingAmount: number;
  totals: DrawerTotals;
  movements: DrawerMovement[];
}

/** Brand Manager lọc lần chốt: chờ Brand Manager (Store Manager tự chốt), còn chênh lệch, tất cả. */
export type ChainCountFilter = "escalated" | "open" | "all";

export interface ChainBranchDrawers {
  id: string;
  name: string;
  stationCount: number;
  /** Số quầy đã khởi tạo két. */
  drawerCount: number;
  cashInDrawers: number;
  /** Két chưa chốt hơn 1 ngày. */
  overdueCount: number;
  /** Két sắp hết tiền lẻ. */
  lowFloatCount: number;
  openVariances: number;
  /** Chênh lệch của lần Store Manager tự chốt: chỉ Brand Manager xử lý được. */
  escalated: number;
  handoverPendingCount: number;
  handoverPendingAmount: number;
}

export interface ChainDrawerCount extends DrawerCount {
  branchId: string;
  branchName: string;
  escalated: boolean;
  resolvedByBrandManager: boolean;
}

export interface ChainCashDrawerOverview {
  policy: DrawerPolicy;
  /** Chuỗi chưa đặt chính sách riêng, đang dùng mặc định. */
  policyIsDefault: boolean;
  defaultPolicy: DrawerPolicy;
  policyUpdatedAt: string | null;
  branches: ChainBranchDrawers[];
  counts: ChainDrawerCount[];
}

export interface CashDrawerApi {
  /** Két của mọi quầy đang hoạt động trong chi nhánh, 100 lần chốt gần nhất và yêu cầu chờ duyệt. */
  getOverview(): Promise<CashDrawerOverview>;
  /** Giao dịch tiền mặt trong kỳ hiện tại của một quầy. */
  getActivities(stationId: string): Promise<DrawerActivities>;
  /** 409 nếu quầy đã có két. */
  initDrawer(stationId: string, openingAmount: number, defaultKeep?: number): Promise<void>;
  updateKeep(stationId: string, defaultKeep: number): Promise<void>;
  /** Nạp tiền lẻ (CASH_IN · CHANGE_FLOAT) hoặc rút cất két sắt (CASH_OUT · SAFE_DROP); 400 nếu rút quá số dự kiến. */
  addMovement(stationId: string, input: { kind: "CASH_IN" | "CASH_OUT"; reason: CashReason; amount: number; note: string }): Promise<void>;
  /** Từ chối phải có ghi chú. */
  reviewRequest(movementId: string, approve: boolean, note?: string): Promise<void>;
  receiveHandover(countId: string, receivedAmount: number): Promise<void>;
  /** 403 nếu chính Store Manager là người chốt lần này. */
  resolveCount(countId: string, resolution: Resolution, note: string): Promise<void>;

  // ── Brand Manager (`/restaurant-chains/:chainId/cash-drawers`) ──
  /** Chính sách, tình hình két từng chi nhánh và tối đa 100 lần chốt theo bộ lọc. */
  getChainOverview(chainId: string, query: { filter: ChainCountFilter; branchId?: string }): Promise<ChainCashDrawerOverview>;
  /** Áp dụng cho mọi chi nhánh của chuỗi; 400 nếu ngưỡng đếm lại nhỏ hơn mức tự chấp nhận. */
  updateChainPolicy(chainId: string, policy: DrawerPolicy): Promise<void>;
  /** Xử lý chênh lệch của bất kỳ lần chốt nào trong chuỗi; 409 nếu không còn chênh lệch mở. */
  resolveChainCount(chainId: string, countId: string, resolution: Resolution, note: string): Promise<void>;
}

export const cashDrawerApi = defineApi<CashDrawerApi>("cash_drawer", { real: cashDrawerReal, mock: cashDrawerMock });
