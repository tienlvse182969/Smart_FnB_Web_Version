import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Card, DatePicker, Input, Pagination, Popover, Select, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { Info, Search, SlidersHorizontal, X } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { describeApiError, modeOf, orderApi } from "../../api";
import { useOrderRealtime } from "../../api/realtime/useOrderRealtime";
import RealtimeBadge from "../../components/RealtimeBadge";
import { orderListStatusInfo, receivedPaymentMethods, ORDER_PAYMENT_FILTER, ORDER_STATUS_FILTER, PAYMENT_METHOD_FILTER, REFUND_STATUS_FILTER } from "../../api/modules/order/codes";
import { ORDER_PAGE_SIZES } from "../../api/modules/order/query";
import { SectionTitle } from "../../components/bits";
import FillHeight from "../../components/FillHeight";
import StickyTop from "../../components/StickyTop";
import { formatDateTime, formatVnd } from "../../lib/reportFormat";
import { useAppStore } from "../../store";
import { palette } from "../../theme";
import type { OrderPage, OrderSummary } from "../../types";
import { Chip } from "../admin/adminUi";
import type { OrderDetailLocationState } from "./OrderDetail";
import { dismissAwaitingHint, isAwaitingHintDismissed, type AwaitingHintScope } from "./awaitingHint";
import { cleanCallNumber, cleanOrderCode, filtersToSearch, hasExtraFilters, isDefaultFilters, parseFilters, toOrderQuery, type OrderFilters } from "./orderFilters";

const { RangePicker } = DatePicker;
const DAY = "YYYY-MM-DD";
const ALL_BRANCHES = "__all__";
const EMPTY_RANGE_TEXT = "Không có đơn trong khoảng thời gian này";
const EMPTY_FILTER_TEXT = "Không có đơn nào khớp bộ lọc";
/** Tên cột/ô lọc số thứ tự đơn trong ngày ở màn Đơn hàng của Brand Manager. */
const CHAIN_CALL_LABEL = "STT đơn";

/** Chỉ tính các khoản đã nhận tiền: lần QR đã huỷ/hết hạn không làm đơn tiền mặt thành "Tiền mặt, Chuyển khoản". */
export function methodsOf(order: Pick<OrderSummary, "payments">): string {
  const labels = receivedPaymentMethods(order.payments);
  return labels.length ? labels.join(", ") : "—";
}

/**
 * `search` = chuỗi truy vấn đang lọc (có dấu `?` hoặc rỗng), truyền sang chi tiết để "Quay lại" giữ đúng bộ lọc và trang.
 * `withBranch` (Brand Manager, xem cả chuỗi) thêm cột Chi nhánh.
 */
const buildColumns = (search: string, withBranch: boolean): ColumnsType<OrderSummary> => [
  {
    // Brand Manager (xem cả chuỗi) gọi là "STT đơn"; Store Manager giữ "Số gọi".
    title: withBranch ? CHAIN_CALL_LABEL : "Số gọi",
    dataIndex: "callNumber",
    width: 90,
    render: (v: number | null, o) => (
      <Link to={`./${o.id}`} state={{ from: search } satisfies OrderDetailLocationState} onClick={(e) => e.stopPropagation()} style={{ fontWeight: 600 }}>
        {v ?? "—"}
      </Link>
    ),
  },
  { title: "Mã đơn", dataIndex: "orderCode", render: (v: string) => <span style={{ fontFamily: "monospace", fontSize: 12.5 }}>{v}</span> },
  ...(withBranch ? [{ title: "Chi nhánh", key: "branch", width: 190, render: (_: unknown, o: OrderSummary) => <span data-testid="order-branch">{o.branch?.name ?? "—"}</span> }] : []),
  { title: "Thời gian đặt", dataIndex: "placedAt", width: 150, render: (v: string | null) => formatDateTime(v) },
  { title: "Tổng tiền", dataIndex: "total", align: "right", width: 120, render: (v: number) => formatVnd(v) },
  {
    // Một cột thay cho "Trạng thái đơn" + "Thanh toán" (trùng nhau); đơn huỷ sau khi trả tiền vẫn phân biệt được.
    title: "Trạng thái",
    key: "status",
    width: 190,
    render: (_: unknown, o) => {
      const info = orderListStatusInfo(o);
      return (
        <span data-testid="order-status-cell">
          <Chip tone={info.tone}>{info.label}</Chip>
        </span>
      );
    },
  },
  { title: "Hình thức", key: "method", width: 160, render: (_: unknown, o) => methodsOf(o) },
  { title: "Thu ngân", dataIndex: "cashierName", width: 150, render: (v: string | null) => v ?? "—" },
];

/**
 * BM-04: tra cứu đơn của chi nhánh (Branch Manager). Real `GET /manager/orders` (luôn `type=COUNTER_PICKUP`, quyết định 61).
 * Bộ lọc và trang nằm trên URL (F5 giữ nguyên, quyết định 68): đổi bộ lọc về trang 1; ô Số gọi và Mã đơn áp dụng khi bấm Tìm
 * hoặc Enter (không gọi API mỗi phím gõ). Lỗi đọc hiện thành khối lỗi trong trang kèm Thử lại (`INLINE_ERROR_ROUTES`).
 */
export default function OrderSearch({ scope = "branch" }: { scope?: "branch" | "chain" } = {}) {
  /** "chain" = Brand Manager (GAP-310): đơn của mọi chi nhánh trong chuỗi, có bộ chọn chi nhánh, chỉ xem, không socket. */
  const isChain = scope === "chain";
  const chainId = useAppStore((s) => s.chainId);
  const branchId = useAppStore((s) => s.currentBranchId);
  const apiBranches = useAppStore((s) => s.apiBranches);
  const chainBranches = useMemo(() => apiBranches.filter((b) => b.chainId === chainId), [apiBranches, chainId]);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(params), [params]);
  const search = useMemo(() => {
    const text = filtersToSearch(filters).toString();
    return text ? `?${text}` : "";
  }, [filters]);
  const columns = useMemo(() => buildColumns(search, isChain), [search, isChain]);

  // Lời nhắc đơn chờ thanh toán bị ẩn: mỗi lần vào trang hiện một lần, trừ khi đã bấm "Không hiện lại".
  const hintScope: AwaitingHintScope = isChain ? "chain" : "branch";
  const [stickyHeight, setStickyHeight] = useState(0);
  const [hintOpen, setHintOpen] = useState(() => !isAwaitingHintDismissed(hintScope));
  const [callInput, setCallInput] = useState(filters.callNumber);
  const [codeInput, setCodeInput] = useState(filters.orderCode);
  // URL đổi từ ngoài (Xoá bộ lọc, nút Back) thì ô gõ theo URL.
  useEffect(() => {
    setCallInput(filters.callNumber);
    setCodeInput(filters.orderCode);
  }, [filters.callNumber, filters.orderCode]);

  const [data, setData] = useState<OrderPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const apply = useCallback(
    (patch: Partial<OrderFilters>, { keepPage = false }: { keepPage?: boolean } = {}) => {
      const next = { ...filtersRef.current, ...patch };
      if (!keepPage) next.page = 1;
      setParams(filtersToSearch(next), { replace: false });
    },
    [setParams],
  );

  const query = useMemo(() => toOrderQuery(filters), [filters]);
  const seq = useRef(0);
  /** `silent` = làm tươi do socket: không bật vòng quay, không xoá dữ liệu cũ, lỗi thì giữ nguyên bảng đang hiện. */
  const load = useCallback(
    async (silent: boolean) => {
      if (!chainId || (!isChain && !branchId)) return;
      const mine = ++seq.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const page = isChain ? await orderApi.listChainOrders(chainId, query) : await orderApi.listOrders({ chainId, branchId: branchId! }, query);
        if (mine !== seq.current) return;
        // Trang vượt quá số trang hiện có (URL cũ, dữ liệu vừa đổi): về trang cuối.
        if (page.items.length === 0 && page.total > 0 && query.page > 1) {
          setParams(filtersToSearch({ ...filtersRef.current, page: Math.max(1, Math.ceil(page.total / page.limit)) }), { replace: true });
          return;
        }
        setData(page);
        setError(null);
        setLoading(false);
      } catch (err) {
        if (mine !== seq.current) return;
        setLoading(false);
        if (!silent) setError(describeApiError(err));
      }
    },
    [chainId, branchId, isChain, query, setParams],
  );
  useEffect(() => {
    void load(false);
    return () => {
      seq.current++;
    };
  }, [load, nonce]);

  // Tự làm tươi qua socket (quyết định 74): tải lại đúng trang đang xem, giữ bộ lọc; bảng không nhảy trang.
  const realtimeOn = !isChain && modeOf("order") === "real" && !!branchId;
  const realtime = useOrderRealtime(() => void load(true), { enabled: realtimeOn });

  const submitText = () => apply({ callNumber: cleanCallNumber(callInput), orderCode: cleanOrderCode(codeInput) });
  const clearAll = () => {
    setParams(new URLSearchParams(), { replace: false });
  };

  if (!isChain && !branchId) return <Alert type="warning" showIcon message="Tài khoản chưa được gán chi nhánh nào" />;

  const showHint = hintOpen && !filters.status;
  const neverShowHint = () => {
    dismissAwaitingHint(hintScope);
    setHintOpen(false);
  };
  // Số lọc phụ (trong popover "Bộ lọc") đang bật, hiện trên nút để không bị quên.
  const moreFilterCount = [filters.status, filters.payment, filters.method, filters.refund].filter(Boolean).length;
  const emptyText = hasExtraFilters(filters) ? EMPTY_FILTER_TEXT : EMPTY_RANGE_TEXT;

  return (
    <FillHeight>
      {/*
        Tiêu đề + bộ lọc cố định ở đầu vùng cuộn, chỉ phần danh sách đơn bên dưới cuộn. Khối trải ra sát mép vùng
        nội dung (bù padding 24 của trang) và có nền như trang để dòng cuộn qua không lộ ra phía sau.
      */}
      <StickyTop testId="order-sticky-header" onHeight={setStickyHeight}>
        <SectionTitle large title={isChain ? "Đơn hàng" : "Tra cứu đơn"} sub={isChain ? "Đơn quầy của mọi chi nhánh trong chuỗi theo chi nhánh, mã đơn, thời gian, trạng thái và hình thức thanh toán." : "Đơn quầy của chi nhánh theo số gọi, mã đơn, thời gian, trạng thái và hình thức thanh toán"} extra={realtimeOn ? <RealtimeBadge {...realtime} /> : undefined} />
        <Card style={{ borderRadius: 14 }} styles={{ body: { padding: 16 } }} data-testid="order-filters">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
            {isChain && (
              <Select
                data-testid="order-branch-filter"
                aria-label="Chi nhánh"
                style={{ width: 200 }}
                value={filters.branch || ALL_BRANCHES}
                options={[{ value: ALL_BRANCHES, label: "Tất cả chi nhánh" }, ...chainBranches.map((b) => ({ value: b.id, label: b.name }))]}
                onChange={(v) => apply({ branch: v === ALL_BRANCHES ? "" : v })}
              />
            )}
            <RangePicker
              data-testid="order-range"
              allowClear={false}
              format="DD/MM/YYYY"
              value={[dayjs(filters.from, DAY), dayjs(filters.to, DAY)]}
              onChange={(range) => {
                if (range?.[0] && range[1]) apply({ from: range[0].format(DAY), to: range[1].format(DAY) });
              }}
            />
            <Input
              data-testid="order-call"
              style={{ width: 120 }}
              placeholder={isChain ? CHAIN_CALL_LABEL : "Số gọi"}
              aria-label={isChain ? CHAIN_CALL_LABEL : "Số gọi"}
              inputMode="numeric"
              maxLength={10}
              value={callInput}
              onChange={(e) => setCallInput(e.target.value.replace(/\D/g, ""))}
              onPressEnter={submitText}
            />
            <Input
              data-testid="order-code"
              // Mã đơn dài (CTR-<số>-<mã>, ~26 ký tự): ô co giãn, rộng tối thiểu 260 để gõ/dán không bị che.
              style={{ flex: "1 1 260px", minWidth: 260, maxWidth: 420 }}
              placeholder="Mã đơn"
              maxLength={50}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              onPressEnter={submitText}
            />
            {/* Lọc phụ gom vào popover để thanh lọc cố định chỉ còn một hàng; nút hiện số lọc đang bật. */}
            {/* Bong bóng nhắc gắn vào nút Bộ lọc: hiện mỗi lần vào trang (trừ khi chọn "Không hiện lại"). */}
            <Popover
              open={showHint}
              trigger={[]}
              placement="bottomRight"
              content={
                <div data-testid="order-awaiting-hint" style={{ maxWidth: 280 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                    <Info size={16} color={palette.brandAccent} style={{ flexShrink: 0, marginTop: 2 }} data-testid="order-awaiting-hint-icon" />
                    <div data-testid="order-awaiting-hidden" style={{ fontSize: 13, lineHeight: 1.5 }}>
                      Không hiện đơn đang chờ thanh toán; chọn "Chờ thanh toán" ở Trạng thái đơn để xem.
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
                    <Button size="small" type="text" onClick={neverShowHint} data-testid="order-awaiting-hint-never">
                      Không hiện lại
                    </Button>
                    <Button size="small" type="primary" onClick={() => setHintOpen(false)} data-testid="order-awaiting-hint-ok">
                      Đã hiểu
                    </Button>
                  </div>
                </div>
              }
            >
              <span style={{ display: "inline-flex" }}>
                <Popover
                  trigger="click"
                  placement="bottomRight"
                  onOpenChange={(open) => {
                    if (open) setHintOpen(false);
                  }}
                  content={
                    <div data-testid="order-more-panel" style={{ display: "grid", gap: 10, width: 240 }}>
                      <Select
                        data-testid="order-status"
                        aria-label="Trạng thái đơn"
                        placeholder="Trạng thái đơn"
                        allowClear
                        value={filters.status || undefined}
                        options={ORDER_STATUS_FILTER}
                        getPopupContainer={(node) => node.parentElement ?? document.body}
                        onChange={(v) => apply({ status: v ?? "" })}
                      />
                      <Select
                        data-testid="order-payment"
                        aria-label="Thanh toán"
                        placeholder="Thanh toán"
                        allowClear
                        value={filters.payment || undefined}
                        options={ORDER_PAYMENT_FILTER}
                        getPopupContainer={(node) => node.parentElement ?? document.body}
                        onChange={(v) => apply({ payment: v ?? "" })}
                      />
                      <Select
                        data-testid="order-method"
                        aria-label="Hình thức"
                        placeholder="Hình thức"
                        allowClear
                        value={filters.method || undefined}
                        options={PAYMENT_METHOD_FILTER}
                        getPopupContainer={(node) => node.parentElement ?? document.body}
                        onChange={(v) => apply({ method: v ?? "" })}
                      />
                      <Select
                        data-testid="order-refund"
                        aria-label="Hoàn tiền"
                        placeholder="Hoàn tiền"
                        allowClear
                        value={filters.refund || undefined}
                        options={REFUND_STATUS_FILTER}
                        getPopupContainer={(node) => node.parentElement ?? document.body}
                        onChange={(v) => apply({ refund: v ?? "" })}
                      />
                      <Button icon={<X size={15} />} onClick={clearAll} disabled={isDefaultFilters(filters) && !callInput && !codeInput} data-testid="order-clear">
                        Xoá bộ lọc
                      </Button>
                    </div>
                  }
                >
                  <Badge count={moreFilterCount} size="small" offset={[-4, 4]}>
                    <Button icon={<SlidersHorizontal size={15} />} data-testid="order-more-filters">
                      Bộ lọc
                    </Button>
                  </Badge>
                </Popover>
              </span>
            </Popover>
            <Button type="primary" icon={<Search size={15} />} onClick={submitText} data-testid="order-search">
              Tìm
            </Button>
          </div>
        </Card>
      </StickyTop>

      {error ? (
        <Alert
          data-testid="order-error"
          type="error"
          showIcon
          message="Không tải được danh sách đơn"
          description={error}
          action={
            <Button size="small" onClick={() => setNonce((n) => n + 1)} data-testid="order-retry">
              Thử lại
            </Button>
          }
        />
      ) : (
        <Card style={{ borderRadius: 14, flex: 1, display: "flex", flexDirection: "column" }} styles={{ body: { padding: 0, flex: 1, display: "flex", flexDirection: "column" } }}>
          <div style={{ flex: 1 }}>
          <Table<OrderSummary>
            data-testid="order-table"
            rowKey="id"
            size="middle"
            columns={columns}
            dataSource={data?.items ?? []}
            loading={loading}
            scroll={{ x: isChain ? 1190 : 1000 }}
            locale={{ emptyText }}
            onRow={(order) => ({
              onClick: () => navigate(`./${order.id}`, { state: { from: search } satisfies OrderDetailLocationState }),
              style: { cursor: "pointer" },
            })}
            pagination={false}
            sticky={{ offsetHeader: stickyHeight }}
          />
          </div>
          {/*
            Chân bảng dính đáy vùng cuộn: dòng phân trang rồi tới dòng tổng số đơn bên dưới. Luôn thấy dù bảng dài;
            nền đặc để dòng đơn cuộn qua không lộ phía sau.
          */}
          <div
            data-testid="order-footer"
            style={{
              position: "sticky",
              bottom: 0,
              zIndex: 99,
              // Tổng số đơn (trái) và phân trang (phải) cùng một hàng cho chân bảng thấp nhất có thể.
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
            <span data-testid="order-total" style={{ fontSize: 13, color: palette.textMuted }}>
              {data ? `${data.total.toLocaleString("vi-VN")} đơn` : "Đang tải…"}
            </span>
            <Pagination
              size="small"
              current={filters.page}
              pageSize={filters.limit}
              total={data?.total ?? 0}
              showSizeChanger
              pageSizeOptions={ORDER_PAGE_SIZES.map(String)}
              showTotal={(total, range) => `${range[0]}–${range[1]} / ${total}`}
              onChange={(page, pageSize) => {
                if (pageSize !== filters.limit) apply({ limit: pageSize });
                else apply({ page }, { keepPage: true });
              }}
            />
          </div>
        </Card>
      )}
    </FillHeight>
  );
}
