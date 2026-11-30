import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TaxCodeWarning } from "./SignupRequests";

describe("PA01-02: cảnh báo hồ sơ trùng mã số thuế", () => {
  it("hiện hồ sơ và doanh nghiệp trùng, kèm câu nhắc vẫn duyệt được", () => {
    render(
      <TaxCodeWarning
        matches={{
          applications: [{ id: "a", applicationCode: "REG-A", businessName: "Quán A", status: "APPROVED" }],
          businesses: [{ id: "c", code: "BIZ-1", name: "Quán A", status: "ACTIVE" }],
        }}
      />,
    );
    const box = screen.getByTestId("tax-code-duplicate");
    expect(box.textContent).toMatch(/Mã số thuế trùng/);
    expect(box.textContent).toMatch(/Hồ sơ REG-A · Quán A \(Đã duyệt\)/);
    expect(box.textContent).toMatch(/Doanh nghiệp BIZ-1 · Quán A/);
    expect(box.textContent).toMatch(/vẫn có thể duyệt/);
  });

  it("không hiện gì khi không trùng", () => {
    render(<TaxCodeWarning matches={{ applications: [], businesses: [] }} />);
    expect(screen.queryByTestId("tax-code-duplicate")).toBeNull();
  });
});
