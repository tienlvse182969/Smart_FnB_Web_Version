 /**
 * Cờ theo TỪNG MODULE: `VITE_API_<MODULE>=real|mock`.
 * Mặc định: module BE đã có và web đã nối → real; còn lại → mock. In bảng ra console ở chế độ dev.
 * Đổi cờ không đòi sửa màn hình vì màn hình chỉ gọi interface của module.
 */

export const API_MODULES = [
  "auth",
  "branch",
  "report",
  "plan",
  "menu",
  "options",
  "extras",
  "combos",
  "branch_prices",
  "branch_options",
  "branding",
  "account",
  "stations",
  "order",
  "manager_report",
  "admin",
  "payos",
  "posters",
  "ledger",
  "receipt_settings",
  "cash_drawer",
] as const;

export type ApiModule = (typeof API_MODULES)[number];
export type ApiMode = "real" | "mock";

/** Mặc định theo BAN-GIAO mục 7, giới hạn giai đoạn 2: chỉ auth, branch, report (và hạn mức của plan) là real. */
export const DEFAULT_MODES: Record<ApiModule, ApiMode> = {
  auth: "real",
  branch: "real",
  report: "real",
  plan: "real",
  menu: "real",
  options: "real",
  extras: "real",
  combos: "real",
  branch_prices: "real",
  branch_options: "real",
  branding: "real",
  account: "real",
  stations: "real",
  order: "real",
  manager_report: "real",
  admin: "real",
  payos: "real",
  posters: "real",
  ledger: "real",
  receipt_settings: "real",
  cash_drawer: "real",
};

/** Ghi chú cho bảng cờ: vì sao module đang ở chế độ đó. */
export const FLAG_NOTES: Record<ApiModule, string> = {
  auth: "real: login/refresh/logout, POST /auth/setup-password (link lời mời), POST /auth/change-password. BE chưa có cập nhật hồ sơ cá nhân (CM-02)",
  branch: "real",
  report: "real (OW-08): 6 endpoint /reports/* (comparison, timeseries, top-items, payment-methods, top-combos, top-toppings), chỉ OWNER; phạm vi ≥ 2 chi nhánh cần gói có so sánh (403 PLAN_FEATURE_NOT_ENABLED). BE chưa trả: người hoàn (BR-50) — chờ BE",
  plan: "real: trạng thái, hạn dùng, hạn mức, cờ nhận diện/so sánh nhiều chi nhánh (BE plan-quota.service.ts). BE không có cờ AI",
  menu: "real (danh mục + món + gán chi nhánh, giai đoạn 4.2); tuỳ chọn món ở module options (real từ 6.3)",
  options: "real (OW-03): CRUD nhóm/tuỳ chọn, mặc định, xem trạng thái theo chi nhánh và gắn nhóm vào món; cần deploy BE và migration mới",
  extras: "real (OW-15): thư viện topping /restaurant-chains/{id}/menu/extras (BE chỉ tắt, không xoá thật) và topping theo món /menu/items/{id}/extras; mock = VITE_API_EXTRAS=mock",
  combos: "real (OW-14, OW-04): /restaurant-chains/{id}/combos (GET, POST, PATCH, DELETE) và PUT …/{id}/branches. BE chưa có API tải ảnh combo nên web không đặt ảnh; mock = VITE_API_COMBOS=mock",
  branch_prices: "real (OW-16): GET/PUT /restaurant-chains/{id}/branch-prices (ma trận món + combo, lưu ≤ 500 ô trong một giao dịch, null = về giá chuỗi); Store Manager xem qua GET /branches/{id}/menu và GET /branch-combos; mock = VITE_API_BRANCH_PRICES=mock",
  branch_options: "real (5.7c): Manager bật/tắt tuỳ chọn tại chi nhánh qua GET/PATCH /manager/menu-options; chi nhánh lấy từ JWT",
  branding: "real (6.4, OW-07): GET/PUT/DELETE restaurant-chains/{id}/branding + POST …/branding/logo (multipart); BE chưa có isCustom/version (#39) và chưa chặn theo gói (#33) nên web tự suy và tự khoá; mock = VITE_API_BRANDING=mock",
  account: "real (7.4c): Owner quản Manager qua /employees (list, tạo bằng lời mời, khoá, gửi lại email, chuyển chi nhánh); Manager quản Cashier/Barista qua /manager/staff* (#24: list, tạo bằng email, sửa họ tên/điện thoại, khoá/mở kèm lý do, gửi lại email kích hoạt kèm lý do); mock = VITE_API_ACCOUNT=mock",
  stations: "real (5.5): GET/POST /stations; đổi tên, ngừng dùng, sửa máy in chờ BE (#27); ghép/thu hồi thiết bị ở 5.6",
  order: "real: GET /manager/orders và /manager/orders/:id (BM-04); POST /payments/:id/confirm và xử lý đơn cần xử lý qua POST /manager/orders/:id/attention/{refund,resume-items,resolve} (BM-05, hoàn tiền mặt); duyệt/từ chối yêu cầu hoàn của Thu ngân qua /manager/refund-approval-requests (BM-06). BE đã gỡ POST /manager/orders/:id/cancel-paid; web không gọi GET /refunds và POST /refunds/:id/complete (hoàn tiền chuyển khoản đã cắt, mục 16); mock = VITE_API_ORDER=mock",
  manager_report: "real (7.3, BM-03): GET /manager/reports (từ/đến theo ngày giờ Việt Nam, kỳ ngày/tuần/tháng, top 10), chỉ đọc; tách khỏi `report` của Owner (/reports/*); mock = VITE_API_MANAGER_REPORT=mock",
  admin: "real: hồ sơ đăng ký, gói dịch vụ, doanh nghiệp, tài khoản Platform Staff, hoá đơn thuê bao. Doanh thu nền tảng và hoá đơn thuê bao (PA-06): BE có `GET /admin/platform-revenue`, `/admin/platform-billing/invoices` (chỉ ADMIN) từ BE `28afe57`; web gọi thẳng qua `adminAnalyticsApi` (không có bản mock)",
  payos: "real (6.5, đủ #40 từ 6.10): GET/PUT/DELETE /restaurant-chains/:id/payos-channel; PUT xác minh với PayOS, cần PAYOS_MASTER_KEY và PAYOS_WEBHOOK_BASE_URL trên BE",
  posters: "real (OW-11): GET/POST/PATCH/DELETE restaurant-chains/{id}/display-posters (chỉ OWNER). Web theo đặc tả BR-51/52: tối đa 6 ảnh, ≤ 5 MB, tên ≤ 50, xoay 8 giây cố định; BE cho tới 10 ảnh, tên 120, thời lượng 3–60 giây. BE không có đổi ảnh tại chỗ; mock = VITE_API_POSTERS=mock",
  receipt_settings: "real (BM-08): GET/PUT /manager/receipt-settings (chi nhánh lấy từ JWT, chỉ MANAGER): tên/mật khẩu wifi, link đánh giá Google Maps in thành QR, lời nhắn cuối hoá đơn; mock = VITE_API_RECEIPT_SETTINGS=mock giữ trong bộ nhớ tab",
  cash_drawer: "real: /manager/cash-drawers (chi nhánh lấy từ JWT, chỉ MANAGER): két theo quầy, khởi tạo, nạp tiền lẻ, rút cất két sắt, duyệt khoản chi vượt hạn mức, nhận tiền nộp về, xử lý chênh lệch; mock = VITE_API_CASH_DRAWER=mock dữ liệu mẫu trong bộ nhớ tab",
  ledger: "real (BM-07, mục 32): GET /branches/{id}/cash-ledger (Store Manager, Brand Manager) và /restaurant-chains/{id}/cash-ledger (Brand Manager), query from/to; chỉ đọc. lọc direction/paymentMethod/cashierId, phân trang, 5 tổng và tổng theo chi nhánh do BE tính (BE 2491dce); mock = VITE_API_LEDGER=mock chỉ trả sổ rỗng",
};

type Env = Record<string, string | undefined>;

/** Đọc cờ từ env. Giá trị lạ bị bỏ qua (dùng mặc định) và cảnh báo qua `warn`. */
export function resolveModes(env: Env, warn: (msg: string) => void = () => {}): Record<ApiModule, ApiMode> {
  const out = { ...DEFAULT_MODES };
  for (const name of API_MODULES) {
    const raw = env[`VITE_API_${name.toUpperCase()}`]?.trim().toLowerCase();
    if (!raw) continue;
    if (raw === "real" || raw === "mock") out[name] = raw;
    else warn(`VITE_API_${name.toUpperCase()}="${raw}" không hợp lệ (real|mock) — dùng mặc định "${DEFAULT_MODES[name]}".`);
  }
  return out;
}

export const MODES: Record<ApiModule, ApiMode> = resolveModes(
  import.meta.env as unknown as Env,
  (msg) => console.warn(`[api] ${msg}`),
);

export function modeOf(module: ApiModule): ApiMode {
  return MODES[module];
}

/** Bảng cờ hiện tại, dạng mảng dòng — dùng để in và để test. */
export function flagTable(modes: Record<ApiModule, ApiMode> = MODES) {
  return API_MODULES.map((module) => ({
    module,
    env: `VITE_API_${module.toUpperCase()}`,
    mode: modes[module],
    note: FLAG_NOTES[module],
  }));
}

/**
 * Cờ TÍNH NĂNG của màn công khai (không phải module API; quyết định 91–92). Mặc định TẮT: route không đăng ký nên đường dẫn ra như route
 * lạ (về trang chủ), không còn link nào trỏ tới. Bật bằng `VITE_FEATURE_<TÊN>=true` ở dòng lệnh/CI. Mã của nhóm vẫn nguyên, chỉ không nối vào router.
 */
export interface RouteFlags {
  /** `/t/:token` — trang theo dõi đơn công khai ("thẻ rung ảo"); nhóm tạm hoãn 08–10/10. Env: `VITE_FEATURE_ORDER_TRACKING`. */
  orderTracking: boolean;
  /** `/display/customer` — màn hình phía khách bản web; đặc tả giao FE-M (repo mobile backscreen). Env: `VITE_FEATURE_WEB_CUSTOMER_DISPLAY`. */
  webCustomerDisplay: boolean;
}

export function resolveRouteFlags(env: Env): RouteFlags {
  const on = (name: string) => env[name]?.trim().toLowerCase() === "true";
  return {
    orderTracking: on("VITE_FEATURE_ORDER_TRACKING"),
    webCustomerDisplay: on("VITE_FEATURE_WEB_CUSTOMER_DISPLAY"),
  };
}

export const ROUTE_FLAGS: RouteFlags = resolveRouteFlags(import.meta.env as unknown as Env);

let printed = false;

/** In bảng cờ ra console, đúng một lần, chỉ khi chạy `vite dev`. */
export function printFlagTable(): void {
  if (printed || !import.meta.env.DEV) return;
  printed = true;
  console.groupCollapsed("[api] cờ module (real|mock)");
  console.table(flagTable());
  console.groupEnd();
}
