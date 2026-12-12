import { useEffect } from "react"
import {
  createBrowserRouter,
  Navigate,
  useLocation,
  useNavigate,
  type RouteObject,
} from "react-router-dom"
import { App } from "antd"
import { showApiError } from "../api"
import { ROUTE_FLAGS, type RouteFlags } from "../api/flags"
import LandingPage from "../components/landing/LandingPage"
import PrivacyPolicyPage from "../components/legal/PrivacyPolicyPage"
import DownloadAppPage from "../components/landing/DownloadAppPage"
import PricingPage from "../components/landing/PricingPage"
import SignupPage from "../components/landing/SignupPage"
import LoginScreen from "../auth/LoginScreen"
import SetupPasswordScreen from "../auth/SetupPasswordScreen"
import ActivationScreen from "../auth/ActivationScreen"
import TrackingScreen from "../components/registration/TrackingScreen";
import DisplayLayout from "../display/DisplayLayout"
import CallScreen from "../display/CallScreen"
import CustomerDisplayScreen from "../display/CustomerDisplayScreen"
import OrderTrackingScreen from "../display/OrderTrackingScreen"
import RoleLayout from "./RoleLayout"
import { roleBasePath, roleHomePath, roleRoutes, type WebRole } from "./routeConfig"
import { RoleGuard, homeRouteFor } from "./guards"
import { useAppStore } from "../store"

function LandingWrapper() {
  const navigate = useNavigate()
  return <LandingPage onGoToLogin={() => navigate("/login")} />
}

function LoginWrapper() {
  const navigate = useNavigate()
  const location = useLocation()
  const { message } = App.useApp()
  const { login } = useAppStore()

  // Từ /setup-password sang: báo kết quả một lần rồi xoá khỏi state của lịch sử.
  useEffect(() => {
    const notice = (location.state as { notice?: string } | null)?.notice
    if (!notice) return
    message.success({ key: "setup-password-done", content: notice })
    navigate(".", { replace: true, state: null })
  }, [location.state, message, navigate])

  const handleLogin = async (email: string, password: string) => {
    try {
      const user = await login(email, password)
      navigate(homeRouteFor(user.role))
    } catch (err) {
      showApiError(message.error, err, "Đăng nhập thất bại") // luôn tiếng Việt; sai mật khẩu = "Email hoặc mật khẩu không đúng."
    }
  }

  return <LoginScreen onLogin={handleLogin} />
}

/**
 * Khu vực của một vai trò: /{role} chuyển tới màn đầu tiên, các màn con lấy từ
 * routeConfig (cùng nguồn với sidebar), đường dẫn lạ về màn đầu tiên.
 */
function roleArea(role: WebRole): RouteObject {
  const home = roleHomePath(role)
  return {
    path: roleBasePath(role),
    element: (
      <RoleGuard allowedRoles={[role]}>
        <RoleLayout role={role} />
      </RoleGuard>
    ),
    children: [
      { index: true, element: <Navigate to={home} replace /> },
      ...roleRoutes[role].map((def) => ({
        path: def.path,
        element: def.element,
      })),
      { path: "*", element: <Navigate to={home} replace /> },
    ],
  }
}

function LegacyManagerRedirect() {
  const location = useLocation()
  return <Navigate to={`/store-manager${location.pathname.slice("/manager".length)}${location.search}${location.hash}`} replace />
}

function LegacyOwnerRedirect() {
  const location = useLocation()
  return <Navigate to={`/brand-manager${location.pathname.slice("/owner".length)}${location.search}${location.hash}`} replace />
}

/**
 * Bảng route. `/t/:token` và `/display/customer` chỉ đăng ký khi cờ bật (quyết định 91–92, `api/flags.ts` `RouteFlags`); tắt thì
 * đường dẫn rơi vào `*` như route lạ. Tách thành hàm để test cả hai trạng thái cờ.
 */
export function buildRoutes(flags: RouteFlags): RouteObject[] {
  return [
  {
    path: "/",
    element: <LandingWrapper />,
  },
  {
    path: "/login",
    element: <LoginWrapper />,
  },
  {
    // Công khai: đặt mật khẩu từ link trong email (token một lần).
    path: "/setup-password",
    element: <SetupPasswordScreen />,
  },
  { path: "/activate", element: <ActivationScreen /> },
  { path: "/registration/track", element: <TrackingScreen /> },
  // Công khai: link chính sách quyền riêng tư khai báo trên Google Play cho app Staff và Backscreen.
  { path: "/privacy", element: <PrivacyPolicyPage /> },
  { path: "/privacy-policy", element: <Navigate to="/privacy" replace /> },
  // Công khai: giới thiệu app Android và link đăng ký kênh thử nghiệm khép kín trên Google Play.
  { path: "/download", element: <DownloadAppPage /> },
  // Công khai: bảng gói dịch vụ, mở từ link "Gói dịch vụ" trên header trang chủ.
  { path: "/pricing", element: <PricingPage /> },
  // Công khai: form nộp hồ sơ đăng ký, mở từ header và các nút "Nộp hồ sơ đăng ký".
  { path: "/signup", element: <SignupPage /> },
  ...(flags.orderTracking ? [{ path: "/t/:token", element: <OrderTrackingScreen /> }] : []),
  roleArea("admin"),
  roleArea("platform-staff"),
  roleArea("owner"),
  roleArea("manager"),
  { path: "/owner/*", element: <LegacyOwnerRedirect /> },
  { path: "/manager/*", element: <LegacyManagerRedirect /> },
  {
    // Màn hình đặt ở quầy: công khai, không sidebar, không đăng nhập người dùng.
    path: "/display",
    element: <DisplayLayout />,
    children: [
      { index: true, element: <Navigate to="call" replace /> },
      { path: "call", element: <CallScreen /> },
      ...(flags.webCustomerDisplay ? [{ path: "customer", element: <CustomerDisplayScreen /> }] : []),
      { path: "*", element: <Navigate to="/display/call" replace /> },
    ],
  },
  {
    path: "*",
    element: <Navigate to="/" replace />,
  },
  ]
}

export const router = createBrowserRouter(buildRoutes(ROUTE_FLAGS))
