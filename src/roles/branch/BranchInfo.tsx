import { useEffect, useState, type CSSProperties } from "react";
import { Alert, Button, Card, Descriptions, Spin, Tag } from "antd";
import { CircleDot, Hash, LayoutGrid, MapPin, Phone, Store, type LucideIcon } from "lucide-react";
import { useAppStore } from "../../store";
import { branchApi, describeApiError } from "../../api";
import type { ApiBranchDetail, ApiOperatingHour } from "../../types";
import { inkAlpha, palette } from "../../theme";
import { absoluteLogoUrl } from "../../api/modules/branding/mapper";
import { branchTitle } from "../../lib/branchTitle";

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Đang hoạt động",
  INACTIVE: "Ngưng hoạt động",
  MAINTENANCE: "Đang bảo trì",
};

const DAY_LABEL = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

/** Tuần bắt đầu từ thứ 2: dayOfWeek 1 (thứ 2) đứng đầu, 0 (chủ nhật) xuống cuối. */
const mondayFirst = (dayOfWeek: number) => (dayOfWeek + 6) % 7;

const PHOTO_HEIGHT = 320;

/** Tên ngày viết tắt cho tiêu đề cột của bảng tuần (cột hẹp). */
const DAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

const WEEK_CELL: CSSProperties = { border: `1px solid ${palette.line}`, padding: "8px 4px", textAlign: "center", fontSize: 13 };

/**
 * Giờ hoạt động dạng lịch tuần nằm ngang: mỗi ngày một cột (thứ 2 → chủ nhật),
 * hàng trên là giờ mở cửa, hàng dưới là giờ đóng cửa; ngày nghỉ gộp hai hàng thành một ô "Nghỉ".
 * Cột của hôm nay được tô nền để dễ nhìn.
 */
function WeekHoursTable({ hours, today }: { hours: ApiOperatingHour[]; today: number }) {
  const days = [...hours].sort((a, b) => mondayFirst(a.dayOfWeek) - mondayFirst(b.dayOfWeek));
  const todayBg = (d: number): CSSProperties => (d === today ? { background: palette.neutral.bg } : {});
  return (
    <div style={{ overflowX: "auto" }}>
      <table data-testid="branch-hours-table" style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
        <thead>
          <tr>
            <th style={{ ...WEEK_CELL, width: 64, background: palette.neutral.bg }} />
            {days.map((h) => (
              <th key={h.dayOfWeek} title={DAY_LABEL[h.dayOfWeek]} style={{ ...WEEK_CELL, background: palette.neutral.bg, fontWeight: h.dayOfWeek === today ? 700 : 600 }}>
                {DAY_SHORT[h.dayOfWeek] ?? h.dayOfWeek}
                {h.dayOfWeek === today && (
                  <div>
                    <Tag color="blue" style={{ margin: "2px 0 0", padding: "0 4px", fontSize: 10, lineHeight: "16px" }}>Hôm nay</Tag>
                  </div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" style={{ ...WEEK_CELL, color: palette.textMuted, fontWeight: 500, textAlign: "left", paddingLeft: 8 }}>Mở cửa</th>
            {days.map((h) =>
              h.isClosed ? (
                <td key={h.dayOfWeek} rowSpan={2} style={{ ...WEEK_CELL, ...todayBg(h.dayOfWeek), color: palette.textMuted }}>Nghỉ</td>
              ) : (
                <td key={h.dayOfWeek} style={{ ...WEEK_CELL, ...todayBg(h.dayOfWeek) }}>{h.openTime ?? "—"}</td>
              ),
            )}
          </tr>
          <tr>
            <th scope="row" style={{ ...WEEK_CELL, color: palette.textMuted, fontWeight: 500, textAlign: "left", paddingLeft: 8 }}>Đóng cửa</th>
            {days.filter((h) => !h.isClosed).map((h) => (
              <td key={h.dayOfWeek} style={{ ...WEEK_CELL, ...todayBg(h.dayOfWeek) }}>{h.closeTime ?? "—"}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Nhãn một dòng ở card "Thông tin chung": icon nhỏ đứng trước chữ. */
function InfoLabel({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <Icon size={15} strokeWidth={1.75} aria-hidden />
      {text}
    </span>
  );
}

/**
 * Ảnh đại diện chi nhánh (Brand Manager đặt ở trang Chi nhánh) kèm tên chi nhánh đè ở góc dưới ảnh.
 * Chưa có ảnh hoặc ảnh lỗi thì hiện khung trống, tên vẫn nằm cùng chỗ.
 */
function BranchPhoto({ url, name, chainName }: { url: string | undefined; name: string; chainName: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const hasPhoto = !!url && !failed;
  return (
    <Card data-testid="branch-photo-card" style={{ borderRadius: 14, overflow: "hidden", marginBottom: 16 }} styles={{ body: { padding: 0, position: "relative" } }}>
      {hasPhoto ? (
        <img
          data-testid="branch-photo"
          src={url}
          alt={`Ảnh chi nhánh ${name}`}
          onError={() => setFailed(true)}
          style={{ display: "block", width: "100%", height: PHOTO_HEIGHT, objectFit: "cover" }}
        />
      ) : (
        <div
          data-testid="branch-photo-empty"
          style={{ height: PHOTO_HEIGHT, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, background: palette.neutral.bg, color: palette.textMuted }}
        >
          <Store size={40} strokeWidth={1.5} />
          <span style={{ fontSize: 13 }}>Chi nhánh chưa có ảnh. Quản lý toàn chuỗi đặt ảnh ở trang Chi nhánh.</span>
        </div>
      )}
      {/* tên chi nhánh đè lên ảnh: có ảnh thì chữ sáng trên lớp phủ tối dần xuống đáy để luôn đọc được */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          padding: "40px 24px 18px",
          background: hasPhoto ? `linear-gradient(180deg, ${inkAlpha(0)} 0%, ${inkAlpha(72)} 100%)` : "transparent",
        }}
      >
        {/* tên chuỗi đứng trước (dòng nhỏ phía trên), rồi tới "Chi nhánh <tên>" */}
        <div
          data-testid="branch-photo-chain"
          style={{ fontSize: 14, fontWeight: 600, marginBottom: 2, color: hasPhoto ? palette.surface : palette.textMuted, opacity: hasPhoto ? 0.9 : 1, overflowWrap: "anywhere" }}
        >
          {chainName}
        </div>
        <div
          data-testid="branch-photo-name"
          style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.25, color: hasPhoto ? palette.surface : palette.ink, overflowWrap: "anywhere" }}
        >
          {branchTitle(name)}
        </div>
      </div>
    </Card>
  );
}

/** Thông tin chi nhánh mà Manager được gán — đọc trực tiếp từ API thật. */
export default function BranchInfo() {
  const branchId = useAppStore((s) => s.currentBranchId);
  const [branch, setBranch] = useState<ApiBranchDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!branchId) return;
    let cancelled = false;
    setBranch(null);
    setError(null);
    branchApi.getBranch(branchId)
      .then((data) => !cancelled && setBranch(data))
      .catch((err) => !cancelled && setError(describeApiError(err)));
    return () => {
      cancelled = true;
    };
  }, [branchId, nonce]);

  if (!branchId) return <Alert type="warning" showIcon message="Tài khoản chưa được gán chi nhánh nào" />;
  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        message="Không tải được thông tin chi nhánh"
        description={error}
        action={
          <Button size="small" onClick={() => setNonce((n) => n + 1)}>
            Thử lại
          </Button>
        }
      />
    );
  }
  if (!branch) {
    return (
      <div style={{ display: "grid", placeItems: "center", padding: 60 }}>
        <Spin />
      </div>
    );
  }

  const address = [branch.addressLine1, branch.addressLine2, branch.ward, branch.district, branch.city, branch.country]
    .filter((part) => part && part.trim())
    .join(", ");
  const today = new Date().getDay(); // 0 = chủ nhật, cùng quy ước với dayOfWeek

  return (
    <div>
      <BranchPhoto url={absoluteLogoUrl(branch.imageUrl)} name={branch.name} chainName={branch.chain.name} />
      {/* Hai card chia đôi cùng hàng (cao bằng nhau); màn hẹp dưới ~2×360px thì tự xuống dòng. */}
      <div data-testid="branch-info-cards" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 16, alignItems: "stretch" }}>
      <Card style={{ borderRadius: 14, height: "100%" }} styles={{ body: { padding: 20 } }}>
        <div style={{ fontWeight: 700, marginBottom: 12 }}>Thông tin chung</div>
        <Descriptions column={1} size="middle" colon={false}>
          <Descriptions.Item label={<InfoLabel icon={Hash} text="Mã chi nhánh" />}>{branch.code}</Descriptions.Item>
          <Descriptions.Item label={<InfoLabel icon={CircleDot} text="Trạng thái" />}>
            <Tag color={branch.status === "ACTIVE" ? "green" : "default"}>
              {STATUS_LABEL[branch.status] ?? branch.status}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label={<InfoLabel icon={MapPin} text="Địa chỉ" />}>
            {address || "—"}
          </Descriptions.Item>
          <Descriptions.Item label={<InfoLabel icon={Phone} text="Điện thoại" />}>{branch.phone || "—"}</Descriptions.Item>
          <Descriptions.Item label={<InfoLabel icon={LayoutGrid} text="Số khu vực" />}>{branch.areas.length}</Descriptions.Item>
        </Descriptions>
      </Card>

      <Card style={{ borderRadius: 14, height: "100%" }} styles={{ body: { padding: 20 } }}>
        <div style={{ fontWeight: 700, marginBottom: 12 }}>Giờ hoạt động</div>
        {branch.operatingHours.length === 0 ? (
          <div style={{ color: palette.textMuted, fontSize: 13 }}>Chưa khai báo giờ hoạt động cho chi nhánh này.</div>
        ) : (
          <WeekHoursTable hours={branch.operatingHours} today={today} />
        )}
      </Card>
      </div>
    </div>
  );
}
