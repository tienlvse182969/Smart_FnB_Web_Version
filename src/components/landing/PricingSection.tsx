import { useCallback, useEffect, useState } from "react";
import { describeApiError, loadPublicPlans, type PublicPlan } from "../../api";
import { formatVnd } from "../../lib/reportFormat";
import { palette } from "../../theme";
import CtaButton from "./CtaButton";
import SectionHeading from "./SectionHeading";

const HIGHLIGHTED_TIER = "STANDARD";

function limitLines(plan: PublicPlan): string[] {
  return [
    `Tối đa ${plan.maxBranches} chi nhánh`,
    `Tối đa ${plan.maxAccounts} tài khoản`,
    "POS thu ngân, màn hình pha chế, báo cáo chi nhánh",
    ...(plan.features.branding ? ["Nhận diện thương hiệu riêng"] : []),
    ...(plan.features.multiBranchCompare ? ["So sánh doanh thu đa chi nhánh"] : []),
  ];
}

type PricingSectionProps = {
  /** Đặt trên nền ảnh tối (trang Gói dịch vụ): tiêu đề và mô tả chuyển sang chữ sáng. */
  onDark?: boolean;
};

export default function PricingSection({ onDark = false }: PricingSectionProps) {
  const [plans, setPlans] = useState<PublicPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      setPlans(await loadPublicPlans(force));
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const cards = plans.map((plan) => ({ ...plan, highlighted: plan.tier === HIGHLIGHTED_TIER }));
  // Hiện tên gói thay cho mã BASIC; lấy theo dữ liệu gói để đổi tên ở admin là trang tự cập nhật.
  const basicName = plans.find((plan) => plan.tier === "BASIC")?.name ?? "Cơ bản";
  return (
    <section className="py-20 md:py-28">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading eyebrow="Gói dịch vụ" title="Dùng thử 14 ngày, nâng cấp khi sẵn sàng" align="center" inverted={onDark} />
        <p className={`mx-auto mt-4 max-w-2xl text-center text-sm ${onDark ? "text-white/75" : "text-zinc-600"}`}>
          Sau khi hồ sơ được duyệt, bạn bắt đầu với gói Dùng thử 14 ngày miễn phí, hạn mức giống gói {basicName}.
          Các gói dưới đây để tham khảo; bạn chọn và thanh toán sau khi đăng nhập.
        </p>
        {error && (
          <div role="alert" className="mx-auto mt-8 max-w-xl rounded-xl border border-red-200 bg-red-50 p-4 text-center text-sm text-red-700">
            <p>Không tải được danh sách gói. {error}</p>
            <button type="button" className="mt-3 min-h-11 rounded-lg border border-red-300 px-4 font-medium" onClick={() => void load(true)}>
              Thử lại
            </button>
          </div>
        )}
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3" aria-busy={loading}>
          {loading && [0, 1, 2].map((index) => <PlanSkeleton key={index} onDark={onDark} />)}
          {!loading && !error && cards.length === 0 && (
            <p className={`col-span-full text-center text-sm ${onDark ? "text-white/70" : "text-zinc-500"}`}>Hiện chưa có gói dịch vụ đang mở đăng ký.</p>
          )}
          {!loading && !error && cards.map((plan) => (
            <div
              key={plan.id}
              // Trên nền ảnh: thẻ kính mờ tối thay cho nền trắng để không bị chói.
              className={`relative flex flex-col rounded-[14px] p-6 ${
                onDark ? `backdrop-blur-md ${plan.highlighted ? "bg-white/15" : "bg-white/[0.07]"}` : "bg-white"
              }`}
              style={{
                border: onDark
                  ? plan.highlighted
                    ? "2px solid color-mix(in srgb, white 65%, transparent)"
                    : "1px solid color-mix(in srgb, white 18%, transparent)"
                  : plan.highlighted
                    ? "2px solid var(--brand-primary)"
                    : `1px solid ${palette.line}`,
              }}
            >
              {plan.highlighted && (
                <span
                  className={`absolute -top-3 left-6 rounded-full px-3 py-1 text-xs font-semibold ${onDark ? "bg-white" : "text-white"}`}
                  style={onDark ? { color: "var(--fnb-ink)" } : { backgroundColor: "var(--brand-primary)" }}
                >
                  Phổ biến nhất
                </span>
              )}
              <h3 className={`text-lg font-semibold ${onDark ? "text-white" : ""}`} style={onDark ? undefined : { color: "var(--fnb-ink)" }}>
                {plan.name}
              </h3>
              <p className={`mt-2 text-2xl font-bold ${onDark ? "text-white" : ""}`} style={onDark ? undefined : { color: "var(--fnb-ink)" }}>
                {formatVnd(plan.monthlyPrice)} / tháng
              </p>
              <ul className="mt-6 flex-1 space-y-2">
                {limitLines(plan).map((limit) => (
                  <li key={limit} className={`text-sm ${onDark ? "text-white/75" : "text-zinc-600"}`}>
                    {limit}
                  </li>
                ))}
              </ul>
              <CtaButton className="mt-6 w-full" variant={onDark ? "inverted" : "default"} />
            </div>
          ))}
        </div>
        {/* Ghi chú chung cho mọi gói: hiện một lần dưới cùng thay vì lặp trong từng thẻ. */}
        <p className={`mt-10 text-center text-sm ${onDark ? "text-white/60" : "text-zinc-500"}`}>
          Đội ngũ phản hồi trong 1–2 ngày làm việc
        </p>
      </div>
    </section>
  );
}

function PlanSkeleton({ onDark }: { onDark: boolean }) {
  return (
    <div
      className={`min-h-80 animate-pulse rounded-[14px] border p-6 motion-reduce:animate-none ${onDark ? "border-white/15 bg-white/[0.07]" : "border-zinc-200 bg-white"}`}
      aria-hidden="true"
    >
      <div className="h-5 w-2/5 rounded bg-zinc-200" />
      <div className="mt-4 h-8 w-3/5 rounded bg-zinc-200" />
      <div className="mt-8 space-y-3">
        <div className="h-4 rounded bg-zinc-100" />
        <div className="h-4 w-5/6 rounded bg-zinc-100" />
        <div className="h-4 w-4/5 rounded bg-zinc-100" />
      </div>
    </div>
  );
}
