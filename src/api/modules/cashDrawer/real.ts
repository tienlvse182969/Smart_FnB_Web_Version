/**
 * Bản real của module cash_drawer: `/manager/cash-drawers/*` (Store Manager, chi nhánh lấy từ token) và
 * `/restaurant-chains/:chainId/cash-drawers/*` (Brand Manager).
 * BE trả tiền dạng chuỗi Decimal ("85000.00"); mapper đổi sang số.
 */
import { request } from "../../http/client";
import type {
  CashDrawerApi,
  CashDrawerOverview,
  ChainCashDrawerOverview,
  DrawerActivities,
  DrawerCount,
  DrawerMovement,
  DrawerPolicy,
  DrawerRequest,
  DrawerTotals,
} from "./index";

type Money = string | number | null | undefined;
type Raw = Record<string, unknown>;

const num = (value: Money) => (value === null || value === undefined ? 0 : Number(value));
const numOrNull = (value: Money) => (value === null || value === undefined ? null : Number(value));
const str = (value: unknown) => (typeof value === "string" ? value : null);

function mapTotals(raw: Raw | null | undefined): DrawerTotals | null {
  if (!raw) return null;
  return {
    sales: num(raw.cashSales as Money),
    refunds: num(raw.cashRefunds as Money),
    cashIn: num(raw.cashIn as Money),
    cashOut: num(raw.cashOut as Money),
    expected: num(raw.expected as Money),
  };
}

export function mapCount(raw: Raw): DrawerCount {
  const attempts = Array.isArray(raw.attempts) ? (raw.attempts as Raw[]) : [];
  return {
    id: String(raw.id),
    stationId: String(raw.stationId),
    stationName: str(raw.stationName) ?? "—",
    countedAt: String(raw.countedAt),
    countedBy: str(raw.countedByName),
    countedBySelf: raw.countedBySelf === true,
    expected: num(raw.expectedAmount as Money),
    counted: num(raw.countedAmount as Money),
    variance: num(raw.variance as Money),
    attempts: attempts.map((a) => ({ attempt: Number(a.attempt), amount: Number(a.amount) })),
    kept: numOrNull(raw.keptAmount as Money),
    handover: numOrNull(raw.handoverAmount as Money),
    closed: raw.closedAt !== null && raw.closedAt !== undefined,
    handoverReceived: numOrNull(raw.handoverReceivedAmount as Money),
    handoverReceivedAt: str(raw.handoverReceivedAt),
    handoverReceivedBy: str(raw.handoverReceivedByName),
    varianceStatus: raw.varianceStatus as DrawerCount["varianceStatus"],
    explanation: str(raw.explanation),
    resolution: (str(raw.resolution) as DrawerCount["resolution"]) ?? null,
    resolutionNote: str(raw.resolutionNote),
    resolvedBy: str(raw.resolvedByName),
  };
}

function mapMovement(raw: Raw): DrawerMovement {
  return {
    id: String(raw.id),
    kind: raw.kind as DrawerMovement["kind"],
    amount: num(raw.amount as Money),
    at: String(raw.at),
    actorName: str(raw.actorName),
    orderCode: str(raw.orderCode),
    callNumber: typeof raw.callNumber === "number" ? raw.callNumber : null,
    reason: (str(raw.reason) as DrawerMovement["reason"]) ?? null,
    note: str(raw.note),
  };
}

function mapRequest(raw: Raw): DrawerRequest {
  return {
    id: String(raw.id),
    stationId: String(raw.stationId),
    stationName: str(raw.stationName) ?? "—",
    kind: raw.kind as DrawerRequest["kind"],
    reason: raw.reason as DrawerRequest["reason"],
    requestedAt: String(raw.at),
    requestedBy: str(raw.actorName),
    amount: num(raw.amount as Money),
    note: str(raw.note) ?? "",
  };
}

function mapPolicy(raw: Raw | null | undefined): DrawerPolicy {
  const policy = raw ?? {};
  return {
    blindCount: policy.blindCount === true,
    defaultKeep: num(policy.defaultKeep as Money),
    cashierSpendLimit: num(policy.cashierSpendLimit as Money),
    autoAcceptVariance: num(policy.autoAcceptVariance as Money),
    recountThreshold: num(policy.recountThreshold as Money),
    minChangeFloat: num(policy.minChangeFloat as Money),
  };
}

export function mapChainOverview(raw: Raw): ChainCashDrawerOverview {
  return {
    policy: mapPolicy(raw.policy as Raw),
    policyIsDefault: raw.policyIsDefault === true,
    defaultPolicy: mapPolicy(raw.defaultPolicy as Raw),
    policyUpdatedAt: str(raw.policyUpdatedAt),
    branches: ((raw.branches as Raw[]) ?? []).map((b) => {
      const branch = (b.branch ?? {}) as Raw;
      const int = (value: unknown) => (typeof value === "number" ? value : 0);
      return {
        id: String(branch.id),
        name: str(branch.name) ?? "—",
        stationCount: int(b.stationCount),
        drawerCount: int(b.drawerCount),
        cashInDrawers: num(b.cashInDrawers as Money),
        overdueCount: int(b.overdueCount),
        lowFloatCount: int(b.lowFloatCount),
        openVariances: int(b.openVariances),
        escalated: int(b.escalated),
        handoverPendingCount: int(b.handoverPendingCount),
        handoverPendingAmount: num(b.handoverPendingAmount as Money),
      };
    }),
    counts: ((raw.counts as Raw[]) ?? []).map((c) => ({
      ...mapCount(c),
      branchId: String(c.branchId),
      branchName: str(c.branchName) ?? "—",
      escalated: c.escalated === true,
      resolvedByBrandManager: c.resolvedByBrandManager === true,
    })),
  };
}

export function mapOverview(raw: Raw): CashDrawerOverview {
  const policy = (raw.policy ?? {}) as Raw;
  return {
    policy: mapPolicy(policy),
    stations: ((raw.drawers as Raw[]) ?? []).map((d) => {
      const station = d.station as Raw;
      return {
        id: String(station.id),
        name: String(station.name),
        initialized: d.initialized === true,
        periodStartedAt: str(d.periodStartedAt),
        openingAmount: num(d.openingAmount as Money),
        defaultKeep: d.defaultKeep === undefined ? num(policy.defaultKeep as Money) : num(d.defaultKeep as Money),
        totals: mapTotals(d.totals as Raw | null),
        activityCount: typeof d.activityCount === "number" ? d.activityCount : 0,
        recountPending: d.recountPending === true,
        lowFloat: d.lowFloat === true,
      };
    }),
    counts: ((raw.counts as Raw[]) ?? []).map(mapCount),
    requests: ((raw.requests as Raw[]) ?? []).map(mapRequest),
  };
}

const base = "/manager/cash-drawers";
const chainBase = (chainId: string) => `/restaurant-chains/${encodeURIComponent(chainId)}/cash-drawers`;
const station = (id: string) => `${base}/stations/${encodeURIComponent(id)}`;

export const cashDrawerReal: CashDrawerApi = {
  async getOverview() {
    return mapOverview(await request<Raw>(base));
  },
  async getActivities(stationId) {
    const raw = await request<Raw>(`${station(stationId)}/activities`);
    return {
      periodStartedAt: String(raw.periodStartedAt),
      openingAmount: num(raw.openingAmount as Money),
      totals: mapTotals(raw.totals as Raw) ?? { sales: 0, refunds: 0, cashIn: 0, cashOut: 0, expected: 0 },
      movements: ((raw.activities as Raw[]) ?? []).map(mapMovement),
    } satisfies DrawerActivities;
  },
  async initDrawer(stationId, openingAmount, defaultKeep) {
    await request(station(stationId), { method: "POST", body: { openingAmount, ...(defaultKeep === undefined ? {} : { defaultKeep }) } });
  },
  async updateKeep(stationId, defaultKeep) {
    await request(station(stationId), { method: "PATCH", body: { defaultKeep } });
  },
  async addMovement(stationId, input) {
    await request(`${station(stationId)}/movements`, { method: "POST", body: { type: input.kind, reason: input.reason, amount: input.amount, note: input.note } });
  },
  async reviewRequest(movementId, approve, note) {
    await request(`${base}/movements/${encodeURIComponent(movementId)}/review`, { method: "POST", body: { approve, ...(note?.trim() ? { note: note.trim() } : {}) } });
  },
  async receiveHandover(countId, receivedAmount) {
    await request(`${base}/counts/${encodeURIComponent(countId)}/handover`, { method: "POST", body: { receivedAmount } });
  },
  async resolveCount(countId, resolution, note) {
    await request(`${base}/counts/${encodeURIComponent(countId)}/resolve`, { method: "POST", body: { resolution, note } });
  },
  async getChainOverview(chainId, query) {
    return mapChainOverview(await request<Raw>(`${chainBase(chainId)}?${new URLSearchParams({ filter: query.filter, ...(query.branchId ? { branchId: query.branchId } : {}) })}`));
  },
  async updateChainPolicy(chainId, policy) {
    await request(`${chainBase(chainId)}/policy`, { method: "PUT", body: policy });
  },
  async resolveChainCount(chainId, countId, resolution, note) {
    await request(`${chainBase(chainId)}/counts/${encodeURIComponent(countId)}/resolve`, { method: "POST", body: { resolution, note } });
  },
};
