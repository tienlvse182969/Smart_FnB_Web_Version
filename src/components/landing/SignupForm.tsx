import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CheckCircle2, Check, ShieldCheck } from "lucide-react";
import { adminApi } from "../../api";
import { ApiError } from "../../api/http/client";
import { DOCUMENT_LABEL, DOCUMENT_TYPES, buildSubmitForm, registrationApi, type RegistrationRequirements } from "../../api/registration";
import { palette } from "../../theme";
import { formatVnd } from "../../lib/reportFormat";
import type { RegistrationBusinessType, RegistrationDocumentType, ServicePlan } from "../../types";
import EvidenceField from "../registration/EvidenceField";
import OtpInput from "../registration/OtpInput";
import TurnstileWidget, { TURNSTILE_SITE_KEY, type TurnstileHandle } from "../registration/TurnstileWidget";
import {
  DEFAULT_MAX_BYTES,
  emailPattern,
  normalizeEmail,
  normalizeTaxCode,
  otpErrorText,
  phonePattern,
  submitFailure,
  taxCodeError,
} from "../registration/registrationRules";

type FormValues = {
  businessName: string;
  businessType: RegistrationBusinessType;
  taxCode: string;
  headquartersAddress: string;
  expectedBranchCount: string;
  planId: string;
  representativeName: string;
  representativeEmail: string;
  representativePhone: string;
};
type TextField = Exclude<keyof FormValues, "businessType" | "planId">;
type Ticket = { value: string; email: string; expiresAt: number };

const initialValues: FormValues = {
  businessName: "",
  businessType: "ENTERPRISE",
  taxCode: "",
  headquartersAddress: "",
  expectedBranchCount: "1",
  planId: "",
  representativeName: "",
  representativeEmail: "",
  representativePhone: "",
};

const STEPS = ["Thông tin", "Xác thực email", "Minh chứng", "Xem lại và nộp"];
const BUSINESS_TYPE_LABEL: Record<RegistrationBusinessType, string> = { ENTERPRISE: "Doanh nghiệp", HOUSEHOLD: "Hộ kinh doanh" };
const DOCUMENT_HINT: Record<RegistrationDocumentType, string> = {
  BUSINESS_CERT: "Ảnh chụp hoặc bản quét rõ nét, thấy đủ tên đơn vị và mã số thuế.",
  ID_FRONT: "Chụp mặt có ảnh của CCCD người đại diện, đủ bốn góc, không loá.",
  ID_BACK: "Chụp mặt sau của cùng CCCD, đủ bốn góc, không loá.",
};
const PHONE_HINT = "Số điện thoại bắt đầu bằng 0, gồm 10 hoặc 11 chữ số";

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
    ? { eyebrow: "text-zinc-600", body: "text-zinc-700", note: "text-zinc-600", option: "border-white/70 bg-white/45", optionBody: "text-zinc-700", label: "text-zinc-800" }
    : { eyebrow: "text-zinc-400", body: "text-zinc-600", note: "text-zinc-500", option: "border-zinc-200", optionBody: "text-zinc-600", label: "text-zinc-700" };
}

/**
 * Nộp hồ sơ đăng ký: wizard 4 bước (Thông tin → Xác thực email → Minh chứng → Xem lại và nộp).
 * Dữ liệu, tệp và ảnh CCCD chỉ nằm trong bộ nhớ của trang, không ghi localStorage hay sessionStorage.
 */
export default function SignupForm({ glass = false }: SignupFormProps) {
  const tone = toneFor(glass);
  const sectionStyle = glass ? undefined : { backgroundColor: palette.paperSubtle };
  const inkStyle = { color: "var(--fnb-ink)" };

  const [step, setStep] = useState(1);
  const [values, setValues] = useState<FormValues>(initialValues);
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [plans, setPlans] = useState<ServicePlan[]>([]);
  const [plansError, setPlansError] = useState("");
  const [requirements, setRequirements] = useState<RegistrationRequirements>();
  const [requirementsError, setRequirementsError] = useState("");

  // Bước 2
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [otpToken, setOtpToken] = useState<string | null>(null);
  const otpCaptcha = useRef<TurnstileHandle>(null);
  const [captchaDown, setCaptchaDown] = useState(false);

  // Bước 3
  const [files, setFiles] = useState<Partial<Record<RegistrationDocumentType, File>>>({});
  const [consent, setConsent] = useState(false);
  const [evidenceErrors, setEvidenceErrors] = useState<Partial<Record<RegistrationDocumentType | "consent", string>>>({});
  const [serverFileError, setServerFileError] = useState("");

  // Bước 4
  const [submitToken, setSubmitToken] = useState<string | null>(null);
  const submitCaptcha = useRef<TurnstileHandle>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const [progress, setProgress] = useState(0);
  const [submitError, setSubmitError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    void adminApi.listPublicPlans().then((items) => { if (active) { setPlans(items.filter((plan) => plan.monthlyPrice > 0 && plan.code !== "TRIAL")); setPlansError(""); } })
      .catch(() => { if (active) setPlansError("Không tải được các gói trả phí. Vui lòng thử lại sau."); });
    void registrationApi.requirements().then((data) => { if (active) { setRequirements(data); setRequirementsError(""); } })
      .catch(() => { if (active) setRequirementsError("Không tải được quy định nộp hồ sơ. Vui lòng tải lại trang."); });
    return () => { active = false; };
  }, []);

  // Đếm ngược gửi lại mã theo mốc thời gian (không trôi khi tab bị trình duyệt làm chậm).
  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);
  const cooldownLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));

  const email = normalizeEmail(values.representativeEmail);
  const ticketValid = Boolean(ticket && ticket.email === email && ticket.expiresAt > now);
  const maxBytes = requirements?.documents.maxBytes ?? DEFAULT_MAX_BYTES;
  const branchRange = requirements?.expectedBranchCount ?? { min: 1, max: 100 };
  const chosenPlan = plans.find((plan) => plan.id === values.planId);

  // Đổi email sau khi đã xác minh: vé cũ mất hiệu lực, phải xác minh lại từ đầu.
  const onEmailChanged = (next: string) => {
    if (ticket && ticket.email !== normalizeEmail(next)) setTicket(null);
    setOtpSent(false);
    setOtpCode("");
    setOtpError("");
    setCooldownUntil(0);
  };

  const setText = (field: TextField) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    setValues((prev) => ({ ...prev, [field]: next }));
    if (field === "representativeEmail") onEmailChanged(next);
  };

  const validateInfo = (): boolean => {
    const next: Partial<Record<keyof FormValues, string>> = {};
    if (!values.businessName.trim()) next.businessName = "Vui lòng nhập tên doanh nghiệp";
    const taxProblem = taxCodeError(values.taxCode, values.businessType);
    if (taxProblem) next.taxCode = taxProblem;
    if (!values.headquartersAddress.trim()) next.headquartersAddress = "Vui lòng nhập địa chỉ trụ sở";
    const count = Number(values.expectedBranchCount);
    if (!/^\d+$/.test(values.expectedBranchCount.trim()) || count < branchRange.min || count > branchRange.max) {
      next.expectedBranchCount = `Nhập số chi nhánh từ ${branchRange.min} đến ${branchRange.max}`;
    }
    if (!chosenPlan) next.planId = "Vui lòng chọn gói dịch vụ mong muốn";
    if (!values.representativeName.trim()) next.representativeName = "Vui lòng nhập họ tên người đại diện";
    if (!emailPattern.test(values.representativeEmail.trim())) next.representativeEmail = "Email không hợp lệ";
    if (!phonePattern.test(values.representativePhone.trim())) next.representativePhone = "Số điện thoại không hợp lệ";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const validateEvidence = (): boolean => {
    const next: Partial<Record<RegistrationDocumentType | "consent", string>> = {};
    for (const type of DOCUMENT_TYPES) if (!files[type]) next[type] = "Vui lòng tải tệp này lên";
    if (!consent) next.consent = "Bạn cần đồng ý để chúng tôi xử lý các giấy tờ này";
    setEvidenceErrors(next);
    return Object.keys(next).length === 0;
  };

  const goNext = () => {
    if (step === 1 && validateInfo()) setStep(2);
    else if (step === 2 && ticketValid) setStep(3);
    else if (step === 3 && validateEvidence()) { setServerFileError(""); setStep(4); }
  };

  const sendOtp = useCallback(async () => {
    if (otpBusy || cooldownLeft > 0) return;
    setOtpBusy(true);
    setOtpError("");
    try {
      const result = await registrationApi.sendOtp(email, otpToken ?? undefined);
      setOtpSent(true);
      setOtpCode("");
      setCooldownUntil(Date.now() + (result.resendAfterSeconds ?? requirements?.otp.resendAfterSeconds ?? 60) * 1000);
      setNow(Date.now());
    } catch (error) {
      setOtpError(otpErrorText(error));
      if (error instanceof ApiError && error.status === 429) setCooldownUntil(Date.now() + 60_000);
    } finally {
      // Token Turnstile chỉ dùng một lần: làm mới sau mỗi lần gửi, thành công hay không.
      otpCaptcha.current?.reset();
      setOtpBusy(false);
    }
  }, [otpBusy, cooldownLeft, email, otpToken, requirements]);

  const verifyOtp = async (code: string) => {
    if (otpBusy || code.length !== 6) return;
    setOtpBusy(true);
    setOtpError("");
    try {
      const result = await registrationApi.verifyOtp(email, code);
      setTicket({ value: result.ticket, email, expiresAt: Date.parse(result.expiresAt) });
      setNow(Date.now());
      setOtpCode("");
    } catch (error) {
      setOtpError(otpErrorText(error));
      setOtpCode("");
    } finally {
      setOtpBusy(false);
    }
  };

  const submit = async () => {
    if (submitLock.current || !ticket || !chosenPlan || !requirements) return;
    if (!ticketValid) {
      setTicket(null);
      setSubmitError("");
      setStep(2);
      setOtpError("Phiên xác minh email đã hết hạn. Dữ liệu và tệp của bạn vẫn được giữ, chỉ cần xác minh lại email.");
      return;
    }
    if (TURNSTILE_SITE_KEY && !submitToken) { setSubmitError("Vui lòng hoàn thành captcha trước khi nộp."); return; }
    submitLock.current = true;
    setSubmitting(true);
    setSubmitError("");
    setProgress(0);
    try {
      const form = buildSubmitForm(
        {
          businessName: values.businessName,
          businessType: values.businessType,
          taxCode: normalizeTaxCode(values.taxCode),
          headquartersAddress: values.headquartersAddress,
          expectedBranchCount: Number(values.expectedBranchCount),
          requestedPlanId: chosenPlan.id,
          representativeName: values.representativeName,
          representativeEmail: values.representativeEmail,
          representativePhone: values.representativePhone,
          consentVersion: requirements.consentVersion,
          emailTicket: ticket.value,
          turnstileToken: submitToken ?? undefined,
        },
        files as Record<RegistrationDocumentType, File>,
      );
      await registrationApi.submit(form, setProgress);
      // Xong: bỏ hết dữ liệu nhạy cảm khỏi bộ nhớ trang.
      setFiles({});
      setValues(initialValues);
      setTicket(null);
      setDone(true);
    } catch (error) {
      const failure = submitFailure(error);
      if (failure.clearTicket) { setTicket(null); setOtpSent(false); setOtpError(failure.text); }
      else if (failure.step === 3) setServerFileError(failure.text);
      else if (failure.step === 1) setErrors((prev) => ({ ...prev, ...(failure.text.includes("Mã số thuế") ? { taxCode: failure.text } : { planId: failure.text }) }));
      setSubmitError(failure.step === 4 || failure.step === 3 ? failure.text : "");
      setStep(failure.step);
      // Mỗi token Turnstile chỉ dùng một lần: lấy token mới cho lần nộp kế tiếp.
      submitCaptcha.current?.reset();
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const consentText = useMemo(() => "Tôi đồng ý để Smart F&B xử lý ảnh giấy chứng nhận và CCCD của người đại diện.", []);

  if (done) {
    return (
      <section id="signup-form" className="py-20 md:py-28" style={sectionStyle}>
        <div className="mx-auto max-w-2xl px-6 text-center">
          <GlassFrame glass={glass}>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full" style={{ backgroundColor: "var(--brand-primary)" }}>
              <CheckCircle2 className="h-6 w-6 text-white" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h2 className="mt-5 text-2xl font-bold md:text-3xl" style={inkStyle}>Đã nhận hồ sơ</h2>
            <p className={`mt-4 text-sm md:text-base ${tone.body}`}>Kiểm tra email để nhận link theo dõi.</p>
          </GlassFrame>
        </div>
      </section>
    );
  }

  const stepper = (
    <ol className="mb-8 flex flex-wrap items-center gap-x-2 gap-y-3" aria-label="Các bước nộp hồ sơ">
      {STEPS.map((label, index) => {
        const number = index + 1;
        const reached = number < step;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={number === step ? "step" : undefined}>
            <button
              type="button"
              disabled={!reached || submitting}
              onClick={() => setStep(number)}
              className="flex items-center gap-2 text-sm disabled:cursor-default"
              style={{ color: number <= step ? "var(--fnb-ink)" : palette.textMuted, fontWeight: number === step ? 600 : 500 }}
            >
              <span
                className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold"
                style={{ backgroundColor: number <= step ? "var(--brand-primary)" : "transparent", color: number <= step ? palette.onBrand : palette.textMuted, border: number <= step ? "none" : `1.5px solid ${palette.line}` }}
              >
                {reached ? <Check size={14} aria-hidden="true" /> : number}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </button>
            {number < STEPS.length && <span aria-hidden="true" className="hidden h-px w-6 sm:block" style={{ backgroundColor: palette.line }} />}
          </li>
        );
      })}
    </ol>
  );

  return (
    <section id="signup-form" className="py-20 md:py-28" style={sectionStyle}>
      <div className="mx-auto max-w-4xl px-6">
        <div style={glass ? { textShadow: `0 1px 12px color-mix(in srgb, ${palette.ink} 45%, transparent)` } : undefined}>
          <span className={`text-xs font-semibold uppercase tracking-widest ${glass ? "text-white/70" : tone.eyebrow}`}>Bắt đầu</span>
          <h2 className={`mt-2 text-2xl font-bold md:text-3xl ${glass ? "text-white" : ""}`} style={glass ? undefined : inkStyle}>Nộp hồ sơ đăng ký</h2>
          <p className={`mt-3 text-sm ${glass ? "text-white/85" : tone.body}`}>
            Hồ sơ được nhân viên nền tảng xem xét. Sau khi được duyệt, bạn kích hoạt bằng cách trả tháng đầu hoặc dùng thử 14 ngày gói Cơ bản.
          </p>
        </div>

        <GlassFrame glass={glass} className="mt-8">
          <div className={glass ? "" : "mt-8 rounded-[14px] border border-zinc-200 bg-white p-6 sm:p-8"}>
            {stepper}
            {requirementsError && <p role="alert" className="mb-4 text-sm" style={{ color: palette.error.text }}>{requirementsError}</p>}

            {step === 1 && (
              <div className="grid grid-cols-1 gap-x-10 gap-y-5 md:grid-cols-2">
                <div className="space-y-5">
                  <fieldset>
                    <legend className={`mb-2 block text-sm font-medium ${tone.label}`}>Loại hình</legend>
                    <div className="flex gap-2">
                      {(Object.keys(BUSINESS_TYPE_LABEL) as RegistrationBusinessType[]).map((type) => (
                        <label key={type} className={`flex flex-1 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${tone.option}`}>
                          <input type="radio" name="businessType" value={type} checked={values.businessType === type} onChange={() => { setValues((prev) => ({ ...prev, businessType: type })); setErrors((prev) => ({ ...prev, taxCode: undefined })); }} />
                          {BUSINESS_TYPE_LABEL[type]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <Field glass={glass} id="businessName" label="Tên doanh nghiệp" value={values.businessName} onChange={setText("businessName")} error={errors.businessName} />
                  <Field glass={glass} id="taxCode" label="Mã số thuế" value={values.taxCode} onChange={setText("taxCode")} error={errors.taxCode} hint="Có thể nhập cả dấu cách hoặc dấu gạch, hệ thống tự bỏ" />
                  <Field glass={glass} id="headquartersAddress" label="Địa chỉ trụ sở" value={values.headquartersAddress} onChange={setText("headquartersAddress")} error={errors.headquartersAddress} />
                  <Field glass={glass} id="expectedBranchCount" label="Số chi nhánh dự kiến" type="text" inputMode="numeric" value={values.expectedBranchCount} onChange={setText("expectedBranchCount")} error={errors.expectedBranchCount} hint={`Từ ${branchRange.min} đến ${branchRange.max}`} />
                  <Field glass={glass} id="representativeName" label="Họ tên người đại diện" value={values.representativeName} onChange={setText("representativeName")} error={errors.representativeName} />
                  <Field glass={glass} id="representativeEmail" label="Email người đại diện" type="email" value={values.representativeEmail} onChange={setText("representativeEmail")} error={errors.representativeEmail} hint="Chúng tôi sẽ gửi mã xác minh và link theo dõi hồ sơ tới email này" />
                  <Field glass={glass} id="representativePhone" label="Số điện thoại người đại diện" type="tel" value={values.representativePhone} onChange={setText("representativePhone")} error={errors.representativePhone} hint={PHONE_HINT} />
                </div>
                <fieldset>
                  <legend className="mb-3 text-sm font-medium" style={inkStyle}>Gói dịch vụ mong muốn</legend>
                  <div className="space-y-2">
                    {plans.map((plan) => (
                      <label key={plan.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${tone.option}`}>
                        <input type="radio" name="planChoice" value={plan.id} checked={values.planId === plan.id} onChange={() => { setValues((prev) => ({ ...prev, planId: plan.id })); setErrors((prev) => ({ ...prev, planId: undefined })); }} className="mt-1" />
                        <span><strong>{plan.name} · {formatVnd(plan.monthlyPrice)}/tháng</strong><span className={`mt-1 block text-sm ${tone.optionBody}`}>{plan.description || `${plan.maxBranches} chi nhánh · ${plan.maxAccounts} tài khoản`}</span></span>
                      </label>
                    ))}
                  </div>
                  {plansError && <p role="status" className="mt-2 text-sm text-amber-700">{plansError}</p>}
                  {errors.planId && <p role="alert" className="mt-2 text-sm text-red-700">{errors.planId}</p>}
                  <p className={`mt-3 text-xs ${tone.note}`}>Sau khi hồ sơ được duyệt, bạn có thể dùng thử 14 ngày gói Cơ bản.</p>
                </fieldset>
              </div>
            )}

            {step === 2 && (
              <div className="mx-auto max-w-md space-y-5">
                <div>
                  <h3 className="text-lg font-semibold" style={inkStyle}>Xác thực email</h3>
                  <p className={`mt-1 text-sm ${tone.body}`}>Mã gồm 6 chữ số sẽ được gửi tới <strong>{values.representativeEmail.trim()}</strong>. Muốn dùng email khác, hãy quay lại bước 1.</p>
                </div>
                {ticketValid ? (
                  <div role="status" className="flex items-start gap-3 rounded-lg border p-4" style={{ borderColor: palette.success.border, background: palette.success.bg, color: palette.success.text }}>
                    <ShieldCheck size={20} aria-hidden="true" />
                    <div className="text-sm"><strong>Email đã được xác minh.</strong><br />Phiên xác minh có hiệu lực trong 30 phút; hãy hoàn tất hồ sơ trong thời gian này.</div>
                  </div>
                ) : (
                  <>
                    <TurnstileWidget ref={otpCaptcha} onToken={setOtpToken} onUnavailable={() => setCaptchaDown(true)} />
                    {captchaDown && <p role="alert" className="text-sm" style={{ color: palette.error.text }}>Không tải được captcha. Hãy tắt trình chặn quảng cáo hoặc tải lại trang.</p>}
                    {otpSent && (
                      <div className="space-y-2">
                        <label className={`block text-sm font-medium ${tone.label}`}>Nhập mã xác minh</label>
                        <OtpInput value={otpCode} onChange={setOtpCode} disabled={otpBusy} invalid={Boolean(otpError)} onComplete={(code) => void verifyOtp(code)} />
                      </div>
                    )}
                    {otpError && <p role="alert" className="text-sm" style={{ color: palette.error.text }}>{otpError}</p>}
                    <div className="flex flex-wrap gap-3">
                      {otpSent && (
                        <button type="button" disabled={otpBusy || otpCode.length !== 6} onClick={() => void verifyOtp(otpCode)} className="rounded-lg px-5 py-2.5 text-sm font-medium disabled:opacity-60" style={{ backgroundColor: "var(--brand-primary)", color: palette.onBrand }}>
                          {otpBusy ? "Đang kiểm tra…" : "Xác minh"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={otpBusy || cooldownLeft > 0 || (Boolean(TURNSTILE_SITE_KEY) && !otpToken)}
                        onClick={() => void sendOtp()}
                        className="rounded-lg border px-5 py-2.5 text-sm font-medium disabled:opacity-60"
                        style={otpSent ? { borderColor: palette.line, color: "var(--fnb-ink)" } : { backgroundColor: "var(--brand-primary)", color: palette.onBrand, borderColor: "transparent" }}
                      >
                        {cooldownLeft > 0 ? `Gửi lại mã sau ${cooldownLeft}s` : otpSent ? "Gửi lại mã" : otpBusy ? "Đang gửi…" : "Gửi mã xác minh"}
                      </button>
                    </div>
                    {otpSent && <p className={`text-xs ${tone.note}`}>Mã có hiệu lực 10 phút. Không thấy thư? Kiểm tra mục thư rác.</p>}
                  </>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold" style={inkStyle}>Minh chứng và đồng ý</h3>
                  <p className={`mt-1 text-sm ${tone.body}`}>Tải lên 3 tệp, mỗi tệp là ảnh JPG, PNG hoặc PDF, tối đa {Math.round(maxBytes / 1024 / 1024)}MB.</p>
                </div>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                  {DOCUMENT_TYPES.map((type) => (
                    <EvidenceField
                      key={type}
                      id={`evidence-${type}`}
                      label={DOCUMENT_LABEL[type]}
                      hint={DOCUMENT_HINT[type]}
                      file={files[type]}
                      maxBytes={maxBytes}
                      externalError={evidenceErrors[type]}
                      onChange={(file) => { setFiles((prev) => ({ ...prev, [type]: file })); setEvidenceErrors((prev) => ({ ...prev, [type]: undefined })); setServerFileError(""); }}
                    />
                  ))}
                </div>
                {serverFileError && <p role="alert" className="text-sm" style={{ color: palette.error.text }}>{serverFileError}</p>}
                <div className="rounded-lg border p-4" style={{ borderColor: palette.line, background: palette.paperSubtle }}>
                  <label className="flex cursor-pointer items-start gap-3 text-sm" style={inkStyle}>
                    <input type="checkbox" checked={consent} onChange={(event) => { setConsent(event.target.checked); setEvidenceErrors((prev) => ({ ...prev, consent: undefined })); }} className="mt-1" />
                    <span>
                      <strong>{consentText}</strong>
                      <span className={`mt-2 block ${tone.optionBody}`}>
                        Ảnh CCCD là dữ liệu cá nhân nhạy cảm. Chúng tôi chỉ dùng để xác minh hồ sơ đăng ký, chỉ nhân viên nền tảng được xem, và xoá tệp sau 30 ngày kể từ khi hồ sơ kết thúc.
                      </span>
                    </span>
                  </label>
                  {evidenceErrors.consent && <p role="alert" className="mt-2 text-sm text-red-700">{evidenceErrors.consent}</p>}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-6">
                <h3 className="text-lg font-semibold" style={inkStyle}>Xem lại và nộp</h3>
                <Summary title="Thông tin doanh nghiệp" onEdit={() => setStep(1)} disabled={submitting} rows={[
                  ["Loại hình", BUSINESS_TYPE_LABEL[values.businessType]],
                  ["Tên", values.businessName.trim()],
                  ["Mã số thuế", normalizeTaxCode(values.taxCode)],
                  ["Địa chỉ trụ sở", values.headquartersAddress.trim()],
                  ["Số chi nhánh dự kiến", values.expectedBranchCount],
                  ["Gói mong muốn", chosenPlan ? `${chosenPlan.name} · ${formatVnd(chosenPlan.monthlyPrice)}/tháng` : "—"],
                ]} />
                <Summary title="Người đại diện" onEdit={() => setStep(1)} disabled={submitting} rows={[
                  ["Họ tên", values.representativeName.trim()],
                  ["Email", `${values.representativeEmail.trim()} (đã xác minh)`],
                  ["Điện thoại", values.representativePhone.trim()],
                ]} />
                <Summary title="Minh chứng" onEdit={() => setStep(3)} disabled={submitting} rows={DOCUMENT_TYPES.map((type) => [DOCUMENT_LABEL[type], files[type]?.name ?? "—"] as [string, string])} />
                <TurnstileWidget ref={submitCaptcha} onToken={setSubmitToken} />
                {submitting && (
                  <div aria-live="polite">
                    <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: palette.line }}>
                      <div className="h-full rounded-full transition-all" style={{ width: `${progress}%`, background: "var(--brand-primary)" }} />
                    </div>
                    <p className={`mt-1 text-xs ${tone.note}`}>{progress < 100 ? `Đang tải lên ${progress}%…` : "Đang xử lý hồ sơ…"}</p>
                  </div>
                )}
                {submitError && <p role="alert" className="text-sm" style={{ color: palette.error.text }}>{submitError}</p>}
              </div>
            )}

            <div className="mt-8 flex items-center justify-between gap-3">
              {step > 1 ? (
                <button type="button" disabled={submitting} onClick={() => setStep(step - 1)} className="rounded-lg border px-5 py-2.5 text-sm font-medium disabled:opacity-60" style={{ borderColor: palette.line, color: "var(--fnb-ink)" }}>Quay lại</button>
              ) : <span />}
              {step < 4 ? (
                <button type="button" disabled={step === 2 && !ticketValid} onClick={goNext} className="rounded-lg px-6 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: "var(--brand-primary)", color: palette.onBrand }}>Tiếp tục</button>
              ) : (
                <button type="button" disabled={submitting} onClick={() => void submit()} className="rounded-lg px-6 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-60" style={{ backgroundColor: "var(--brand-primary)", color: palette.onBrand }}>
                  {submitting ? "Đang gửi…" : "Nộp hồ sơ đăng ký"}
                </button>
              )}
            </div>
          </div>
        </GlassFrame>
      </div>
    </section>
  );
}

/** Bọc nội dung trong thẻ kính mờ khi `glass`; nền sáng thì để nguyên. */
function GlassFrame({ glass, className = "", children }: { glass: boolean; className?: string; children: ReactNode }) {
  if (!glass) return <>{children}</>;
  return <div className={`p-6 sm:p-10 ${className}`} style={glassCardStyle}>{children}</div>;
}

function Summary({ title, rows, onEdit, disabled }: { title: string; rows: [string, string][]; onEdit: () => void; disabled?: boolean }) {
  return (
    <section className="rounded-lg border" style={{ borderColor: palette.line }}>
      <div className="flex items-center justify-between px-4 py-2.5" style={{ borderBottom: `1px solid ${palette.line}` }}>
        <h4 className="text-sm font-semibold" style={{ color: "var(--fnb-ink)" }}>{title}</h4>
        <button type="button" disabled={disabled} onClick={onEdit} className="text-sm underline disabled:opacity-50" style={{ color: "var(--brand-primary)" }}>Sửa</button>
      </div>
      <dl className="px-4 py-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-1.5">
            <dt style={{ color: palette.textMuted }}>{label}</dt>
            <dd className="text-right font-medium" style={{ color: "var(--fnb-ink)", overflowWrap: "anywhere" }}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  hint?: string;
  type?: string;
  inputMode?: "numeric" | "text";
  glass?: boolean;
};

function Field({ id, label, value, onChange, error, hint, type = "text", inputMode, glass = false }: FieldProps) {
  const describedBy = [error ? `${id}-error` : "", hint ? `${id}-hint` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <label htmlFor={id} className={`block text-sm font-medium ${toneFor(glass).label}`}>{label}</label>
      <input
        id={id}
        name={id}
        type={type}
        inputMode={inputMode}
        value={value}
        onChange={onChange}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-400 focus:outline-none"
        style={{ color: "var(--fnb-ink)" }}
      />
      {hint && !error && <p id={`${id}-hint`} className={`mt-1.5 text-xs ${toneFor(glass).note}`}>{hint}</p>}
      {error && <p id={`${id}-error`} className={`mt-1.5 text-xs ${glass ? "text-red-700" : "text-red-600"}`}>{error}</p>}
    </div>
  );
}
