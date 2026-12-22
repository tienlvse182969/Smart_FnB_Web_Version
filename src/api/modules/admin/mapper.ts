/**
 * Ánh xạ response thật của BE `/admin/*` sang kiểu của web — theo WHITELIST: chỉ lấy từng trường cần dùng, KHÔNG
 * spread response. Nhờ vậy dữ liệu ví (`wallet`, `balance`, `heldBalance`) mà BE còn trả kèm không bao giờ vào
 * state hay giao diện (BR-07). Tiền đi qua `parseAmount` (BE trả chuỗi thập phân).
 */
import { parseAmount } from "../../../lib/reportFormat";
import type {
  Business,
  BusinessOwner,
  BusinessSubscription,
  Paginated,
  Pagination,
  RegistrationApplication,
  RegistrationBusinessType,
  RegistrationDetail,
  RegistrationDocument,
  RegistrationDocumentType,
  RegistrationExpiredReason,
  RegistrationStatus,
  ServicePlan,
  SubscriptionState,
} from "../../../types";

// ---- Hình dạng response thô của BE (chỉ để gõ kiểu cho mapper và fixture test; có cả trường ví) ----

export interface RawPlan {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  monthlyPrice: string | number;
  maxBranches: number;
  maxAccounts: number;
  extraBranchPrice?: number;
  extraBranchAccounts?: number;
  extraAccountPackPrice?: number;
  extraBranchEnabled?: boolean;
  maxExtraBranches?: number;
  extraAccountPackEnabled?: boolean;
  accountPackSize?: number;
  maxAccountPacks?: number;
  maxTables?: number;
  /** Có từ BE `dfe8100`; thiếu (BE cũ) thì coi như tắt. */
  brandingEnabled?: boolean;
  multiBranchComparisonEnabled?: boolean;
  trialEnabled?: boolean;
  isActive: boolean;
}

interface RawWallet {
  id?: string;
  currency?: string;
  balance?: string | number;
  heldBalance?: string | number;
  status?: string;
}

export interface RawSubscription {
  status: "ACTIVE" | "SUSPENDED" | "EXPIRED";
  monthlyPrice: string | number;
  startsAt: string;
  expiresAt: string;
  suspendedAt?: string | null;
  plan: RawPlan;
  nextPlan?: RawPlan | null;
  events?: unknown[];
}

export interface RawRegistration {
  activationCheckouts?: { id: string }[];
  id: string;
  applicationCode: string;
  businessName: string;
  taxCode?: string | null;
  representativeName: string;
  representativeEmail: string;
  representativePhone: string;
  headquartersAddress?: string | null;
  businessType?: RegistrationBusinessType | null;
  expectedBranchCount?: number | null;
  status: RegistrationStatus;
  expiredReason?: RegistrationExpiredReason | null;
  approvalExpiresAt?: string | null;
  needsInfoTypes?: RegistrationDocumentType[] | null;
  needsInfoNote?: string | null;
  needsInfoExpiresAt?: string | null;
  documents?: RegistrationDocument[];
  emailDeliveryStatus?: "PENDING" | "SENT" | "FAILED" | null;
  rejectionReason?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  requestedPlan?: RawPlan | null;
  approvedPlan?: RawPlan | null;
  activationExpiresAt?: string | null;
  supportActions?: { id: string; action: string; actorType?: "USER" | "APPLICANT" | "SYSTEM"; note: string; createdAt: string; actor: { email: string } | null }[];
  phoneInUse?: boolean;
  /** Hồ sơ/doanh nghiệp khác cùng mã số thuế (so theo chữ số), chỉ có ở API chi tiết hồ sơ. */
  taxCodeMatches?: {
    applications?: { id: string; applicationCode: string; businessName: string; status: string }[];
    businesses?: { id: string; code: string; name: string; status: string }[];
  };
  reviewedBy?: { id: string; email: string } | null;
  ownerUser?: { id?: string; email: string } | null;
  approvedChain?: {
    id: string;
    code: string;
    name: string;
    status?: string;
    subscription?: RawSubscription | null;
    wallet?: RawWallet | null;
    branding?: unknown;
  } | null;
}

export interface RawBusiness {
  id: string;
  code: string;
  name: string;
  taxCode?: string | null;
  status?: string;
  createdAt: string;
  registrationApplication?: {
    representativeName?: string;
    representativeEmail?: string;
    representativePhone?: string;
  } | null;
  subscription?: RawSubscription | null;
  wallet?: RawWallet | null;
  ownerAssignments?: {
    owner: {
      id: string;
      ownerCode: string;
      firstName: string;
      lastName: string;
      user: { id?: string; email: string; phone?: string | null; status?: string };
    };
  }[];
  usage?: { branchCount?: number; accountCount?: number; tableCount?: number; monthlyOrderCount?: number; branchLimit?: number | null; accountLimit?: number | null; activeExtraBranches?: number; activeAccountPacks?: number; pendingInvitationCount?: number };
}

export interface RawPage<T> {
  items: T[];
  pagination: Pagination;
}

// ---- Mapper ----

export function mapPlan(raw: RawPlan): ServicePlan {
  return {
    id: raw.id,
    code: raw.code,
    name: raw.name,
    description: raw.description ?? null,
    monthlyPrice: parseAmount(raw.monthlyPrice),
    maxBranches: raw.maxBranches,
    maxAccounts: raw.maxAccounts,
    extraBranchPrice: raw.extraBranchPrice ?? 0,
    extraBranchAccounts: raw.extraBranchAccounts ?? 8,
    extraAccountPackPrice: raw.extraAccountPackPrice ?? 50000,
    extraBranchEnabled: raw.extraBranchEnabled ?? false,
    // BE cũ chưa có các trường này: dùng đúng giá trị cố định trước đây.
    maxExtraBranches: raw.maxExtraBranches ?? Math.max(0, 10 - raw.maxBranches),
    extraAccountPackEnabled: raw.extraAccountPackEnabled ?? (raw.extraAccountPackPrice ?? 50000) > 0,
    accountPackSize: raw.accountPackSize ?? 5,
    maxAccountPacks: raw.maxAccountPacks ?? 4,
    brandingEnabled: raw.brandingEnabled ?? false,
    multiBranchComparisonEnabled: raw.multiBranchComparisonEnabled ?? false,
    trialEnabled: raw.trialEnabled ?? false,
    isActive: raw.isActive,
  };
}

/**
 * Trạng thái thuê bao hiển thị. TODO(BE): BE không bao giờ ghi `EXPIRED` (không có code nào ghi), nên `ACTIVE`
 * mà đã quá `expiresAt` thì web tự coi là "Hết hạn" (đặc tả 5.2: hết hạn là trạng thái tính từ ngày hết hạn).
 */
export function deriveSubscriptionState(
  status: RawSubscription["status"],
  expiresAt: string,
  now: Date = new Date(),
): SubscriptionState {
  if (status === "SUSPENDED") return "suspended";
  if (status === "EXPIRED") return "expired";
  return new Date(expiresAt).getTime() < now.getTime() ? "expired" : "active";
}

export function mapSubscription(raw: RawSubscription, now?: Date): BusinessSubscription {
  return {
    state: deriveSubscriptionState(raw.status, raw.expiresAt, now),
    startsAt: raw.startsAt,
    expiresAt: raw.expiresAt,
    suspendedAt: raw.suspendedAt ?? null,
    plan: mapPlan(raw.plan),
    nextPlan: raw.nextPlan ? mapPlan(raw.nextPlan) : null,
    monthlyPrice: parseAmount(raw.monthlyPrice),
  };
}

export function mapRegistration(raw: RawRegistration): RegistrationApplication {
  return {
    id: raw.id,
    applicationCode: raw.applicationCode,
    businessName: raw.businessName,
    taxCode: raw.taxCode ?? null,
    representativeName: raw.representativeName,
    representativeEmail: raw.representativeEmail,
    representativePhone: raw.representativePhone,
    headquartersAddress: raw.headquartersAddress ?? null,
    businessType: raw.businessType ?? null,
    expectedBranchCount: raw.expectedBranchCount ?? null,
    status: raw.status,
    expiredReason: raw.expiredReason ?? null,
    rejectionReason: raw.rejectionReason ?? null,
    createdAt: raw.createdAt,
    reviewedAt: raw.reviewedAt ?? null,
    reviewedByEmail: raw.reviewedBy?.email ?? null,
    requestedPlan: raw.requestedPlan ? mapPlan(raw.requestedPlan) : null,
    approvedPlan: raw.approvedPlan ? mapPlan(raw.approvedPlan) : null,
  };
}

export function mapRegistrationDetail(raw: RawRegistration): RegistrationDetail {
  const chain = raw.approvedChain;
  return {
    ...mapRegistration(raw),
    hasFirstPeriodInvoice: Boolean(raw.activationCheckouts?.length),
    activationExpiresAt: raw.activationExpiresAt ?? null,
    approvalExpiresAt: raw.approvalExpiresAt ?? null,
    supportActions: (raw.supportActions ?? []).map((entry) => ({ ...entry, actorType: entry.actorType ?? "USER", note: entry.note ?? "", actor: entry.actor ?? null })),
    documents: raw.documents ?? [],
    needsInfo: raw.status === "NEEDS_INFO" && raw.needsInfoTypes?.length ? { documentTypes: raw.needsInfoTypes, note: raw.needsInfoNote ?? "", expiresAt: raw.needsInfoExpiresAt ?? null } : null,
    emailDeliveryStatus: raw.emailDeliveryStatus ?? null,
    phoneInUse: raw.phoneInUse === true,
    taxCodeMatches: {
      applications: (raw.taxCodeMatches?.applications ?? []).map((a) => ({
        id: a.id,
        applicationCode: a.applicationCode,
        businessName: a.businessName,
        status: a.status,
      })),
      businesses: (raw.taxCodeMatches?.businesses ?? []).map((b) => ({ id: b.id, code: b.code, name: b.name, status: b.status })),
    },
    approved: chain
      ? {
          chainId: chain.id,
          chainCode: chain.code,
          chainName: chain.name,
          planName: chain.subscription?.plan.name ?? null,
          expiresAt: chain.subscription?.expiresAt ?? null,
          ownerEmail: raw.ownerUser?.email ?? null,
        }
      : null,
  };
}

function mapOwner(raw: NonNullable<RawBusiness["ownerAssignments"]>[number]): BusinessOwner {
  const { owner } = raw;
  return {
    id: owner.id,
    ownerCode: owner.ownerCode,
    name: `${owner.firstName} ${owner.lastName}`.trim(),
    email: owner.user.email,
  };
}

export function mapBusiness(raw: RawBusiness, now?: Date): Business {
  return {
    id: raw.id,
    code: raw.code,
    name: raw.name,
    taxCode: raw.taxCode ?? null,
    createdAt: raw.createdAt,
    representativeName: raw.registrationApplication?.representativeName ?? null,
    representativeEmail: raw.registrationApplication?.representativeEmail ?? null,
    representativePhone: raw.registrationApplication?.representativePhone ?? null,
    subscription: raw.subscription ? mapSubscription(raw.subscription, now) : null,
    owners: (raw.ownerAssignments ?? []).map(mapOwner),
    usage: {
      branchCount: raw.usage?.branchCount ?? 0,
      accountCount: raw.usage?.accountCount ?? 0,
      monthlyOrderCount: raw.usage?.monthlyOrderCount ?? 0,
      branchLimit: raw.usage?.branchLimit ?? null,
      accountLimit: raw.usage?.accountLimit ?? null,
      activeExtraBranches: raw.usage?.activeExtraBranches ?? 0,
      activeAccountPacks: raw.usage?.activeAccountPacks ?? 0,
      pendingInvitationCount: raw.usage?.pendingInvitationCount ?? 0,
    },
  };
}

export function mapPage<R, T>(raw: RawPage<R>, map: (item: R) => T): Paginated<T> {
  return {
    items: raw.items.map((item) => map(item)),
    pagination: {
      page: raw.pagination.page,
      limit: raw.pagination.limit,
      total: raw.pagination.total,
      totalPages: raw.pagination.totalPages,
    },
  };
}
