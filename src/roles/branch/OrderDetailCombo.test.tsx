import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { App as AntApp } from "antd";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { mockControl } from "../../api/mock/control";
import { setScenario } from "../../api/mock/scenario";
import { resetMockStates } from "../../api/mock/store";
import { branchMock } from "../../api/modules/branch/mock";
import { orderApi } from "../../api";
import { useAppStore } from "../../store";
import type { OrderDetail as OrderDetailData, OrderDetailLine, OrderPaymentRecord } from "../../types";
import OrderDetail from "./OrderDetail";
import { methodsOf } from "./OrderSearch";

mockControl.latency = [0, 0];
mockControl.failure = null;
vi.stubGlobal(
  "matchMedia",
  (query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }),
);
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

let branchId = "";
let chainId = "";
beforeEach(async () => {
  setScenario({ profile: "A", tier: null, expired: false });
  resetMockStates();
  chainId = (await branchMock.listChains())[0].id;
  branchId = (await branchMock.listBranches())[0].id;
  act(() => useAppStore.setState({ chainId, currentBranchId: branchId, branches: [] }));
});
afterEach(() => {
  vi.restoreAllMocks();
  act(() => useAppStore.setState({ chainId: null, currentBranchId: null }));
});

const line = (over: Partial<OrderDetailLine>): OrderDetailLine =>
  ({ id: "l", name: "Món", unitPrice: 0, quantity: 1, options: [], total: 0, status: "QUEUED", note: null, cancellationReason: null, parentId: null, ...over }) as OrderDetailLine;

async function mountWith(lines: OrderDetailLine[], payments: Partial<OrderPaymentRecord>[]) {
  const base = await orderApi.getOrder({ chainId, branchId }, `${branchId}-scn-options`);
  const order = {
    ...base,
    lines,
    payments: payments.map((p, i) => ({ ...base.payments[0], id: `p${i}`, failureReason: null, ...p })),
  } as OrderDetailData;
  vi.spyOn(orderApi, "getOrder").mockResolvedValue(order);
  render(
    <AntApp>
      <MemoryRouter initialEntries={[`/manager/orders/${order.id}`]}>
        <Routes>
          <Route path="/manager/orders/:orderId" element={<OrderDetail />} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );
  await waitFor(() => expect(screen.getByTestId("order-detail-lines")).toBeTruthy());
}

const rowOf = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

describe("BM04-02: chi tiết đơn có combo, topping và QR đã huỷ", () => {
  const combo = line({ id: "combo", name: "Combo Sáng", unitPrice: 53_000, total: 53_000, status: "PENDING" });
  const inCombo = line({
    id: "c1",
    name: "Bạc xỉu đá",
    parentId: "combo",
    status: "READY",
    options: [{ groupName: "Size", name: "M", priceDelta: 5_000 }] as OrderDetailLine["options"],
  });
  const single = line({
    id: "s1",
    name: "Trà đào",
    unitPrice: 38_000,
    total: 38_000,
    status: "PREPARING",
    options: [{ groupName: "Topping", name: "Trân châu", priceDelta: 10_000 }] as OrderDetailLine["options"],
  });

  it("món trong combo không hiện giá âm; combo cha lấy trạng thái theo món bên trong", async () => {
    await mountWith([combo, inCombo, single], [{ method: "CASH", status: "SUCCESS" }]);
    const component = rowOf("Bạc xỉu đá");
    expect(component.textContent).not.toMatch(/-5\.000|−5\.000/);
    expect(within(component).getByTestId("order-line-in-combo").textContent).toBe("Đã tính trong giá combo");
    expect(component.textContent).toMatch(/—/);
    // Món lẻ vẫn tách giá món + tuỳ chọn như cũ.
    expect(rowOf("Trà đào").textContent).toMatch(/Giá món 28\.000.*tuỳ chọn 10\.000/);
    // Combo cha: không còn "Khác (PENDING)"; mọi món trong combo đã xong → "Xong".
    const parent = rowOf("Combo Sáng");
    expect(parent.textContent).not.toMatch(/Khác/);
    expect(parent.textContent).toMatch(/Xong/);
  });

  it("khoản QR đã huỷ hiện 'Đã huỷ' và lý do tiếng Việt, không còn mã thô", async () => {
    await mountWith(
      [single],
      [
        { method: "BANK_TRANSFER", status: "FAILED", failureReason: "PAYOS_CANCELLED: Khách đổi sang tiền mặt" },
        { method: "CASH", status: "SUCCESS" },
      ],
    );
    const pay = screen.getAllByTestId("order-pay-detail").map((e) => e.textContent).join(" ");
    expect(pay).toMatch(/Lý do huỷ: Huỷ mã QR: Khách đổi sang tiền mặt/);
    expect(pay).not.toMatch(/PAYOS_CANCELLED/);
    expect(document.body.textContent).not.toMatch(/Khác \(FAILED\)/);
    expect(document.body.textContent).toMatch(/Đã huỷ/);
  });
});

describe("BM04-01: cột Hình thức chỉ tính khoản đã nhận tiền", () => {
  it("đơn trả tiền mặt sau khi huỷ QR → chỉ 'Tiền mặt'", () => {
    expect(methodsOf({ payments: [{ method: "BANK_TRANSFER", status: "FAILED" }, { method: "CASH", status: "SUCCESS" }] as OrderPaymentRecord[] })).toBe("Tiền mặt");
  });
  it("khoản đã hoàn vẫn tính; chưa nhận đồng nào → —", () => {
    expect(methodsOf({ payments: [{ method: "BANK_TRANSFER", status: "REFUNDED" }] as OrderPaymentRecord[] })).toMatch(/Chuyển khoản/);
    expect(methodsOf({ payments: [{ method: "BANK_TRANSFER", status: "EXPIRED" }, { method: "BANK_TRANSFER", status: "PENDING" }] as OrderPaymentRecord[] })).toBe("—");
  });
});

describe("lý do huỷ/lỗi thanh toán và trạng thái combo cha", () => {
  it("dịch mọi mã lý do BE đang dùng; mã lạ giữ nguyên", async () => {
    const { paymentFailureText } = await import("../../api/modules/order/codes");
    expect(paymentFailureText("PAYOS_CANCELLED_SWITCH_TO_CASH")).toBe("Huỷ QR, khách đổi sang tiền mặt");
    expect(paymentFailureText("PAYOS_CANCELLED")).toBe("Đã huỷ mã QR");
    expect(paymentFailureText("PAYOS_CANCELLED_ORDER")).toBe("Huỷ QR do huỷ đơn");
    expect(paymentFailureText("PAYOS_EXPIRED")).toBe("Mã QR hết hạn");
    expect(paymentFailureText("PAYMENT_RECEIVED_AFTER_EXPIRY")).toBe("Tiền về sau khi QR hết hạn");
    expect(paymentFailureText("PAYOS_CANCELLED: Khách đổi ý")).toBe("Huỷ mã QR: Khách đổi ý");
    expect(paymentFailureText("SOMETHING_NEW")).toBe("SOMETHING_NEW");
    expect(paymentFailureText(null)).toBeNull();
  });
  it("combo cha: đang pha / xong / huỷ / chờ pha", async () => {
    const { comboLineStatusInfo } = await import("../../api/modules/order/codes");
    expect(comboLineStatusInfo(["READY", "PREPARING"]).label).toBe("Đang pha");
    expect(comboLineStatusInfo(["READY", "DELIVERED", "CANCELLED"]).label).toBe("Xong");
    expect(comboLineStatusInfo(["CANCELLED", "OUT_OF_STOCK"]).label).toBe("Đã huỷ");
    expect(comboLineStatusInfo(["QUEUED", "READY"]).label).toBe("Chờ pha");
  });
});
