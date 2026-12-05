/** Header dùng chung: không có thanh tìm kiếm; avatar tài khoản là icon thẻ nhân viên (id-card-lanyard). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAppStore } from "../store";
import type { RoleKey } from "../types";
import RoleShell from "./RoleShell";

vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const mount = (role: RoleKey) =>
  render(
    <MemoryRouter>
      <RoleShell role={role} nav={[]} section="" onSection={() => undefined} onLogout={() => undefined}>
        <div>nội dung</div>
      </RoleShell>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  act(() => useAppStore.setState({ currentUser: null }));
});

describe("header RoleShell", () => {
  it.each<RoleKey>(["admin", "platform-staff", "owner", "manager"])("%s: không có ô tìm kiếm", (role) => {
    mount(role);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(document.querySelector('input[type="search"]')).toBeNull();
  });

  it("avatar trên header là icon id-card-lanyard, không còn chữ viết tắt", () => {
    act(() => useAppStore.setState({ currentUser: { name: "Tran Test", email: "t@example.com" } as never }));
    mount("owner");
    const avatar = screen.getByTestId("account-avatar");
    expect(avatar.querySelector("svg.lucide-id-card-lanyard")).not.toBeNull();
    expect(avatar.textContent).toBe("");
  });

  it("popup tài khoản cũng dùng icon id-card-lanyard", async () => {
    act(() => useAppStore.setState({ currentUser: { name: "Tran Test", email: "t@example.com" } as never }));
    mount("owner");
    fireEvent.click(screen.getByTestId("account-trigger"));
    const avatar = await screen.findByTestId("account-popup-avatar");
    expect(avatar.querySelector("svg.lucide-id-card-lanyard")).not.toBeNull();
    expect(screen.getByTestId("account-popup-name").textContent).toBe("Tran Test");
  });
});
