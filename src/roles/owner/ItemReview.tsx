import { Tag } from "antd";
import { CircleAlert, CircleCheck, ImageOff, Pencil } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { ItemExtraLink, OptionGroup } from "../../types";
import { formatVnd } from "../../lib/reportFormat";
import ActionButton from "../../plan/ActionButton";
import { palette } from "../../theme";

export type ItemReviewData = {
  isNew: boolean;
  categoryName: string | null;
  name: string;
  sku: string | null;
  price: number | null;
  description: string;
  /** Ảnh đang dùng (ảnh chọn từ máy hoặc URL). */
  imageUrl: string | null;
  prepMinutes: number | null;
  noBatch: boolean;
  /** Món mới: chi nhánh đã chọn / tổng số chi nhánh. Sửa món: null (gán chi nhánh ở nút riêng của bảng). */
  branches: { chosen: string[]; total: number } | null;
  enabledBranchCount: number | null;
  groups: OptionGroup[];
  extras: ItemExtraLink[];
  /** Lỗi còn lại (bước chưa hợp lệ), rỗng khi lưu được. */
  problems: string[];
};

const ruleText = (g: OptionGroup): string =>
  g.isRequired
    ? g.minSelections === g.maxSelections
      ? `Bắt buộc, chọn đúng ${g.maxSelections}`
      : `Bắt buộc, chọn ${g.minSelections}–${g.maxSelections}`
    : `Không bắt buộc, chọn tối đa ${g.maxSelections}`;

/**
 * Bước cuối của trình thêm/sửa món: tổng kết mọi thiết lập theo từng bước, mỗi khối có nút "Sửa" quay về đúng bước đó.
 * Bên phải vẫn là xem trước tại POS nên ở đây chỉ liệt kê dữ liệu, không dựng lại giao diện.
 */
export default function ItemReview({ data, onEdit, saveLabel }: { data: ItemReviewData; onEdit: (step: number) => void; saveLabel: string }) {
  const empty = (text: string) => <span style={{ color: palette.textSubtle }}>{text}</span>;
  const activeOptions = (g: OptionGroup) => g.options.filter((o) => o.isActive);

  return (
    <div data-testid="item-step-review" style={{ display: "grid", gap: 14 }}>
      {data.problems.length === 0 ? (
        <Banner tone="ok" testId="review-ready">
          Thiết lập đã đủ. Kiểm tra lại lần cuối rồi bấm <b>{saveLabel}</b> để lưu.
        </Banner>
      ) : (
        <Banner tone="error" testId="review-problems">
          Còn {data.problems.length} chỗ cần sửa trước khi lưu: {data.problems.join(" · ")}
        </Banner>
      )}

      <Section title="1. Thông tin món" step={0} onEdit={onEdit}>
        <Row label="Danh mục">{data.categoryName ?? empty("Chưa chọn")}</Row>
        <Row label="Tên món">{data.name || empty("Chưa nhập")}</Row>
        {data.sku && <Row label="SKU">{data.sku}</Row>}
        <Row label="Giá toàn chuỗi">{data.price === null ? empty("Chưa nhập") : <b>{formatVnd(data.price)}</b>}</Row>
        <Row label="Mô tả">{data.description || empty("Không có")}</Row>
      </Section>

      <Section title="2. Ảnh & bán" step={1} onEdit={onEdit}>
        <Row label="Ảnh món">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <ReviewImage url={data.imageUrl} />
            {!data.imageUrl && empty("Chưa có ảnh — POS hiện ô giữ chỗ")}
          </div>
        </Row>
        <Row label="Thời gian pha">{data.prepMinutes === null ? empty("Không đặt") : `${data.prepMinutes} phút`}</Row>
        {data.branches ? (
          <Row label="Chi nhánh bán">
            <div data-testid="review-branches">
              {data.branches.chosen.length === 0 ? (
                <span style={{ color: palette.error.text }}>Chưa chọn chi nhánh nào</span>
              ) : (
                <>
                  <div style={{ marginBottom: 6 }}>
                    {data.branches.chosen.length === data.branches.total ? "Tất cả" : `${data.branches.chosen.length}/${data.branches.total}`} chi nhánh
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {data.branches.chosen.map((b) => (
                      <Tag key={b} style={{ marginInlineEnd: 0 }}>
                        {b}
                      </Tag>
                    ))}
                  </div>
                </>
              )}
            </div>
          </Row>
        ) : (
          data.enabledBranchCount !== null && <Row label="Chi nhánh bán">{`${data.enabledBranchCount} chi nhánh (đổi ở nút Áp dụng chi nhánh của bảng món)`}</Row>
        )}
      </Section>

      <Section title="3. Tuỳ chọn & topping" step={2} onEdit={onEdit}>
        <Row label="Nhóm tuỳ chọn">
          {data.groups.length === 0 ? (
            empty("Chưa gắn nhóm tuỳ chọn")
          ) : (
            <div data-testid="review-groups" style={{ display: "grid", gap: 8 }}>
              {data.groups.map((g, i) => (
                <div key={g.id}>
                  <div style={{ fontWeight: 600 }}>
                    {i + 1}. {g.name} <span style={{ fontWeight: 400, fontSize: 12, color: palette.textSubtle }}>· {ruleText(g)}</span>
                  </div>
                  <div style={{ fontSize: 13, color: palette.textStrong }}>
                    {activeOptions(g).length
                      ? activeOptions(g)
                          .map((o) => (o.priceDelta ? `${o.name} (+${formatVnd(o.priceDelta)})` : o.name))
                          .join(", ")
                      : "Chưa có tuỳ chọn đang bán"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Row>
        <Row label="Gom món khi pha">{data.noBatch ? "Không gom — mỗi ly pha riêng" : "Cho phép gom các ly giống nhau"}</Row>
        <Row label="Topping">
          {data.extras.length === 0 ? (
            empty("Chưa gắn topping")
          ) : (
            <div data-testid="review-extras" style={{ display: "grid", gap: 4 }}>
              {data.extras.map((e) => (
                <div key={e.extraId} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                  <span style={{ fontWeight: 600 }}>{e.name}</span>
                  <span style={{ color: palette.textStrong }}>+{formatVnd(e.price)} · tối đa {e.maxQuantity} phần/ly</span>
                  {!e.libraryActive && (
                    <Tag color="default" style={{ marginInlineEnd: 0 }}>
                      Đang tắt
                    </Tag>
                  )}
                </div>
              ))}
            </div>
          )}
        </Row>
      </Section>
    </div>
  );
}

export function Banner({ tone, testId, children }: { tone: "ok" | "error"; testId: string; children: ReactNode }) {
  const c = tone === "ok" ? palette.success : palette.error;
  const Icon = tone === "ok" ? CircleCheck : CircleAlert;
  return (
    <div data-testid={testId} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "10px 12px", borderRadius: 10, background: c.bg, border: `1px solid ${c.border}`, color: c.text, fontSize: 13 }}>
      <Icon size={16} style={{ flexShrink: 0, marginTop: 1 }} />
      <div>{children}</div>
    </div>
  );
}

export function Section({ title, step, onEdit, children, testPrefix = "review" }: { title: string; step: number; onEdit: (step: number) => void; children: ReactNode; testPrefix?: string }) {
  return (
    <div data-testid={`${testPrefix}-section-${step}`} style={{ border: `1px solid ${palette.line}`, borderRadius: 12, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "10px 14px", background: palette.paperSubtle, borderBottom: `1px solid ${palette.lineSubtle}` }}>
        <span style={{ fontWeight: 700 }}>{title}</span>
        <ActionButton size="small" type="text" icon={<Pencil size={13} />} onClick={() => onEdit(step)} data-testid={`${testPrefix}-edit-${step}`}>
          Sửa
        </ActionButton>
      </div>
      <div style={{ display: "grid", gap: 10, padding: "12px 14px" }}>{children}</div>
    </div>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "130px minmax(0, 1fr)", gap: 12, fontSize: 13.5 }}>
      <span style={{ color: palette.textMuted }}>{label}</span>
      <div>{children}</div>
    </div>
  );
}

export function ReviewImage({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const box = { width: 112, height: 112, borderRadius: 12, flexShrink: 0, background: palette.paper, border: `1px solid ${palette.lineSubtle}`, objectFit: "cover" } as const;
  if (!url || failed) {
    return (
      <div data-testid="review-image-empty" style={{ ...box, display: "grid", placeItems: "center" }}>
        <ImageOff size={28} color={palette.textSubtle} />
      </div>
    );
  }
  return <img data-testid="review-image" src={url} alt="Ảnh món" onError={() => setFailed(true)} style={box} />;
}
