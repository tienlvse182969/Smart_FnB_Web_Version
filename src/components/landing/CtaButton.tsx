import { useNavigate } from "react-router-dom";
import { palette } from "../../theme";
import { SIGNUP_PATH } from "./SiteHeader";

type CtaButtonProps = {
  className?: string;
  variant?: "default" | "inverted";
};

/** Nút "Nộp hồ sơ đăng ký": mở trang đăng ký riêng (/signup). */
export default function CtaButton({ className = "", variant = "default" }: CtaButtonProps) {
  const navigate = useNavigate();

  const style =
    variant === "inverted"
      ? { backgroundColor: palette.surface, color: "var(--brand-primary)" }
      : { backgroundColor: "var(--brand-primary)", color: palette.onBrand };

  return (
    <button
      type="button"
      onClick={() => navigate(SIGNUP_PATH)}
      className={`inline-flex items-center justify-center rounded-lg px-6 py-3 text-sm font-medium transition-opacity hover:opacity-90 ${className}`}
      style={style}
    >
      Nộp hồ sơ đăng ký
    </button>
  );
}
