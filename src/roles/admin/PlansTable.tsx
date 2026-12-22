import { App, Input, InputNumber, Switch, Table } from "antd";
import FormModal from "../../components/FormModal";
import MoneyInput from "../../components/MoneyInput";
import { Check, Minus, Package, Plus } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PLAN_TIER_LABEL, type ServicePlan, type ServicePlanInput } from "../../types";
import { adminApi, showApiError } from "../../api";
import ActionButton from "../../plan/ActionButton";
import { FEATURE_KEYS, featuresForTier, suggestPlanCode, tierFromCode } from "../../plan/tiers";
import { FEATURE_LABEL } from "../../plan/FeatureGate";
import { EmptyState, SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import StickyTop from "../../components/StickyTop";
import TableCard, { useListPaging } from "../../components/ListPaging";
import { formatVnd } from "../../lib/reportFormat";
import { palette } from "../../theme";
import { Chip } from "./adminUi";

/** Gói dùng thử do BE tự chép hạn mức từ gói BASIC và tự bật (`getTrialPlan`); BE từ chối mọi lần sửa tay. */
const isAutoPlan = (plan: Pick<ServicePlan, "code">) => plan.code === "TRIAL";

/**
 * PA-04: quản lý gói (real qua /admin/service-plans). Số liệu (giá, hạn mức) do Admin nhập, không có số mặc định viết cứng (CC-01).
 * `maxTables` là v7 nhưng BE còn bắt buộc → ẩn, gửi giá trị nhỏ nhất BE chấp nhận (xem admin/real.ts). Hai cờ gói
 * (`brandingEnabled`, `multiBranchComparisonEnabled`) đọc/ghi thật; cờ AI và cấp vẫn suy từ mã gói (chờ BE).
 */
export default function PlansTable() {
  const { message, modal } = App.useApp();
  const [plans, setPlans] = useState<ServicePlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<ServicePlan | "new" | null>(null);
  const [stickyHeight, setStickyHeight] = useState(0);
  const { pageItems, paging } = useListPaging(plans);
  const autoPlan = editing && editing !== "new" && isAutoPlan(editing) ? editing : null;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPlans(await adminApi.listPlans());
    } catch (err) {
      showApiError(message.error, err, "Không tải được danh sách gói");
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <FillHeight>
      <StickyTop onHeight={setStickyHeight}>
      <SectionTitle
        large
        title="Gói dịch vụ"
        sub="Giá tháng và hạn mức chi nhánh / tài khoản — áp cho mọi doanh nghiệp dùng gói này"
        extra={
          <ActionButton type="primary" icon={<Plus size={15} />} onClick={() => setEditing("new")}>
            Thêm gói
          </ActionButton>
        }
      />
      </StickyTop>
      <TableCard paging={paging} unit="gói" testId="plans" loading={loading}>
      <Table<ServicePlan>
        dataSource={pageItems}
        rowKey="id"
        loading={loading}
        pagination={false}
        sticky={{ offsetHeader: stickyHeight }}
        locale={{
          emptyText: (
            <EmptyState
              icon={<Package size={24} />}
              title="Chưa có gói dịch vụ nào"
              actionNode={
                <ActionButton type="primary" icon={<Plus size={15} />} onClick={() => setEditing("new")}>
                  Thêm gói
                </ActionButton>
              }
            />
          ),
        }}
        size="middle"
        scroll={{ x: 760 }}
        onRow={(r) => ({ onClick: () => setEditing(r), style: { cursor: "pointer" } })}
        columns={[
          { title: "Gói", dataIndex: "name", render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span> },
          { title: "Mã", dataIndex: "code" },
          { title: "Cấp", render: (_, r) => (isAutoPlan(r) ? "Theo gói Cơ bản" : <TierLabel code={r.code} />) },
          { title: "Giá / tháng", dataIndex: "monthlyPrice", align: "right", render: (v: number) => formatVnd(v) },
          { title: "Chi nhánh tối đa", dataIndex: "maxBranches", align: "right" },
          { title: "Tài khoản tối đa", dataIndex: "maxAccounts", align: "right" },
          { title: "Thêm chi nhánh", render: (_, r) => (r.extraBranchEnabled ? `${formatVnd(r.extraBranchPrice)} · tối đa ${r.maxExtraBranches}` : "Không bán") },
          { title: "Gói tài khoản", render: (_, r) => (r.extraAccountPackEnabled && r.extraAccountPackPrice > 0 ? `${r.accountPackSize} TK · ${formatVnd(r.extraAccountPackPrice)} · tối đa ${r.maxAccountPacks}` : "Không bán") },
          { title: "Nhận diện", dataIndex: "brandingEnabled", align: "center", render: (v: boolean) => (v ? <Check size={14} color={palette.success.text} /> : <Minus size={14} color={palette.textSubtle} />) },
          { title: "So sánh chi nhánh", dataIndex: "multiBranchComparisonEnabled", align: "center", render: (v: boolean) => (v ? <Check size={14} color={palette.success.text} /> : <Minus size={14} color={palette.textSubtle} />) },
          { title: "Trạng thái", dataIndex: "isActive", render: (v: boolean, r) => (isAutoPlan(r) ? <Chip tone="info">Tự động</Chip> : <Chip tone={v ? "success" : "neutral"}>{v ? "Đang bán" : "Ngừng bán"}</Chip>) },
        ]}
      />
      </TableCard>

      <AutoPlanInfo plan={autoPlan} basic={plans.find((p) => p.code === "BASIC") ?? null} onClose={() => setEditing(null)} />
      <PlanDrawer
        plan={autoPlan ? null : editing}
        onClose={() => setEditing(null)}
        onSave={(input) =>
          // Mọi thao tác ghi đều qua hộp xác nhận; đóng drawer + nạp lại chỉ khi lưu xong.
          new Promise<void>((resolve) => {
            const creating = editing === "new";
            modal.confirm({
              title: creating ? `Tạo gói "${input.name}"?` : `Lưu thay đổi gói "${input.name}"?`,
              content: (
                <div data-testid="confirm-plan" style={{ fontSize: 13.5, lineHeight: 1.7 }}>
                  Mã <b>{input.code}</b> · {formatVnd(input.monthlyPrice)} / tháng · {input.maxBranches} chi nhánh · {input.maxAccounts} tài khoản
                  <br />
                  Nhận diện thương hiệu: <b>{input.brandingEnabled ? "bật" : "tắt"}</b> · So sánh đa chi nhánh: <b>{input.multiBranchComparisonEnabled ? "bật" : "tắt"}</b>
                  <br />
                  Áp cho mọi doanh nghiệp đang dùng gói này.
                </div>
              ),
              okText: creating ? "Tạo gói" : "Lưu gói",
              cancelText: "Huỷ",
              onCancel: () => resolve(),
              onOk: async () => {
                try {
                  if (creating) {
                    await adminApi.createPlan(input);
                    message.success("Đã tạo gói mới");
                  } else if (editing) {
                    await adminApi.updatePlan(editing.id, input);
                    message.success("Đã cập nhật gói");
                  }
                  setEditing(null);
                  await load();
                } catch (err) {
                  showApiError(message.error, err, "Không lưu được gói");
                } finally {
                  resolve();
                }
              },
            });
          })
        }
      />
    </FillHeight>
  );
}

function TierLabel({ code }: { code: string }) {
  const tier = tierFromCode(code);
  return tier ? <>{PLAN_TIER_LABEL[tier]}</> : <span style={{ color: palette.textSubtle }}>Chưa xếp cấp</span>;
}

/** Gói dùng thử: chỉ xem, giải thích vì sao không sửa được và phải sửa ở đâu. */
function AutoPlanInfo({ plan, basic, onClose }: { plan: ServicePlan | null; basic: ServicePlan | null; onClose: () => void }) {
  const basicName = basic?.name ?? "BASIC";
  return (
    <FormModal title={plan?.name ?? "Gói dùng thử"} open={!!plan} onClose={onClose} width={420}>
      <div data-testid="auto-plan-info" style={{ display: "grid", gap: 12, fontSize: 13.5, lineHeight: 1.7 }}>
        <p style={{ margin: 0 }}>
          Gói này do hệ thống quản lý nên không sửa hay bật, tắt bán được. Mỗi lần có khách kích hoạt dùng thử, hệ thống lấy hạn mức và tính năng từ gói <b>{basicName}</b>.
        </p>
        <p style={{ margin: 0 }}>Trang bảng giá và form đăng ký chỉ hiện gói trả phí. Khách chọn dùng thử sau khi hồ sơ được duyệt.</p>
        <p style={{ margin: 0 }}>
          Muốn đổi hạn mức dùng thử, hãy sửa gói <b>{basicName}</b>.
        </p>
        {!basic?.isActive && (
          <p data-testid="auto-plan-basic-off" style={{ color: palette.error.text, margin: 0 }}>
            Gói {basicName} đang ngừng bán nên khách chưa kích hoạt dùng thử được.
          </p>
        )}
      </div>
    </FormModal>
  );
}

const CODE_PATTERN = /^[A-Z0-9_]{2,50}$/;

function PlanDrawer({
  plan,
  onClose,
  onSave,
}: {
  plan: ServicePlan | "new" | null;
  onClose: () => void;
  onSave: (data: ServicePlanInput) => Promise<void>;
}) {
  const isNew = plan === "new";
  const existing = plan && plan !== "new" ? plan : null;
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [monthlyPrice, setMonthlyPrice] = useState<number | null>(null);
  const [maxBranches, setMaxBranches] = useState<number | null>(null);
  const [maxAccounts, setMaxAccounts] = useState<number | null>(null);
  const [extraBranchPrice, setExtraBranchPrice] = useState<number | null>(null);
  const [extraBranchAccounts, setExtraBranchAccounts] = useState<number | null>(8);
  const [extraAccountPackPrice, setExtraAccountPackPrice] = useState<number | null>(50000);
  const [extraBranchEnabled, setExtraBranchEnabled] = useState(false);
  const [maxExtraBranches, setMaxExtraBranches] = useState<number | null>(5);
  const [extraAccountPackEnabled, setExtraAccountPackEnabled] = useState(true);
  const [accountPackSize, setAccountPackSize] = useState<number | null>(5);
  const [maxAccountPacks, setMaxAccountPacks] = useState<number | null>(4);
  const [brandingEnabled, setBrandingEnabled] = useState(false);
  const [comparisonEnabled, setComparisonEnabled] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Mở drawer: nạp từ gói đang sửa; gói mới thì để trống (không có số mặc định viết cứng — CC-01).
  useEffect(() => {
    setName(existing?.name ?? "");
    setCode(existing?.code ?? "");
    setCodeTouched(!!existing);
    setMonthlyPrice(existing?.monthlyPrice ?? null);
    setMaxBranches(existing?.maxBranches ?? null);
    setMaxAccounts(existing?.maxAccounts ?? null);
    setExtraBranchPrice(existing?.extraBranchPrice ?? 0);
    setExtraBranchAccounts(existing?.extraBranchAccounts ?? 8);
    setExtraAccountPackPrice(existing?.extraAccountPackPrice ?? 50000);
    setExtraBranchEnabled(existing?.extraBranchEnabled ?? false);
    setMaxExtraBranches(existing?.maxExtraBranches ?? 5);
    setExtraAccountPackEnabled(existing?.extraAccountPackEnabled ?? true);
    setAccountPackSize(existing?.accountPackSize ?? 5);
    setMaxAccountPacks(existing?.maxAccountPacks ?? 4);
    setBrandingEnabled(existing?.brandingEnabled ?? false);
    setComparisonEnabled(existing?.multiBranchComparisonEnabled ?? false);
    setIsActive(existing?.isActive ?? true);
  }, [plan]);

  const onName = (value: string) => {
    setName(value);
    // Mã tự gợi ý từ tên cho tới khi Admin tự sửa mã.
    if (!codeTouched) setCode(suggestPlanCode(value));
  };

  // Bật bán mà giá 0 thì BE coi như không bán: chặn ngay ở form thay vì lưu rồi âm thầm không bán.
  const addonErrors = [
    ...(extraBranchEnabled && !((extraBranchPrice ?? 0) > 0) ? ["Bật bán thêm chi nhánh thì giá thêm 1 chi nhánh phải lớn hơn 0"] : []),
    ...(extraBranchEnabled && maxExtraBranches === null ? ["Nhập số chi nhánh mua thêm tối đa"] : []),
    ...(extraAccountPackEnabled && !((extraAccountPackPrice ?? 0) > 0) ? ["Bật bán gói tài khoản thì giá gói phải lớn hơn 0"] : []),
    ...(extraAccountPackEnabled && (accountPackSize === null || accountPackSize < 1) ? ["Số tài khoản trong 1 gói phải từ 1 trở lên"] : []),
    ...(extraAccountPackEnabled && maxAccountPacks === null ? ["Nhập số gói tài khoản mua tối đa"] : []),
  ];
  const valid =
    !!name.trim() && CODE_PATTERN.test(code) && monthlyPrice !== null && maxBranches !== null && maxBranches >= 1 && maxAccounts !== null && maxAccounts >= 1 && addonErrors.length === 0;

  const tier = tierFromCode(code);
  const derived = featuresForTier(tier ?? "BASIC");

  const submit = async () => {
    if (!valid) return;
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        code,
        monthlyPrice: monthlyPrice!,
        maxBranches: maxBranches!,
        maxAccounts: maxAccounts!,
        extraBranchPrice: extraBranchPrice ?? 0,
        extraBranchAccounts: extraBranchAccounts ?? 8,
        extraAccountPackPrice: extraAccountPackPrice ?? 50000,
        extraBranchEnabled,
        maxExtraBranches: maxExtraBranches ?? 0,
        extraAccountPackEnabled,
        accountPackSize: accountPackSize ?? 5,
        maxAccountPacks: maxAccountPacks ?? 0,
        brandingEnabled,
        multiBranchComparisonEnabled: comparisonEnabled,
        isActive,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      title={isNew ? "Thêm gói dịch vụ" : `Sửa gói · ${existing?.name ?? ""}`}
      open={!!plan}
      onClose={onClose}
      width={420}
      footer={
        <ActionButton type="primary" loading={saving} disabled={!valid} onClick={submit}>
        Lưu gói
      </ActionButton>
      }
    >
      <Field label="Tên gói">
        <Input value={name} onChange={(e) => onName(e.target.value)} />
      </Field>
      <Field label="Mã gói (BASIC, STANDARD, ADVANCED để xếp cấp)">
        <Input
          value={code}
          onChange={(e) => {
            setCodeTouched(true);
            setCode(e.target.value.toUpperCase());
          }}
          status={code && !CODE_PATTERN.test(code) ? "error" : undefined}
          placeholder="Tự gợi ý từ tên, có thể sửa"
        />
      </Field>
      <Field label="Giá / tháng (₫)">
        <MoneyInput value={monthlyPrice} onChange={setMonthlyPrice} data-testid="plan-price" />
      </Field>
      <Field label="Số chi nhánh tối đa">
        <InputNumber value={maxBranches} onChange={setMaxBranches} style={{ width: "100%" }} min={1} precision={0} />
      </Field>
      <Field label="Số tài khoản tối đa">
        <InputNumber value={maxAccounts} onChange={setMaxAccounts} style={{ width: "100%" }} min={1} precision={0} />
      </Field>
      <Field label="Cho phép mua thêm chi nhánh">
        <Switch checked={extraBranchEnabled} onChange={setExtraBranchEnabled} />
      </Field>
      {extraBranchEnabled && <>
        <Field label="Giá thêm 1 chi nhánh / kỳ (₫)"><InputNumber value={extraBranchPrice} onChange={setExtraBranchPrice} style={{ width: "100%" }} min={0} precision={0} /></Field>
        <Field label="Tài khoản kèm 1 chi nhánh"><InputNumber value={extraBranchAccounts} onChange={setExtraBranchAccounts} style={{ width: "100%" }} min={0} precision={0} /></Field>
        <Field label="Số chi nhánh mua thêm tối đa mỗi kỳ"><InputNumber data-testid="plan-max-extra-branches" value={maxExtraBranches} onChange={setMaxExtraBranches} style={{ width: "100%" }} min={0} max={100} precision={0} /></Field>
      </>}
      <Field label="Cho phép mua gói tài khoản">
        <Switch data-testid="plan-pack-enabled" checked={extraAccountPackEnabled} onChange={setExtraAccountPackEnabled} />
      </Field>
      {extraAccountPackEnabled && <>
        <Field label="Số tài khoản trong 1 gói"><InputNumber data-testid="plan-pack-size" value={accountPackSize} onChange={setAccountPackSize} style={{ width: "100%" }} min={1} max={100} precision={0} /></Field>
        <Field label={`Giá 1 gói ${accountPackSize ?? "?"} tài khoản / kỳ (₫)`}><InputNumber data-testid="plan-pack-price" value={extraAccountPackPrice} onChange={setExtraAccountPackPrice} style={{ width: "100%" }} min={0} precision={0} /></Field>
        <Field label="Số gói tài khoản mua tối đa mỗi kỳ"><InputNumber data-testid="plan-max-packs" value={maxAccountPacks} onChange={setMaxAccountPacks} style={{ width: "100%" }} min={0} max={100} precision={0} /></Field>
      </>}
      {addonErrors.length > 0 && (
        <div data-testid="plan-addon-errors" style={{ color: palette.error.text, fontSize: 12.5, marginBottom: 14 }}>
          {addonErrors.map((e) => <div key={e}>{e}</div>)}
        </div>
      )}
      <Field label="Đang bán">
        <Switch checked={isActive} onChange={setIsActive} />
      </Field>
      <Field label="Tính năng của gói (BE lưu)">
        <div style={{ display: "grid", gap: 10 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5 }}>
            <Switch checked={brandingEnabled} onChange={setBrandingEnabled} data-testid="plan-branding" />
            {FEATURE_LABEL.branding}
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5 }}>
            <Switch checked={comparisonEnabled} onChange={setComparisonEnabled} data-testid="plan-comparison" />
            {FEATURE_LABEL.multiBranchCompare}
          </label>
        </div>
      </Field>

      <div style={{ background: palette.paperSubtle, borderRadius: 10, padding: "12px 14px", marginBottom: 18 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 2 }}>
          Cấp: {tier ? PLAN_TIER_LABEL[tier] : "Chưa xếp cấp (coi như Cơ bản)"}
        </div>
        <div style={{ fontSize: 11.5, color: palette.textSubtle }}>Cấp suy từ mã gói (BE chưa lưu cấp). Hai cờ tính năng ở trên là cờ BE lưu trên gói.</div>
      </div>

    </FormModal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  );
}
