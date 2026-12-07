import { useEffect } from "react";
import SiteHeader from "./SiteHeader";
import SignupForm from "./SignupForm";
import Footer from "./Footer";
import signupBackground from "../../assets/brand/login-background.jpg";

/** Trang Nộp hồ sơ đăng ký (/signup): tách khỏi trang chủ, mở từ header và các nút "Nộp hồ sơ đăng ký". */
export default function SignupPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = "Nộp hồ sơ đăng ký — Smart F&B";
    window.scrollTo(0, 0);
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SiteHeader />
      {/* clip-path giữ lớp ảnh cố định chỉ hiện trong vùng main (không tràn lên header/footer). */}
      <main
        className="relative isolate flex-1 overflow-hidden"
        style={{ backgroundColor: "var(--fnb-ink)", clipPath: "inset(0)" }}
      >
        {/* Nền giống màn Đăng nhập: ảnh làm mờ, tối đi một chút, đứng yên khi cuộn.
            Phóng to nhẹ để mép ảnh mờ không lộ viền sáng. */}
        <div
          aria-hidden="true"
          className="fixed inset-0 -z-10 bg-cover bg-center"
          style={{
            backgroundImage: `url(${signupBackground})`,
            filter: "blur(6px) brightness(0.72)",
            transform: "scale(1.06)",
          }}
        />
        <SignupForm glass />
      </main>
      <Footer />
    </div>
  );
}
