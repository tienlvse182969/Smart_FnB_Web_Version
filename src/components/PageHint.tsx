import { useState, type ReactNode } from "react";
import { Button, Popover } from "antd";
import { Info } from "lucide-react";
import { palette } from "../theme";

const keyOf = (id: string) => `fnb.hint.dismissed.${id}`;

/** Đã bấm "Không hiện lại" cho lời nhắc `id` chưa (nhớ trên trình duyệt). */
export function isHintDismissed(id: string): boolean {
  try {
    return localStorage.getItem(keyOf(id)) === "1";
  } catch {
    return false;
  }
}

function dismissHint(id: string): void {
  try {
    localStorage.setItem(keyOf(id), "1");
  } catch {
    // Trình duyệt chặn lưu trữ: lời nhắc chỉ ẩn trong lần xem này.
  }
}

/**
 * Ghi chú của màn hình dạng icon Info + bong bóng gợi ý (cùng kiểu lời nhắc ở màn Đơn hàng): tự mở mỗi lần vào trang,
 * trừ khi người dùng bấm "Không hiện lại". Icon luôn còn đó, bấm để mở lại ghi chú.
 */
export default function PageHint({ id, children }: { id: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => !isHintDismissed(id));
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="topLeft"
      content={
        <div data-testid={`hint-${id}`} style={{ maxWidth: 320 }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <Info size={16} color={palette.brandAccent} style={{ flexShrink: 0, marginTop: 2 }} data-testid={`hint-${id}-icon`} />
            <div style={{ fontSize: 13, lineHeight: 1.5 }}>{children}</div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
            <Button
              size="small"
              type="text"
              data-testid={`hint-${id}-never`}
              onClick={() => {
                dismissHint(id);
                setOpen(false);
              }}
            >
              Không hiện lại
            </Button>
            <Button size="small" type="primary" data-testid={`hint-${id}-ok`} onClick={() => setOpen(false)}>
              Đã hiểu
            </Button>
          </div>
        </div>
      }
    >
      <button
        type="button"
        aria-label="Ghi chú về danh sách này"
        data-testid={`hint-${id}-trigger`}
        style={{ all: "unset", cursor: "pointer", display: "inline-flex", alignItems: "center", padding: 2, color: palette.textMuted }}
      >
        <Info size={16} />
      </button>
    </Popover>
  );
}
