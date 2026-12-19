import { useEffect, useState } from "react";

import { Alert, Button } from "antd";

import { formatDateVN, VN_TIMEZONE } from "../lib/reportFormat";

import { useAppStore } from "../store";

import dayjs from "dayjs";

import { expiringSoonDays } from "./expiry";

import { usePlan } from "./usePlan";

/** Khoá localStorage ghi ngày (giờ VN) người dùng đóng dải, theo chuỗi và theo hạn gói. */
export const dismissKey = (chainId: string | null, expiresAt: string) => `smartfnb:expiring-banner:${chainId ?? "-"}:${expiresAt}`;

const todayVN = (now?: number) => dayjs(now ?? Date.now()).tz(VN_TIMEZONE).format("YYYY-MM-DD");

function readDismissed(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Dải cảnh báo gói sắp hết hạn (QĐ 132): 7 ngày cuối trước hạn, ngày theo giờ Việt Nam. Chỉ Owner và Manager (nơi gắn component);
 * Admin không có gói. Hết hạn thì `ReadOnlyBanner` báo chế độ chỉ đọc, dải này không hiện.
 * - Đã thanh toán kỳ tới (BE trả `pendingStartsAt` → `paidUpcomingStartsAt`): không hiện, vì hạn BE trả vẫn là ngày hết KỲ HIỆN TẠI.
 * - Người dùng đóng được dải; đóng thì ẩn tới hết ngày (giờ VN), hôm sau còn sắp hết hạn thì hiện lại.
 * - Khi quay lại tab, nạp lại gói để gia hạn ở nơi khác (Admin kích hoạt, tab khác) cũng làm dải biến mất.
 */
export default function ExpiringBanner({ now }: { now?: number } = {}) {
  const { plan, status, expiresAt, isExpired } = usePlan();

  const isOwner = useAppStore((state) => state.currentUser?.role === "owner");

  const chainId = useAppStore((state) => state.chainId);

  const reloadPlan = useAppStore((state) => state.reloadPlan);

  const days = isExpired || plan?.paidUpcomingStartsAt ? null : expiringSoonDays({ status, expiresAt, now });

  const visible = days !== null && !!expiresAt;

  const key = expiresAt ? dismissKey(chainId, expiresAt) : null;

  const [dismissedOn, setDismissedOn] = useState<string | null>(() => (key ? readDismissed(key) : null));

  useEffect(() => {
    setDismissedOn(key ? readDismissed(key) : null);
  }, [key]);

  useEffect(() => {
    if (!visible) return;
    const onFocus = () => void reloadPlan();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [visible, reloadPlan]);

  if (!visible || !key || dismissedOn === todayVN(now)) return null;

  const dismiss = () => {
    const today = todayVN(now);
    try {
      window.localStorage.setItem(key, today);
    } catch {
      // không lưu được thì chỉ ẩn trong phiên này
    }
    setDismissedOn(today);
  };

  const when = formatDateVN(expiresAt);

  const left = days === 0 ? "hết hạn trong hôm nay" : `còn ${days} ngày`;

  return (
    <Alert
      type="info"
      showIcon
      banner
      closable
      onClose={dismiss}
      data-testid="expiring-banner"
      message={`Gói dịch vụ sắp hết hạn: ${left} (hạn ${when})`}
      description={
        plan?.planCode === "TRIAL" && isOwner
          ? "Bạn có thể nâng cấp gói ngay, không cần đợi hết 14 ngày. Hết hạn mà chưa nâng cấp, doanh nghiệp chuyển sang chế độ chỉ đọc."
          : "Liên hệ nhà cung cấp để gia hạn. Hết hạn, doanh nghiệp chuyển sang chế độ chỉ đọc (đơn đã thanh toán vẫn được pha và gọi số)."
      }
      action={
        plan?.planCode === "TRIAL" && isOwner ? (
          <Button href="/owner/plan" size="small">
            Xem gói
          </Button>
        ) : undefined
      }
    />
  );
}
