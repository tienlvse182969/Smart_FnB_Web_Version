/**
 * Nguồn DUY NHẤT của mã màu trong dự án (đặc tả v9 mục 10, BR-41→BR-44).
 * Luật lint `no-restricted-syntax` cấm mã màu cứng ở mọi nơi khác ngoài `src/theme/`.
 *
 * Ba họ màu, tách bạch:
 *  1. THƯƠNG HIỆU (`brand.*`) — theo doanh nghiệp, Owner đổi được. Chỉ áp cho nút chính,
 *     thanh điều hướng, liên kết, điểm nhấn.
 *  2. NGỮ NGHĨA (`semantic.*`, `status.*`) — hằng số hệ thống, thương hiệu không bao giờ ghi đè (BR-42).
 *  3. TRUNG TÍNH (`neutral.*`) — chữ, nền, đường kẻ của giao diện; cũng cố định.
 */

import { deriveAccent, deriveBrandSurface, hoverSurface } from "./brandColor";

/** Nhận diện nền tảng — dùng cho Admin, trang đăng nhập, landing và doanh nghiệp chưa/không được dùng nhận diện riêng. */
export const PLATFORM_BRAND = {
  primary: "#0a0a0a",
  primaryContrast: "#ffffff",
  /** Mục 10.2: màu nhấn mặc định là xám trung tính. */
  accent: "#6B7280",
  displayName: "Smart F&B",
} as const;

/** Nhận diện nền tảng dưới dạng token. */
const PLATFORM_SURFACE = deriveBrandSurface(PLATFORM_BRAND.primary);
const PLATFORM_ACCENT = deriveAccent(PLATFORM_BRAND.accent);
export const PLATFORM_BRAND_TOKENS: BrandTokens = {
  primary: PLATFORM_BRAND.primary,
  primaryContrast: PLATFORM_SURFACE.ink,
  surface: PLATFORM_SURFACE.surface,
  surfaceHover: hoverSurface(PLATFORM_SURFACE.surface),
  activeInk: PLATFORM_SURFACE.activeInk,
  rule: PLATFORM_SURFACE.rule,
  accent: PLATFORM_BRAND.accent,
  accentInk: PLATFORM_ACCENT.accentInk,
  accentStrong: PLATFORM_ACCENT.accentStrong,
  accentSoft: PLATFORM_ACCENT.accentSoft,
  accentChart: PLATFORM_ACCENT.accentChart,
  displayName: PLATFORM_BRAND.displayName,
  logo: undefined,
  custom: false,
};

/** Trung tính của giao diện — không đổi theo thương hiệu. */
export const NEUTRAL = {
  ink: "#1A1D21",
  surface: "#ffffff",
  paper: "#F6F6F7",
  paperSubtle: "#fafafa",
  line: "#e4e4e7",
  lineSubtle: "#f0f0f1",
  textStrong: "#52525b",
  textMuted: "#6B7280",
  /** Chữ phụ không nhạt hơn #6B7280 (đạt 4.5:1 trên nền trắng). */
  textSubtle: "#6B7280",
  /** Nền khối mã/ghi chú tối, chữ trên đó. */
  codeBg: "#0a0a0a",
  codeText: "#e4e4e7",
} as const;

/** Màu ngữ nghĩa — mỗi màu có nền nhạt, chữ, viền. */
export const SEMANTIC = {
  success: { bg: "#F6FFED", text: "#389E0D", border: "#B7EB8F" },
  warning: { bg: "#FFFBE6", text: "#AD6800", border: "#FFE58F" },
  error: { bg: "#FFF1F0", text: "#CF1322", border: "#FFA39E" },
  info: { bg: "#E6F4FF", text: "#0958D9", border: "#91CAFF" },
  neutral: { bg: "#FAFAFA", text: "#595959", border: "#D9D9D9" },
  purple: { bg: "#F9F0FF", text: "#531DAB", border: "#D3ADF7" },
  teal: { bg: "#E6FFFB", text: "#006D75", border: "#87E8DE" },
  rose: { bg: "#FFF0F6", text: "#C41D7F", border: "#FFADD2" },
} as const;

export type SemanticKey = keyof typeof SEMANTIC;

/** Ba màu trạng thái pha chế dạng đặc (đặc tả 10.5): vàng chờ, xanh xong, đỏ trễ. */
export const STATUS = {
  waiting: "#F59E0B",
  done: "#10B981",
  late: "#EF4444",
} as const;

/**
 * Màu phân loại cho biểu đồ nhiều chuỗi (vd. so sánh chi nhánh trên cùng trục, OW-08). Cố định, không theo màu thương hiệu,
 * để chi nhánh giữ cùng màu giữa các lần xem; thứ tự xen kẽ sắc độ để hai chuỗi liền nhau dễ phân biệt, kể cả người mù màu đỏ–lục.
 */
export const CHART_SERIES = [
  "#2563EB",
  "#E8710A",
  "#0F9D76",
  "#C2338F",
  "#7C5CD6",
  "#0891B2",
  "#B7791F",
  "#64748B",
] as const;

/** Bộ 8 màu chủ đạo dựng sẵn cho Owner chọn nhanh (mục 10.4 R3). */
export const BRAND_COLOR_PRESETS = [
  "#0a0a0a", // đen (mặc định)
  "#DC2626", // đỏ
  "#EA580C", // cam
  "#D97706", // vàng đất
  "#16A34A", // xanh lá
  "#0891B2", // xanh ngọc
  "#2563EB", // xanh dương
  "#7C3AED", // tím
] as const;

/**
 * Bộ nhận diện MẶC ĐỊNH phía BE khi chuỗi chưa cấu hình nhận diện hoặc sau `DELETE` (`branding.service.ts:21-25`).
 * Khác bộ mặc định của nền tảng (`PLATFORM_BRAND`); chỉ dùng để suy `isCustom` khi đọc nhận diện từ BE (`api/modules/branding/mapper.ts`).
 */
export const BE_DEFAULT_BRANDING = {
  primaryColor: "#0F172A",
  secondaryColor: "#FFFFFF",
  accentColor: "#22C55E",
} as const;

/** Bộ token thương hiệu đã giải quyết xong — thứ duy nhất màn hình/theme được đọc. */
export interface BrandTokens {
  /** Màu chủ đạo gốc do chuỗi chọn. Nền thương hiệu thực tế là surface. */
  primary: string;
  /** Màu chữ/biểu tượng (ink) trên nền surface, đạt tương phản 4.5:1. */
  primaryContrast: string;
  /** Nền thương hiệu: màu chủ đạo đã làm sẫm đủ để chữ đọc rõ (thanh bên, nút chính, header). */
  surface: string;
  /** Nền nút chính khi rê chuột (sẫm thêm ~6%). */
  surfaceHover: string;
  /** Màu chủ đạo sẫm cho chữ trên nền trắng: mục đang chọn, badge, liên kết. */
  activeInk: string;
  /** Đường kẻ trên nền surface. */
  rule: string;
  accent: string;
  /** Chữ trên nền accent, đạt 4.5:1. */
  accentInk: string;
  /** Accent dùng cho đường kẻ và chữ trên nền trắng (sẫm hơn khi accent quá nhạt). */
  accentStrong: string;
  /** Tông nhạt của accent (series thứ hai, nền nhẹ). */
  accentSoft: string;
  /** Màu series chính của biểu đồ: accent, hoặc bản sẫm khi accent quá nhạt trên nền trắng. */
  accentChart: string;
  displayName: string;
  /** Logo của chuỗi; undefined = logo nền tảng. */
  logo: string | undefined;
  /** true = nhận diện của doanh nghiệp đang được áp; false = nhận diện nền tảng. */
  custom: boolean;
}

/**
 * Tên CSS variable. Màn hình KHÔNG viết tên này, mà dùng `palette` (bên dưới) để có kiểu
 * và để đổi tên một chỗ.
 */
export const CSS_VAR = {
  brandPrimary: "--brand-primary",
  brandPrimaryContrast: "--brand-primary-contrast",
  brandHover: "--brand-primary-hover",
  brandActiveInk: "--brand-active-ink",
  brandRule: "--brand-rule",
  brandRaw: "--brand-raw",
  brandAccent: "--brand-accent",
  brandAccentInk: "--brand-accent-ink",
  brandAccentStrong: "--brand-accent-strong",
  brandAccentSoft: "--brand-accent-soft",
  brandChart: "--brand-chart",
  ink: "--fnb-ink",
  surface: "--fnb-surface",
  paper: "--fnb-paper",
  paperSubtle: "--fnb-paper-subtle",
  line: "--fnb-line",
  lineSubtle: "--fnb-line-subtle",
  textStrong: "--fnb-text-strong",
  textMuted: "--fnb-text-muted",
  textSubtle: "--fnb-text-subtle",
  codeBg: "--fnb-code-bg",
  codeText: "--fnb-code-text",
  statusWaiting: "--status-waiting",
  statusDone: "--status-done",
  statusLate: "--status-late",
} as const;

const v = (name: string) => `var(${name})`;

const semanticVars = (key: SemanticKey) => ({
  bg: v(`--sem-${key}-bg`),
  text: v(`--sem-${key}-text`),
  border: v(`--sem-${key}-border`),
});

/** Chuỗi `var(--…)` dùng trong `style`, thuộc tính màu của AntD/lucide. */
export const palette = {
  brandPrimary: v(CSS_VAR.brandPrimary),
  onBrand: v(CSS_VAR.brandPrimaryContrast),
  brandHover: v(CSS_VAR.brandHover),
  activeInk: v(CSS_VAR.brandActiveInk),
  brandRule: v(CSS_VAR.brandRule),
  /** Màu chủ đạo gốc (chưa làm sẫm): chỉ cho viền focus và mẫu màu. */
  brandRaw: v(CSS_VAR.brandRaw),
  brandAccent: v(CSS_VAR.brandAccent),
  accentInk: v(CSS_VAR.brandAccentInk),
  accentStrong: v(CSS_VAR.brandAccentStrong),
  accentSoft: v(CSS_VAR.brandAccentSoft),
  /** Series chính của biểu đồ (đường, chấm, cột, thanh tỷ trọng, legend, chấm tooltip). */
  chartMain: v(CSS_VAR.brandChart),
  ink: v(CSS_VAR.ink),
  surface: v(CSS_VAR.surface),
  paper: v(CSS_VAR.paper),
  paperSubtle: v(CSS_VAR.paperSubtle),
  line: v(CSS_VAR.line),
  lineSubtle: v(CSS_VAR.lineSubtle),
  textStrong: v(CSS_VAR.textStrong),
  textMuted: v(CSS_VAR.textMuted),
  textSubtle: v(CSS_VAR.textSubtle),
  codeBg: v(CSS_VAR.codeBg),
  codeText: v(CSS_VAR.codeText),
  statusWaiting: v(CSS_VAR.statusWaiting),
  statusDone: v(CSS_VAR.statusDone),
  statusLate: v(CSS_VAR.statusLate),
  success: semanticVars("success"),
  warning: semanticVars("warning"),
  error: semanticVars("error"),
  info: semanticVars("info"),
  neutral: semanticVars("neutral"),
  purple: semanticVars("purple"),
  teal: semanticVars("teal"),
  rose: semanticVars("rose"),
} as const;

/** Màu mực (ink) pha trong suốt `pct`% — vd. lớp phủ tối trên ảnh nền hero của landing. */
export const inkAlpha = (pct: number) => `color-mix(in srgb, ${v(CSS_VAR.ink)} ${pct}%, transparent)`;

/** Chữ/biểu tượng trên nền thương hiệu, pha trong suốt `pct`% (vd. phụ đề trên thanh điều hướng). */
export const onBrandAlpha = (pct: number) =>
  `color-mix(in srgb, ${v(CSS_VAR.brandPrimaryContrast)} ${pct}%, transparent)`;
