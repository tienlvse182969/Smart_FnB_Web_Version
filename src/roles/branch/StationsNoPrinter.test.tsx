/** BM-01: khai báo máy in tạm ẩn — tạo quầy chỉ cần tên, bảng không có cột Máy in. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as AntApp } from "antd";
import { stationsApi } from "../../api";
import { useAppStore } from "../../store";
import type { Station } from "../../types";
import Stations from "./Stations";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const station: Station = { id: "s1", name: "Quầy 1", status: "ACTIVE", printerConnection: "WIFI", printerAddress: "192.168.1.50", devices: [] } as Station;

beforeEach(() => {
  act(() => useAppStore.setState({ currentBranchId: "b1" }));
  vi.spyOn(stationsApi, "listStations").mockResolvedValue([station]);
  vi.spyOn(stationsApi, "listDisplayDevices").mockResolvedValue([]);
});
afterEach(() => {
  vi.restoreAllMocks();
  act(() => useAppStore.setState({ currentBranchId: null }));
});

describe("Quầy: ẩn khai báo máy in", () => {
  it("bảng không có cột Máy in; thêm quầy chỉ nhập tên và gửi Không khai báo", async () => {
    const create = vi.spyOn(stationsApi, "createStation").mockResolvedValue(station);
    render(<AntApp><Stations /></AntApp>);
    expect(await screen.findByText("Quầy 1")).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Máy in" })).toBeNull();
    expect(screen.queryByText("192.168.1.50")).toBeNull();

    fireEvent.click(screen.getByTestId("station-add"));
    expect(await screen.findByTestId("station-name")).toBeTruthy();
    expect(screen.queryByTestId("station-connection")).toBeNull();
    fireEvent.change(screen.getByTestId("station-name"), { target: { value: "Quầy 2" } });
    fireEvent.click(screen.getByTestId("station-save"));
    // Hộp xác nhận "Tạo quầy …?": bấm nút OK của nó.
    await waitFor(() => expect(document.querySelector(".ant-modal-confirm .ant-btn-primary")).toBeTruthy());
    expect(screen.getByTestId("confirm-station").textContent).not.toMatch(/Máy in/);
    fireEvent.click(document.querySelector(".ant-modal-confirm .ant-btn-primary") as HTMLElement);
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][1]).toMatchObject({ name: "Quầy 2", printerConnection: "NONE" });
  });

  it("sửa quầy chỉ còn tên; quầy đã khai báo máy in giữ nguyên máy in", async () => {
    const update = vi.spyOn(stationsApi, "updateStation").mockResolvedValue(station);
    render(<AntApp><Stations /></AntApp>);
    fireEvent.click(await screen.findByTestId("station-edit"));
    expect(await screen.findByTestId("edit-station-name")).toBeTruthy();
    expect(screen.queryByTestId("edit-station-connection")).toBeNull();
    fireEvent.change(screen.getByTestId("edit-station-name"), { target: { value: "Quầy chính" } });
    fireEvent.click(screen.getByTestId("edit-station-save"));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][2]).toEqual({ name: "Quầy chính" });
  });
});
