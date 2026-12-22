import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BranchMultiSelect, { branchSummary } from "./BranchMultiSelect";

const branches = [{ id: "a", name: "Q5" }, { id: "b", name: "Q8" }, { id: "c", name: "Q10" }];

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("BranchMultiSelect", () => {
  it("tóm tắt bằng tên, theo thứ tự danh sách; chọn hết thì ghi Tất cả chi nhánh", () => {
    expect(branchSummary(branches, [])).toBe("");
    expect(branchSummary(branches, ["c", "a"])).toBe("Q5, Q10");
    expect(branchSummary([{ id: "a", name: "Chi nhánh Q5" }, ...branches.slice(1)], ["a", "b"])).toBe("Q5, Q8");
    expect(branchSummary(branches, ["a", "b", "c"])).toBe("Tất cả chi nhánh");
    expect(branchSummary(branches.slice(0, 1), ["a"])).toMatch(/Q5$/);
  });

  it("không còn hiện dạng + số, và bỏ chọn được trong danh sách", async () => {
    const onChange = vi.fn();
    const { container } = render(<BranchMultiSelect branches={branches} value={["a", "b"]} onChange={onChange} />);
    expect(screen.getByTestId("branch-summary").textContent).toBe("Q5, Q8");
    expect(container.textContent).not.toMatch(/\+ ?\d/);
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText(/Q8$/, { selector: ".ant-select-item-option-content" }));
    expect(onChange.mock.calls[0][0]).toEqual(["a"]);
  });
});
