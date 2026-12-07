import { Coffee, CupSoda, HandCoins, Sandwich, Store } from "lucide-react";
import SectionHeading from "./SectionHeading";
import { palette } from "../../theme";
import { revealDelay } from "./useScrollReveal";

const fits = [
  { icon: Coffee, label: "Chuỗi cà phê và các nhà hàng với mô hình kinh doanh trả trước" },
  { icon: CupSoda, label: "Trà sữa, nước ép, đồ uống mang đi" },
  { icon: Sandwich, label: "Đồ ăn nhanh gọi tại quầy: bánh mì, cơm văn phòng, xôi" },
  { icon: Store, label: "Chuỗi 2–10 chi nhánh cùng một chủ" },
  { icon: HandCoins, label: "Khách gọi món và trả tiền ngay tại quầy" },
];

export default function FitSection() {
  return (
    <section className="py-20 md:py-28" style={{ backgroundColor: palette.paperSubtle }}>
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading eyebrow="Phân khúc" title="Phù hợp với ai" />
        <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {fits.map((item, index) => (
            <li
              key={item.label}
              data-reveal
              style={revealDelay(index * 80)}
              className="flex flex-col gap-4 rounded-[14px] border border-zinc-200 bg-white p-6"
            >
              <div
                className="flex h-11 w-11 items-center justify-center rounded-full"
                style={{ backgroundColor: "var(--brand-primary)" }}
              >
                <item.icon className="h-5 w-5 text-white" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <p className="text-[15px] font-medium leading-snug" style={{ color: "var(--fnb-ink)" }}>
                {item.label}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
