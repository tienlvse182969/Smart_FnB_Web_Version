import { Alert, App, Button, Card, Checkbox, Drawer, Input, Select, Spin } from "antd";
import { Hash, MapPin, Plus, Store, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { ApiBranch, Branch } from "../../types";
import { useAppStore } from "../../store";
import { describeApiError, menuApi, showApiError } from "../../api";
import ActionButton from "../../plan/ActionButton";
import { usePlan } from "../../plan/usePlan";
import { PROVINCE_OPTIONS, isKnownProvince } from "../../constants/provinces";
import type { BranchFormData } from "../../store";
import { palette } from "../../theme";
import { EmptyState, PageHeader } from "../../components/bits";
import ImageUploadField from "../../components/ImageUploadField";
import { absoluteLogoUrl } from "../../api/modules/branding/mapper";
import BranchOperations from "./BranchOperations";

/** Ảnh bìa trên thẻ chi nhánh; chưa có ảnh hoặc ảnh lỗi thì không hiện khung nào. */
function BranchCover({ url, name }: { url: string | null | undefined; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url || failed) return null;
  return (
    <img
      data-testid="branch-cover"
      src={url}
      alt={`Ảnh chi nhánh ${name}`}
      onError={() => setFailed(true)}
      style={{ display: "block", width: "100%", height: 150, objectFit: "cover", borderRadius: "14px 14px 0 0" }}
    />
  );
}

function BranchCard({
  b,
  code,
  onEdit,
  onManage,
  onAssignMenu,
}: {
  b: Branch;
  code: string;
  onEdit: () => void;
  onManage: () => void;
  onAssignMenu: () => void;
}) {
  return (
    <Card
      style={{ borderRadius: 14, overflow: "hidden" }}
      styles={{ body: { padding: 20 } }}
      cover={<BranchCover url={b.imageUrl} name={b.name} />}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{b.name}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: palette.textMuted, fontSize: 13, marginTop: 4 }}>
            <MapPin size={14} /> {b.address || "—"}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16, color: palette.textMuted, fontSize: 13, marginTop: 4 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Hash size={14} /> {code}
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Users size={14} /> {b.phone || "—"}
            </span>
          </div>
        </div>
        <span
          style={{
            background: b.status === "open" ? palette.success.bg : palette.neutral.bg,
            color: b.status === "open" ? palette.success.text : palette.neutral.text,
            padding: "3px 10px",
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 500,
          }}
        >
          {b.status === "open" ? "Đang mở cửa" : b.status === "closed" ? "Đóng cửa" : "Tạm ngưng"}
        </span>
      </div>

      {b.status === "suspended" && (
        <div data-testid="branch-suspended-note" style={{ marginTop: 12, fontSize: 12.5, color: palette.warning.text, background: palette.warning.bg, borderRadius: 8, padding: "6px 10px" }}>
          Chi nhánh đang tạm ngưng nên không bán được; dữ liệu vẫn giữ nguyên. Mở lại ở "Sửa chi nhánh" khi gói còn hạn mức.
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
        <ActionButton size="small" onClick={onEdit}>
          Sửa chi nhánh
        </ActionButton>
        <ActionButton size="small" onClick={onManage}>
          Giờ &amp; khu vực
        </ActionButton>
        <ActionButton size="small" onClick={onAssignMenu} data-testid={`branch-assign-menu-${b.id}`}>
          Gán toàn bộ menu
        </ActionButton>
      </div>
    </Card>
  );
}

/** OW-01: CRUD chi nhánh. FE báo sớm khi hết hạn mức chi nhánh của gói; BE chặn thật (BR-08). */
export default function Branches() {
  const { message, modal } = App.useApp();
  const branches = useAppStore((s) => s.branches);
  const apiBranches = useAppStore((s) => s.apiBranches);
  const { planName, limitOf } = usePlan();
  const scopeStatus = useAppStore((s) => s.scopeStatus);
  const scopeError = useAppStore((s) => s.scopeError);
  const createBranch = useAppStore((s) => s.createBranch);
  const updateBranch = useAppStore((s) => s.updateBranch);
  const loadScope = useAppStore((s) => s.loadScope);
  const [editing, setEditing] = useState<Branch | "new" | null>(null);
  const [managing, setManaging] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Từ Tổng quan/Giá theo chi nhánh: /branches?new=1 mở thẳng form tạo chi nhánh (một lần, rồi bỏ tham số).
  const [params, setParams] = useSearchParams();
  const wantsNew = params.get("new") === "1";
  useEffect(() => {
    if (!wantsNew || scopeStatus !== "ready") return;
    setEditing("new");
    setParams({}, { replace: true });
  }, [wantsNew, scopeStatus, setParams]);

  /** Bán mọi món và combo của chuỗi ở chi nhánh này trong một lần (thay vì gán từng món ở màn Menu/Combo). */
  const assignWholeMenu = (b: Branch) => {
    const chainId = useAppStore.getState().chainId;
    if (!chainId) return;
    modal.confirm({
      title: `Gán toàn bộ menu cho ${b.name}?`,
      content:
        "Mọi món và combo của chuỗi sẽ được bán ở chi nhánh này. Món đã gán giữ nguyên giá riêng; Store Manager vẫn bật/tắt “còn bán” mỗi ngày. Muốn bỏ bớt món nào thì bỏ chọn ở màn Menu toàn chuỗi.",
      okText: "Gán toàn bộ",
      cancelText: "Huỷ",
      onOk: async () => {
        try {
          const r = await menuApi.assignWholeMenu(chainId, b.id);
          message.success(
            r.addedItems + r.addedCombos === 0
              ? `${b.name} đã bán đủ ${r.items} món và ${r.combos} combo của chuỗi.`
              : `Đã gán thêm ${r.addedItems} món và ${r.addedCombos} combo cho ${b.name} (đang bán ${r.items} món, ${r.combos} combo).`,
          );
          await useAppStore.getState().loadMenu();
        } catch (err) {
          showApiError(message.error, err, "Không gán được menu cho chi nhánh");
        }
      },
    });
  };

  const codeById = Object.fromEntries(apiBranches.map((b) => [b.id, b.code]));
  const branchQuota = limitOf("branches");

  if (scopeStatus === "loading" || scopeStatus === "idle") {
    return (
      <div style={{ display: "grid", placeItems: "center", padding: 60 }}>
        <Spin tip="Đang tải chi nhánh…" />
      </div>
    );
  }

  if (scopeStatus === "error") {
    return <Alert type="error" showIcon message="Không tải được danh sách chi nhánh" description={scopeError} />;
  }

  return (
    <div>
      <SectionHeader
        onAdd={() => setEditing("new")}
        quotaLabel={
          branchQuota && planName
            ? `Gói ${planName} · đã dùng ${branchQuota.used}/${branchQuota.limit} chi nhánh`
            : null
        }
      />
      {branches.length === 0 && (
        <Card style={{ borderRadius: 14 }}>
          <EmptyState
            icon={<Store size={24} />}
            title="Chuỗi chưa có chi nhánh"
            description="Tạo chi nhánh đầu tiên để bắt đầu bán hàng."
            action={{ label: "Tạo chi nhánh đầu tiên", onClick: () => setEditing("new") }}
          />
        </Card>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(380px, 1fr))", gap: 16 }}>
        {branches.map((b) => (
          <BranchCard
            key={b.id}
            b={b}
            code={codeById[b.id] ?? "—"}
            onEdit={() => setEditing(b)}
            onManage={() => setManaging(b.id)}
            onAssignMenu={() => assignWholeMenu(b)}
          />
        ))}
      </div>

      <BranchDrawer
        branch={editing}
        existing={editing && editing !== "new" ? apiBranches.find((b) => b.id === editing.id) : undefined}
        saving={saving}
        onClose={() => setEditing(null)}
        onSave={async (data) => {
          setSaving(true);
          try {
            let imageError: unknown;
            if (editing === "new") {
              imageError = (await createBranch(data))?.imageError;
              message.success(data.assignWholeMenu ? "Đã tạo chi nhánh mới và gán toàn bộ menu" : "Đã tạo chi nhánh mới");
            } else if (editing) {
              imageError = (await updateBranch(editing.id, data))?.imageError;
              message.success("Đã cập nhật chi nhánh");
            }
            // Chi nhánh đã lưu; riêng ảnh lỗi thì báo để chọn lại ở "Sửa chi nhánh".
            if (imageError) message.warning(`Đã lưu chi nhánh nhưng chưa cập nhật được ảnh: ${describeApiError(imageError)} Mở "Sửa chi nhánh" để thử lại.`);
            setEditing(null);
          } catch (err) {
            showApiError(message.error, err);
          } finally {
            setSaving(false);
          }
        }}
      />
      <BranchOperations branchId={managing} onClose={() => setManaging(null)} onArchived={loadScope} />
    </div>
  );
}

function SectionHeader({
  onAdd,
  quotaLabel,
}: {
  onAdd: () => void;
  quotaLabel: string | null;
}) {
  return (
    <PageHeader
      title="Chi nhánh"
      sub={quotaLabel ?? "Mỗi chi nhánh có menu, quầy và nhân viên riêng"}
      extra={
        <ActionButton type="primary" icon={<Plus size={15} />} consumes="branches" onClick={onAdd}>
          Thêm chi nhánh
        </ActionButton>
      }
    />
  );
}

/**
 * Ô tên chi nhánh có nhãn cố định "Chi nhánh" nằm ngoài ô nhập: Brand Manager chỉ gõ phần tên (vd. "Quận 10"),
 * tên lưu là "Chi nhánh Quận 10". Chi nhánh cũ có tên không bắt đầu bằng "Chi nhánh" thì giữ ô nhập trơn để không đổi tên ngầm.
 */
const BRANCH_LABEL = "Chi nhánh";
const BRANCH_LABEL_RE = /^chi nhánh(\s+|$)/i;
const stripBranchLabel = (value: string) => value.trim().replace(BRANCH_LABEL_RE, "").trim();

function BranchDrawer({
  branch,
  existing: apiBranch,
  saving,
  onClose,
  onSave,
}: {
  branch: Branch | "new" | null;
  existing: ApiBranch | undefined;
  saving: boolean;
  onClose: () => void;
  onSave: (data: BranchFormData & { status?: "open" | "closed" | "suspended" }) => void;
}) {
  const isNew = branch === "new";
  const existing = isNew ? null : branch;
  const [name, setName] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [ward, setWard] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [openTime, setOpenTime] = useState("07:00");
  const [closeTime, setCloseTime] = useState("22:00");
  const [status, setStatus] = useState<"open" | "closed" | "suspended">("open");
  // Chi nhánh mới chưa bán món nào; mặc định lấy luôn toàn bộ menu và combo của chuỗi.
  const [assignWholeMenu, setAssignWholeMenu] = useState(true);
  // Ảnh: chỉ tải lên khi bấm lưu; "xoá ảnh" chỉ có nghĩa khi chi nhánh đang có ảnh.
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);

  useEffect(() => {
    setImageFile(null);
    setRemoveImage(false);
    setName(apiBranch ? (BRANCH_LABEL_RE.test(apiBranch.name.trim()) ? stripBranchLabel(apiBranch.name) : apiBranch.name) : "");
    setAddressLine1(apiBranch?.addressLine1 ?? "");
    setWard(apiBranch?.ward ?? "");
    // Chi nhánh cũ có thể mang tên tỉnh đã sáp nhập, hoặc mang chuỗi địa chỉ do
    // form một ô trước đây ghi đè. Không đoán — để trống và yêu cầu chọn lại.
    setCity(isKnownProvince(apiBranch?.city) ? (apiBranch?.city ?? "") : "");
    setPhone(apiBranch?.phone ?? "");
    setOpenTime("07:00");
    setCloseTime("22:00");
    setStatus(existing?.status ?? "open");
    setAssignWholeMenu(true);
  }, [branch, apiBranch]);

  // Có nhãn "Chi nhánh" ngoài ô: chi nhánh mới, hoặc chi nhánh cũ vốn đã mang tên "Chi nhánh …".
  const labelled = isNew || (!!apiBranch && BRANCH_LABEL_RE.test(apiBranch.name.trim()));
  const nameBody = labelled ? stripBranchLabel(name) : name.trim();
  const cityNeedsReview = !isNew && !!apiBranch && !isKnownProvince(apiBranch.city);
  const savedImageUrl = absoluteLogoUrl(apiBranch?.imageUrl) ?? null;

  return (
    <Drawer
      title={isNew ? "Thêm chi nhánh" : `Sửa chi nhánh · ${existing?.name}`}
      open={!!branch}
      onClose={onClose}
      styles={{ wrapper: { width: 420 }, body: { padding: 24 } }}
    >
      <Field label="Tên chi nhánh">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          addonBefore={labelled ? BRANCH_LABEL : undefined}
          placeholder={labelled ? "VD: Quận 10" : "VD: Chi nhánh Quận 10"}
        />
      </Field>
      <Field label="Ảnh chi nhánh">
        <ImageUploadField
          label="Ảnh chi nhánh"
          file={imageFile}
          onFileChange={(file) => {
            setImageFile(file);
            if (file) setRemoveImage(false);
          }}
          currentUrl={removeImage ? null : savedImageUrl}
          hint="JPEG, PNG hoặc WebP · tối đa 5 MB. Ảnh được tải lên khi lưu chi nhánh."
        />
        {savedImageUrl && !imageFile && (
          <ActionButton size="small" style={{ marginTop: 8 }} onClick={() => setRemoveImage((v) => !v)} data-testid="branch-image-remove">
            {removeImage ? "Giữ lại ảnh hiện tại" : "Xoá ảnh hiện tại"}
          </ActionButton>
        )}
      </Field>
      <Field label="Số nhà, tên đường">
        <Input
          value={addressLine1}
          onChange={(e) => setAddressLine1(e.target.value)}
          placeholder="VD: 123 Nguyễn Huệ"
        />
      </Field>
      <Field label="Phường/Xã">
        <Input value={ward} onChange={(e) => setWard(e.target.value)} placeholder="VD: Phường Bến Nghé" />
      </Field>
      <Field label="Tỉnh/Thành phố">
        <Select
          value={city || undefined}
          onChange={setCity}
          style={{ width: "100%" }}
          showSearch
          optionFilterProp="label"
          placeholder="Chọn tỉnh/thành phố"
          options={PROVINCE_OPTIONS}
          status={cityNeedsReview && !city ? "warning" : undefined}
        />
        {cityNeedsReview && !city && (
          <div style={{ fontSize: 12, color: palette.warning.text, marginTop: 6 }}>
            Vui lòng chọn lại tỉnh/thành. Giá trị đang lưu (“{apiBranch?.city}”) không nằm trong danh
            sách 34 tỉnh/thành sau sáp nhập 2025.
          </div>
        )}
      </Field>
      <Field label="Số điện thoại">
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      {/* Giờ mở/đóng chỉ gửi được lúc tạo — backend không trả lại hai trường
          này trong response chi nhánh, nên khi sửa thì ẩn đi. */}
      {isNew && (
        <>
          {/* Giờ mở và giờ đóng cùng một dòng. */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 12 }}>
            <Field label="Giờ mở cửa">
              <Input value={openTime} onChange={(e) => setOpenTime(e.target.value)} placeholder="07:00" />
            </Field>
            <Field label="Giờ đóng cửa">
              <Input value={closeTime} onChange={(e) => setCloseTime(e.target.value)} placeholder="22:00" />
            </Field>
          </div>
          <Field label="Menu">
            <Checkbox data-testid="branch-assign-whole-menu" checked={assignWholeMenu} onChange={(e) => setAssignWholeMenu(e.target.checked)}>
              Bán toàn bộ món và combo hiện có của chuỗi
            </Checkbox>
            <div style={{ fontSize: 12, color: palette.textSubtle, marginTop: 4 }}>
              Bỏ chọn nếu muốn tự chọn từng món ở màn Menu toàn chuỗi.
            </div>
          </Field>
        </>
      )}
      {!isNew && (
        <Field label="Trạng thái">
          <Select
            value={status}
            onChange={setStatus}
            style={{ width: "100%" }}
            options={[
              { value: "open", label: "Đang mở cửa" },
              { value: "closed", label: "Đóng cửa" },
              { value: "suspended", label: "Tạm ngưng" },
            ]}
          />
        </Field>
      )}
      <ActionButton
        type="primary"
        block
        loading={saving}
        style={{ marginTop: 8 }}
        disabled={!nameBody || !addressLine1.trim() || !city}
        onClick={() =>
          onSave({
            name: labelled ? `${BRANCH_LABEL} ${nameBody}` : nameBody,
            addressLine1: addressLine1.trim(),
            ward: ward.trim(),
            city,
            phone: phone.trim(),
            openTime,
            closeTime,
            status: isNew ? undefined : status,
            imageFile,
            ...(!isNew && removeImage && !imageFile ? { removeImage: true } : {}),
            ...(isNew ? { assignWholeMenu } : {}),
          })
        }
      >
        {isNew ? "Tạo chi nhánh" : "Lưu thay đổi"}
      </ActionButton>
    </Drawer>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  );
}
