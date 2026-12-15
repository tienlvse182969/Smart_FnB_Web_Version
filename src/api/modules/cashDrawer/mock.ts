/**
 * Mock của module cash_drawer: dữ liệu mẫu trong bộ nhớ, làm đúng các luật của BE (két theo quầy, sổ chỉ ghi thêm,
 * không rút quá số dự kiến, không tự duyệt lần chốt của chính mình). Mất khi tải lại trang.
 */
import { ApiError } from "../../http/errors";
import { mockDelay } from "../../mock/control";
import type {
  CashDrawerApi,
  CashDrawerOverview,
  ChainBranchDrawers,
  ChainDrawerCount,
  DrawerCount,
  DrawerMovement,
  DrawerPolicy,
  DrawerRequest,
  DrawerTotals,
} from "./index";

interface MockStation {
  id: string;
  name: string;
  initialized: boolean;
  periodStartedAt: string | null;
  openingAmount: number;
  defaultKeep: number;
}

type MockMovement = DrawerMovement & { stationId: string };
/** Phần chuỗi (Brand Manager): chi nhánh mẫu là chi nhánh của Store Manager ở trên + một chi nhánh khác cố định. */
type MockChain = { policyIsDefault: boolean; policyUpdatedAt: string | null; otherCounts: ChainDrawerCount[]; resolvedByBm: string[] };
type MockState = { policy: DrawerPolicy; stations: MockStation[]; movements: MockMovement[]; counts: DrawerCount[]; requests: DrawerRequest[]; chain: MockChain };

const DEFAULT_POLICY: DrawerPolicy = { blindCount: true, defaultKeep: 500_000, cashierSpendLimit: 100_000, autoAcceptVariance: 5_000, recountThreshold: 10_000, minChangeFloat: 200_000 };
const BRAND_MANAGER = "Nguyễn Hoàng Long";
const HOME_BRANCH = { id: "b-1", name: "Chi nhánh Quận 1" };
const OTHER_BRANCH = { id: "b-2", name: "Chi nhánh Thủ Đức" };

const SELF = "Trần Minh Quân";
const ago = (hours: number, minutes = 0) => new Date(Date.now() - (hours * 60 + minutes) * 60_000).toISOString();

const sale = (id: string, stationId: string, amount: number, at: string, actorName: string, callNumber: number): MockMovement => ({
  id,
  stationId,
  kind: "SALE",
  amount,
  at,
  actorName,
  orderCode: `CTR-${String(callNumber).padStart(4, "0")}`,
  callNumber,
  reason: null,
  note: null,
});

const count = (c: Partial<DrawerCount> & Pick<DrawerCount, "id" | "stationId" | "stationName" | "countedAt" | "countedBy" | "expected" | "counted" | "attempts">): DrawerCount => ({
  countedBySelf: false,
  variance: c.counted - c.expected,
  kept: 500_000,
  handover: c.counted - (c.kept ?? 500_000),
  closed: true,
  handoverReceived: null,
  handoverReceivedAt: null,
  handoverReceivedBy: null,
  varianceStatus: "OK",
  explanation: null,
  resolution: null,
  resolutionNote: null,
  resolvedBy: null,
  ...c,
});

function seed(): MockState {
  const q1 = "st-1";
  const q2 = "st-2";
  const q3 = "st-3";
  return {
    policy: { ...DEFAULT_POLICY },
    stations: [
      { id: q1, name: "Quầy 1", initialized: true, periodStartedAt: ago(14, 20), openingAmount: 500_000, defaultKeep: 500_000 },
      // quầy 2 quên chốt két từ hôm qua → kỳ kéo dài hơn một ngày
      { id: q2, name: "Quầy 2", initialized: true, periodStartedAt: ago(38, 0), openingAmount: 300_000, defaultKeep: 300_000 },
      { id: q3, name: "Quầy mang đi", initialized: false, periodStartedAt: null, openingAmount: 0, defaultKeep: 500_000 },
    ],
    movements: [
      sale("m-1", q1, 45_000, ago(4, 15), "Trần Minh Anh", 3),
      sale("m-2", q1, 230_000, ago(3, 40), "Trần Minh Anh", 11),
      { id: "m-3", stationId: q1, kind: "CASH_IN", amount: 200_000, at: ago(3, 5), actorName: SELF, orderCode: null, callNumber: null, reason: "CHANGE_FLOAT", note: "Đổi thêm tiền lẻ 10k, 20k" },
      sale("m-4", q1, 64_000, ago(2, 30), "Trần Minh Anh", 22),
      { id: "m-5", stationId: q1, kind: "CASH_OUT", amount: 50_000, at: ago(2, 0), actorName: "Lê Văn Bình", orderCode: null, callNumber: null, reason: "OPERATING", note: "Mua đá" },
      sale("m-6", q1, 125_000, ago(1, 10), "Lê Văn Bình", 35),
      { ...sale("m-7", q1, 40_000, ago(0, 50), "Lê Văn Bình", 31), kind: "REFUND" },
      sale("m-8", q1, 89_000, ago(0, 25), "Lê Văn Bình", 42),
      sale("m-9", q2, 310_000, ago(30, 0), "Phạm Thu Hà", 51),
      sale("m-10", q2, 98_000, ago(26, 10), "Phạm Thu Hà", 60),
      sale("m-11", q2, 155_000, ago(2, 45), "Phạm Thu Hà", 18),
      { id: "m-12", stationId: q2, kind: "CASH_OUT", amount: 300_000, at: ago(1, 30), actorName: SELF, orderCode: null, callNumber: null, reason: "SAFE_DROP", note: "Rút cất két sắt giữa ngày" },
    ],
    counts: [
      count({
        id: "c-4",
        stationId: q1,
        stationName: "Quầy 1",
        countedAt: ago(14, 20),
        countedBy: "Lê Văn Bình",
        expected: 1_200_000,
        counted: 1_180_000,
        attempts: [
          { attempt: 1, amount: 1_170_000 },
          { attempt: 2, amount: 1_180_000 },
        ],
        kept: 500_000,
        handover: 680_000,
        varianceStatus: "EXPLAINED",
        explanation: "Thối nhầm 20.000₫ cho khách đơn số 035 lúc đông khách.",
      }),
      count({
        id: "c-3",
        stationId: q2,
        stationName: "Quầy 2",
        countedAt: ago(38, 0),
        countedBy: SELF,
        countedBySelf: true,
        expected: 950_000,
        counted: 930_000,
        attempts: [
          { attempt: 1, amount: 920_000 },
          { attempt: 2, amount: 930_000 },
        ],
        kept: 300_000,
        handover: 630_000,
        handoverReceived: 630_000,
        handoverReceivedAt: ago(37, 40),
        handoverReceivedBy: SELF,
        varianceStatus: "NEEDS_EXPLANATION",
      }),
      count({
        id: "c-2",
        stationId: q1,
        stationName: "Quầy 1",
        countedAt: ago(38, 5),
        countedBy: "Trần Minh Anh",
        expected: 1_456_000,
        counted: 1_456_000,
        attempts: [{ attempt: 1, amount: 1_456_000 }],
        handover: 956_000,
        handoverReceived: 956_000,
        handoverReceivedAt: ago(37, 50),
        handoverReceivedBy: SELF,
      }),
    ],
    requests: [
      { id: "r-1", stationId: q1, stationName: "Quầy 1", kind: "CASH_OUT", reason: "OPERATING", requestedAt: ago(0, 12), requestedBy: "Lê Văn Bình", amount: 150_000, note: "Mua sữa tươi bổ sung" },
    ],
    chain: {
      policyIsDefault: true,
      policyUpdatedAt: null,
      resolvedByBm: [],
      otherCounts: [
        {
          ...count({
            id: "c-b2-2",
            stationId: "st-b2-1",
            stationName: "Quầy chính",
            countedAt: ago(9, 30),
            countedBy: "Đỗ Thanh Tâm",
            expected: 1_620_000,
            counted: 1_575_000,
            attempts: [
              { attempt: 1, amount: 1_560_000 },
              { attempt: 2, amount: 1_575_000 },
            ],
            kept: 500_000,
            handover: 1_075_000,
            varianceStatus: "NEEDS_EXPLANATION",
          }),
          branchId: OTHER_BRANCH.id,
          branchName: OTHER_BRANCH.name,
          escalated: true,
          resolvedByBrandManager: false,
        },
        {
          ...count({
            id: "c-b2-1",
            stationId: "st-b2-2",
            stationName: "Quầy mang đi",
            countedAt: ago(33, 0),
            countedBy: "Vũ Ngọc Mai",
            expected: 840_000,
            counted: 840_000,
            attempts: [{ attempt: 1, amount: 840_000 }],
            kept: 300_000,
            handover: 540_000,
            handoverReceived: 540_000,
            handoverReceivedAt: ago(32, 30),
            handoverReceivedBy: "Đỗ Thanh Tâm",
          }),
          branchId: OTHER_BRANCH.id,
          branchName: OTHER_BRANCH.name,
          escalated: false,
          resolvedByBrandManager: false,
        },
      ],
    },
  };
}

let state: MockState = seed();

/** Cho test: đưa dữ liệu mẫu về ban đầu. */
export function resetCashDrawerMock() {
  state = seed();
}

function periodOf(station: MockStation) {
  const movements = state.movements.filter((m) => m.stationId === station.id && station.periodStartedAt !== null && m.at >= station.periodStartedAt);
  const totals: DrawerTotals = { sales: 0, refunds: 0, cashIn: 0, cashOut: 0, expected: 0 };
  for (const m of movements) {
    if (m.kind === "SALE") totals.sales += m.amount;
    else if (m.kind === "REFUND") totals.refunds += m.amount;
    else if (m.kind === "CASH_IN") totals.cashIn += m.amount;
    else totals.cashOut += m.amount;
  }
  totals.expected = station.openingAmount + totals.sales - totals.refunds + totals.cashIn - totals.cashOut;
  return { totals, movements: [...movements].sort((a, b) => b.at.localeCompare(a.at)) };
}

const findStation = (id: string) => {
  const station = state.stations.find((s) => s.id === id);
  if (!station) throw new ApiError(404, "Không tìm thấy quầy trong chi nhánh");
  return station;
};
const findCount = (id: string) => {
  const found = state.counts.find((c) => c.id === id);
  if (!found) throw new ApiError(404, "Không tìm thấy lần chốt két");
  return found;
};
const updateCount = (id: string, patch: Partial<DrawerCount>) => {
  state = { ...state, counts: state.counts.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
};
const updateStation = (id: string, patch: Partial<MockStation>) => {
  state = { ...state, stations: state.stations.map((s) => (s.id === id ? { ...s, ...patch } : s)) };
};

export const cashDrawerMock: CashDrawerApi = {
  async getOverview(): Promise<CashDrawerOverview> {
    await mockDelay();
    return {
      policy: state.policy,
      stations: state.stations.map((s) => {
        const period = s.initialized ? periodOf(s) : null;
        return {
          ...s,
          totals: period?.totals ?? null,
          activityCount: period?.movements.length ?? 0,
          recountPending: false,
          lowFloat: period ? period.totals.expected < state.policy.minChangeFloat : false,
        };
      }),
      counts: [...state.counts].sort((a, b) => b.countedAt.localeCompare(a.countedAt)),
      requests: state.requests,
    };
  },
  async getActivities(stationId) {
    await mockDelay();
    const station = findStation(stationId);
    if (!station.initialized || !station.periodStartedAt) throw new ApiError(404, "Quầy này chưa có két");
    const { totals, movements } = periodOf(station);
    return { periodStartedAt: station.periodStartedAt, openingAmount: station.openingAmount, totals, movements };
  },
  async initDrawer(stationId, openingAmount, defaultKeep) {
    await mockDelay();
    const station = findStation(stationId);
    if (station.initialized) throw new ApiError(409, "Quầy này đã có két");
    updateStation(stationId, { initialized: true, openingAmount, periodStartedAt: new Date().toISOString(), defaultKeep: defaultKeep ?? station.defaultKeep });
  },
  async updateKeep(stationId, defaultKeep) {
    await mockDelay();
    findStation(stationId);
    updateStation(stationId, { defaultKeep });
  },
  async addMovement(stationId, input) {
    await mockDelay();
    const station = findStation(stationId);
    if (!station.initialized) throw new ApiError(409, "Quầy này chưa có két");
    if (input.kind === "CASH_OUT" && input.amount > periodOf(station).totals.expected) throw new ApiError(400, "Không rút nhiều hơn số tiền dự kiến trong két");
    const movement: MockMovement = { id: `m-${Date.now()}`, stationId, kind: input.kind, amount: input.amount, at: new Date().toISOString(), actorName: SELF, orderCode: null, callNumber: null, reason: input.reason, note: input.note };
    state = { ...state, movements: [...state.movements, movement] };
  },
  async reviewRequest(movementId, approve, note) {
    await mockDelay();
    const request = state.requests.find((r) => r.id === movementId);
    if (!request) throw new ApiError(409, "Yêu cầu đã được xử lý");
    if (!approve && !note?.trim()) throw new ApiError(400, "Từ chối phải có ghi chú");
    const approved: MockMovement[] = approve
      ? [{ id: `m-${Date.now()}`, stationId: request.stationId, kind: request.kind, amount: request.amount, at: new Date().toISOString(), actorName: request.requestedBy, orderCode: null, callNumber: null, reason: request.reason, note: request.note }]
      : [];
    state = { ...state, requests: state.requests.filter((r) => r.id !== movementId), movements: [...state.movements, ...approved] };
  },
  async receiveHandover(countId, receivedAmount) {
    await mockDelay();
    const found = findCount(countId);
    if (!found.closed || !found.handover) throw new ApiError(409, "Lần chốt này không có tiền nộp về");
    if (found.handoverReceivedAt) throw new ApiError(409, "Đã nhận tiền của lần chốt này");
    updateCount(countId, { handoverReceived: receivedAmount, handoverReceivedAt: new Date().toISOString(), handoverReceivedBy: SELF });
  },
  async resolveCount(countId, resolution, note) {
    await mockDelay();
    const found = findCount(countId);
    if (found.countedBySelf) throw new ApiError(403, "Bạn là người chốt lần này; quản lý toàn chuỗi sẽ xử lý");
    if (!isOpen(found)) throw new ApiError(409, "Lần chốt này không còn chênh lệch cần xử lý");
    updateCount(countId, { varianceStatus: "RESOLVED", resolution, resolutionNote: note, resolvedBy: SELF });
  },

  async getChainOverview(_chainId, query) {
    await mockDelay();
    const counts = chainCounts();
    const branches = [homeBranch(counts), otherBranch(counts)];
    if (query.branchId && !branches.some((b) => b.id === query.branchId)) throw new ApiError(404, "Không tìm thấy chi nhánh trong chuỗi");
    const shown = counts
      .filter((c) => !query.branchId || c.branchId === query.branchId)
      .filter((c) => (query.filter === "all" ? true : isOpen(c) && (query.filter === "open" || c.escalated)))
      .sort((a, b) => b.countedAt.localeCompare(a.countedAt));
    return {
      policy: state.policy,
      policyIsDefault: state.chain.policyIsDefault,
      defaultPolicy: DEFAULT_POLICY,
      policyUpdatedAt: state.chain.policyUpdatedAt,
      branches,
      counts: shown,
    };
  },
  async updateChainPolicy(_chainId, policy) {
    await mockDelay();
    if (policy.recountThreshold < policy.autoAcceptVariance) throw new ApiError(400, "Ngưỡng đếm lại không được nhỏ hơn mức tự chấp nhận");
    state = { ...state, policy: { ...policy }, chain: { ...state.chain, policyIsDefault: false, policyUpdatedAt: new Date().toISOString() } };
  },
  async resolveChainCount(_chainId, countId, resolution, note) {
    await mockDelay();
    const found = chainCounts().find((c) => c.id === countId);
    if (!found) throw new ApiError(404, "Không tìm thấy lần chốt két trong chuỗi");
    if (!isOpen(found)) throw new ApiError(409, "Lần chốt này không còn chênh lệch cần xử lý");
    const patch = { varianceStatus: "RESOLVED" as const, resolution, resolutionNote: note, resolvedBy: BRAND_MANAGER };
    if (found.branchId === HOME_BRANCH.id) updateCount(countId, patch);
    else state = { ...state, chain: { ...state.chain, otherCounts: state.chain.otherCounts.map((c) => (c.id === countId ? { ...c, ...patch } : c)) } };
    state = { ...state, chain: { ...state.chain, resolvedByBm: [...state.chain.resolvedByBm, countId] } };
  },
};

function isOpen(c: DrawerCount) {
  return c.varianceStatus === "NEEDS_EXPLANATION" || c.varianceStatus === "EXPLAINED";
}

/** Lần chốt của cả chuỗi: chi nhánh của Store Manager (lần SM tự chốt là chuyển lên) + chi nhánh còn lại. */
function chainCounts(): ChainDrawerCount[] {
  const home = state.counts.map((c) => ({
    ...c,
    countedBySelf: false,
    branchId: HOME_BRANCH.id,
    branchName: HOME_BRANCH.name,
    escalated: c.countedBySelf,
    resolvedByBrandManager: state.chain.resolvedByBm.includes(c.id),
  }));
  const other = state.chain.otherCounts.map((c) => ({ ...c, resolvedByBrandManager: state.chain.resolvedByBm.includes(c.id) }));
  return [...home, ...other];
}

function summarize(branch: { id: string; name: string }, counts: ChainDrawerCount[]) {
  const own = counts.filter((c) => c.branchId === branch.id);
  const open = own.filter(isOpen);
  const handovers = own.filter((c) => c.closed && (c.handover ?? 0) > 0 && c.handoverReceived === null);
  return {
    openVariances: open.length,
    escalated: open.filter((c) => c.escalated).length,
    handoverPendingCount: handovers.length,
    handoverPendingAmount: handovers.reduce((sum, c) => sum + (c.handover ?? 0), 0),
  };
}

function homeBranch(counts: ChainDrawerCount[]): ChainBranchDrawers {
  const drawers = state.stations.filter((s) => s.initialized);
  return {
    ...HOME_BRANCH,
    stationCount: state.stations.length,
    drawerCount: drawers.length,
    cashInDrawers: drawers.reduce((sum, s) => sum + periodOf(s).totals.expected, 0),
    overdueCount: drawers.filter((s) => s.periodStartedAt && Date.now() - new Date(s.periodStartedAt).getTime() > 24 * 60 * 60 * 1000).length,
    lowFloatCount: drawers.filter((s) => periodOf(s).totals.expected < state.policy.minChangeFloat).length,
    ...summarize(HOME_BRANCH, counts),
  };
}

function otherBranch(counts: ChainDrawerCount[]): ChainBranchDrawers {
  return { ...OTHER_BRANCH, stationCount: 2, drawerCount: 2, cashInDrawers: 1_340_000, overdueCount: 0, lowFloatCount: 1, ...summarize(OTHER_BRANCH, counts) };
}
