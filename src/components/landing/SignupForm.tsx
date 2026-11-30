import { useEffect, useState, type FormEvent } from "react";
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

export default function SignupForm() {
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
      <section id="signup-form" className="py-20 md:py-28" style={{ backgroundColor: palette.paperSubtle }}>
        <div className="mx-auto max-w-2xl px-6 text-center">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            <CheckCircle2 className="h-6 w-6 text-white" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h2 className="mt-5 text-2xl font-bold md:text-3xl" style={{ color: "var(--fnb-ink)" }}>
            Hồ sơ của bạn đang chờ duyệt
          </h2>
          <p className="mt-4 text-sm text-zinc-600 md:text-base">
            {planChoice === "TRIAL"
              ? "Khi hồ sơ được duyệt, bạn sẽ nhận link kích hoạt 14 ngày dùng thử và email đặt mật khẩu."
              : "Khi hồ sơ được duyệt, bạn sẽ nhận link thanh toán PayOS. Sau khi PayOS xác nhận, hệ thống gửi email đặt mật khẩu Brand Manager."}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section id="signup-form" className="py-20 md:py-28" style={{ backgroundColor: palette.paperSubtle }}>
      <div className="mx-auto max-w-2xl px-6">
        <span className="text-xs font-semibold uppercase tracking-widest text-zinc-400">Bắt đầu</span>
        <h2 className="mt-2 text-2xl font-bold md:text-3xl" style={{ color: "var(--fnb-ink)" }}>
          Nộp hồ sơ đăng ký
        </h2>
        <p className="mt-3 text-sm text-zinc-600">
          Chọn dùng thử 14 ngày hoặc gói trả phí mong muốn. Bạn chỉ thanh toán qua PayOS sau khi hồ sơ được duyệt.
        </p>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="mt-8 space-y-5 rounded-[14px] border border-zinc-200 bg-white p-6 sm:p-8"
        >
          <Field
            id="businessName"
            label="Tên doanh nghiệp"
            value={values.businessName}
            onChange={updateField("businessName")}
            error={errors.businessName}
          />
          <Field
            id="taxCode"
            label="Mã số thuế"
            value={values.taxCode}
            onChange={updateField("taxCode")}
            error={errors.taxCode}
          />
          <Field
            id="headquartersAddress"
            label="Địa chỉ trụ sở"
            value={values.headquartersAddress}
            onChange={updateField("headquartersAddress")}
            error={errors.headquartersAddress}
          />
          <Field
            id="representativeName"
            label="Họ tên người đại diện"
            value={values.representativeName}
            onChange={updateField("representativeName")}
            error={errors.representativeName}
          />
          <Field
            id="representativeEmail"
            label="Email người đại diện"
            type="email"
            value={values.representativeEmail}
            onChange={updateField("representativeEmail")}
            error={errors.representativeEmail}
          />
          <Field
            id="representativePhone"
            label="Số điện thoại người đại diện"
            type="tel"
            value={values.representativePhone}
            onChange={updateField("representativePhone")}
            error={errors.representativePhone}
          />

          <fieldset>
            <legend className="mb-3 text-sm font-medium" style={{ color: "var(--fnb-ink)" }}>Gói dịch vụ mong muốn</legend>
            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-zinc-200 p-4">
                <input type="radio" name="planChoice" value="TRIAL" checked={planChoice === "TRIAL"} onChange={() => setPlanChoice("TRIAL")} className="mt-1" />
                <span><strong>Dùng thử 14 ngày</strong><span className="mt-1 block text-sm text-zinc-600">Miễn phí, hạn mức tương đương BASIC. Không cần PayOS.</span></span>
              </label>
              {plans.map((plan) => (
                <label key={plan.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-zinc-200 p-4">
                  <input type="radio" name="planChoice" value={plan.id} checked={planChoice === plan.id} onChange={() => setPlanChoice(plan.id)} className="mt-1" />
                  <span><strong>{plan.name} · {formatVnd(plan.monthlyPrice)}/tháng</strong><span className="mt-1 block text-sm text-zinc-600">{plan.description || `${plan.maxBranches} chi nhánh · ${plan.maxAccounts} tài khoản`}</span></span>
                </label>
              ))}
            </div>
            {plansError && <p role="status" className="mt-2 text-sm text-amber-700">{plansError}</p>}
            {planError && <p role="alert" className="mt-2 text-sm text-red-700">{planError}</p>}
            <p className="mt-2 text-xs text-zinc-500">Gói trả phí được thanh toán trên PayOS sau khi hồ sơ được duyệt.</p>
          </fieldset>

          {submitError && (
            <p role="alert" className="text-sm" style={{ color: palette.error.text }}>
              {submitError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg px-6 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: "var(--brand-primary)" }}
          >
            {submitting ? "Đang gửi…" : "Nộp hồ sơ đăng ký"}
          </button>
        </form>
      </div>
    </section>
  );
}

type FieldProps = {
  id: keyof FormValues;
  label: string;
  value: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  type?: string;
};

function Field({ id, label, value, onChange, error, type = "text" }: FieldProps) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-zinc-700">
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
        className="mt-1.5 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-400 focus:outline-none"
        style={{ color: "var(--fnb-ink)" }}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
