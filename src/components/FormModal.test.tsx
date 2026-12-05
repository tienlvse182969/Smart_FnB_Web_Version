/** FormModal: hộp thoại giữa màn hình, thân cuộn, nút chính ở chân cố định (không nằm trong thân cuộn). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { App as AntApp, Button } from "antd";
import FormModal from "./FormModal";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

afterEach(cleanup);

describe("FormModal", () => {
  it("nút chính nằm ở chân, ngoài thân cuộn; có nút Huỷ", () => {
    const onClose = vi.fn();
    render(<AntApp><FormModal open onClose={onClose} title="Thêm món" footer={<Button type="primary">Lưu món</Button>}><input aria-label="Tên" /></FormModal></AntApp>);
    const body = document.querySelector(".ant-modal-body") as HTMLElement;
    const save = screen.getByRole("button", { name: "Lưu món" });
    expect(body.contains(save)).toBe(false);
    expect(document.querySelector(".ant-modal-footer")?.contains(save)).toBe(true);
    expect(body.style.overflowY).toBe("auto");
    expect(body.style.maxHeight).toMatch(/100vh/);
    expect(document.querySelector(".ant-modal-centered, .ant-modal-wrap-centered")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Huỷ" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("hộp chỉ để xem: không có chân", () => {
    render(<AntApp><FormModal open onClose={() => undefined} title="Chi tiết"><div>nội dung</div></FormModal></AntApp>);
    expect(document.querySelector(".ant-modal-footer")).toBeNull();
    expect(screen.getByText("nội dung")).toBeTruthy();
  });

  it("scrollBody={false}: thân cao cố định, không tự cuộn để nội dung chia vùng cuộn riêng", () => {
    render(<AntApp><FormModal open onClose={() => undefined} title="Thêm món" scrollBody={false} footer={<Button>Lưu</Button>}><div>hai cột</div></FormModal></AntApp>);
    const body = document.querySelector(".ant-modal-body") as HTMLElement;
    expect(body.style.overflow).toBe("hidden");
    expect(body.style.height).toMatch(/100vh/);
    expect(body.style.maxHeight).toBe("");
  });
});
