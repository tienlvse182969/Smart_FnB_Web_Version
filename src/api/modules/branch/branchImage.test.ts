/** Ảnh đại diện chi nhánh: real gọi đúng route (multipart/DELETE), ánh xạ URL, store lưu chi nhánh trước rồi mới tải ảnh. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockControl } from "../../mock/control";
import { setScenario } from "../../mock/scenario";
import { toUiBranch } from "../../../store/branchMapping";
import { useAppStore } from "../../../store";
import type { ApiBranch } from "../../../types";
import { branchApi } from "./index";
import { branchReal } from "./real";

mockControl.latency = [0, 0];
mockControl.failure = null;

const apiBranch = (over: Partial<ApiBranch> = {}): ApiBranch => ({
  id: "b1",
  chainId: "c1",
  code: "B1",
  name: "Chi nhánh Quận 10",
  phone: null,
  email: null,
  addressLine1: "1 Nguyễn Huệ",
  addressLine2: null,
  ward: null,
  district: null,
  city: "Thành phố Hồ Chí Minh",
  country: "Vietnam",
  timezone: "Asia/Ho_Chi_Minh",
  status: "ACTIVE",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  chain: { id: "c1", code: "C1", name: "Chuỗi", status: "ACTIVE" },
  ...over,
});

describe("real: ảnh chi nhánh", () => {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  const stub = (body: unknown) => {
    const fn = vi.fn().mockImplementation(async () => json(body));
    vi.stubGlobal("fetch", fn);
    return fn;
  };
  const calls = (fn: ReturnType<typeof vi.fn>) =>
    (fn.mock.calls as [string, RequestInit][]).map(([url, init]) => ({
      path: new URL(url).pathname.replace(/^\/api\/v1/, ""),
      method: init.method ?? "GET",
      body: init.body,
    }));

  afterEach(() => vi.unstubAllGlobals());

  it("tải ảnh: POST /branches/:id/image, multipart với trường `file`", async () => {
    const fn = stub(apiBranch({ imageUrl: "/uploads/branches/b1.jpg" }));
    const file = new File(["img"], "shop.jpg", { type: "image/jpeg" });
    const out = await branchReal.uploadBranchImage("b1", file);
    const sent = calls(fn)[0];
    expect(sent).toMatchObject({ path: "/branches/b1/image", method: "POST" });
    expect((sent.body as FormData).get("file")).toBe(file);
    expect(out.imageUrl).toBe("/uploads/branches/b1.jpg");
  });

  it("xoá ảnh: DELETE /branches/:id/image", async () => {
    const fn = stub(apiBranch({ imageUrl: null }));
    await branchReal.removeBranchImage("b1");
    expect(calls(fn)[0]).toMatchObject({ path: "/branches/b1/image", method: "DELETE" });
  });
});

describe("toUiBranch: URL ảnh", () => {
  it("đường dẫn tương đối ghép với gốc máy chủ; URL ngoài giữ nguyên; thiếu = null", () => {
    expect(toUiBranch(apiBranch({ imageUrl: "/uploads/branches/b1.jpg" })).imageUrl).toMatch(/^https?:\/\/.+\/uploads\/branches\/b1\.jpg$/);
    expect(toUiBranch(apiBranch({ imageUrl: "https://cdn.example.com/shop.jpg" })).imageUrl).toBe("https://cdn.example.com/shop.jpg");
    expect(toUiBranch(apiBranch({ imageUrl: null })).imageUrl).toBeNull();
    expect(toUiBranch(apiBranch()).imageUrl).toBeNull();
  });
});

describe("mock: ảnh chi nhánh", () => {
  beforeEach(() => setScenario({ profile: "A", tier: null, expired: false }));

  it("tải rồi xoá ảnh, chi nhánh trả về đúng trạng thái", async () => {
    const [first] = await branchApi.listBranches();
    const file = new File(["img"], "shop.png", { type: "image/png" });
    const uploaded = await branchApi.uploadBranchImage(first.id, file);
    expect(uploaded.imageUrl).toMatch(/^data:/);
    expect((await branchApi.listBranches()).find((b) => b.id === first.id)?.imageUrl).toMatch(/^data:/);
    const removed = await branchApi.removeBranchImage(first.id);
    expect(removed.imageUrl).toBeNull();
    expect((await branchApi.listBranches()).find((b) => b.id === first.id)?.imageUrl).toBeNull();
  });
});

describe("store: lưu chi nhánh trước, ảnh sau", () => {
  const file = new File(["img"], "shop.jpg", { type: "image/jpeg" });

  beforeEach(() => {
    useAppStore.setState({ chainId: "c1", loadScope: vi.fn().mockResolvedValue(undefined) });
  });
  afterEach(() => vi.restoreAllMocks());

  it("tạo có ảnh: tạo chi nhánh rồi tải ảnh cho đúng id vừa tạo", async () => {
    vi.spyOn(branchApi, "createBranch").mockResolvedValue(apiBranch({ id: "new-1" }));
    const upload = vi.spyOn(branchApi, "uploadBranchImage").mockResolvedValue(apiBranch({ id: "new-1" }));
    const result = await useAppStore.getState().createBranch({ name: "Chi nhánh Mới", addressLine1: "1 A", ward: "", city: "Hà Nội", phone: "", imageFile: file });
    expect(upload).toHaveBeenCalledWith("new-1", file);
    expect(result.imageError).toBeUndefined();
  });

  it("tạo không ảnh: không gọi upload", async () => {
    vi.spyOn(branchApi, "createBranch").mockResolvedValue(apiBranch({ id: "new-2" }));
    const upload = vi.spyOn(branchApi, "uploadBranchImage");
    await useAppStore.getState().createBranch({ name: "Chi nhánh Mới", addressLine1: "1 A", ward: "", city: "Hà Nội", phone: "" });
    expect(upload).not.toHaveBeenCalled();
  });

  it("tải ảnh lỗi: chi nhánh vẫn được tạo, lỗi trả về ở imageError (không ném)", async () => {
    vi.spyOn(branchApi, "createBranch").mockResolvedValue(apiBranch({ id: "new-3" }));
    const boom = new Error("Không có mạng");
    vi.spyOn(branchApi, "uploadBranchImage").mockRejectedValue(boom);
    const result = await useAppStore.getState().createBranch({ name: "Chi nhánh Mới", addressLine1: "1 A", ward: "", city: "Hà Nội", phone: "", imageFile: file });
    expect(result.imageError).toBe(boom);
    expect(useAppStore.getState().loadScope).toHaveBeenCalled();
  });

  it("sửa: chọn ảnh mới thì tải lên, bấm xoá thì xoá, ảnh mới thắng nút xoá", async () => {
    vi.spyOn(branchApi, "updateBranch").mockResolvedValue(apiBranch());
    const upload = vi.spyOn(branchApi, "uploadBranchImage").mockResolvedValue(apiBranch());
    const remove = vi.spyOn(branchApi, "removeBranchImage").mockResolvedValue(apiBranch());
    const { updateBranch } = useAppStore.getState();

    await updateBranch("b1", { name: "Chi nhánh A", imageFile: file });
    expect(upload).toHaveBeenCalledWith("b1", file);
    expect(remove).not.toHaveBeenCalled();

    await updateBranch("b1", { name: "Chi nhánh A", removeImage: true });
    expect(remove).toHaveBeenCalledWith("b1");

    upload.mockClear();
    remove.mockClear();
    await updateBranch("b1", { name: "Chi nhánh A", imageFile: file, removeImage: true });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });
});
