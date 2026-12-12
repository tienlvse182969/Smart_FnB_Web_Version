import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

export const TURNSTILE_SITE_KEY: string = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { scriptPromise = null; reject(new Error("turnstile")); };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export type TurnstileHandle = {
  /** Mỗi token chỉ dùng được một lần: gọi sau mỗi lần gửi (kể cả khi lỗi) để lấy token mới. */
  reset: () => void;
};

type Props = {
  /** Gọi với token khi xác minh xong, và `null` khi token hết hạn hoặc bị làm mới. */
  onToken: (token: string | null) => void;
  /** Gọi khi widget không tải được (chặn quảng cáo, mất mạng). */
  onUnavailable?: () => void;
};

/**
 * Cloudflare Turnstile. Khi chưa cấu hình `VITE_TURNSTILE_SITE_KEY` (môi trường phát triển) widget không hiện
 * gì và token luôn rỗng; BE ở môi trường phát triển cũng bỏ qua captcha khi thiếu secret.
 */
const TurnstileWidget = forwardRef<TurnstileHandle, Props>(function TurnstileWidget({ onToken, onUnavailable }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const callbacks = useRef({ onToken, onUnavailable });
  callbacks.current = { onToken, onUnavailable };

  useImperativeHandle(ref, () => ({
    reset() {
      callbacks.current.onToken(null);
      if (widgetId.current) window.turnstile?.reset(widgetId.current);
    },
  }), []);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !host.current) return;
    let cancelled = false;
    void loadScript().then(() => {
      if (cancelled || !host.current || !window.turnstile) return;
      widgetId.current = window.turnstile.render(host.current, {
        sitekey: TURNSTILE_SITE_KEY,
        language: "vi",
        "refresh-expired": "auto",
        retry: "auto",
        callback: (token: string) => callbacks.current.onToken(token),
        "expired-callback": () => callbacks.current.onToken(null),
        "error-callback": () => { callbacks.current.onToken(null); callbacks.current.onUnavailable?.(); },
      });
    }).catch(() => { if (!cancelled) callbacks.current.onUnavailable?.(); });
    return () => {
      cancelled = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = undefined;
    };
  }, []);

  if (!TURNSTILE_SITE_KEY) return null;
  return <div ref={host} data-testid="turnstile" style={{ minHeight: 65 }} />;
});

export default TurnstileWidget;
