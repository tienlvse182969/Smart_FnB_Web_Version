import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Card, Input, Table, Tag } from "antd";
import type { BranchPriceRow } from "../../types";
import { branchPricesApi, describeApiError } from "../../api";
import { Tags } from "lucide-react";
import { EmptyState, SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import StickyTop from "../../components/StickyTop";
import TableCard, { useListPaging } from "../../components/ListPaging";
import { formatVnd } from "../../lib/reportFormat";
import ActionButton from "../../plan/ActionButton";
import ProductThumb from "../../components/ProductThumb";
import { useAppStore } from "../../store";
import { palette } from "../../theme";

/**
 * Mục 29.3: Store Manager xem bảng giá của CHI NHÁNH MÌNH, chỉ đọc (chỉ Brand Manager sửa giá — BR-84). Giá hiệu lực = giá chi nhánh nếu có,
 * không thì giá chuỗi. Chi nhánh lấy từ token ở BE; web chỉ truyền mã chi nhánh đang chọn.
 */
export default function BranchPriceList() {
  const branchId = useAppStore((s) => s.currentBranchId);
  const [rows, setRows] = useState<BranchPriceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [stickyHeight, setStickyHeight] = useState(0);

  const load = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    try {
      setRows(await branchPricesApi.getBranchPrices(branchId));
      setError(null);
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((r) => !needle || r.name.toLowerCase().includes(needle)).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  }, [rows, search]);

  const { pageItems, paging } = useListPaging(shown, search);

  return (
    <FillHeight testId="branch-price-list">
      <StickyTop onHeight={setStickyHeight}>
        <SectionTitle large title="Bảng giá chi nhánh" sub="Giá đang áp dụng tại chi nhánh của bạn. Chỉ chủ chuỗi (Brand Manager) đổi được giá." />
        <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }}>
          <Input.Search allowClear placeholder="Tìm món hoặc combo" style={{ maxWidth: 280 }} onChange={(e) => setSearch(e.target.value)} />
        </Card>
      </StickyTop>
      {error && <Alert type="error" showIcon style={{ marginBottom: 12 }} message="Không tải được bảng giá" description={error} action={<ActionButton onClick={() => void load()}>Thử lại</ActionButton>} />}
      <TableCard paging={paging} unit="sản phẩm" testId="branch-prices" loading={loading}>
        <Table<BranchPriceRow>
          rowKey={(r) => `${r.type}:${r.productId}`}
          loading={loading}
          dataSource={pageItems}
          pagination={false}
          sticky={{ offsetHeader: stickyHeight }}
          size="middle"
          locale={{
            emptyText: error ? (
              "—"
            ) : search.trim() ? (
              "Chưa có sản phẩm nào khớp"
            ) : (
              <EmptyState icon={<Tags size={24} />} title="Chi nhánh chưa bán món hoặc combo nào" description="Brand Manager gán món và combo cho chi nhánh ở mục Món & danh mục." />
            ),
          }}
          columns={[
            {
              title: "Tên",
              dataIndex: "name",
              // Ảnh món/combo bên trái; dòng dưới tên: combo ghi "Combo", món ghi tên danh mục (không tra được thì "Món").
              render: (name: string, r) => (
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <ProductThumb url={r.imageUrl} size={40} />
                  <div style={{ minWidth: 0 }}>
                    <b>{name}</b>
                    <div style={{ fontSize: 12, color: palette.textSubtle }}>{r.type === "COMBO" ? "Combo" : r.categoryName || "Món"}</div>
                  </div>
                </div>
              ),
            },
            { title: "Giá chuỗi", dataIndex: "chainPrice", align: "right", render: (v: number) => formatVnd(v) },
            {
              title: "Giá tại chi nhánh",
              align: "right",
              render: (_, r) => (
                <span style={{ fontWeight: r.priceOverride !== null ? 700 : 400 }} data-testid={`branch-price-${r.productId}`}>
                  {formatVnd(r.effectivePrice)}
                  {r.priceOverride !== null && (
                    <Tag style={{ marginLeft: 8 }} color="default">
                      Giá riêng
                    </Tag>
                  )}
                </span>
              ),
            },
          ]}
        />
      </TableCard>
    </FillHeight>
  );
}
