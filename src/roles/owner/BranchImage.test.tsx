/** Màn Chi nhánh: ảnh bìa trên thẻ, chọn/xoá ảnh trong form, ảnh lỗi không làm mất chi nhánh vừa lưu. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter } from "react-router-dom";
import { useAppStore } from "../../store";
import Branches from "./Branches";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const withImage = { id: "b1", name: "Chi nhánh Quận 1", address: "1 A", phone: "", status: "open", imageUrl: "http://localhost:3000/uploads/branches/b1.jpg" };
const noImage = { id: "b2", name: "Chi nhánh Quận 3", address: "3 B", phone: "", status: "open", imageUrl: null };
const apiBranch = (b: { id: string; name: string }, imageUrl: string | null) => ({
  id: b.id,
  code: b.id.toUpperCase(),
  name: b.name,
  addressLine1: "1 A",
  ward: null,
  city: "Thành phố Hồ Chí Minh",
  phone: null,
  imageUrl,
});

const mount = () => render(<AntApp><MemoryRouter><Branches /></MemoryRouter></AntApp>);

beforeEach(() => {
  act(() =>
    useAppStore.setState({
      chainId: "c1",
      scopeStatus: "ready",
      branches: [withImage, noImage] as never,
      apiBranches: [apiBranch(withImage, "/uploads/branches/b1.jpg"), apiBranch(noImage, null)] as never,
    }),
  );
});
afterEach(() => {
  cleanup();
  act(() => useAppStore.setState({ chainId: null, branches: [], apiBranches: [] }));
});

describe("thẻ chi nhánh", () => {
  it("chi nhánh có ảnh hiện ảnh bìa; chi nhánh chưa có ảnh không hiện khung ảnh", () => {
    mount();
    const covers = screen.getAllByTestId("branch-cover") as HTMLImageElement[];
    expect(covers).toHaveLength(1);
    expect(covers[0].src).toBe(withImage.imageUrl);
  });

  it("ảnh lỗi tải thì ẩn khung ảnh, không để icon ảnh hỏng", () => {
    mount();
    fireEvent.error(screen.getByTestId("branch-cover"));
    expect(screen.queryByTestId("branch-cover")).toBeNull();
  });
});

describe("form chi nhánh", () => {
  const openEdit = async (index: number) => {
    fireEvent.click(screen.getAllByRole("button", { name: /Sửa/ })[index]);
    await screen.findByText("Ảnh chi nhánh");
  };

  it("sửa chi nhánh có ảnh: nút xoá bật/tắt, lưu gửi removeImage", async () => {
    const update = vi.fn().mockResolvedValue({});
    act(() => useAppStore.setState({ updateBranch: update }));
    mount();
    await openEdit(0);
    const remove = screen.getByTestId("branch-image-remove");
    expect(remove.textContent).toMatch(/Xoá ảnh hiện tại/);
    fireEvent.click(remove);
    expect(screen.getByTestId("branch-image-remove").textContent).toMatch(/Giữ lại ảnh hiện tại/);
    fireEvent.click(screen.getByRole("button", { name: /Lưu/ }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][0]).toBe("b1");
    expect(update.mock.calls[0][1]).toMatchObject({ removeImage: true });
  });

  it("sửa chi nhánh chưa có ảnh: không có nút xoá", async () => {
    mount();
    await openEdit(1);
    expect(screen.queryByTestId("branch-image-remove")).toBeNull();
  });

  it("ảnh lỗi: chi nhánh vẫn đã lưu, hiện cảnh báo thử lại ảnh", async () => {
    const update = vi.fn().mockResolvedValue({ imageError: new Error("Không có mạng") });
    act(() => useAppStore.setState({ updateBranch: update }));
    mount();
    await openEdit(0);
    fireEvent.click(screen.getByRole("button", { name: /Lưu/ }));
    await waitFor(() => expect(document.body.textContent).toMatch(/Đã lưu chi nhánh nhưng chưa cập nhật được ảnh/));
  });
});
