/**
 * Lời nhắc "Không hiện đơn đang chờ thanh toán…" trên màn danh sách đơn: hiện mỗi lần vào trang,
 * trừ khi người dùng bấm "Không hiện lại" (nhớ trên trình duyệt, theo từng màn: chuỗi / chi nhánh).
 */
export type AwaitingHintScope = "chain" | "branch";

const keyOf = (scope: AwaitingHintScope) => `fnb.orders.awaiting-hint.dismissed.${scope}`;

export function isAwaitingHintDismissed(scope: AwaitingHintScope): boolean {
  try {
    return localStorage.getItem(keyOf(scope)) === "1";
  } catch {
    return false;
  }
}

export function dismissAwaitingHint(scope: AwaitingHintScope): void {
  try {
    localStorage.setItem(keyOf(scope), "1");
  } catch {
    // Trình duyệt chặn lưu trữ: lời nhắc chỉ ẩn trong lần xem này.
  }
}
