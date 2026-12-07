import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";
import { adminApi, showApiError } from "../../api";
import { palette } from "../../theme";
import { formatVnd } from "../../lib/reportFormat";
import type { ServicePlan } from "../../types";

type FormValues = {
  businessName: string;
  taxCode: string;
  headquartersAddress: string;
  representativeName: string;
  representativeEmail: string;
  representativePhone: string;
};

const initialValues: FormValues = {
  businessName: "",
  taxCode: "",
  headquartersAddress: "",
  representativeName: "",
  representativeEmail: "",
  representativePhone: "",
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^0\d{9,10}$/;
/** Mã số thuế VN: 10 số, hoặc 13 số (0312345678-001 hoặc 0312345678001). Khớp `VN_TAX_CODE` ở BE. */
export const taxCodePattern = /^\d{10}(-?\d{3})?$/;

type SignupFormProps = {
  /**
   * Đặt trên ảnh nền làm mờ (trang /signup): cả tiêu đề lẫn form nằm trong một thẻ kính mờ sáng,
   * cùng kiểu với khung đăng nhập.
   */
  glass?: boolean;
};

/** Thẻ kính mờ sáng — cùng thông số với khung ở màn Đăng nhập. */
const glassCardStyle: CSSProperties = {
  borderRadius: 16,
  border: `1.5px solid color-mix(in srgb, ${palette.surface} 55%, transparent)`,
  background: `color-mix(in srgb, ${palette.surface} 45%, transparent)`,
  backdropFilter: "blur(24px) saturate(150%)",
  WebkitBackdropFilter: "blur(24px) saturate(150%)",
  boxShadow: `0 24px 60px color-mix(in srgb, ${palette.ink} 25%, transparent)`,
};

/** Lớp màu theo nền: nền sáng (mặc định) hoặc thẻ kính mờ. Chữ luôn tối. */
function toneFor(glass: boolean) {
  return glass
    ? {
        eyebrow: "text-zinc-600",
        body: "text-zinc-700",
        note: "text-zinc-600",
        option: "border-white/70 bg-white/45",
        optionBody: "text-zinc-700",
        label: "text-zinc-800",
      }
    : {
        eyebrow: "text-zinc-400",
        body: "text-zinc-600",
        note: "text-zinc-500",
        option: "border-zinc-200",
        optionBody: "text-zinc-600",
        label: "text-zinc-700",
      };
}

export default function SignupForm({ glass = false }: SignupFormProps) {
  const tone = toneFor(glass);
  const sectionStyle = glass ? undefined : { backgroundColor: palette.paperSubtle };
  const inkStyle = { color: "var(--fnb-ink)" };
  const [values, setValues] = useState<FormValues>(initialValues);
  const [plans, setPlans] = useState<ServicePlan[]>([]);
  const [planChoice, setPlanChoice] = useState("TRIAL");
  const [plansError, setPlansError] = useState("");
  const [planError, setPlanError] = useState("");
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    let active = true;
    void adminApi.listPublicPlans().then((items) => { if (active) { setPlans(items); setPlansError(""); } })
      .catch(() => { if (active) setPlansError("Không tải được các gói trả phí. Vui lòng thử lại sau."); });
    return () => { active = false; };
  }, []);
  const updateField = (field: keyof FormValues) => (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    setValues((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const validate = (): boolean => {
    const nextErrors: Partial<Record<keyof FormValues, string>> = {};

    if (!values.businessName.trim()) nextErrors.businessName = "Vui lòng nhập tên doanh nghiệp";
    if (!values.taxCode.trim()) nextErrors.taxCode = "Vui lòng nhập mã số thuế";
    else if (!taxCodePattern.test(values.taxCode.trim()))
      nextErrors.taxCode = "Mã số thuế gồm 10 hoặc 13 chữ số (VD: 0312345678 hoặc 0312345678-001)";
    if (!values.headquartersAddress.trim()) nextErrors.headquartersAddress = "Vui lòng nhập địa chỉ trụ sở";
    if (!values.representativeName.trim()) {
      nextErrors.representativeName = "Vui lòng nhập họ tên người đại diện";
    }
    if (!emailPattern.test(values.representativeEmail.trim())) nextErrors.representativeEmail = "Email không hợp lệ";
    if (!phonePattern.test(values.representativePhone.trim())) nextErrors.representativePhone = "Số điện thoại không hợp lệ";
    const invalidPlan = planChoice !== "TRIAL" && !plans.some((plan) => plan.id === planChoice);
    setPlanError(invalidPlan ? "Gói trả phí đã chọn không còn khả dụng. Vui lòng chọn lại." : "");

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0 && !invalidPlan;
  };

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      // TODO(BE): BE chưa nhận "số chi nhánh dự kiến" (đặc tả GU-01) — web bỏ ô này, không thu dữ liệu mà không gửi.
      await adminApi.submitRegistration({
        businessName: values.businessName.trim(),
        taxCode: values.taxCode.trim() || undefined,
        representativeName: values.representativeName.trim(),
        representativeEmail: values.representativeEmail.trim(),
        representativePhone: values.representativePhone.trim(),
        headquartersAddress: values.headquartersAddress.trim() || undefined,
        ...(planChoice === "TRIAL" ? { trialRequested: true } : { requestedPlanId: planChoice }),
      });
      setSubmitted(true);
    } catch (err) {
      showApiError(setSubmitError, err, "Không gửi được hồ sơ");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <section id="signup-form" className="py-20 md:py-28" style={sectionStyle}>
        <div className="mx-auto max-w-2xl px-6 text-center">
          <GlassFrame glass={glass}>
            <div
              className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
              style={{ backgroundColor: "var(--brand-primary)" }}
            >
              <CheckCircle2 className="h-6 w-6 text-white" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h2 className="mt-5 text-2xl font-bold md:text-3xl" style={inkStyle}>
              Hồ sơ của bạn đang chờ duyệt
            </h2>
            <p className={`mt-4 text-sm md:text-base ${tone.body}`}>
              {planChoice === "TRIAL"
                ? "Khi hồ sơ được duyệt, bạn sẽ nhận link kích hoạt 14 ngày dùng thử và email đặt mật khẩu."
                : "Khi hồ sơ được duyệt, bạn sẽ nhận link thanh toán PayOS. Sau khi PayOS xác nhận, hệ thống gửi email đặt mật khẩu Brand Manager."}
            </p>
          </GlassFrame>
        </div>
      </section>
    );
  }

  return (
    <section id="signup-form" className="py-20 md:py-28" style={sectionStyle}>
      <div className="mx-auto max-w-5xl px-6">
        {/* Tiêu đề nằm ngoài thẻ; trên ảnh nền thì dùng chữ trắng có bóng nhẹ cho dễ đọc. */}
        <div style={glass ? { textShadow: `0 1px 12px color-mix(in srgb, ${palette.ink} 45%, transparent)` } : undefined}>
          <span className={`text-xs font-semibold uppercase tracking-widest ${glass ? "text-white/70" : tone.eyebrow}`}>
            Bắt đầu
          </span>
          <h2 className={`mt-2 text-2xl font-bold md:text-3xl ${glass ? "text-white" : ""}`} style={glass ? undefined : inkStyle}>
            Nộp hồ sơ đăng ký
          </h2>
          <p className={`mt-3 text-sm ${glass ? "text-white/85" : tone.body}`}>
            Chọn dùng thử 14 ngày hoặc gói trả phí mong muốn. Bạn chỉ thanh toán qua PayOS sau khi hồ sơ được duyệt.
          </p>
        </div>

        <GlassFrame glass={glass} className="mt-8">
          <form
            noValidate
            onSubmit={handleSubmit}
            className={`grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2 ${glass ? "" : "mt-8 rounded-[14px] border border-zinc-200 bg-white p-6 sm:p-8"}`}
          >
            {/* Cột trái: các ô nhập và nút gửi; cột phải: chọn gói. Màn hẹp xếp dọc theo thứ tự DOM. */}
            <div className="space-y-5 md:col-start-1 md:row-start-1">
              <Field glass={glass}
                id="businessName"
                label="Tên doanh nghiệp"
                value={values.businessName}
                onChange={updateField("businessName")}
                error={errors.businessName}
              />
              <Field glass={glass}
                id="taxCode"
                label="Mã số thuế"
                value={values.taxCode}
                onChange={updateField("taxCode")}
                error={errors.taxCode}
              />
              <Field glass={glass}
                id="headquartersAddress"
                label="Địa chỉ trụ sở"
                value={values.headquartersAddress}
                onChange={updateField("headquartersAddress")}
                error={errors.headquartersAddress}
              />
              <Field glass={glass}
                id="representativeName"
                label="Họ tên người đại diện"
                value={values.representativeName}
                onChange={updateField("representativeName")}
                error={errors.representativeName}
              />
              <Field glass={glass}
                id="representativeEmail"
                label="Email người đại diện"
                type="email"
                value={values.representativeEmail}
                onChange={updateField("representativeEmail")}
                error={errors.representativeEmail}
              />
              <Field glass={glass}
                id="representativePhone"
                label="Số điện thoại người đại diện"
                type="tel"
                value={values.representativePhone}
                onChange={updateField("representativePhone")}
                error={errors.representativePhone}
              />
            </div>

            <fieldset className="md:col-start-2 md:row-span-2 md:row-start-1">
              <legend className="mb-3 text-sm font-medium" style={inkStyle}>Gói dịch vụ mong muốn</legend>
              <div className="space-y-2">
                <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${tone.option}`}>
                  <input type="radio" name="planChoice" value="TRIAL" checked={planChoice === "TRIAL"} onChange={() => setPlanChoice("TRIAL")} className="mt-1" />
                  <span><strong>Dùng thử 14 ngày</strong><span className={`mt-1 block text-sm ${tone.optionBody}`}>Miễn phí, hạn mức tương đương BASIC. Không cần PayOS.</span></span>
                </label>
                {plans.map((plan) => (
                  <label key={plan.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${tone.option}`}>
                    <input type="radio" name="planChoice" value={plan.id} checked={planChoice === plan.id} onChange={() => setPlanChoice(plan.id)} className="mt-1" />
                    <span><strong>{plan.name} · {formatVnd(plan.monthlyPrice)}/tháng</strong><span className={`mt-1 block text-sm ${tone.optionBody}`}>{plan.description || `${plan.maxBranches} chi nhánh · ${plan.maxAccounts} tài khoản`}</span></span>
                  </label>
                ))}
              </div>
              {plansError && <p role="status" className="mt-2 text-sm text-amber-700">{plansError}</p>}
              {planError && <p role="alert" className="mt-2 text-sm text-red-700">{planError}</p>}
              <p className={`mt-2 text-xs ${tone.note}`}>Gói trả phí được thanh toán trên PayOS sau khi hồ sơ được duyệt.</p>
            </fieldset>

            <div className="space-y-5 md:col-start-1 md:row-start-2 md:self-end">
              {submitError && (
                <p role="alert" className="text-sm" style={{ color: palette.error.text }}>
                  {submitError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg px-6 py-3 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60"
                style={{ backgroundColor: "var(--brand-primary)", color: palette.onBrand }}
              >
                {submitting ? "Đang gửi…" : "Nộp hồ sơ đăng ký"}
              </button>
            </div>
          </form>
        </GlassFrame>
      </div>
    </section>
  );
}

/** Bọc nội dung trong thẻ kính mờ khi `glass`; nền sáng thì để nguyên. */
function GlassFrame({ glass, className = "", children }: { glass: boolean; className?: string; children: ReactNode }) {
  if (!glass) return <>{children}</>;
  return (
    <div className={`p-6 sm:p-10 ${className}`} style={glassCardStyle}>
      {children}
    </div>
  );
}

type FieldProps = {
  id: keyof FormValues;
  label: string;
  value: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  type?: string;
  glass?: boolean;
};

function Field({ id, label, value, onChange, error, type = "text", glass = false }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className={`block text-sm font-medium ${toneFor(glass).label}`}>
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        value={value}
        onChange={onChange}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-400 focus:outline-none"
        style={{ color: "var(--fnb-ink)" }}
      />
      {error && (
        <p id={`${id}-error`} className={`mt-1.5 text-xs ${glass ? "text-red-700" : "text-red-600"}`}>
          {error}
        </p>
      )}
    </div>
  );
}
