import { Plus, UtensilsCrossed } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { ItemExtraLink, OptionGroup } from "../../types";
import { formatVnd } from "../../lib/reportFormat";
import { inkAlpha, palette } from "../../theme";
import OptionPreview from "./OptionPreview";

/**
 * Xem trước món tại POS khi Brand Manager thêm/sửa món: dựng lại thẻ món ở màn menu của thu ngân (app `MenuItemCard`):
 * ảnh vuông (hoặc ô giữ chỗ), nhãn "Mới" góc trên phải, nút "+" góc dưới phải, tên 2 dòng và giá đậm ở đáy thẻ.
 * Bên dưới là bảng tuỳ chọn + topping mở ra khi thu ngân bấm vào món. Chỉ để xem — không tạo đơn.
 */
export default function PosItemPreview({
  name,
  price,
  description,
  imageUrl,
  categoryName,
  isNew,
  discontinued,
  groups,
  extras,
}: {
  name: string;
  price: number | null;
  description: string;
  imageUrl: string | null;
  categoryName: string | null;
  isNew: boolean;
  discontinued: boolean;
  groups: OptionGroup[];
  extras: ItemExtraLink[];
}) {
  return (
    <div data-testid="pos-preview" style={{ display: "grid", gap: 14 }}>
      <div>
        <div style={{ fontWeight: 700 }}>Xem trước tại POS</div>
        <div style={{ fontSize: 12, color: palette.textSubtle }}>Thẻ món trên màn menu của thu ngân, cập nhật theo từng bước bạn nhập.</div>
      </div>

      <PosMenuFrame tabLabel={categoryName || "Danh mục"}>
        <PosItemCard name={name} price={price} imageUrl={imageUrl} isNew={isNew} discontinued={discontinued} />
      </PosMenuFrame>
      {isNew && <div style={{ fontSize: 12, color: palette.textSubtle, marginTop: -6 }}>Món mới hiện nhãn "Mới" ở POS trong 7 ngày đầu.</div>}

      <div>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: palette.textMuted, marginBottom: 6 }}>Khi thu ngân bấm vào món: dialog chọn tuỳ chọn</div>
        <OptionPreview itemName={name} itemPrice={price ?? 0} groups={groups} extras={extras} description={description} imageUrl={imageUrl} />
      </div>
    </div>
  );
}

/** Khung màn menu thu ngân: hàng tab danh mục (tab đang chọn tô màu) + lưới 2 cột: thẻ đang soạn đứng đầu, một thẻ mờ giữ chỗ. */
export function PosMenuFrame({ tabLabel, children }: { tabLabel: string; children: ReactNode }) {
  return (
    <div style={{ border: `1px solid ${palette.line}`, borderRadius: 14, background: palette.paper, padding: 12 }}>
      <div style={{ display: "flex", gap: 6, marginBottom: 12, overflow: "hidden" }}>
        <span
          data-testid="pos-preview-category"
          style={{ flexShrink: 0, padding: "4px 12px", borderRadius: 999, fontSize: 12.5, fontWeight: 600, background: palette.brandPrimary, color: palette.onBrand }}
        >
          {tabLabel}
        </span>
        {[0, 1].map((i) => (
          <span key={i} style={{ flexShrink: 0, width: 64, height: 26, borderRadius: 999, background: palette.surface, border: `1px solid ${palette.line}` }} />
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, alignItems: "stretch" }}>
        {children}
        <GhostCard />
      </div>
    </div>
  );
}

/** Bản web của `MenuItemCard` (app thu ngân). */
export function PosItemCard({ name, price, imageUrl, isNew, discontinued }: { name: string; price: number | null; imageUrl: string | null; isNew: boolean; discontinued: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [imageUrl]);
  const showImage = !!imageUrl && !failed;
  const badge = { position: "absolute", padding: "3px 8px", borderRadius: 4, fontSize: 12, lineHeight: "16px" } as const;

  return (
    <div data-testid="pos-card" style={{ display: "flex", flexDirection: "column", border: `1px solid ${palette.line}`, borderRadius: 10, overflow: "hidden", background: palette.surface }}>
      <div style={{ position: "relative", width: "100%", aspectRatio: "1 / 1", background: palette.paper }}>
        {showImage ? (
          <img
            data-testid="pos-card-image"
            src={imageUrl ?? undefined}
            alt=""
            onError={() => setFailed(true)}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", opacity: discontinued ? 0.45 : 1 }}
          />
        ) : (
          <div data-testid="pos-card-placeholder" style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", opacity: discontinued ? 0.45 : 1 }}>
            <UtensilsCrossed size={32} strokeWidth={1.4} color={palette.textSubtle} />
          </div>
        )}
        {isNew && (
          <span data-testid="pos-card-new" style={{ ...badge, right: 8, top: 8, fontWeight: 700, background: palette.brandPrimary, color: palette.onBrand }}>
            Mới
          </span>
        )}
        {discontinued ? (
          <span data-testid="pos-card-off" style={{ ...badge, left: 8, top: 8, background: inkAlpha(60), color: palette.surface }}>
            Ngừng kinh doanh
          </span>
        ) : (
          <span
            data-testid="pos-card-add"
            aria-hidden
            style={{ position: "absolute", right: 8, bottom: 8, width: 28, height: 28, borderRadius: 14, display: "grid", placeItems: "center", background: palette.brandPrimary, color: palette.onBrand }}
          >
            <Plus size={16} />
          </span>
        )}
      </div>
      <div style={{ flexGrow: 1, display: "flex", flexDirection: "column", gap: 10, padding: 12 }}>
        <div
          data-testid="pos-card-name"
          style={{
            minHeight: 44,
            fontSize: 15,
            lineHeight: "22px",
            fontWeight: 600,
            color: name ? palette.ink : palette.textSubtle,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            wordBreak: "break-word",
          }}
        >
          {name || "Tên món"}
        </div>
        <div data-testid="pos-card-price" style={{ marginTop: "auto", fontSize: 17, fontWeight: 700, color: price === null ? palette.textSubtle : palette.ink }}>
          {price === null ? "Giá món" : formatVnd(price)}
        </div>
      </div>
    </div>
  );
}

/** Thẻ mờ giữ chỗ để thẻ đang soạn đứng trong ngữ cảnh lưới menu. */
function GhostCard() {
  const bar = (width: string, height: number) => <div style={{ width, height, borderRadius: 4, background: palette.lineSubtle }} />;
  return (
    <div aria-hidden style={{ display: "flex", flexDirection: "column", border: `1px dashed ${palette.line}`, borderRadius: 10, overflow: "hidden", opacity: 0.7 }}>
      <div style={{ width: "100%", aspectRatio: "1 / 1", background: palette.lineSubtle }} />
      <div style={{ display: "grid", gap: 8, padding: 12 }}>
        {bar("80%", 12)}
        {bar("50%", 12)}
        <div style={{ height: 8 }} />
        {bar("40%", 14)}
      </div>
    </div>
  );
}
