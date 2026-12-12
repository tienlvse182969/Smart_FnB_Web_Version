import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listPublicPlans: vi.fn(),
  requirements: vi.fn(),
  sendOtp: vi.fn(),
  verifyOtp: vi.fn(),
  submit: vi.fn(),
}));

vi.mock("../../api", () => ({
  adminApi: { listPublicPlans: api.listPublicPlans },
  showApiError: (show: (text: string) => void, _error: unknown, fallback: string) => show(fallback),
}));
vi.mock("../../api/registration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/registration")>()),
  registrationApi: { requirements: api.requirements, sendOtp: api.sendOtp, verifyOtp: api.verifyOtp, submit: api.submit },
}));

import { ApiError } from "../../api/http/client";
import SignupForm from "./SignupForm";

const REQUIREMENTS = {
  consentVersion: "PDPD-2026-12-v1",
  businessTypes: ["ENTERPRISE", "HOUSEHOLD"],
  expectedBranchCount: { min: 1, max: 100 },
  documents: { required: ["BUSINESS_CERT", "ID_FRONT", "ID_BACK"], formats: ["image/jpeg", "image/png", "application/pdf"], maxBytes: 5 * 1024 * 1024 },
  otp: { length: 6, expiresInSeconds: 600, resendAfterSeconds: 60 },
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
const nextDisabled = () => (screen.getByRole("button", { name: "Tiếp tục" }) as HTMLButtonElement).disabled;

async function verifyEmail() {
  await heading("Xác thực email");
  fireEvent.click(screen.getByRole("button", { name: "Gửi mã xác minh" }));
  await screen.findByRole("group", { name: /Mã xác minh/ });
  fireEvent.paste(screen.getByLabelText("Chữ số 1"), { clipboardData: { getData: () => "123456" } });
  await screen.findByText("Email đã được xác minh.");
}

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
  await verifyEmail();
  next();
  await heading("Minh chứng và đồng ý");
}

describe("SignupForm wizard", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.listPublicPlans.mockResolvedValue([{ id: "basic-1", code: "BASIC", name: "Cơ bản", description: null, monthlyPrice: 300000, maxBranches: 2, maxAccounts: 10 }]);
    api.requirements.mockResolvedValue(REQUIREMENTS);
    api.sendOtp.mockResolvedValue({ sent: true, resendAfterSeconds: 60, expiresInSeconds: 600 });
    api.verifyOtp.mockResolvedValue({ ticket: "ticket-1", expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() });
    api.submit.mockResolvedValue({ received: true, message: "ok" });
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });

  it("không còn lựa chọn dùng thử khi nộp, chỉ ghi chú dùng thử sau khi duyệt", async () => {
    render(<SignupForm />);
    await screen.findByLabelText(/Cơ bản · 300.000/);
    expect(screen.queryByLabelText(/Dùng thử 14 ngày/)).toBeNull();
    expect(screen.getByText(/Sau khi hồ sơ được duyệt, bạn có thể dùng thử 14 ngày gói Cơ bản/)).toBeTruthy();
  });

  it("kiểm mã số thuế theo loại hình và tự bỏ khoảng trắng, gạch", async () => {
    render(<SignupForm />);
    await fillInfo("12345");
    next();
    expect(await screen.findByText(/Mã số thuế doanh nghiệp gồm 10 hoặc 13 chữ số/)).toBeTruthy();
    // 12 số: hộ kinh doanh hợp lệ, doanh nghiệp thì không.
    change("Mã số thuế", "0312 3456 7890");
    next();
    expect(await screen.findByText(/Mã số thuế doanh nghiệp gồm 10 hoặc 13 chữ số/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Hộ kinh doanh"));
    next();
    await heading("Xác thực email");
    expect(api.sendOtp).not.toHaveBeenCalled();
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

  it("gửi OTP, dán mã 6 số, nhận vé rồi mới đi tiếp; đổi email thì phải xác minh lại", async () => {
    render(<SignupForm />);
    await fillInfo();
    next();
    await heading("Xác thực email");
    expect(nextDisabled()).toBe(true);
    await verifyEmail();
    expect(api.sendOtp).toHaveBeenCalledWith("an@example.com", undefined);
    expect(api.verifyOtp).toHaveBeenCalledWith("an@example.com", "123456");
    expect(nextDisabled()).toBe(false);
    // Quay lại sửa email: vé cũ không còn dùng được.
    fireEvent.click(screen.getByRole("button", { name: "Quay lại" }));
    change("Email người đại diện", "khac@example.com");
    next();
    await heading("Xác thực email");
    expect(screen.queryByText("Email đã được xác minh.")).toBeNull();
    expect(nextDisabled()).toBe(true);
  });

  it("đếm ngược 60 giây trước khi cho gửi lại mã", async () => {
    render(<SignupForm />);
    await fillInfo();
    next();
    await heading("Xác thực email");
    fireEvent.click(screen.getByRole("button", { name: "Gửi mã xác minh" }));
    const resend = await screen.findByRole("button", { name: /Gửi lại mã sau \d+s/ });
    expect((resend as HTMLButtonElement).disabled).toBe(true);
  });

  it("báo lỗi OTP theo mã lỗi của BE", async () => {
    api.verifyOtp.mockImplementation(async () => { throw new ApiError(400, "x", [], "OTP_INVALID"); });
    render(<SignupForm />);
    await fillInfo();
    next();
    await heading("Xác thực email");
    fireEvent.click(screen.getByRole("button", { name: "Gửi mã xác minh" }));
    await screen.findByRole("group", { name: /Mã xác minh/ });
    fireEvent.paste(screen.getByLabelText("Chữ số 1"), { clipboardData: { getData: () => "000000" } });
    expect(await screen.findByText(/Mã không đúng, đã hết hạn hoặc đã bị khoá sau 5 lần nhập sai/)).toBeTruthy();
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
    await verifyEmail();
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
    expect(form.get("emailTicket")).toBe("ticket-1");
    expect(form.get("consent")).toBe("true");
    expect(form.get("consentVersion")).toBe("PDPD-2026-12-v1");
    expect(form.has("trialRequested")).toBe(false);
    expect((form.get("ID_FRONT") as File).name).toBe("front.png");
    finish();
    expect(await screen.findByText("Đã nhận hồ sơ")).toBeTruthy();
    expect(screen.getByText("Kiểm tra email để nhận link theo dõi.")).toBeTruthy();
  });

  it("vé xác minh hết hạn lúc nộp: giữ nguyên dữ liệu và tệp, chỉ bắt xác minh lại email", async () => {
    api.submit.mockImplementation(async () => { throw new ApiError(400, "x", [], "EMAIL_TICKET_INVALID"); });
    // Lúc vé hết hạn, 60 giây chờ gửi lại đã trôi qua từ lâu.
    api.sendOtp.mockResolvedValue({ sent: true, resendAfterSeconds: 0, expiresInSeconds: 600 });
    await reachEvidence();
    uploadAll();
    fireEvent.click(screen.getByRole("checkbox"));
    next();
    await heading("Xem lại và nộp");
    fireEvent.click(screen.getByRole("button", { name: "Nộp hồ sơ đăng ký" }));
    expect(await screen.findByText(/Phiên xác minh email đã hết hạn/)).toBeTruthy();
    expect(screen.queryByText("Email đã được xác minh.")).toBeNull();
    // Xác minh lại rồi đi tiếp: các tệp và ô đồng ý vẫn còn.
    await verifyEmail();
    next();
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
