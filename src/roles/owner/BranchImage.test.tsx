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
  it("chi nhánh có ảnh hiện ảnh bìa; chi nhánh chưa có ảnh hiện khung mặc định", () => {
    mount();
    const covers = screen.getAllByTestId("branch-cover") as HTMLImageElement[];
    expect(covers).toHaveLength(1);
    expect(covers[0].src).toBe(withImage.imageUrl);
    expect(screen.getAllByTestId("branch-cover-placeholder")).toHaveLength(1);
  });

  it("ảnh lỗi tải thì đổi sang khung mặc định, không để icon ảnh hỏng", () => {
    mount();
    fireEvent.error(screen.getByTestId("branch-cover"));
    expect(screen.queryByTestId("branch-cover")).toBeNull();
    expect(screen.getAllByTestId("branch-cover-placeholder")).toHaveLength(2);
  });
});

describe("tiêu đề trang Chi nhánh", () => {
  it("to như dòng chào ở Tổng quan (28px)", () => {
    mount();
    const h1 = screen.getByRole("heading", { level: 1, name: "Chi nhánh" });
    expect(h1.style.fontSize).toBe("28px");
  });
});

describe("tiêu đề thẻ chi nhánh", () => {
  it("tên trần được thêm chữ Chi nhánh, tên đã có sẵn không bị lặp", () => {
    act(() => useAppStore.setState({ branches: [{ ...noImage, id: "b3", name: "Q10" }, withImage] as never }));
    mount();
    const titles = screen.getAllByTestId("branch-card-title").map((el) => el.textContent);
    expect(titles).toEqual(["Chi nhánh Q10", "Chi nhánh Quận 1"]);
  });

  it("thẻ không hiện mã chi nhánh", () => {
    mount();
    expect(screen.queryByText("B1")).toBeNull();
    expect(screen.queryByText("B2")).toBeNull();
  });

  it("thao tác nằm trong một menu ba chấm, không còn 3 nút riêng trên thẻ", async () => {
    mount();
    expect(screen.queryByRole("button", { name: "Giờ & khu vực" })).toBeNull();
    expect(screen.queryByText("Gán toàn bộ menu")).toBeNull();
    fireEvent.click(screen.getByTestId("branch-menu-b1"));
    expect(await screen.findByText("Sửa chi nhánh")).toBeTruthy();
    expect(screen.getByText("Giờ & khu vực")).toBeTruthy();
    expect(screen.getByText("Gán toàn bộ menu")).toBeTruthy();
  });

  it("nhãn trạng thái nằm cùng hàng ngay cạnh tiêu đề", () => {
    mount();
    const title = screen.getAllByTestId("branch-card-title")[0];
    expect(title.nextElementSibling?.textContent).toBe("Đang mở cửa");
  });
});

describe("form chi nhánh", () => {
  const openEdit = async (index: number) => {
    fireEvent.click(screen.getByTestId(`branch-menu-${index === 0 ? "b1" : "b2"}`));
    fireEvent.click(await screen.findByText("Sửa chi nhánh"));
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
