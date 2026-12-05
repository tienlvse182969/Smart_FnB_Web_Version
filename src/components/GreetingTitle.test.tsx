import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import GreetingTitle, { greetingFor } from "./GreetingTitle";
import { useAppStore } from "../store";
import type { AuthUser } from "../types/auth";

const user = (over: Partial<AuthUser>): AuthUser => ({
  id: "u1",
  name: "Nguyễn Văn A",
  email: "a@example.com",
  role: "owner",
  tenantId: "t1",
  branchId: null,
  ...over,
});

afterEach(() => {
  cleanup();
  useAppStore.setState({ currentUser: null });
});

describe("greetingFor", () => {
  it.each([
    [5, "Chào buổi sáng"],
    [10, "Chào buổi sáng"],
    [11, "Chào buổi trưa"],
    [12, "Chào buổi trưa"],
    [13, "Chào buổi chiều"],
    [17, "Chào buổi chiều"],
    [18, "Chào buổi tối"],
    [23, "Chào buổi tối"],
    [0, "Chào buổi tối"],
    [4, "Chào buổi tối"],
  ])("%ih → %s", (hour, expected) => {
    expect(greetingFor(hour)).toBe(expected);
  });
});

describe("GreetingTitle", () => {
  it("Brand Manager / Store Manager: chào kèm tên tài khoản", () => {
    useAppStore.setState({ currentUser: user({ role: "owner" }) });
    render(<GreetingTitle now={new Date(2026, 11, 5, 9, 0)} />);
    expect(screen.getByTestId("greeting-title").textContent).toBe("Chào buổi sáng! Nguyễn Văn A");
  });

  it("Admin luôn hiện là \"Quản trị viên\", không dùng tên tài khoản", () => {
    useAppStore.setState({ currentUser: user({ role: "admin", name: "Platform Root" }) });
    render(<GreetingTitle now={new Date(2026, 11, 5, 19, 0)} />);
    expect(screen.getByTestId("greeting-title").textContent).toBe("Chào buổi tối! Quản trị viên");
  });
});
