import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { App as AntApp, ConfigProvider, Spin } from "antd";
import { RouterProvider } from "react-router-dom";
import { router } from "./router";
import { BrandContext, applyThemeVars, buildTheme, resolveBrand } from "./theme";
import { useAppStore } from "./store";
import ApiErrorBridge from "./components/ApiErrorBridge";
import MockPanel from "./dev/MockPanel";
import { describePlan } from "./plan/usePlan";
import type { Locale } from "antd/es/locale";

/**
 * Chữ của antd đổi sang tiếng Việt theo từng phần: hiện chỉ ô chọn số dòng ở phân trang ("20 / trang").
 * Các thành phần không khai báo ở đây antd tự dùng chữ mặc định.
 */
const ANTD_LOCALE: Locale = { locale: "vi", Pagination: { items_per_page: "/ trang" } };

/** Trang công khai luôn dùng nhận diện nền tảng, kể cả khi trình duyệt đang có phiên tenant (không đụng tới phiên đó). */
const PLATFORM_BRAND_PATHS = ["/setup-password", "/activate"];

/** Biểu tượng đang tải nhỏ trong nút/ô chọn: Spin 4 chấm, chấm theo màu chữ của nút (xem .inline-spin trong index.css). */
const INLINE_SPIN = <Spin size="small" className="inline-spin" />;

export default function App() {
  const { currentUser, tenantBranding, plan, bootstrap } = useAppStore();
  const pathname = useSyncExternalStore(
    (onChange) => router.subscribe(() => onChange()),
    () => router.state.location.pathname,
  );

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  // Điều hướng sang route khác: nạp lại nhận diện (tối đa 1 lần mỗi 60 giây, lỗi im lặng, Admin và trang công khai không nạp) để Manager và
  // các tài khoản khác thấy nhận diện Owner vừa đổi mà không cần đăng nhập lại (quyết định 29).
  const refreshBrandingOnNavigate = useAppStore((s) => s.refreshBrandingOnNavigate);
  useEffect(() => {
    void refreshBrandingOnNavigate(pathname);
  }, [pathname, refreshBrandingOnNavigate]);

  // Chưa đăng nhập (trang đăng nhập, landing), Platform Admin và các trang công khai (/setup-password) luôn dùng nhận diện
  // nền tảng (CC-04, BR-44); không tenant nào áp màu lên được.
  const brand = useMemo(
    () =>
      resolveBrand({
        branding: tenantBranding,
        platformOnly:
          !currentUser ||
          currentUser.role === "admin" ||
          currentUser.role === "platform-staff" ||
          PLATFORM_BRAND_PATHS.includes(pathname) ||
          pathname.startsWith("/display/"),
        // Nhận diện chỉ áp từ gói Tiêu chuẩn (BR-41); gói thấp hơn dùng nhận diện nền tảng, cấu hình vẫn được giữ.
        brandingEnabled: describePlan(plan).hasFeature("branding"),
      }),
    [currentUser, tenantBranding, plan, pathname],
  );
  const theme = useMemo(() => buildTheme(brand), [brand]);

  // Ghi CSS variables trước khi trình duyệt vẽ để không nhấp nháy màu.
  useLayoutEffect(() => applyThemeVars(brand), [brand]);

  return (
    <ConfigProvider
      theme={theme}
      locale={ANTD_LOCALE}
      // Nút và ô chọn đang tải dùng cùng kiểu 4 chấm với Spin (thay vòng tròn xoay mặc định của antd)
      button={{ loadingIcon: INLINE_SPIN }}
      select={{ loadingIcon: INLINE_SPIN }}
      cascader={{ loadingIcon: INLINE_SPIN }}
    >
      <BrandContext.Provider value={brand}>
        <AntApp>
          <RouterProvider router={router} />
          <ApiErrorBridge />
          {import.meta.env.DEV && !pathname.startsWith("/display/") && <MockPanel />}
        </AntApp>
      </BrandContext.Provider>
    </ConfigProvider>
  );
}
