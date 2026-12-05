import { useEffect, useState, type ReactNode } from "react";
import { Card, Pagination } from "antd";
import { palette } from "../theme";
import PageHint from "./PageHint";

export const LIST_PAGE_SIZES = [20, 50, 100] as const;

/**
 * Phân trang phía client cho danh sách mà BE trả cả mảng: trả về trang hiện tại, offset để tính số thứ tự toàn cục
 * và props cho `TableCard`. Đổi `resetKey` (bộ lọc, ô tìm kiếm) thì về trang 1; xoá bớt dòng thì kẹp lại trang cuối.
 */
export function useListPaging<T>(items: T[], resetKey: unknown = null) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(LIST_PAGE_SIZES[0]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(items.length / pageSize)));
  const offset = (currentPage - 1) * pageSize;
  useEffect(() => setPage(1), [resetKey]);
  return {
    pageItems: items.slice(offset, offset + pageSize),
    offset,
    paging: {
      total: items.length,
      current: currentPage,
      pageSize,
      onChange: (next: number, size: number) => {
        if (size !== pageSize) {
          setPageSize(size);
          setPage(1);
        } else setPage(next);
      },
    },
  };
}

export type ListPagingProps = ReturnType<typeof useListPaging>["paging"];

/**
 * Thẻ bảng giãn hết chiều cao còn lại (đặt trong `FillHeight`): bảng ở trên, chân dính đáy vùng cuộn gồm tổng số (trái)
 * và phân trang (phải) nên luôn sát đáy màn hình dù danh sách ngắn. Nền đặc để dòng cuộn qua không lộ phía sau.
 */
export default function TableCard({
  paging,
  unit,
  testId,
  loading,
  fixedSize,
  hint,
  children,
}: {
  paging: ListPagingProps;
  /** Đơn vị hiển thị ở tổng số, ví dụ "món", "nhóm". */
  unit: string;
  testId: string;
  loading?: boolean;
  /** Kích thước trang cố định (BE phân trang với limit cố định): ẩn ô đổi số dòng/trang. */
  fixedSize?: boolean;
  /** Ghi chú của màn: hiện thành icon Info bên trái tổng số, kèm bong bóng gợi ý (thay cho dòng chữ cuối bảng). */
  hint?: { id: string; content: ReactNode };
  children: ReactNode;
}) {
  return (
    <Card
      style={{ borderRadius: 14, flex: 1, display: "flex", flexDirection: "column" }}
      styles={{ body: { padding: 0, flex: 1, display: "flex", flexDirection: "column" } }}
    >
      <div style={{ flex: 1 }}>{children}</div>
      <div
        data-testid={`${testId}-footer`}
        style={{
          position: "sticky",
          bottom: 0,
          zIndex: 99,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "4px 16px",
          padding: "8px 16px",
          background: palette.surface,
          borderTop: "1px solid var(--ant-color-border-secondary)",
          borderRadius: "0 0 14px 14px",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {hint && <PageHint id={hint.id}>{hint.content}</PageHint>}
          <span data-testid={`${testId}-total`} style={{ fontSize: 13, color: palette.textMuted }}>
            {loading && paging.total === 0 ? "Đang tải…" : `${paging.total.toLocaleString("vi-VN")} ${unit}`}
          </span>
        </span>
        <Pagination
          size="small"
          current={paging.current}
          pageSize={paging.pageSize}
          total={paging.total}
          showSizeChanger={!fixedSize}
          pageSizeOptions={LIST_PAGE_SIZES.map(String)}
          showTotal={(total, range) => `${range[0]}–${range[1]} / ${total}`}
          onChange={paging.onChange}
        />
      </div>
    </Card>
  );
}
