import CtaButton from "./CtaButton";
import { TabletFrame } from "./DeviceFrame";
import { SCREENSHOTS } from "./screenshots";
import heroBackground from "../../assets/brand/login-background.jpg";
import { inkAlpha } from "../../theme";
import { revealDelay } from "./useScrollReveal";

export default function Hero() {
  return (
    <section
      className="relative isolate flex items-center overflow-hidden py-16 md:py-24"
      style={{
        backgroundColor: "var(--brand-primary)",
        // Vừa đúng màn hình đầu tiên (trừ header); nội dung dài hơn thì section tự cao thêm.
        minHeight: "calc(100svh - var(--landing-header-h, 77px))",
      }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-20 bg-cover bg-center"
        style={{ backgroundImage: `url(${heroBackground})` }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10"
        style={{
          background: `linear-gradient(90deg, ${inkAlpha(94)} 0%, ${inkAlpha(86)} 50%, ${inkAlpha(70)} 100%)`,
        }}
      />
      <div className="mx-auto w-full max-w-6xl px-6">
        <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[0.9fr_1.1fr]">
          <div data-reveal="left" className="max-w-xl">
            <h1
              className="text-4xl font-bold leading-[1.15] text-white md:text-5xl"
              style={{ letterSpacing: "-0.02em" }}
            >
              Bán hàng tại quầy cho chuỗi đồ uống,{" "}
              <span className="relative isolate inline-block whitespace-nowrap">
                thuê theo tháng
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-1 -z-10 h-3 rounded-sm bg-white/20 md:h-4"
                />
              </span>
            </h1>
            <p className="mt-6 text-base leading-relaxed text-white/65 md:text-lg">
              Khách gọi món và trả tiền tại quầy, đơn xuống quầy pha chế ngay khi trả tiền, tiền QR về
              thẳng tài khoản của chủ quán — và doanh thu mọi chi nhánh nằm trên một màn hình.
            </p>
            <div className="mt-9">
              <CtaButton variant="inverted" />
            </div>
          </div>

          <figure data-reveal="zoom" style={revealDelay(180)}>
            <TabletFrame shot={SCREENSHOTS.pos} priority />
            <figcaption className="mt-4 text-center text-xs text-white/45">
              Màn hình bán hàng của thu ngân trên máy tính bảng Android
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
