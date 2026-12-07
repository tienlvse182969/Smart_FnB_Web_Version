import { useEffect } from "react";
import SiteHeader from "./SiteHeader";
import PricingSection from "./PricingSection";
import Footer from "./Footer";
import pricingBackground from "../../assets/brand/pricing-background.jpg";
import { inkAlpha } from "../../theme";

/** Trang Gói dịch vụ (/pricing): tách khỏi trang chủ, mở từ link "Gói dịch vụ" trên header. */
export default function PricingPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = "Gói dịch vụ — Smart F&B";
    window.scrollTo(0, 0);
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SiteHeader />
      <main className="relative isolate flex-1 overflow-hidden" style={{ backgroundColor: "var(--fnb-ink)" }}>
        {/* Ảnh cố định theo khung nhìn khi cuộn, giống trang Sản phẩm. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-cover bg-center md:bg-fixed"
          style={{ backgroundImage: `url(${pricingBackground})` }}
        />
        {/* Lớp tối phủ lên ảnh để chữ trắng và thẻ gói dễ đọc. */}
        <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ backgroundColor: inkAlpha(78) }} />
        <PricingSection onDark />
      </main>
      <Footer />
    </div>
  );
}
