/** PageHint: icon Info + bong bóng ghi chú, tự mở mỗi lần vào trang, "Không hiện lại" nhớ trên trình duyệt. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import PageHint from "./PageHint";
import TableCard from "./ListPaging";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** antd giữ popover đã đóng trong DOM với class -hidden/-leave. */
const visible = (id: string) => {
  const el = screen.queryByTestId(`hint-${id}`);
  const root = el?.closest(".ant-popover");
  return !!el && !!root && !/-hidden|-leave/.test(root.className);
};

describe("PageHint", () => {
  it("tự mở khi vào trang; Đã hiểu đóng nhưng lần sau vẫn mở; icon mở lại được", async () => {
    const { unmount } = render(<AntApp><PageHint id="t1">Ghi chú thử</PageHint></AntApp>);
    await waitFor(() => expect(visible("t1")).toBe(true));
    expect(screen.getByText("Ghi chú thử")).toBeTruthy();
    expect(screen.getByTestId("hint-t1-icon")).toBeTruthy();
    fireEvent.click(screen.getByTestId("hint-t1-ok"));
    await waitFor(() => expect(visible("t1")).toBe(false));
    fireEvent.click(screen.getByTestId("hint-t1-trigger"));
    await waitFor(() => expect(visible("t1")).toBe(true));
    unmount();
    render(<AntApp><PageHint id="t1">Ghi chú thử</PageHint></AntApp>);
    await waitFor(() => expect(visible("t1")).toBe(true));
  });

  it("Không hiện lại: lần vào sau không tự mở, icon vẫn còn", async () => {
    const { unmount } = render(<AntApp><PageHint id="t2">Ghi chú</PageHint></AntApp>);
    await waitFor(() => expect(visible("t2")).toBe(true));
    fireEvent.click(screen.getByTestId("hint-t2-never"));
    await waitFor(() => expect(visible("t2")).toBe(false));
    expect(localStorage.getItem("fnb.hint.dismissed.t2")).toBe("1");
    unmount();
    render(<AntApp><PageHint id="t2">Ghi chú</PageHint></AntApp>);
    expect(visible("t2")).toBe(false);
    expect(screen.getByTestId("hint-t2-trigger")).toBeTruthy();
  });
});

describe("TableCard có ghi chú", () => {
  it("icon Info nằm bên trái số đếm ở chân phân trang", () => {
    const paging = { total: 4, current: 1, pageSize: 20, onChange: () => undefined };
    render(<AntApp><TableCard paging={paging} unit="topping" testId="x" hint={{ id: "x", content: "Ghi chú" }}><div /></TableCard></AntApp>);
    const footer = screen.getByTestId("x-footer");
    const trigger = screen.getByTestId("hint-x-trigger");
    const total = screen.getByTestId("x-total");
    expect(footer.contains(trigger)).toBe(true);
    expect(trigger.compareDocumentPosition(total) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
