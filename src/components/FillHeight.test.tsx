/** FillHeight: cột nội dung cao bằng vùng cuộn (trừ padding trang) để chân phân trang luôn sát đáy. */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import FillHeight from "./FillHeight";

afterEach(cleanup);

describe("FillHeight", () => {
  it("minHeight = chiều cao vùng cuộn trừ padding của khối bọc trang", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 700 });
    try {
      render(
        <div style={{ overflowY: "auto" }}>
          <div style={{ padding: 24 }}>
            <FillHeight><span data-testid="inner">nội dung</span></FillHeight>
          </div>
        </div>,
      );
      const column = screen.getByTestId("inner").parentElement!;
      expect(column.style.minHeight).toBe("652px");
      expect(column.style.display).toBe("flex");
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, "clientHeight", original);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
    }
  });

  it("không có vùng cuộn thì không đặt minHeight", () => {
    render(<div><FillHeight><span data-testid="inner">x</span></FillHeight></div>);
    expect(screen.getByTestId("inner").parentElement!.style.minHeight).toBe("");
  });
});
