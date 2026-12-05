import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Cột nội dung trang cao ít nhất bằng vùng cuộn: phần tử `flex: 1` bên trong (thẻ bảng) giãn ra để chân phân trang
 * luôn nằm sát đáy màn hình, không nhảy lên giữa trang khi danh sách ngắn.
 */
export default function FillHeight({ children, testId }: { children: ReactNode; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [minHeight, setMinHeight] = useState<number | undefined>();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let scroller = el.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!scroller) return;
    const area = scroller;
    const measure = () => {
      // Trừ padding của khối bọc trang (khoảng đệm quanh nội dung) để tổng không vượt quá vùng cuộn.
      const wrap = getComputedStyle(el.parentElement ?? area);
      setMinHeight(Math.max(0, area.clientHeight - parseFloat(wrap.paddingTop || "0") - parseFloat(wrap.paddingBottom || "0")));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} data-testid={testId} style={{ display: "flex", flexDirection: "column", minHeight }}>
      {children}
    </div>
  );
}
