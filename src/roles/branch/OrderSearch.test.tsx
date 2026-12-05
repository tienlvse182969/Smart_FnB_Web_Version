import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { mockControl } from "../../api/mock/control";
import { setScenario } from "../../api/mock/scenario";
import { resetMockStates } from "../../api/mock/store";
import { branchMock } from "../../api/modules/branch/mock";
import { ApiError } from "../../api/http/errors";
import { orderApi } from "../../api";
import { useAppStore } from "../../store";
import OrderSearch from "./OrderSearch";

mockControl.latency = [0, 0];
mockControl.failure = null;

// jsdom không có matchMedia/ResizeObserver mà bảng, ô chọn và bộ chọn ngày của antd cần.
vi.stubGlobal(
  "matchMedia",
  (query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }),
);
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

function Probe() {
  const location = useLocation();
  return <div data-testid="probe">{location.pathname + location.search}</div>;
}

const mount = (url = "/manager/orders") =>
  render(
    <AntApp>
      <MemoryRouter initialEntries={[url]}>
        <Probe />
        <Routes>
          <Route path="/manager/orders" element={<OrderSearch />} />
          <Route path="/manager/orders/:orderId" element={<div data-testid="detail">chi tiết</div>} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );
const probe = () => screen.getByTestId("probe").textContent;
const rows = () => document.querySelectorAll(".ant-table-tbody > tr.ant-table-row");
/** Bong bóng nhắc có đang hiện không (antd không gỡ popover khỏi DOM: đóng = class `-hidden` hoặc đang chạy hiệu ứng `-leave`). */
const hintVisible = () => {
  const el = screen.queryByTestId("order-awaiting-hint");
  const popover = el?.closest(".ant-popover");
  return !!popover && !/-hidden|-leave/.test(popover.className);
};
const totalText = () =>screen.getByTestId("order-total").textContent ?? "";

beforeEach(async () => {
  localStorage.clear();
  setScenario({ profile: "A", tier: null, expired: false });
  resetMockStates();
  const chainId = (await branchMock.listChains())[0].id;
  const branches = await branchMock.listBranches();
  act(() => useAppStore.setState({ chainId, currentBranchId: branches[0].id, branches: [] }));
});
afterEach(() => {
  vi.restoreAllMocks();
  act(() => useAppStore.setState({ chainId: null, currentBranchId: null }));
});

describe("màn Tra cứu đơn (BM-04)", () => {
  it("mặc định: tải 7 ngày, 20 dòng, có nhãn trạng thái tiếng Việt, URL sạch", async () => {
    mount();
    await waitFor(() => expect(rows().length).toBe(20));
    expect(probe()).toBe("/manager/orders");
    expect(totalText()).toMatch(/đơn$/);
    const text = document.querySelector(".ant-table-tbody")!.textContent ?? "";
    expect(text).toMatch(/Chờ thanh toán|Đã thanh toán|Hoàn tất|Đang pha|Sẵn sàng|Đã huỷ/);
    expect(text).not.toMatch(/CONFIRMED|SUBMITTED|DELIVERED|UNPAID/);
  });

  it("một cột Trạng thái (bỏ cột Thanh toán); mặc định ẩn đơn chờ thanh toán, chọn trạng thái thì hiện lại", async () => {
    mount();
    await waitFor(() => expect(rows().length).toBe(20));
    const headers = [...document.querySelectorAll(".ant-table-thead th")].map((th) => th.textContent);
    expect(headers).toContain("Trạng thái");
    expect(headers).not.toContain("Thanh toán");
    expect(headers).not.toContain("Trạng thái đơn");
    expect(screen.getByTestId("order-awaiting-hidden").textContent).toMatch(/chờ thanh toán/);
    const cells = [...document.querySelectorAll("[data-testid='order-status-cell']")].map((c) => c.textContent ?? "");
    expect(cells.some((c) => c.startsWith("Chờ thanh toán"))).toBe(false);
  });

  describe("bong bóng nhắc đơn chờ thanh toán (gắn vào nút Bộ lọc)", () => {
    it("hiện mỗi lần vào trang; 'Đã hiểu' chỉ ẩn lần này, vào lại vẫn hiện", async () => {
      const first = mount();
      await waitFor(() => expect(rows().length).toBe(20));
      expect(await screen.findByTestId("order-awaiting-hint")).toBeTruthy();
      // Bong bóng có icon Info (lucide) ở đầu lời nhắc.
      expect(screen.getByTestId("order-awaiting-hint-icon").getAttribute("class")).toContain("lucide-info");
      fireEvent.click(screen.getByTestId("order-awaiting-hint-ok"));
      await waitFor(() => expect(hintVisible()).toBe(false));
      first.unmount();
      mount();
      expect(await screen.findByTestId("order-awaiting-hint")).toBeTruthy();
    });

    it("'Không hiện lại' nhớ trên trình duyệt: vào trang lần sau không hiện nữa", async () => {
      const first = mount();
      await waitFor(() => expect(rows().length).toBe(20));
      fireEvent.click(await screen.findByTestId("order-awaiting-hint-never"));
      await waitFor(() => expect(hintVisible()).toBe(false));
      expect(localStorage.getItem("fnb.orders.awaiting-hint.dismissed.branch")).toBe("1");
      first.unmount();
      mount();
      await waitFor(() => expect(rows().length).toBe(20));
      expect(hintVisible()).toBe(false);
    });

    it("mở Bộ lọc thì bong bóng tự ẩn; không còn dòng nhắc ở chân bảng", async () => {
      mount();
      await waitFor(() => expect(rows().length).toBe(20));
      expect(await screen.findByTestId("order-awaiting-hint")).toBeTruthy();
      expect(screen.getByTestId("order-footer").querySelector('[data-testid="order-awaiting-hidden"]')).toBeNull();
      fireEvent.click(screen.getByTestId("order-more-filters"));
      await screen.findByTestId("order-more-panel");
      await waitFor(() => expect(hintVisible()).toBe(false));
    });
  });

  it("chọn 'Chờ thanh toán' thì xem được các đơn đó", async () => {
    mount("/manager/orders?status=CONFIRMED");
    await waitFor(() => expect(document.querySelectorAll("[data-testid='order-status-cell']").length).toBeGreaterThan(0));
    const cells = [...document.querySelectorAll("[data-testid='order-status-cell']")].map((c) => c.textContent ?? "");
    expect(cells.every((c) => c.startsWith("Chờ thanh toán"))).toBe(true);
    expect(screen.queryByTestId("order-awaiting-hidden")).toBeNull();
  });

  it("URL hỏng bị bỏ qua, màn không treo", async () => {
    mount("/manager/orders?from=abc&status=FOO&page=-2&limit=7&callNumber=xx");
    await waitFor(() => expect(rows().length).toBe(20));
  });

  it("lọc theo URL: số gọi khớp đúng một đơn", async () => {
    mount("/manager/orders?callNumber=900");
    await waitFor(() => expect(rows().length).toBe(1));
    expect((screen.getByTestId("order-call") as HTMLInputElement).value).toBe("900");
    expect(totalText()).toBe("1 đơn");
  });

  it("ô Số gọi chỉ nhận số; Tìm đưa bộ lọc lên URL và về trang 1", async () => {
    mount("/manager/orders?page=2");
    await waitFor(() => expect(rows().length).toBeGreaterThan(0));
    expect(probe()).toBe("/manager/orders?page=2");
    const call = screen.getByTestId("order-call") as HTMLInputElement;
    fireEvent.change(call, { target: { value: "9a0b0" } });
    expect(call.value).toBe("900");
    fireEvent.click(screen.getByTestId("order-search"));
    await waitFor(() => expect(probe()).toBe("/manager/orders?callNumber=900"));
    await waitFor(() => expect(rows().length).toBe(1));
  });

  it("gõ chưa bấm Tìm thì URL chưa đổi; mã đơn được cắt khoảng trắng", async () => {
    mount();
    await waitFor(() => expect(rows().length).toBe(20));
    fireEvent.change(screen.getByTestId("order-code"), { target: { value: "  CTR-X  " } });
    expect(probe()).toBe("/manager/orders");
    fireEvent.click(screen.getByTestId("order-search"));
    await waitFor(() => expect(probe()).toBe("/manager/orders?orderCode=CTR-X"));
  });

  it("ô Mã đơn đủ dài để hiện trọn một mã đơn (≥ 260px, co giãn theo hàng)", async () => {
    mount();
    await waitFor(() => expect(rows().length).toBe(20));
    const code = screen.getByTestId("order-code") as HTMLInputElement;
    expect(code.style.minWidth).toBe("260px");
    expect(code.style.maxWidth).toBe("420px");
    expect(code.style.flex).toContain("260px");
  });

  it("lọc phụ gom vào popover \"Bộ lọc\": thanh lọc chỉ còn ô chính, mở popover mới thấy 4 ô lọc phụ", async () => {
    mount();
    await waitFor(() => expect(rows().length).toBe(20));
    const bar = screen.getByTestId("order-filters");
    expect(bar.querySelector('[data-testid="order-status"]')).toBeNull();
    expect(bar.querySelector('[data-testid="order-clear"]')).toBeNull();
    expect(screen.queryByTestId("order-more-panel")).toBeNull();
    fireEvent.click(screen.getByTestId("order-more-filters"));
    const panel = await screen.findByTestId("order-more-panel");
    for (const id of ["order-status", "order-payment", "order-method", "order-refund", "order-clear"]) {
      expect(panel.querySelector(`[data-testid="${id}"]`)).not.toBeNull();
    }
  });

  it("nút Bộ lọc hiện số lọc phụ đang bật (từ URL); không bật thì không có số", async () => {
    mount();
    await waitFor(() => expect(rows().length).toBe(20));
    expect(document.querySelector(".ant-badge-count")).toBeNull();
    cleanup();
    mount("/manager/orders?status=SUBMITTED&method=CASH");
    await waitFor(() => expect(document.querySelector(".ant-badge-count")?.textContent).toBe("2"));
  });

  it("phân trang: chuyển sang trang 2 ghi page=2 lên URL; Xoá bộ lọc về mặc định", async () => {
    mount();
    await waitFor(() => expect(rows().length).toBe(20));
    fireEvent.click(document.querySelector(".ant-pagination-item-2")!);
    await waitFor(() => expect(probe()).toBe("/manager/orders?page=2"));
    fireEvent.change(screen.getByTestId("order-call"), { target: { value: "1" } });
    fireEvent.click(screen.getByTestId("order-search"));
    await waitFor(() => expect(probe()).toBe("/manager/orders?callNumber=1"));
    // Xoá bộ lọc nằm trong popover "Bộ lọc".
    fireEvent.click(screen.getByTestId("order-more-filters"));
    fireEvent.click(await screen.findByTestId("order-clear"));
    await waitFor(() => expect(probe()).toBe("/manager/orders"));
    await waitFor(() => expect((screen.getByTestId("order-call") as HTMLInputElement).value).toBe(""));
  });

  it("không có đơn khớp: hiện câu trạng thái rỗng (khoảng ngày / bộ lọc)", async () => {
    mount("/manager/orders?from=2000-01-01&to=2000-01-02");
    await waitFor(() => expect(document.body.textContent).toContain("Không có đơn trong khoảng thời gian này"));
    mount("/manager/orders?from=2000-01-01&to=2000-01-02&callNumber=5");
    await waitFor(() => expect(document.body.textContent).toContain("Không có đơn nào khớp bộ lọc"));
  });

  it("bấm dòng chuyển sang /manager/orders/:id", async () => {
    mount("/manager/orders?callNumber=900");
    await waitFor(() => expect(rows().length).toBe(1));
    fireEvent.click(rows()[0]);
    await waitFor(() => expect(screen.getByTestId("detail")).toBeTruthy());
    expect(probe()).toMatch(/^\/manager\/orders\/.+scn-options$/);
  });

  it("lỗi đọc: khối lỗi trong trang bằng tiếng Việt + Thử lại tải lại được", async () => {
    const spy = vi.spyOn(orderApi, "listOrders").mockRejectedValueOnce(new ApiError(500, "Internal server error"));
    mount();
    await waitFor(() => expect(screen.getByTestId("order-error")).toBeTruthy());
    expect(screen.getByTestId("order-error").textContent).not.toMatch(/Internal server error/i);
    fireEvent.click(screen.getByTestId("order-retry"));
    await waitFor(() => expect(rows().length).toBe(20));
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("lỗi 400 do tham số: câu tiếng Việt theo ô, màn không treo", async () => {
    vi.spyOn(orderApi, "listOrders").mockRejectedValueOnce(new ApiError(400, "Bad Request", ["limit must not be greater than 100"]));
    mount();
    await waitFor(() => expect(screen.getByTestId("order-error")).toBeTruthy());
    expect(screen.getByTestId("order-error").textContent).toMatch(/Số dòng mỗi trang/);
    expect(screen.getByTestId("order-filters")).toBeTruthy();
  });
});
