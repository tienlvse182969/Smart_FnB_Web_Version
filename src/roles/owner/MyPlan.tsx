import { App, Alert, Button, Card, Progress, Skeleton, Tag, Tooltip } from "antd";

import { CalendarDays, Check, ChevronDown, Info, X } from "lucide-react";

import { useEffect, useMemo, useState } from "react";

import { adminApi, showApiError } from "../../api";

import { platformBillingApi } from "../../api/platformBilling";
import { subscriptionScheduleApi, type NextInvoicePreview, type SubscriptionInvoice } from "../../api/subscriptionSchedule";
import NextPeriodPanel, { type NextPeriodAdapter } from "./NextPeriodPanel";

import { PageHeader } from "../../components/bits";

import { formatDateVN } from "../../lib/reportFormat";

import { formatVnd } from "../../lib/reportFormat";

import { usePlan } from "../../plan/usePlan";

import { useAppStore } from "../../store";

import { palette } from "../../theme";

import type {
  FeatureKey,
  PlanStatus,
  QuotaResource,
  ServicePlan,
} from "../../types";

/** Dòng liên hệ (quyết định 37): không có nút gia hạn hay đổi gói, BR-10. */

export const PLAN_CONTACT_TEXT =
  "Liên hệ quản trị nền tảng để đổi gói hoặc gia hạn.";

/** Tên tính năng theo bảng gói của đặc tả v9 mục 13.1 (`Smart-FnB-Dac-ta-v9.md:1214-1226`). Mọi khoá của `FeatureKey` phải có mặt. */

export const FEATURE_LABEL: Record<FeatureKey, string> = {
  branding: "Nhận diện thương hiệu",

  multiBranchCompare: "So sánh đa chi nhánh",
};

/** Cờ BE thật sự trả trên gói (`plan-quota.service.ts:23-24`); BE chỉ có 2 cờ này (đặc tả 13.1). */

const BACKEND_FLAGS: FeatureKey[] = ["branding", "multiBranchCompare"];

const RESOURCE_LABEL: Record<QuotaResource, string> = {
  branches: "Chi nhánh",
  accounts: "Tài khoản",
};

/** Nhãn đủ giá trị enum `BusinessSubscriptionStatus` của BE (`prisma/schema.prisma:217-221`: ACTIVE, SUSPENDED, EXPIRED), quyết định 52. */

export const STATUS_LABEL: Record<PlanStatus, string> = {
  active: "Đang hoạt động",
  suspended: "Tạm ngưng",
  expired: "Đã hết hạn",
};

const STATUS_COLOR: Record<PlanStatus, string> = {
  active: "success",
  suspended: "warning",
  expired: "error",
};

/**
 * "Gói của tôi" (OW-10, đặc tả `:309`): tên gói, trạng thái, ngày hết hạn (giờ Việt Nam, dd/MM/yyyy), hạn mức đã dùng/tối đa, tính năng có và chưa có.
 * Dữ liệu THẬT từ BE `de4f55c` (quyết định 52). Không có nút gia hạn/đổi gói và không so sánh các gói (quyết định 37, 39). Gói không còn ACTIVE đi
 * vào cơ chế chỉ đọc có sẵn (`usePlan().isExpired`, banner `ReadOnlyBanner`), màn này chỉ hiện nhãn trạng thái (quyết định 55). Dữ liệu lấy từ gói
 * đã nạp cùng phạm vi làm việc, nên lỗi đọc hiện ở màn lỗi nạp khu vực (có nút Thử lại), không phải ở màn này.
 */

export default function MyPlan() {
  const { plan, loading } = usePlan();

  const { message, modal } = App.useApp();

  const chainId = useAppStore((state) => state.chainId);

  const reloadPlan = useAppStore((state) => state.reloadPlan);

  const [paidPlans, setPaidPlans] = useState<ServicePlan[]>([]);

  const [loadingPlans, setLoadingPlans] = useState(false);

  const [checkoutPlanId, setCheckoutPlanId] = useState<string | null>(null);
  /** Hoá đơn đang mở xem chi tiết từng dòng. */
  const [openInvoiceId, setOpenInvoiceId] = useState<string | null>(null);
  const [nextPreview, setNextPreview] = useState<NextInvoicePreview | null>(null);
  const [invoices, setInvoices] = useState<SubscriptionInvoice[]>([]);
  /** Brand Manager registers the next period on the same contract Platform Staff uses (31.4). */
  const nextAdapter = useMemo<NextPeriodAdapter | null>(
    () =>
      chainId
        ? {
            preview: (draft) => subscriptionScheduleApi.preview(chainId, draft),
            candidates: () => subscriptionScheduleApi.keepCandidates(chainId),
            save: ({ clear, note: _note, ...input }) =>
              clear
                ? subscriptionScheduleApi.clearPlan(chainId, { keepBranchIds: input.keepBranchIds, keepAccountIds: input.keepAccountIds })
                : subscriptionScheduleApi.register(chainId, input),
          }
        : null,
    [chainId],
  );

  const [checkoutStatus, setCheckoutStatus] = useState<
    "PENDING" | "PAID" | "FAILED" | "NEEDS_REVIEW" | null
  >(null);

  useEffect(() => {
    if (!plan?.planCode) return;

    let cancelled = false;

    setLoadingPlans(true);

    adminApi
      .listPublicPlans()

      .then((plans) => {
        if (!cancelled)
          setPaidPlans(
            plans.filter(
              (item) =>
                item.isActive && item.code !== "TRIAL" && item.monthlyPrice > 0,
            ),
          );
      })

      .catch((error) => {
        if (!cancelled)
          showApiError(message.error, error, "Không tải được các gói nâng cấp");
      })

      .finally(() => {
        if (!cancelled) setLoadingPlans(false);
      });

    return () => {
      cancelled = true;
    };
  }, [plan?.planCode, message]);

  useEffect(() => {
    if (!chainId || !plan?.planCode || plan.planCode === "TRIAL" || plan.source.features !== "real") return;
    let cancelled = false;
    Promise.all([subscriptionScheduleApi.preview(chainId), subscriptionScheduleApi.invoices(chainId)])
      .then(([preview, rows]) => {
        if (cancelled) return;
        setNextPreview(preview);
        setInvoices(rows);
      })
      .catch((error) => { if (!cancelled) showApiError(message.error, error, "Không tải được kỳ thuê bao tiếp theo"); });
    return () => { cancelled = true; };
  }, [chainId, plan?.planCode, message]);

  const afterNextSaved = async (preview: NextInvoicePreview) => {
    if (!chainId) return;
    setNextPreview(preview);
    setInvoices(await subscriptionScheduleApi.invoices(chainId));
    await reloadPlan();
  };

  useEffect(() => {
    if (!chainId) return;

    const checkoutId = new URLSearchParams(window.location.search).get(
      "checkout",
    );

    if (!checkoutId) return;

    let cancelled = false;

    let attempts = 0;

    const poll = async () => {
      try {
        const checkout = await platformBillingApi.getCheckout(
          chainId,
          checkoutId,
        );

        if (cancelled) return;

        setCheckoutStatus(checkout.status);

        if (checkout.status === "PAID") {
          await reloadPlan();
          if (plan?.planCode !== "TRIAL") {
            const [preview, rows] = await Promise.all([
              subscriptionScheduleApi.preview(chainId),
              subscriptionScheduleApi.invoices(chainId),
            ]);
            if (!cancelled) {
              setNextPreview(preview);
              setInvoices(rows);
            }
          }

          window.history.replaceState({}, "", window.location.pathname);
        } else if (checkout.status === "PENDING" && ++attempts < 20) {
          timer = window.setTimeout(() => void poll(), 3000);
        }
      } catch (error) {
        if (!cancelled)
          showApiError(
            message.error,
            error,
            "Không kiểm tra được trạng thái thanh toán",
          );
      }
    };

    let timer: number | undefined;

    void poll();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [chainId, message, reloadPlan, plan?.planCode]);

  const startCheckout = async (planId: string) => {
    if (!chainId) return;

    setCheckoutPlanId(planId);

    try {
      const checkout = await platformBillingApi.createCheckout(chainId, planId);

      if (!checkout.checkoutUrl)
        throw new Error("PayOS chưa trả về liên kết thanh toán");

      window.location.assign(checkout.checkoutUrl);
    } catch (error) {
      showApiError(message.error, error, "Không tạo được liên kết thanh toán");

      setCheckoutPlanId(null);
    }
  };

  /** Dùng thử gói lớn rồi mua gói nhỏ hơn: BE giữ chi nhánh, tài khoản tạo sớm nhất và tạm ngưng phần vượt, nên phải báo trước khi trả tiền. */
  const overLimits = (target: { maxBranches: number; maxAccounts: number }) => {
    const used = (resource: "branches" | "accounts") => plan?.limits.find((item) => item.resource === resource)?.used ?? 0;
    return [
      ...(used("branches") > target.maxBranches ? [`${used("branches")} chi nhánh (gói cho ${target.maxBranches})`] : []),
      ...(used("accounts") > target.maxAccounts ? [`${used("accounts")} tài khoản (gói cho ${target.maxAccounts})`] : []),
    ];
  };
  const buyFromTrial = (target: { id: string; name: string; maxBranches: number; maxAccounts: number }) => {
    const over = overLimits(target);
    if (over.length === 0) return void startCheckout(target.id);
    modal.confirm({
      title: `Gói ${target.name} nhỏ hơn mức bạn đang dùng`,
      content: `Bạn đang dùng ${over.join(" và ")}. Khi gói bắt đầu, hệ thống giữ phần tạo sớm nhất và tạm ngưng phần vượt; dữ liệu không bị xoá.`,
      okText: "Vẫn thanh toán",
      cancelText: "Chọn gói khác",
      onOk: () => void startCheckout(target.id),
    });
  };

  if (!plan) {
    return (
      <div>
        <PageHeader title="Gói dịch vụ" />
        {loading ? <Skeleton active paragraph={{ rows: 4 }} /> : null}
      </div>
    );
  }

  if (plan.noActivePlan) {
    return (
      <div>
        <PageHeader title="Gói dịch vụ" />
        <Card
          data-testid="myplan-none"
          style={{ borderRadius: 14, maxWidth: 560 }}
          styles={{ body: { padding: 22 } }}
        >
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>
            Không có gói đang hoạt động
          </div>
          <div
            data-testid="myplan-contact"
            style={{ fontSize: 13.5, color: palette.textMuted }}
          >
            {PLAN_CONTACT_TEXT}
          </div>
        </Card>
      </div>
    );
  }


  const fromBackend = plan.source.features === "real";
  const isTrial = plan.planCode === "TRIAL";
  const canManageNext = !isTrial && !!plan.planId && plan.status !== "suspended";
  const daysLeft = plan.expiresAt ? Math.ceil((new Date(plan.expiresAt).getTime() - Date.now()) / 86_400_000) : null;
  const payWindowClosed = !!nextPreview && new Date(nextPreview.currentPeriodEndsAt).getTime() - Date.now() > 7 * 86_400_000;

  const accountUsageText = plan.accountUsage
    ? `Gồm ${plan.accountUsage.owners} quản lý toàn chuỗi, ${plan.accountUsage.employees} nhân viên, ${plan.accountUsage.pendingInvitations} lời mời đang chờ`
    : null;

  const invoicesCard = canManageNext ? (
    <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 20 } }}>
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Hoá đơn thuê bao</div>
      {invoices.length === 0 ? (
        <div style={{ fontSize: 13.5, color: palette.textMuted, marginTop: 6 }}>
          Chưa có hoá đơn. Hoá đơn kỳ tới được lập khi còn 7 ngày tới hạn.
        </div>
      ) : (
        <div>
          {invoices.map((invoice, index) => {
            const open = openInvoiceId === invoice.id;
            return (
              <div key={invoice.id} style={{ borderTop: index ? `1px solid ${palette.lineSubtle}` : undefined }}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenInvoiceId(open ? null : invoice.id)}
                  style={{ all: "unset", boxSizing: "border-box", width: "100%", cursor: "pointer", display: "flex", alignItems: "center", gap: 10, padding: "10px 0" }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {formatDateVN(invoice.periodStartsAt)} – {formatDateVN(invoice.periodEndsAt)}
                    </div>
                    <div style={{ fontSize: 12.5, color: palette.textMuted, overflowWrap: "anywhere" }}>
                      {invoice.planName} · {formatVnd(invoice.total)}
                    </div>
                  </div>
                  <Tag
                    color={invoice.status === "PAID" ? "success" : invoice.status === "CANCELLED" ? "default" : "warning"}
                    style={{ margin: 0 }}
                  >
                    {invoice.status === "PAID" ? "Đã thanh toán" : invoice.status === "CANCELLED" ? "Đã huỷ" : "Chưa thanh toán"}
                  </Tag>
                  <ChevronDown size={16} color={palette.textMuted} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform .15s" }} />
                </button>
                {open && (
                  <div style={{ padding: "0 0 12px", display: "grid", gap: 2 }}>
                    {invoice.lines.map((line) => (
                      <div key={line.id ?? line.kind} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13 }}>
                        <span style={{ color: palette.textMuted }}>
                          {line.description}
                          {line.quantity > 1 ? ` · ${line.quantity} × ${formatVnd(line.unitPrice)}` : ""}
                        </span>
                        <span style={{ whiteSpace: "nowrap" }}>{formatVnd(line.amount)}</span>
                      </div>
                    ))}
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, marginTop: 6, paddingTop: 6, borderTop: `1px dashed ${palette.line}` }}>
                      <span>Tổng</span>
                      <span>{formatVnd(invoice.total)}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {nextPreview && !nextPreview.paidUpcoming && (
        <>
          <Button
            type="primary"
            block
            loading={checkoutPlanId !== null}
            disabled={payWindowClosed}
            onClick={() => void startCheckout(nextPreview.plan.id)}
            style={{ marginTop: 12 }}
          >
            Thanh toán kỳ tiếp theo · {formatVnd(nextPreview.total)}
          </Button>
          {payWindowClosed && (
            <div style={{ fontSize: 12, color: palette.textMuted, marginTop: 6, textAlign: "center" }}>
              Mở thanh toán qua PayOS khi còn 7 ngày tới hạn.
            </div>
          )}
        </>
      )}
    </Card>
  ) : null;

  return (
    <div>
      <PageHeader title="Gói dịch vụ" sub="Gói đang dùng, hạn mức và đăng ký cho kỳ tới" />
      <div style={{ display: "grid", gap: 16, maxWidth: 1320 }}>
        {checkoutStatus && (
          <Alert
            showIcon
            type={
              checkoutStatus === "PAID"
                ? "success"
                : checkoutStatus === "FAILED" ||
                    checkoutStatus === "NEEDS_REVIEW"
                  ? "error"
                  : "info"
            }
            message={
              checkoutStatus === "PAID"
                ? isTrial
                  ? "Thanh toán đã được PayOS xác nhận; gói trả phí đã kích hoạt."
                  : "Thanh toán đã được PayOS xác nhận. Gói và hạn mức kỳ tới áp dụng từ ngày bắt đầu kỳ mới."
                : checkoutStatus === "NEEDS_REVIEW"
                  ? "PayOS đã báo có tiền nhưng giao dịch cần đối soát. Vui lòng liên hệ quản trị SmartFnB, không thanh toán lại."
                  : checkoutStatus === "FAILED"
                    ? "Không thể hoàn tất thanh toán. Vui lòng thử lại."
                    : "Đang chờ PayOS xác nhận thanh toán. Chỉ chuyển trang trở lại chưa có nghĩa là đã trả tiền."
            }
          />
        )}

        {/* Tổng quan: trái là gói, hạn và tính năng; phải là hạn mức. */}
        <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 22 } }}>
          <div style={{ display: "grid", gap: 24, alignItems: "center", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, color: palette.textMuted }}>Gói đang dùng</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 2 }}>
                <span data-testid="myplan-name" style={{ fontWeight: 700, fontSize: 22, lineHeight: "30px", overflowWrap: "anywhere" }}>
                  {plan.planName}
                </span>
                <span data-testid="myplan-status">
                  {plan.status ? (
                    <Tag color={STATUS_COLOR[plan.status]} style={{ margin: 0 }}>
                      {STATUS_LABEL[plan.status]}
                    </Tag>
                  ) : (
                    "—"
                  )}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 8, fontSize: 13.5, color: palette.textMuted }}>
                <CalendarDays size={15} />
                Hết hạn <b data-testid="myplan-expiry" style={{ color: palette.ink }}>{formatDateVN(plan.expiresAt)}</b>
                {daysLeft !== null && (
                  <span style={{ color: daysLeft <= 7 ? palette.warning.text : palette.textMuted }}>
                    · {daysLeft > 0 ? `còn ${daysLeft} ngày${isTrial ? " dùng thử" : ""}` : "đã đến hạn"}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 14 }}>
                {(Object.keys(FEATURE_LABEL) as FeatureKey[]).map((key) => {
                  const pending = fromBackend && !BACKEND_FLAGS.includes(key);
                  const enabled = plan.features[key].enabled;
                  const chip = (
                    <span
                      key={key}
                      data-testid={`myplan-feature-${key}`}
                      data-enabled={pending ? "unknown" : String(enabled)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 12.5,
                        padding: "3px 10px",
                        borderRadius: 8,
                        border: `1px solid ${palette.line}`,
                        color: enabled && !pending ? palette.ink : palette.textMuted,
                      }}
                    >
                      {pending ? <Info size={14} /> : enabled ? <Check size={14} color={palette.success.text} /> : <X size={14} color={palette.textSubtle} />}
                      {FEATURE_LABEL[key]}
                    </span>
                  );
                  return pending ? <Tooltip key={key} title="Chưa có dữ liệu từ máy chủ">{chip}</Tooltip> : chip;
                })}
              </div>
            </div>

            <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
              {plan.limits.length === 0 ? (
                <div style={{ fontSize: 13.5, color: palette.textMuted }}>Chưa có dữ liệu hạn mức.</div>
              ) : (
                plan.limits.map((l) => {
                  const full = l.limit > 0 && l.used >= l.limit;
                  const percent = l.limit > 0 ? Math.min(100, Math.round((l.used / l.limit) * 100)) : 0;
                  return (
                    <div key={l.resource} data-testid={`myplan-limit-${l.resource}`}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13.5 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: palette.textMuted }}>
                          {RESOURCE_LABEL[l.resource]}
                          {l.resource === "accounts" && accountUsageText && (
                            <Tooltip title={accountUsageText}>
                              <Info size={14} aria-label={accountUsageText} />
                            </Tooltip>
                          )}
                          {full && (
                            <Tag data-testid={`myplan-limit-warn-${l.resource}`} color="warning" style={{ margin: 0 }}>
                              {l.used > l.limit ? "Vượt hạn mức" : "Đã hết hạn mức"}
                            </Tag>
                          )}
                        </span>
                        <span>
                          <b style={{ fontSize: 16 }}>{l.used}</b>
                          <span style={{ color: palette.textMuted }}> / {l.limit}</span>
                        </span>
                      </div>
                      <Progress
                        percent={percent}
                        showInfo={false}
                        size="small"
                        status={full ? "exception" : "normal"}
                        strokeColor={!full && percent >= 80 ? palette.warning.text : undefined}
                        style={{ margin: "4px 0 0" }}
                      />
                    </div>
                  );
                })
              )}
              {plan.activeAddons && (
                <div data-testid="myplan-active-addons" style={{ fontSize: 12.5, color: palette.textMuted }}>
                  Gồm mua thêm: +{plan.activeAddons.extraBranches} chi nhánh · +{plan.activeAddons.accountPacks} gói tài khoản
                  {plan.paidUpcomingStartsAt && (
                    <div>Kỳ tới đã thanh toán, hạn mức mới áp dụng từ {formatDateVN(plan.paidUpcomingStartsAt)}.</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Kỳ tới: trái là chọn gói, mua thêm rồi hoá đơn; phải là tạm tính kiểu giỏ hàng. */}
        {canManageNext && nextAdapter && (
          <NextPeriodPanel adapter={nextAdapter} catalog={paidPlans} onSaved={afterNextSaved} belowPicker={invoicesCard} />
        )}

        {isTrial && plan.status !== "suspended" && (
          <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 22 } }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Nâng cấp bất cứ lúc nào</div>
            <div style={{ color: palette.textMuted, fontSize: 13.5, margin: "4px 0 16px" }}>
              Gói trả phí bắt đầu ngay khi PayOS xác nhận thanh toán; ngày dùng thử còn lại không được cộng dồn.
            </div>
            {loadingPlans ? (
              <Skeleton active paragraph={{ rows: 2 }} />
            ) : paidPlans.length === 0 ? (
              <div style={{ color: palette.textMuted }}>Hiện chưa có gói trả phí để chọn.</div>
            ) : (
              <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
                {paidPlans.map((item) => (
                  <div
                    key={item.id}
                    style={{ border: `1px solid ${palette.line}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 4 }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{item.name}</div>
                    <div style={{ fontWeight: 700, fontSize: 18 }}>
                      {formatVnd(item.monthlyPrice)}
                      <span style={{ fontSize: 13, fontWeight: 500, color: palette.textMuted }}>/tháng</span>
                    </div>
                    <div style={{ color: palette.textMuted, fontSize: 13, flex: 1, marginBottom: 12 }}>
                      {item.maxBranches} chi nhánh · {item.maxAccounts} tài khoản
                      {overLimits(item).length > 0 && <div style={{ color: palette.warning.text, marginTop: 4 }}>Nhỏ hơn mức đang dùng: {overLimits(item).join(", ")}</div>}
                    </div>
                    <Button
                      type="primary"
                      block
                      loading={checkoutPlanId === item.id}
                      disabled={checkoutPlanId !== null && checkoutPlanId !== item.id}
                      onClick={() => buyFromTrial(item)}
                    >
                      Thanh toán nâng cấp
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
