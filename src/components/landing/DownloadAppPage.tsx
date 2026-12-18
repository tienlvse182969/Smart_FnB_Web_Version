import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import SiteHeader from "./SiteHeader";
import Footer from "./Footer";
import staffIcon from "../../assets/landing/app-icon-staff.png";
import backscreenIcon from "../../assets/landing/app-icon-backscreen.png";
import staffShot from "../../assets/landing/app-staff-pos.jpg";
import backscreenShot from "../../assets/landing/app-backscreen.jpg";
import googlePlayBadge from "../../assets/landing/badge-getiton-gp-vi.png";
import managerIcon from "../../assets/landing/app-icon-manager.png";
import managerShot from "../../assets/landing/app-manager.webp";
import { BrowserFrame, TabletFrame, type Screenshot } from "./DeviceFrame";
import productBackground from "../../assets/brand/product-background.jpg";
import { inkAlpha, palette } from "../../theme";

type MobileApp = {
  name: string;
  /** Ảnh chụp app chạy trên máy tính bảng thật (đã cắt thanh trạng thái / thanh điều hướng Android). */
  shot: Screenshot;
  audience: string;
  icon: string;
  summary: string;
  features: string[];
  /** Trang tải app trên Google Play. */
  playStoreUrl: string;
};

const APPS: MobileApp[] = [
  {
    name: "Smart F&B Staff",
    shot: {
      src: staffShot,
      width: 1600,
      height: 998,
      alt: "App Smart F&B Staff trên máy tính bảng: danh mục món, thực đơn có ảnh và giỏ hàng ở cuối màn hình",
    },
    audience: "Cho thu ngân và pha chế",
    icon: staffIcon,
    summary: "Ứng dụng bán hàng tại quầy trên máy tính bảng Android: thu ngân gọi món, nhận tiền, pha chế làm món.",
    features: [
      "Gọi món và thanh toán tại quầy",
      "Hàng đợi làm món cho pha chế",
      "In hoá đơn qua máy in Bluetooth",
    ],
    playStoreUrl: "https://play.google.com/store/apps/details?id=com.smartfnb.pos",
  },
  {
    name: "Smart F&B POS Backscreen",
    shot: {
      src: backscreenShot,
      width: 1600,
      height: 1050,
      alt: "App Smart F&B POS Backscreen trên màn hình hướng về khách: ảnh quảng cáo món mới bên trái, đơn của khách và tổng tiền bên phải",
    },
    audience: "Cho màn hình phụ hướng về khách",
    icon: backscreenIcon,
    summary: "Ứng dụng cho máy tính bảng đặt trước mặt khách, ghép nối với máy thu ngân để khách theo dõi đơn của mình.",
    features: [
      "Khách xem món và tổng tiền khi thu ngân nhập đơn",
      "Hiện mã QR để khách quét trả tiền",
      "Ghép nối với máy thu ngân bằng mã ghép nối",
    ],
    playStoreUrl: "https://play.google.com/store/apps/details?id=com.smartfnb.backscreen",
  },
];

/** Sản phẩm web dành cho người quản lý: dùng ngay trên trình duyệt, không cần cài đặt. */
const WEB_APP = {
  name: "Smart F&B Manager",
  audience: "Cho quản lý toàn chuỗi và quản lý cửa hàng",
  summary:
    "Ứng dụng web quản lý chuỗi: chủ chuỗi theo dõi doanh thu và thiết lập thực đơn cho toàn chuỗi, quản lý chi nhánh điều hành quầy và nhân viên của chi nhánh mình.",
  features: [
    "Quản lý toàn chuỗi: xem doanh thu, so sánh các chi nhánh, quản lý thực đơn, tuỳ chọn và giá toàn chuỗi",
    "Quản lý cửa hàng: tra cứu đơn, xử lý đơn huỷ và hoàn tiền, tạo tài khoản thu ngân và pha chế",
    "Tạo quầy, máy in và ghép màn hình phía khách cho từng chi nhánh",
  ],
  shot: {
    src: managerShot,
    width: 1600,
    height: 864,
    alt: "Smart F&B Manager trên web: tổng quan doanh thu, số đơn hoàn tất và giá trị đơn trung bình của cả chuỗi, thanh bên gồm chi nhánh, đơn hàng, thực đơn, nhân sự và thương hiệu",
  } satisfies Screenshot,
};

function WebAppCard() {
  return (
    <article className="grid grid-cols-1 items-center gap-8 rounded-2xl border border-white/15 bg-white/[0.07] p-6 backdrop-blur-md sm:p-8 lg:grid-cols-5 lg:gap-10">
      <div className="lg:col-span-3">
        <BrowserFrame shot={WEB_APP.shot} />
      </div>
      <div className="lg:col-span-2">
        <div className="flex items-center gap-4">
          <img
            src={managerIcon}
            alt=""
            width={64}
            height={64}
            className="h-16 w-16 shrink-0 rounded-2xl border border-white/15 bg-white"
          />
          <div>
            <h2 className="text-lg font-bold text-white">{WEB_APP.name}</h2>
            <p className="text-sm text-white/60">{WEB_APP.audience}</p>
          </div>
        </div>
        <p className="mt-5 text-sm leading-relaxed text-white/75">{WEB_APP.summary}</p>
        <ul className="mb-8 mt-5 space-y-2.5">
          {WEB_APP.features.map((feature) => (
            <li key={feature} className="flex gap-2.5 text-sm text-white/85">
              <Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: palette.statusDone }} strokeWidth={2.25} aria-hidden="true" />
              {feature}
            </li>
          ))}
        </ul>
        {/* Màu chữ đặt bằng style: antd tô màu toàn cục cho thẻ <a> nên class Tailwind thường sẽ thua. */}
        <Link
          to="/login"
          className="inline-flex items-center justify-center rounded-lg px-6 py-3 text-sm font-medium transition-opacity hover:opacity-90"
          style={{ backgroundColor: palette.surface, color: "var(--fnb-ink)" }}
        >
          Đăng nhập Smart F&B Manager
        </Link>
      </div>
    </article>
  );
}

function AppCard({ app }: { app: MobileApp }) {
  return (
    // Thẻ kính mờ tối trên nền ảnh, giống thẻ gói ở trang Gói dịch vụ.
    <article className="flex flex-col rounded-2xl border border-white/15 bg-white/[0.07] p-6 backdrop-blur-md sm:p-8">
      <TabletFrame shot={app.shot} priority />
      <div className="mt-8 flex items-center gap-4">
        <img
          src={app.icon}
          alt=""
          width={64}
          height={64}
          className="h-16 w-16 shrink-0 rounded-2xl border border-white/15 bg-white"
        />
        <div>
          <h2 className="text-lg font-bold text-white">{app.name}</h2>
          <p className="text-sm text-white/60">{app.audience}</p>
        </div>
      </div>
      <p className="mt-5 text-sm leading-relaxed text-white/75">{app.summary}</p>
      <ul className="mb-8 mt-5 space-y-2.5">
        {app.features.map((feature) => (
          <li key={feature} className="flex gap-2.5 text-sm text-white/85">
            <Check className="mt-0.5 h-4 w-4 shrink-0" style={{ color: palette.statusDone }} strokeWidth={2.25} aria-hidden="true" />
            {feature}
          </li>
        ))}
      </ul>
      <a
        href={app.playStoreUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Tải ${app.name} trên Google Play`}
        className="mt-auto inline-block self-start transition-opacity hover:opacity-90"
      >
        <img src={googlePlayBadge} alt="Tải trên Google Play" width={478} height={142} className="h-14 w-auto" />
      </a>
    </article>
  );
}

export default function DownloadAppPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = "Sản phẩm — Smart F&B";
    window.scrollTo(0, 0);
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <div className="min-h-full bg-white">
      <SiteHeader />

      <main className="relative isolate overflow-hidden" style={{ backgroundColor: "var(--fnb-ink)" }}>
        {/* Ảnh quầy cà phê làm nền, cố định theo khung nhìn để không bị phóng to trên trang dài. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-cover bg-center md:bg-fixed"
          style={{ backgroundImage: `url(${productBackground})` }}
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ backgroundColor: inkAlpha(80) }} />
        <section className="py-16 md:py-24">
          <div className="mx-auto max-w-6xl px-6">
            <div className="mx-auto max-w-2xl text-center">
              {/* Cỡ chữ tiêu đề và mô tả giống trang Gói dịch vụ (SectionHeading). */}
              <h1 className="text-2xl font-bold text-white md:text-3xl" style={{ letterSpacing: "-0.01em" }}>
                Hãy là người dùng đầu tiên trải nghiệm nền tảng của chúng tôi
              </h1>
            </div>

            <div className="mt-12">
              <WebAppCard />
            </div>

            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
              {APPS.map((app) => (
                <AppCard key={app.name} app={app} />
              ))}
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
