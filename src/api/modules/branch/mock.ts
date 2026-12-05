import type {
  ApiBranch,
  ApiBranchDetail,
  ApiBranchArea,
  ApiOperatingHour,
  ApiSpecialHour,
  ApiBranchStatus,
  ApiChain,
  ApiPlan,
  CreateBranchInput,
  UpdateBranchInput,
} from "../../../types";
import { ApiError } from "../../http/errors";
import { mockDelay } from "../../mock/control";
import { MOCK_PROFILES, profileOf, toApiBranch } from "../../mock/data/profiles";
import { getScenario } from "../../mock/scenario";
import { genId, nowISO } from "../../mock/util";
import { MOCK_TIER_LIMITS, mockPlanBase } from "../plan/source";
import type { BranchApi } from "./index";

/** Chi nhánh mock theo (doanh nghiệp mock, chuỗi): chi nhánh gốc từ hồ sơ + chi nhánh tạo thêm. */
const created = new Map<string, ApiBranch[]>();
const statusOverride = new Map<string, ApiBranchStatus>();
const patched = new Map<string, Partial<ApiBranch>>();
const archived = new Set<string>();
const hoursByBranch = new Map<string, ApiOperatingHour[]>();
const specialByBranch = new Map<string, ApiSpecialHour[]>();
const areasByBranch = new Map<string, ApiBranchArea[]>();

function chainIdsForScenario(): string[] {
  return [profileOf(getScenario().profile).chainId];
}

function branchesOfChain(chainId: string): ApiBranch[] {
  const profile = profileOf(getScenario().profile);
  const base = chainId === profile.chainId ? profile.branches.map((s, i) => toApiBranch(profile, s, i)) : [];
  const extra = created.get(`${profile.id}:${chainId}`) ?? [];
  return [...base, ...extra].filter((b) => !archived.has(b.id)).map((b) => ({
    ...b,
    ...patched.get(b.id),
    status: statusOverride.get(b.id) ?? b.status,
  }));
}

function allBranches(): ApiBranch[] {
  return chainIdsForScenario().flatMap(branchesOfChain);
}

function findBranch(branchId: string): ApiBranch {
  const found = allBranches().find((b) => b.id === branchId);
  if (!found) throw new ApiError(404, "Chi nhánh không tồn tại");
  return found;
}

function planOf(): ApiPlan {
  const base = mockPlanBase();
  const caps = MOCK_TIER_LIMITS[base.tier];
  return {
    id: `mock-plan-${base.tier.toLowerCase()}`,
    code: base.tier,
    name: base.planName,
    description: null,
    monthlyPrice: "0.00",
    maxBranches: caps.branches,
    maxAccounts: caps.accounts,
  };
}

function toChain(chainId: string): ApiChain {
  const profile = Object.values(MOCK_PROFILES).find((p) => p.chainId === chainId) ?? profileOf(getScenario().profile);
  const branches = branchesOfChain(chainId);
  const plan = planOf();
  return {
    id: chainId,
    code: profile.code,
    name: profile.name,
    logoUrl: null,
    email: null,
    phone: null,
    website: null,
    taxCode: null,
    headquartersAddress: null,
    timezone: "Asia/Ho_Chi_Minh",
    currency: "VND",
    status: "ACTIVE",
    createdAt: nowISO(),
    updatedAt: nowISO(),
    _count: { branches: branches.length },
    subscription: {
      plan,
      quotas: [
        { resource: "branches", used: branches.length, limit: plan.maxBranches, remaining: Math.max(0, plan.maxBranches - branches.length) },
      ],
    },
  };
}

export const branchMock: BranchApi = {
  async listChains() {
    await mockDelay();
    return chainIdsForScenario().map(toChain);
  },

  async listBranches(chainId) {
    await mockDelay();
    return chainId ? branchesOfChain(chainId) : allBranches();
  },

  async getBranch(branchId): Promise<ApiBranchDetail> {
    await mockDelay();
    return {
      ...findBranch(branchId),
      operatingHours: await this.listOperatingHours(branchId),
      specialHours: await this.listSpecialHours(branchId),
      areas: await this.listAreas(branchId),
    };
  },

  async createBranch(chainId, input: CreateBranchInput) {
    await mockDelay();
    // BE mới là nơi chặn thật (BR-08); mock mô phỏng đúng mã lỗi để màn hình thử được đường báo lỗi.
    const base = mockPlanBase();
    if (base.status !== "active") {
      throw new ApiError(403, "Doanh nghiệp đang ở chế độ chỉ đọc.", [], "SUBSCRIPTION_READ_ONLY");
    }
    const plan = planOf();
    const count = branchesOfChain(chainId).length;
    if (count >= plan.maxBranches) {
      throw new ApiError(
        409,
        `Gói ${plan.name} chỉ cho phép ${plan.maxBranches} chi nhánh.`,
        [],
        "PLAN_LIMIT_REACHED",
        { quota: { resource: "branches", used: count, limit: plan.maxBranches, remaining: 0 }, currentPlan: plan },
      );
    }
    const profile = profileOf(getScenario().profile);
    const now = nowISO();
    const branch: ApiBranch = {
      id: genId("mock-branch"),
      chainId,
      // Như BE: không nhập mã thì hệ thống tự sinh.
      code: input.code ?? `CN-${Math.random().toString(16).slice(2, 8).toUpperCase().padEnd(6, "0")}`,
      name: input.name,
      phone: input.phone ?? null,
      email: input.email ?? null,
      addressLine1: input.addressLine1,
      addressLine2: input.addressLine2 ?? null,
      ward: input.ward ?? null,
      district: null,
      city: input.city,
      country: "VN",
      timezone: "Asia/Ho_Chi_Minh",
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
      chain: { id: chainId, code: profile.code, name: profile.name, status: "ACTIVE" },
    };
    const key = `${profile.id}:${chainId}`;
    created.set(key, [...(created.get(key) ?? []), branch]);
    if (input.assignWholeMenu) {
      // Import lúc gọi: menu/mock dùng branchApi, import tĩnh sẽ tạo vòng phụ thuộc lúc khởi tạo module.
      const { assignWholeMenuMock } = await import("../menu/mock");
      assignWholeMenuMock(chainId, branch.id);
    }
    return branch;
  },

  async updateBranch(branchId, input: UpdateBranchInput) {
    await mockDelay();
    const current = findBranch(branchId);
    patched.set(branchId, { ...patched.get(branchId), ...input, updatedAt: nowISO() });
    return { ...current, ...input } as ApiBranch;
  },

  async updateBranchStatus(branchId, status) {
    await mockDelay();
    const current = findBranch(branchId);
    statusOverride.set(branchId, status);
    return { ...current, status };
  },

  async uploadBranchImage(branchId, file) {
    await mockDelay();
    const current = findBranch(branchId);
    const imageUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Không đọc được ảnh"));
      reader.readAsDataURL(file);
    });
    patched.set(branchId, { ...patched.get(branchId), imageUrl, updatedAt: nowISO() });
    return { ...current, imageUrl };
  },

  async removeBranchImage(branchId) {
    await mockDelay();
    const current = findBranch(branchId);
    patched.set(branchId, { ...patched.get(branchId), imageUrl: null, updatedAt: nowISO() });
    return { ...current, imageUrl: null };
  },

  async archiveBranch(branchId) {
    await mockDelay();
    findBranch(branchId);
    archived.add(branchId);
  },

  async listOperatingHours(branchId) {
    await mockDelay();
    findBranch(branchId);
    return hoursByBranch.get(branchId) ?? [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openTime: "07:00", closeTime: "22:00", isClosed: false }));
  },

  async saveOperatingHour(branchId, dayOfWeek, input) {
    const current = await this.listOperatingHours(branchId);
    const next = { dayOfWeek, isClosed: input.isClosed, openTime: input.isClosed ? null : input.openTime ?? null, closeTime: input.isClosed ? null : input.closeTime ?? null };
    hoursByBranch.set(branchId, [...current.filter((h) => h.dayOfWeek !== dayOfWeek), next].sort((a, b) => a.dayOfWeek - b.dayOfWeek));
    return next;
  },

  async listSpecialHours(branchId) {
    await mockDelay();
    findBranch(branchId);
    return specialByBranch.get(branchId) ?? [];
  },

  async saveSpecialHour(branchId, date, input) {
    const current = await this.listSpecialHours(branchId);
    const next = { date, isClosed: input.isClosed, openTime: input.isClosed ? null : input.openTime ?? null, closeTime: input.isClosed ? null : input.closeTime ?? null, note: input.note ?? null };
    specialByBranch.set(branchId, [...current.filter((h) => h.date.slice(0, 10) !== date), next]);
    return next;
  },

  async deleteSpecialHour(branchId, date) {
    specialByBranch.set(branchId, (await this.listSpecialHours(branchId)).filter((h) => h.date.slice(0, 10) !== date));
  },

  async listAreas(branchId) {
    await mockDelay();
    findBranch(branchId);
    return areasByBranch.get(branchId) ?? [];
  },

  async createArea(branchId, input) {
    const current = await this.listAreas(branchId);
    const next: ApiBranchArea = { ...input, id: genId("mock-area"), branchId, status: "ACTIVE" };
    areasByBranch.set(branchId, [...current, next]);
    return next;
  },

  async updateArea(branchId, areaId, input) {
    const current = await this.listAreas(branchId);
    const found = current.find((area) => area.id === areaId);
    if (!found) throw new ApiError(404, "Khu vực không tồn tại");
    const next = { ...found, ...input };
    areasByBranch.set(branchId, current.map((area) => area.id === areaId ? next : area));
    return next;
  },

  async updateAreaStatus(branchId, areaId, status) {
    const current = await this.listAreas(branchId);
    const found = current.find((area) => area.id === areaId);
    if (!found) throw new ApiError(404, "Khu vực không tồn tại");
    const next = { ...found, status };
    areasByBranch.set(branchId, current.map((area) => area.id === areaId ? next : area));
    return next;
  },
};
