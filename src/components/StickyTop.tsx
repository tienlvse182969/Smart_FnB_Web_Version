import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Khối đầu trang cố định ở đầu vùng cuộn (tiêu đề + bộ lọc), chỉ phần danh sách bên dưới cuộn.
 * Trải sát mép vùng nội dung (bù padding 24 của trang) và có nền như trang để dòng cuộn qua không lộ phía sau.
 * z-index cao hơn cột cố định của antd (tăng theo số cột của bảng, bảng giá nhiều chi nhánh vượt xa 5) để cột không nổi lên trên khối này.
 * `onHeight` báo chiều cao hiện tại để đặt `offsetHeader` cho tiêu đề cột của bảng nằm ngay dưới khối này.
 */
export default function StickyTop({ children, testId, onHeight }: { children: ReactNode; testId?: string; onHeight?: (height: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const report = () => onHeight?.(el.offsetHeight);
    report();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onHeight]);
  return (
    <div
      ref={ref}
      data-testid={testId}
      style={{ position: "sticky", top: 0, zIndex: 100, margin: "-24px -24px 0", padding: "24px 24px 16px", background: "var(--ant-layout-body-bg)" }}
    >
      {children}
    </div>
  );
}
