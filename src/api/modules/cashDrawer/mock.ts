/**
 * Mock của module cash_drawer: dữ liệu mẫu trong bộ nhớ, làm đúng các luật của BE (két theo quầy, sổ chỉ ghi thêm,
 * không rút quá số dự kiến, không tự duyệt lần chốt của chính mình). Mất khi tải lại trang.
 */
import { ApiError } from "../../http/errors";
import { mockDelay } from "../../mock/control";
import type { CashDrawerApi, CashDrawerOverview, DrawerCount, DrawerMovement, DrawerPolicy, DrawerRequest, DrawerTotals } from "./index";

interface MockStation {
  id: string;
  name: string;
  initialized: boolean;
  periodStartedAt: string | null;
  openingAmount: number;
  defaultKeep: number;
}

type MockMovement = DrawerMovement & { stationId: string };
type MockState = { policy: DrawerPolicy; stations: MockStation[]; movements: MockMovement[]; counts: DrawerCount[]; requests: DrawerRequest[] };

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
    policy: { blindCount: true, defaultKeep: 500_000, cashierSpendLimit: 100_000, autoAcceptVariance: 5_000, recountThreshold: 10_000 },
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
        return { ...s, totals: period?.totals ?? null, activityCount: period?.movements.length ?? 0, recountPending: false };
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
    if (found.countedBySelf) throw new ApiError(403, "Bạn là người chốt lần này; Brand Manager sẽ xử lý");
    if (found.varianceStatus !== "NEEDS_EXPLANATION" && found.varianceStatus !== "EXPLAINED") throw new ApiError(409, "Lần chốt này không còn chênh lệch cần xử lý");
    updateCount(countId, { varianceStatus: "RESOLVED", resolution, resolutionNote: note, resolvedBy: SELF });
  },
};
