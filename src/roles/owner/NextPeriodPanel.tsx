import { Alert, App, Button, Card, Checkbox, Input, InputNumber, Modal, Skeleton, Tag, Tooltip } from "antd";
import { CircleCheck, Info, Minus, Plus, ReceiptText } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { describeApiError, showApiError } from "../../api";
import { ApiError } from "../../api/http/errors";
import { supportNextPeriodApi, type KeepCandidates, type NextDraft, type NextInvoicePreview, type NextPeriodInput } from "../../api/subscriptionSchedule";
import { formatDateVN, formatVnd } from "../../lib/reportFormat";
import { addonViolation, computeLimits, maxExtraBranches, maxPacks, packSize, sellsAccountPacks, type PricingPlan } from "../../lib/subscriptionPricing";
import { palette } from "../../theme";
import { branchTitle } from "../../lib/branchTitle";
import type { ServicePlan } from "../../types";

export interface NextPeriodAdapter {
  preview: (draft?: NextDraft) => Promise<NextInvoicePreview>;
  candidates: () => Promise<KeepCandidates>;
  save: (input: NextPeriodInput & { clear?: boolean; note?: string }) => Promise<NextInvoicePreview>;
}

/** Platform Staff / Admin register for a customer (BR-74): same panel, note required, audited by BE. */
export function supportAdapter(basePath: "/platform-staff" | "/admin", businessId: string): NextPeriodAdapter {
  const api = supportNextPeriodApi(basePath, businessId);
  return {
    preview: async (draft) => (await api.load(draft)).preview,
    candidates: async () => (await api.load()).candidates,
    save: (input) => api.save({ ...input, note: input.note ?? "" }),
  };
}

type Selection = { planId?: string; extraBranches: number; accountPacks: number };

const asPricing = (plan: ServicePlan): PricingPlan => ({
  id: plan.id,
  code: plan.code,
  name: plan.name,
  monthlyPrice: Number(plan.monthlyPrice),
  maxBranches: plan.maxBranches,
  maxAccounts: plan.maxAccounts,
  extraBranchPrice: Number(plan.extraBranchPrice ?? 0),
  extraBranchAccounts: Number(plan.extraBranchAccounts ?? 8),
  extraAccountPackPrice: Number(plan.extraAccountPackPrice ?? 0),
  extraBranchEnabled: !!plan.extraBranchEnabled,
  maxExtraBranches: plan.maxExtraBranches,
  extraAccountPackEnabled: plan.extraAccountPackEnabled,
  accountPackSize: plan.accountPackSize,
  maxAccountPacks: plan.maxAccountPacks,
  isActive: plan.isActive,
});

/** BR-11: what the selected limits force out, given what is ticked to keep. */
export function keepPlan(candidates: KeepCandidates, limits: { branchLimit: number; accountLimit: number }, keepBranchIds: string[], keepAccountIds: string[]) {
  const branchNeeded = candidates.branches.length > limits.branchLimit;
  const keptBranches = new Set(branchNeeded ? keepBranchIds : candidates.branches.map((b) => b.id));
  const activeIds = new Set(candidates.branches.map((b) => b.id));
  const followers = candidates.accounts.filter((a) => activeIds.has(a.branchId) && !keptBranches.has(a.branchId));
  const pool = candidates.accounts.filter((a) => !followers.includes(a));
  const capacity = Math.max(0, limits.accountLimit - candidates.owners);
  const accountNeeded = pool.length > capacity;
  const keptAccounts = new Set(accountNeeded ? keepAccountIds.filter((id) => pool.some((a) => a.id === id)) : pool.map((a) => a.id));
  return {
    branchNeeded,
    accountNeeded,
    needed: branchNeeded || accountNeeded,
    suspendedBranches: candidates.branches.filter((b) => !keptBranches.has(b.id)),
    lockedAccounts: candidates.accounts.filter((a) => !keptAccounts.has(a.id)),
    followers,
    pool,
    capacity,
    branchOk: !branchNeeded || (keepBranchIds.length <= limits.branchLimit && keepBranchIds.length > 0),
    accountOk: !accountNeeded || keptAccounts.size <= capacity,
  };
}

/** Bộ tăng giảm số lượng mua thêm: − [ô số] +. Ô số vẫn gõ được (giữ `data-testid` trên ô). */
function QtyStepper({ value, max, disabled, onChange, testId }: { value: number; max: number; disabled?: boolean; onChange: (value: number) => void; testId: string }) {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
      <Button size="small" aria-label="Bớt" icon={<Minus size={14} />} disabled={disabled || value <= 0} onClick={() => onChange(Math.max(0, value - 1))} />
      <InputNumber
        size="small"
        controls={false}
        min={0}
        max={max}
        disabled={disabled}
        value={value}
        onChange={(next) => onChange(next ?? 0)}
        className="next-qty-input"
        style={{ width: 48 }}
        data-testid={testId}
      />
      <Button size="small" aria-label="Thêm" icon={<Plus size={14} />} disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + 1))} />
    </div>
  );
}

type SummaryLine = { kind: string; name: string; badge?: string; details: string[]; qty: number; unit: number };

/**
 * Một mục trong thẻ tạm tính — cùng bố cục dòng món trong giỏ hàng của app thu ngân (bỏ ảnh): tên đậm + khung nhỏ cạnh tên,
 * thành tiền bên phải, chi tiết gạch đầu dòng, "2 × đơn giá" khi nhiều hơn một phần.
 */
function SummaryLineView({ line, last }: { line: SummaryLine; last: boolean }) {
  return (
    <div style={{ padding: "12px 0", display: "grid", gap: 4, borderBottom: last ? undefined : `1px solid ${palette.lineSubtle}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 700, fontSize: 15, overflowWrap: "anywhere" }}>{line.name}</span>
          {line.badge && (
            <span style={{ border: `1.5px solid ${palette.line}`, borderRadius: 6, padding: "0 6px", fontWeight: 600, fontSize: 12, whiteSpace: "nowrap" }}>{line.badge}</span>
          )}
        </div>
        <span style={{ fontWeight: 700, fontSize: 15, whiteSpace: "nowrap" }}>{formatVnd(line.qty * line.unit)}</span>
      </div>
      {line.details.map((text) => (
        <div key={text} style={{ display: "flex", gap: 6, fontSize: 12.5, color: palette.textMuted }}>
          <span>•</span>
          <span>{text}</span>
        </div>
      ))}
      {line.qty > 1 && (
        <div style={{ fontSize: 12.5, color: palette.textMuted }}>
          {line.qty} × {formatVnd(line.unit)}
        </div>
      )}
    </div>
  );
}

const SECTION_LABEL = { fontSize: 12.5, color: palette.textMuted, marginBottom: 8 } as const;

/**
 * Gói và phần mua thêm cho kỳ tới (31.4): xem trước hoá đơn nhiều dòng, khoá nút khi vi phạm BR-92 kèm gợi ý nâng gói,
 * bước chọn chi nhánh/tài khoản được giữ khi hạn mức kỳ tới nhỏ hơn số đang dùng (BR-11). Kỳ hiện tại không đổi.
 *
 * Bố cục hai cột tự xuống dòng khi khung hẹp (drawer/modal của Platform Staff, Admin): trái chọn gói và mua thêm,
 * phải là thẻ tạm tính kiểu giỏ hàng; `belowPicker` (vd. hoá đơn) nằm dưới thẻ chọn gói ở cột trái.
 */
export default function NextPeriodPanel({ adapter, catalog, requireNote = false, onSaved, belowPicker }: { adapter: NextPeriodAdapter; catalog: ServicePlan[]; requireNote?: boolean; onSaved?: (preview: NextInvoicePreview) => void | Promise<void>; belowPicker?: ReactNode }) {
  const { message } = App.useApp();
  const [preview, setPreview] = useState<NextInvoicePreview | null>(null);
  const [selection, setSelection] = useState<Selection>({ extraBranches: 0, accountPacks: 0 });
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [candidates, setCandidates] = useState<KeepCandidates | null>(null);
  const [keepOpen, setKeepOpen] = useState(false);
  const [keepBranchIds, setKeepBranchIds] = useState<string[]>([]);
  const [keepAccountIds, setKeepAccountIds] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const paidPlans = useMemo(() => catalog.filter((p) => p.isActive && p.code !== "TRIAL" && Number(p.monthlyPrice) > 0), [catalog]);
  const pricing = useMemo(() => paidPlans.map(asPricing), [paidPlans]);

  const reset = useCallback((next: NextInvoicePreview) => {
    setPreview(next);
    setSelection({ planId: next.plan.id, extraBranches: next.extraBranches, accountPacks: next.accountPacks });
    setWarnings(next.warnings ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    adapter.preview().then((next) => { if (!cancelled) reset(next); }).catch((error) => { if (!cancelled) setLoadError(describeApiError(error)); });
    return () => { cancelled = true; };
  }, [adapter, reset, reloadKey]);

  const plan = pricing.find((p) => p.id === selection.planId) ?? (preview ? asPricing(preview.plan) : null);
  const violation = plan ? addonViolation(plan, selection, pricing) : null;
  const limits = plan ? computeLimits(plan, selection) : null;
  const planInfo = paidPlans.find((p) => p.id === plan?.id) ?? preview?.plan;
  const lines: SummaryLine[] = plan
    ? [
        {
          kind: "PLAN",
          name: `Gói ${plan.name}`,
          badge: `${plan.maxBranches} CN · ${plan.maxAccounts} TK`,
          details: [
            ...(planInfo?.brandingEnabled ? ["Nhận diện thương hiệu"] : []),
            ...(planInfo?.multiBranchComparisonEnabled ? ["So sánh đa chi nhánh"] : []),
          ],
          qty: 1,
          unit: plan.monthlyPrice,
        },
        ...(selection.extraBranches
          ? [{ kind: "EXTRA_BRANCH", name: "Thêm chi nhánh", details: [`Mỗi chi nhánh kèm ${plan.extraBranchAccounts} tài khoản`], qty: selection.extraBranches, unit: plan.extraBranchPrice }]
          : []),
        ...(selection.accountPacks
          ? [{ kind: "ACCOUNT_PACK", name: "Thêm tài khoản", badge: `Gói ${packSize(plan)} TK`, details: [], qty: selection.accountPacks, unit: plan.extraAccountPackPrice }]
          : []),
      ]
    : [];
  const total = lines.reduce((sum, line) => sum + line.qty * line.unit, 0);
  const startsAt = preview ? formatDateVN(preview.startsAt) : "";
  const unchanged = !!preview && selection.planId === preview.plan.id && selection.extraBranches === preview.extraBranches && selection.accountPacks === preview.accountPacks;
  const noteOk = !requireNote || note.trim().length >= 3;

  const changePlan = async (planId: string) => {
    setSelection((current) => ({ ...current, planId }));
    try {
      // BE carries add-ons over (upgrade drops extra branches, downgrade trims them, 31.5) and says why.
      const draft = await adapter.preview({ planId, accountPacks: selection.accountPacks });
      setSelection({ planId, extraBranches: draft.extraBranches, accountPacks: draft.accountPacks });
      setWarnings(draft.warnings ?? []);
    } catch (error) { showApiError(message.error, error, "Không tính được hoá đơn kỳ tới"); }
  };

  const submit = async (input: NextPeriodInput & { clear?: boolean }) => {
    setBusy(true);
    try {
      const saved = await adapter.save({ ...input, ...(requireNote ? { note: note.trim() } : {}) });
      reset(saved);
      setKeepOpen(false);
      setNote("");
      message.success(input.clear ? "Đã huỷ đăng ký kỳ tới" : `Đã lưu đăng ký kỳ tới — áp dụng từ ${formatDateVN(saved.startsAt)}`);
      await onSaved?.(saved);
    } catch (error) {
      const body = error instanceof ApiError ? (error.body as { error?: string } | undefined) : undefined;
      const code = error instanceof ApiError ? (error.code ?? body?.error) : undefined;
      // Usage changed since the page loaded (BR-11): reopen the selection with fresh candidates.
      if ((code === "KEEP_SELECTION_REQUIRED" || code === "KEEP_LIST_TOO_LONG") && !keepOpen) await openKeep();
      showApiError(message.error, error, "Không lưu được đăng ký kỳ tới");
    } finally { setBusy(false); }
  };

  const openKeep = async () => {
    const list = await adapter.candidates();
    setCandidates(list);
    const preKeptBranches = preview?.keepBranchIds ?? list.branches.slice(0, limits?.branchLimit ?? 0).map((b) => b.id);
    setKeepBranchIds(preKeptBranches.filter((id) => list.branches.some((b) => b.id === id)));
    setKeepAccountIds(preview?.keepAccountIds ?? list.accounts.map((a) => a.id));
    setKeepOpen(true);
  };

  const register = async () => {
    if (!limits || violation) return;
    const list = candidates ?? (await adapter.candidates().catch(() => null));
    if (list) setCandidates(list);
    const plan = list ? keepPlan(list, limits, preview?.keepBranchIds ?? [], preview?.keepAccountIds ?? []) : null;
    if (plan?.needed) { await openKeep(); return; }
    await submit({ planId: selection.planId, extraBranches: selection.extraBranches, accountPacks: selection.accountPacks });
  };

  const keep = candidates && limits ? keepPlan(candidates, limits, keepBranchIds, keepAccountIds) : null;

  if (loadError && !preview) {
    return (
      <Alert
        showIcon
        type="error"
        data-testid="next-load-error"
        message="Không tải được kỳ thuê bao tiếp theo"
        description={loadError}
        action={<Button size="small" onClick={() => setReloadKey((n) => n + 1)}>Thử lại</Button>}
      />
    );
  }
  if (!preview || !plan || !limits) return <div data-testid="next-loading"><Skeleton active paragraph={{ rows: 4 }} /></div>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }} data-testid="next-period">
      {/* Trái: chọn gói và mua thêm cho kỳ tới, rồi phần phụ (hoá đơn). */}
      <div style={{ flex: "1.5 1 420px", minWidth: 0, display: "grid", gap: 16 }}>
      <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 20, display: "grid", gap: 16 } }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 15 }}>
            Kỳ tới · từ <span data-testid="next-starts">{startsAt}</span>
            <Tooltip title="Kỳ hiện tại giữ nguyên gói, tính năng và hạn mức. Thanh toán sớm cũng không mở hạn mức mới trước ngày này.">
              <Info size={15} color={palette.textMuted} aria-label="Giải thích" />
            </Tooltip>
          </div>
          <Tag data-testid="next-registered" color={preview.registered ? "blue" : "warning"} style={{ margin: 0 }}>
            {preview.registered ? "Đã đăng ký" : "Chưa đăng ký"}
          </Tag>
        </div>

        {preview.upcomingPaid && (
          <Alert
            showIcon
            type="success"
            message={`Kỳ ${formatDateVN(preview.upcomingPaid.startsAt)} – ${formatDateVN(preview.upcomingPaid.endsAt)} đã thanh toán (gói ${preview.upcomingPaid.plan.name}), chỉ có hiệu lực từ ${formatDateVN(preview.upcomingPaid.startsAt)}. Đăng ký dưới đây áp dụng cho kỳ sau đó.`}
          />
        )}
        {preview.registered && preview.registeredByRole && preview.registeredByRole !== "BRAND_MANAGER" && (
          <Alert showIcon type="info" message="Nền tảng đã đổi đăng ký kỳ tới theo yêu cầu của bạn." />
        )}
        {preview.violation && (
          <Alert showIcon type="warning" message={`Đăng ký hiện có không còn hợp lệ với giá mới (${preview.violation.message}). Đăng ký vẫn được giữ, chỉ chặn đăng ký mới.`} />
        )}

        <div>
          <div style={SECTION_LABEL}>Chọn gói</div>
          <div role="radiogroup" aria-label="Gói kỳ tới" data-testid="next-plan-select" style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
            {paidPlans.map((item) => {
              const selected = item.id === selection.planId;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => { if (!selected) void changePlan(item.id); }}
                  style={{
                    textAlign: "left",
                    cursor: "pointer",
                    background: palette.surface,
                    color: palette.ink,
                    borderRadius: 10,
                    border: selected ? `2px solid ${palette.brandPrimary}` : `1px solid ${palette.line}`,
                    padding: selected ? "9px 11px" : "10px 12px",
                    display: "grid",
                    gap: 2,
                    minWidth: 0,
                  }}
                >
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 14 }}>
                    <span style={{ overflowWrap: "anywhere" }}>{item.name}</span>
                    {selected && <CircleCheck size={16} color={palette.brandPrimary} style={{ flexShrink: 0 }} />}
                  </span>
                  <span style={{ fontSize: 13.5 }}>
                    {formatVnd(Number(item.monthlyPrice))}
                    <span style={{ color: palette.textMuted }}>/tháng</span>
                  </span>
                  <span style={{ fontSize: 12.5, color: palette.textMuted }}>
                    {item.maxBranches} chi nhánh · {item.maxAccounts} tài khoản
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div style={SECTION_LABEL}>Mua thêm</div>
          <div style={{ borderTop: `1px solid ${palette.lineSubtle}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: `1px solid ${palette.lineSubtle}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>Thêm chi nhánh</div>
                <div style={{ fontSize: 12.5, color: palette.textMuted }}>
                  {plan.extraBranchEnabled
                    ? `${formatVnd(plan.extraBranchPrice)}/chi nhánh · kèm ${plan.extraBranchAccounts} tài khoản · tối đa ${maxExtraBranches(plan)}`
                    : `Gói ${plan.name} không bán thêm chi nhánh`}
                </div>
              </div>
              <QtyStepper
                value={selection.extraBranches}
                max={maxExtraBranches(plan)}
                disabled={!plan.extraBranchEnabled}
                onChange={(value) => setSelection((current) => ({ ...current, extraBranches: value }))}
                testId="next-extra-branches"
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 0" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>Gói {packSize(plan)} tài khoản</div>
                <div style={{ fontSize: 12.5, color: palette.textMuted }}>
                  {sellsAccountPacks(plan)
                    ? `${formatVnd(plan.extraAccountPackPrice)}/gói · tối đa ${maxPacks(plan)}`
                    : `Gói ${plan.name} không bán gói tài khoản`}
                </div>
              </div>
              <QtyStepper
                value={selection.accountPacks}
                max={maxPacks(plan)}
                disabled={!sellsAccountPacks(plan)}
                onChange={(value) => setSelection((current) => ({ ...current, accountPacks: value }))}
                testId="next-account-packs"
              />
            </div>
          </div>
        </div>
      </Card>
      {belowPicker}
      </div>

      {/* Phải: tạm tính kiểu giỏ hàng app thu ngân. */}
      <div style={{ flex: "1 1 320px", minWidth: 0, display: "grid", gap: 16 }}>
        <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 20 } }} data-testid="next-lines">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
            <ReceiptText size={18} />
            <span style={{ flex: 1 }}>Tạm tính kỳ tới · {lines.length} mục</span>
            {!unchanged && <Tag color="gold" style={{ margin: 0 }}>Chưa lưu</Tag>}
          </div>
          <div>
            {lines.map((line, index) => <SummaryLineView key={line.kind} line={line} last={index === lines.length - 1} />)}
          </div>
          <div style={{ borderTop: `1px solid ${palette.line}`, paddingTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <span style={{ fontSize: 15, color: palette.textMuted }}>Tổng cộng</span>
              <span data-testid="next-total" style={{ fontSize: 22, lineHeight: "28px", fontWeight: 700 }}>{formatVnd(total)}</span>
            </div>
            <div style={{ fontSize: 12.5, color: palette.textMuted, textAlign: "right" }}>
              /tháng · {limits.branchLimit} chi nhánh · {limits.accountLimit} tài khoản
            </div>
          </div>
          {(warnings.length > 0 || violation || requireNote) && (
            <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
              {warnings.map((text) => <Alert key={text} type="warning" showIcon message={text} />)}
              {violation && (
                <Alert
                  type="error"
                  showIcon
                  data-testid="next-violation"
                  message={violation.message}
                  action={"suggestedPlan" in violation ? (
                    <Button size="small" onClick={() => setSelection((current) => ({ ...current, planId: violation.suggestedPlan.id, extraBranches: 0 }))}>
                      Chọn gói {violation.suggestedPlan.name}
                    </Button>
                  ) : undefined}
                />
              )}
              {requireNote && (
                <Input.TextArea placeholder="Ghi chú yêu cầu của khách (bắt buộc)" value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={1000} data-testid="next-note" />
              )}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            {preview.registered && (
              <Button danger loading={busy} disabled={!noteOk} onClick={() => void submit({ clear: true })} data-testid="next-clear">
                Huỷ đăng ký
              </Button>
            )}
            <Button type="primary" style={{ flex: 1 }} loading={busy} disabled={!!violation || unchanged || !noteOk} onClick={() => void register()} data-testid="next-save">
              Đăng ký kỳ tới
            </Button>
          </div>
        </Card>
      </div>

      <Modal
        title="Chọn phần được giữ cho kỳ tới"
        open={keepOpen}
        onCancel={() => setKeepOpen(false)}
        okText="Xác nhận đăng ký"
        okButtonProps={{ disabled: !keep || !keep.branchOk || !keep.accountOk || !noteOk, loading: busy, "data-testid": "keep-confirm" } as never}
        onOk={() => void submit({ planId: selection.planId, extraBranches: selection.extraBranches, accountPacks: selection.accountPacks, keepBranchIds: keep?.branchNeeded ? keepBranchIds : undefined, keepAccountIds: keep?.accountNeeded ? keepAccountIds.filter((id) => keep.pool.some((a) => a.id === id)) : undefined })}
        destroyOnHidden
      >
        {candidates && keep && (
          <div style={{ display: "grid", gap: 12 }} data-testid="keep-modal">
            <div style={{ fontSize: 13.5 }}>Hạn mức kỳ tới: <b>{limits.branchLimit} chi nhánh, {limits.accountLimit} tài khoản</b> (gồm {candidates.owners} quản lý toàn chuỗi, luôn được giữ).</div>
            {keep.branchNeeded && (
              <div>
                <b>Chi nhánh được giữ: {keepBranchIds.length}/{limits.branchLimit}</b>
                {keepBranchIds.length > limits.branchLimit && <Tag color="red" style={{ marginLeft: 8 }}>Bỏ bớt {keepBranchIds.length - limits.branchLimit}</Tag>}
                <Checkbox.Group style={{ display: "grid", marginTop: 6 }} value={keepBranchIds} onChange={(values) => setKeepBranchIds(values as string[])} options={candidates.branches.map((b) => ({ value: b.id, label: `${branchTitle(b.name)} (${b.code})` }))} />
              </div>
            )}
            {keep.accountNeeded && (
              <div>
                <b>Tài khoản nhân viên được giữ: {keepAccountIds.filter((id) => keep.pool.some((a) => a.id === id)).length}/{keep.capacity}</b>
                <Checkbox.Group style={{ display: "grid", marginTop: 6, maxHeight: 260, overflow: "auto" }} value={keepAccountIds} onChange={(values) => setKeepAccountIds(values as string[])} options={keep.pool.map((a) => ({ value: a.id, label: `${a.name} · ${a.role} · ${a.branchName}` }))} />
              </div>
            )}
            <Alert
              type="warning"
              showIcon
              data-testid="keep-summary"
              message={`Từ ${startsAt}: ${keep.suspendedBranches.length ? `${keep.suspendedBranches.map((b) => branchTitle(b.name)).join(", ")} tạm ngưng` : "không chi nhánh nào tạm ngưng"}, ${keep.lockedAccounts.length} tài khoản bị khoá${keep.followers.length ? ` (gồm ${keep.followers.length} tài khoản thuộc chi nhánh tạm ngưng)` : ""}. Dữ liệu giữ nguyên; mở lại được khi còn hạn mức.`}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
