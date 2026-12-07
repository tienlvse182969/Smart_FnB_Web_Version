import { useLayoutEffect, type CSSProperties, type RefObject } from "react";

/**
 * Hiệu ứng hiện dần khi cuộn cho trang chủ.
 *
 * Phần tử nào muốn hiện dần thì gắn `data-reveal` (mặc định trượt lên; "left", "right" trượt ngang,
 * "zoom" phóng nhẹ). Hook bật lớp `reveal-on` trên gốc rồi đánh dấu `data-revealed` khi phần tử
 * lọt vào khung nhìn — CSS trong index.css lo phần chuyển động.
 *
 * Không có IntersectionObserver (môi trường test, trình duyệt cũ) hoặc người dùng chọn giảm chuyển
 * động thì không bật gì, nội dung hiện sẵn như bình thường.
 */
export function useScrollReveal(rootRef: RefObject<HTMLElement | null>) {
  // Layout effect: bật lớp trước lần vẽ đầu để phần đầu trang không nháy hiện rồi ẩn.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-revealed", "");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    root.classList.add("reveal-on");
    targets.forEach((target) => observer.observe(target));
    return () => {
      observer.disconnect();
      root.classList.remove("reveal-on");
    };
  }, [rootRef]);
}

/** Độ trễ hiện dần (ms) — dùng để các thẻ trong cùng một lưới lần lượt hiện ra. */
export function revealDelay(ms: number): CSSProperties {
  return { "--reveal-delay": `${ms}ms` } as CSSProperties;
}
