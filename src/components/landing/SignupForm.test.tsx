import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listPublicPlans: vi.fn(),
  requirements: vi.fn(),
  submit: vi.fn(),
}));

vi.mock("../../api", () => ({
  adminApi: { listPublicPlans: api.listPublicPlans },
  showApiError: (show: (text: string) => void, _error: unknown, fallback: string) => show(fallback),
}));
vi.mock("../../api/registration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/registration")>()),
  registrationApi: { requirements: api.requirements, submit: api.submit },
}));

import { ApiError } from "../../api/http/client";
import SignupForm from "./SignupForm";

const REQUIREMENTS = {
  consentVersion: "PDPD-2026-12-v1",
  businessTypes: ["ENTERPRISE", "HOUSEHOLD"],
  expectedBranchCount: { min: 1, max: 100 },
  documents: { required: ["BUSINESS_CERT", "ID_FRONT", "ID_BACK"], formats: ["image/jpeg", "image/png", "application/pdf"], maxBytes: 5 * 1024 * 1024 },
};

const change = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const heading = (name: string) => screen.findByRole("heading", { name });

async function fillInfo(taxCode = "0312345678") {
  await screen.findByLabelText(/Cơ bản · 300.000/);
  fireEvent.click(screen.getByLabelText(/Cơ bản · 300.000/));
  change("Tên doanh nghiệp", "Công ty An Nhiên");
  change("Mã số thuế", taxCode);
  change("Địa chỉ trụ sở", "1 Nguyễn Huệ");
  change("Số chi nhánh dự kiến", "3");
  change("Họ tên người đại diện", "Nguyễn Văn An");
  change("Email người đại diện", "an@example.com");
  change("Số điện thoại người đại diện", "0901234567");
}
const next = () => fireEvent.click(screen.getByRole("button", { name: "Tiếp tục" }));

function uploadAll() {
  for (const [id, name] of [["evidence-BUSINESS_CERT", "gcn.png"], ["evidence-ID_FRONT", "front.png"], ["evidence-ID_BACK", "back.png"]]) {
    const input = document.getElementById(id) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], name, { type: "image/png" })] } });
  }
}

async function reachEvidence() {
  render(<SignupForm />);
  await fillInfo();
  next();
  await heading("Minh chứng và đồng ý");
}

describe("SignupForm wizard", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.listPublicPlans.mockResolvedValue([{ id: "basic-1", code: "BASIC", name: "Cơ bản", description: null, monthlyPrice: 300000, maxBranches: 2, maxAccounts: 10 }]);
    api.requirements.mockResolvedValue(REQUIREMENTS);
    api.submit.mockResolvedValue({ received: true, message: "ok" });
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });

  it("gói dùng thử đang bán đứng đầu danh sách và ghi miễn phí; đang tắt thì không hiện", async () => {
    const [basic] = await api.listPublicPlans();
    api.listPublicPlans.mockResolvedValue([basic, { ...basic, id: "trial-1", code: "TRIAL", name: "Dùng thử 14 ngày", description: "mô tả cũ", monthlyPrice: 0, maxBranches: 3, maxAccounts: 30 }]);
    const view = render(<SignupForm />);
    const option = (await screen.findByLabelText(/Dùng thử 14 ngày · Miễn phí/)) as HTMLInputElement;
    expect(api.listPublicPlans).toHaveBeenLastCalledWith({ includeTrial: true });
    expect((screen.getAllByRole("radio")[0] as HTMLInputElement).value).toBe("trial-1");
    expect(screen.getByText(/tối đa 3 chi nhánh, 30 tài khoản/)).toBeTruthy();
    expect(screen.queryByText("mô tả cũ")).toBeNull();
    fireEvent.click(option);
    expect(option.checked).toBe(true);
    view.unmount();

    api.listPublicPlans.mockResolvedValue([basic]);
    render(<SignupForm />);
    await screen.findByLabelText(/Cơ bản · 300.000/);
    expect(screen.queryByText(/dùng thử một lần/)).toBeNull();
  });

  it("kiểm mã số thuế theo loại hình và tự bỏ khoảng trắng, gạch", async () => {
    render(<SignupForm />);
    await fillInfo("12345");
    next();
    expect(await screen.findByText(/Mã số thuế doanh nghiệp gồm 10 hoặc 13 chữ số/)).toBeTruthy();
    // Biểu mẫu không còn chọn loại hình: gửi mặc định ENTERPRISE (10 hoặc 13 số).
    change("Mã số thuế", "0312 345-678");
    next();
    await heading("Minh chứng và đồng ý");
  });

  it("chặn số chi nhánh ngoài 1–100", async () => {
    render(<SignupForm />);
    await fillInfo();
    change("Số chi nhánh dự kiến", "101");
    next();
    expect(await screen.findByText("Nhập số chi nhánh từ 1 đến 100")).toBeTruthy();
  });

  it("bắt buộc chọn gói", async () => {
    render(<SignupForm />);
    await screen.findByLabelText(/Cơ bản · 300.000/);
    change("Tên doanh nghiệp", "Công ty An Nhiên");
    change("Mã số thuế", "0312345678");
    change("Địa chỉ trụ sở", "1 Nguyễn Huệ");
    change("Họ tên người đại diện", "Nguyễn Văn An");
    change("Email người đại diện", "an@example.com");
    change("Số điện thoại người đại diện", "0901234567");
    next();
    expect(await screen.findByText("Vui lòng chọn gói dịch vụ mong muốn")).toBeTruthy();
  });

  it("chỉ còn 3 bước và không có bước xác thực email", async () => {
    render(<SignupForm />);
    await fillInfo();
    const steps = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(steps).toHaveLength(3);
    expect(steps.join(" ")).toMatch(/Thông tin.*Minh chứng.*Xem lại và nộp/);
    expect(screen.queryByText(/Xác thực email/)).toBeNull();
    expect(screen.getByText(/gửi link theo dõi hồ sơ tới email này/)).toBeTruthy();
  });

  it("checkbox đồng ý không tick sẵn và bắt buộc đủ 3 tệp", async () => {
    await reachEvidence();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
    next();
    expect(await screen.findAllByText("Vui lòng tải tệp này lên")).toHaveLength(3);
    expect(screen.getByText("Bạn cần đồng ý để chúng tôi xử lý các giấy tờ này")).toBeTruthy();
  });

  it("từ chối tệp sai định dạng hoặc quá 5MB ngay ở trình duyệt", async () => {
    await reachEvidence();
    const input = document.getElementById("evidence-ID_FRONT") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    expect(await screen.findByText("Chỉ nhận ảnh JPG, PNG hoặc tệp PDF.")).toBeTruthy();
    const big = new File(["x"], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 6 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [big] } });
    expect(await screen.findByText(/Tệp lớn hơn 5MB/)).toBeTruthy();
  });

  it("thu hồi ảnh xem trước khi xoá tệp", async () => {
    await reachEvidence();
    uploadAll();
    expect(await screen.findAllByRole("img")).toHaveLength(3);
    fireEvent.click(screen.getByLabelText(/Xoá CCCD mặt trước/));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  it("nộp đủ: gửi multipart đúng một lần dù bấm đúp, rồi hiện thông báo chung", async () => {
    let finish!: () => void;
    api.submit.mockImplementation(() => new Promise((resolve) => { finish = () => resolve({ received: true, message: "ok" }); }));
    render(<SignupForm />);
    await fillInfo("0312 345-678");
    next();
    await heading("Minh chứng và đồng ý");
    uploadAll();
    fireEvent.click(screen.getByRole("checkbox"));
    next();
    await heading("Xem lại và nộp");
    const submit = screen.getByRole("button", { name: "Nộp hồ sơ đăng ký" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(api.submit).toHaveBeenCalledTimes(1));
    const form = api.submit.mock.calls[0][0] as FormData;
    expect(form.get("taxCode")).toBe("0312345678");
    expect(form.get("requestedPlanId")).toBe("basic-1");
    expect(form.get("businessType")).toBe("ENTERPRISE");
    expect(form.get("expectedBranchCount")).toBe("3");
    expect(form.has("emailTicket")).toBe(false);
    expect(form.get("consent")).toBe("true");
    expect(form.get("consentVersion")).toBe("PDPD-2026-12-v1");
    expect(form.has("trialRequested")).toBe(false);
    expect((form.get("ID_FRONT") as File).name).toBe("front.png");
    finish();
    expect(await screen.findByText("Đã nhận hồ sơ")).toBeTruthy();
    expect(screen.getByText("Kiểm tra email để nhận link theo dõi.")).toBeTruthy();
  });

  it.each([
    ["TOO_MANY_REQUESTS", 429, "Bạn nộp quá nhiều lần. Vui lòng thử lại sau."],
    ["SUBMIT_CONFLICT", 409, "Hệ thống đang xử lý một yêu cầu khác của bạn. Vui lòng thử lại sau vài giây."],
  ])("lỗi %s lúc nộp: hiện đúng thông báo, ở lại bước cuối và giữ nguyên dữ liệu", async (code, status, text) => {
    api.submit.mockImplementation(async () => { throw new ApiError(status, "x", [], code); });
    await reachEvidence();
    uploadAll();
    fireEvent.click(screen.getByRole("checkbox"));
    next();
    await heading("Xem lại và nộp");
    fireEvent.click(screen.getByRole("button", { name: "Nộp hồ sơ đăng ký" }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Xem lại và nộp" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Nộp hồ sơ đăng ký" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Quay lại" }));
    await heading("Minh chứng và đồng ý");
    expect(screen.getByText("front.png")).toBeTruthy();
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
  });

  it("không ghi dữ liệu hồ sơ vào localStorage hay sessionStorage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    await reachEvidence();
    uploadAll();
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});
