import SectionHeading from "./SectionHeading";
import { revealDelay } from "./useScrollReveal";

const steps = [
  {
    title: "Khách gọi món tại quầy, thu ngân chọn món và tuỳ chọn",
    description: "Thu ngân chọn món, size, đường, đá, topping trên POS; màn hình phía khách hiện món và tổng tiền theo thời gian thực.",
  },
  {
    title: "Khách trả tiền mặt hoặc quét QR",
    description: "QR do PayOS tạo từ kênh của chính chủ quán, tiền về thẳng tài khoản ngân hàng của chủ chuỗi; chưa trả tiền thì chưa pha.",
  },
  {
    title: "Đơn xuống quầy pha chế, ly giống nhau được gom thành mẻ",
    description: "Pha chế cập nhật từng ly; xong ly nào báo ly đó, không chờ các đơn khác trong cùng mẻ.",
  },
  {
    title: "Đủ ly, khách nhận tại quầy theo phiếu số",
    description: "Mọi đơn đã thanh toán đều có bill và phiếu số; quán dùng máy báo rung thì pha chế gọi máy khi đơn sẵn sàng.",
  },
];

export default function HowItWorks() {
  return (
    <section className="py-20 md:py-28">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading eyebrow="Quy trình" title="Cách hoạt động" />

        {/* Số và nội dung nằm chung một cột lưới nên luôn thẳng hàng với nhau.
            Đường nối đi từ sau vòng số tới sát vòng số của bước kế tiếp (băng qua khoảng gap-8). */}
        <ol className="mt-16 grid grid-cols-1 gap-8 md:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.title} data-reveal style={revealDelay(index * 140)} className="relative flex gap-4 md:block">
              <span
                className="relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white md:h-16 md:w-16 md:text-2xl"
                style={{ backgroundColor: "var(--brand-primary)" }}
              >
                {index + 1}
              </span>
              {index < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute top-8 hidden h-px bg-zinc-200 md:block"
                  style={{ left: "calc(4rem + 0.75rem)", right: "calc(-2rem + 0.75rem)" }}
                />
              )}
              <div className="md:mt-6">
                <h3 className="text-base font-semibold" style={{ color: "var(--fnb-ink)" }}>
                  {step.title}
                </h3>
                <p className="mt-1.5 text-sm text-zinc-600">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
