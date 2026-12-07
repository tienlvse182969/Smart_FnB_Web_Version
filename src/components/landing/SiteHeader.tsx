import type { Ref } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import Logo from "./Logo";
import { palette } from "../../theme";

/** Đường dẫn trang Nộp hồ sơ đăng ký (SignupPage). */
export const SIGNUP_PATH = "/signup";

type SiteHeaderProps = {
  /** Dùng để trang chủ đo chiều cao header. */
  ref?: Ref<HTMLElement>;
  /** Mặc định chuyển sang /login. */
  onLogin?: () => void;
};

// Màu chữ đánh dấu `!`: antd tô màu toàn cục cho thẻ <a> ngoài @layer nên sẽ thắng class Tailwind thường.
const linkClass = "whitespace-nowrap text-sm transition-colors hover:text-zinc-900!";
/** Link trang: đậm và đen khi đang ở đúng trang đó. */
const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `${linkClass} ${isActive ? "font-semibold text-zinc-900!" : "text-zinc-500!"}`;

/** Header dùng chung cho trang chủ, Sản phẩm, Gói dịch vụ và Nộp hồ sơ đăng ký. */
export default function SiteHeader({ ref, onLogin }: SiteHeaderProps) {
  const navigate = useNavigate();

  return (
    <header ref={ref} className="sticky top-0 z-10 border-b border-zinc-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link to="/" aria-label="Về trang chủ Smart F&B">
          <Logo />
        </Link>
        <nav className="flex items-center gap-4 sm:gap-7">
          <NavLink to="/download" className={navLinkClass}>
            Sản phẩm
          </NavLink>
          <NavLink to="/pricing" className={(state) => `${navLinkClass(state)} hidden sm:inline`}>
            Gói dịch vụ
          </NavLink>
          <NavLink to={SIGNUP_PATH} className={(state) => `${navLinkClass(state)} hidden sm:inline`}>
            Nộp hồ sơ đăng ký
          </NavLink>
          <button
            type="button"
            onClick={onLogin ?? (() => navigate("/login"))}
            className="inline-flex items-center justify-center whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-opacity hover:opacity-90"
            style={{ backgroundColor: "var(--brand-primary)", color: palette.onBrand }}
          >
            Đăng nhập
          </button>
        </nav>
      </div>
    </header>
  );
}
