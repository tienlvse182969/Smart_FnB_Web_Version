/**
 * Kiểu dữ liệu của Platform Admin (PA-01..05, GU-01), bám DTO thật của BE `/admin/*` và
 * `/registration-applications` (xem platform-admin.service.ts). Chỉ giữ trường web cần: KHÔNG có trường ví
 * (`wallet`, `balance`, `heldBalance`) — BR-07, và mapper (`api/modules/admin/mapper.ts`) không bao giờ chép chúng.
 * Tiền đã qua `parseAmount` nên là số.
 */

/** Danh sách phân trang của BE: `{ items, pagination }`. */

export type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type Paginated<T> = { items: T[]; pagination: Pagination };

export type PageQuery = { page?: number; limit?: number; search?: string };

/** Gói dịch vụ (`/admin/service-plans`). `maxTables` của BE là v7, web không dùng. */

export type ServicePlan = {
  id: string;

  code: string;

  name: string;

  description: string | null;

  /** VNĐ/tháng (BE trả chuỗi thập phân). */

  monthlyPrice: number;

  maxBranches: number;

  maxAccounts: number;

  extraBranchPrice: number;
  extraBranchAccounts: number;
  extraAccountPackPrice: number;
  extraBranchEnabled: boolean;
  /** Số chi nhánh mua thêm tối đa mỗi kỳ (Platform Admin đặt theo gói). */
  maxExtraBranches: number;
  /** Có bán gói tài khoản không. */
  extraAccountPackEnabled: boolean;
  /** Số tài khoản trong 1 gói. */
  accountPackSize: number;
  /** Số gói tài khoản mua tối đa mỗi kỳ. */
  maxAccountPacks: number;

  /** Cờ tính năng BE đã lưu trên gói (BE `dfe8100`). Cờ AI và cấp (`tier`) chưa có ở BE: vẫn suy từ mã gói (`plan/tiers.ts`). */

  brandingEnabled: boolean;

  multiBranchComparisonEnabled: boolean;

  /** Gói có kèm dùng thử 14 ngày: chọn ở trang kích hoạt, hạn mức và tính năng đúng bằng gói này. */
  trialEnabled: boolean;

  isActive: boolean;
};

export type ServicePlanInput = {
  code: string;

  name: string;

  description?: string;

  monthlyPrice: number;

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

  brandingEnabled: boolean;

  multiBranchComparisonEnabled: boolean;

  trialEnabled?: boolean;

  isActive?: boolean;
};

/** Hồ sơ đăng ký (GU-01 nộp, PA-01..03 xử lý). */

export type RegistrationStatus = "PENDING" | "NEEDS_INFO" | "APPROVED" | "ACTIVATED" | "REJECTED" | "CANCELLED" | "EXPIRED";

/** Vì sao hồ sơ `EXPIRED`: không bổ sung minh chứng trong 7 ngày, hoặc đã duyệt nhưng 30 ngày chưa kích hoạt. */
export type RegistrationExpiredReason = "NEEDS_INFO_TIMEOUT" | "APPROVAL_TIMEOUT";

export type RegistrationBusinessType = "ENTERPRISE" | "HOUSEHOLD";

/** Ba loại minh chứng nộp kèm hồ sơ (BR-97). */
export type RegistrationDocumentType = "BUSINESS_CERT" | "ID_FRONT" | "ID_BACK";

/** Metadata minh chứng; file chỉ xem qua link ký ngắn hạn. */
export type RegistrationDocument = { id: string; type: RegistrationDocumentType; version: number; mimeType: string; sizeBytes: number; uploadedAt: string; deletedAt: string | null };

export type RegistrationApplication = {
  id: string;

  applicationCode: string;

  businessName: string;

  taxCode: string | null;

  representativeName: string;

  representativeEmail: string;

  representativePhone: string;

  headquartersAddress: string | null;

  businessType: RegistrationBusinessType | null;

  expectedBranchCount: number | null;

  status: RegistrationStatus;

  /** Chỉ có khi `status = EXPIRED` (hồ sơ cũ trước khi có cột này được BE điền `NEEDS_INFO_TIMEOUT`). */
  expiredReason?: RegistrationExpiredReason | null;

  rejectionReason: string | null;

  createdAt: string;

  reviewedAt: string | null;

  /** Email Admin đã duyệt/từ chối. */

  reviewedByEmail: string | null;

  requestedPlan: ServicePlan | null;
  approvedPlan: ServicePlan | null;
};

/** Chi tiết hồ sơ; sau khi duyệt có thêm thông tin doanh nghiệp đã sinh. */

export type RegistrationDetail = RegistrationApplication & {
  hasFirstPeriodInvoice: boolean;
  activationExpiresAt: string | null;
  /** Hạn duyệt: sau mốc này không gửi lại link hay đổi gói được. Null với hồ sơ duyệt trước khi có quy tắc. */
  approvalExpiresAt?: string | null;
  /** actor = null khi hệ thống hoặc người nộp hồ sơ thực hiện (xem actorType). */
  supportActions: { id: string; action: string; actorType: "USER" | "APPLICANT" | "SYSTEM"; note: string; createdAt: string; actor: { email: string } | null }[];
  documents: RegistrationDocument[];
  /** Yêu cầu bổ sung đang mở (trạng thái NEEDS_INFO). */
  needsInfo: { documentTypes: RegistrationDocumentType[]; note: string; expiresAt: string | null } | null;
  /** Trạng thái gửi email kích hoạt; chỉ có ở hồ sơ đã duyệt. */
  emailDeliveryStatus: "PENDING" | "SENT" | "FAILED" | null;
  /** BR-139: số điện thoại người đại diện đã thuộc một tài khoản. BE chặn duyệt, nên cần từ chối kèm lý do. */
  phoneInUse: boolean;
  /** Cảnh báo trùng mã số thuế (không chặn duyệt). */
  taxCodeMatches: {
    applications: { id: string; applicationCode: string; businessName: string; status: string }[];
    businesses: { id: string; code: string; name: string; status: string }[];
  };
  approved: {
    chainId: string;

    chainCode: string;

    chainName: string;

    planName: string | null;

    expiresAt: string | null;

    ownerEmail: string | null;
  } | null;
};

/** BR-111: đủ 5 mục đều phải đúng mới duyệt được. */
export type ApprovalChecklist = {
  mstActive: boolean;
  businessNameMatches: boolean;
  representativeMatchesId: boolean;
  idCardValid: boolean;
  noDuplicateConcern: boolean;
};

export type ApproveRegistrationInput = {
  planId?: string;

  subscriptionMonths?: number;

  checklist: ApprovalChecklist;
};

/**
 * Trạng thái thuê bao hiển thị. BE có `ACTIVE | SUSPENDED | EXPIRED` nhưng KHÔNG ghi `EXPIRED`
 * (TODO BE), nên web tự tính: `ACTIVE` mà `expiresAt` đã qua → `expired`.
 */

export type SubscriptionState = "active" | "suspended" | "expired";

export type BusinessSubscription = {
  state: SubscriptionState;

  startsAt: string;

  expiresAt: string;

  suspendedAt: string | null;

  plan: ServicePlan;
  nextPlan?: ServicePlan | null;

  monthlyPrice: number;
};

export type BusinessOwner = {
  /** Owner id — dùng cho đặt lại mật khẩu. */

  id: string;

  ownerCode: string;

  name: string;

  email: string;
};

/** Số liệu tổng hợp phục vụ tính phí (BR-07). */

export type BusinessUsage = {
  branchCount: number;

  accountCount: number;

  monthlyOrderCount: number;

  /** Hạn mức đang có hiệu lực (gói + mua thêm của kỳ hiện tại) — cùng phép tính với màn Gói của tôi (BE v17.1). */
  branchLimit?: number | null;
  accountLimit?: number | null;
  activeExtraBranches?: number;
  activeAccountPacks?: number;
  pendingInvitationCount?: number;
};

export type Business = {
  id: string;

  code: string;

  name: string;

  taxCode: string | null;

  createdAt: string;

  representativeName: string | null;

  representativeEmail: string | null;

  representativePhone: string | null;

  subscription: BusinessSubscription | null;

  owners: BusinessOwner[];

  usage: BusinessUsage;
};

export type PlanChangeDirection = "UPGRADE" | "DOWNGRADE";

export type RenewInput = { months: number; note?: string };

export type ChangePlanInput = {
  planId: string;
  direction: PlanChangeDirection;
  note?: string;
};

export type OwnerPasswordResetResult = { ownerId: string; expiresAt: string; emailStatus?: "PENDING" | "FAILED" | "SENT" };

export type AdminOverviewMetrics = {
  registrations: Record<"PENDING" | "APPROVED" | "ACTIVATED" | "REJECTED", number>;
  businesses: { total: number; paid: number; trial: number; expired: number; suspended: number };
  activePlans: number;
  mrr: number;
  revenueThisMonth: number;
  invoicesNeedReview: number;
  /** Hoá đơn thuê bao chưa trả (kỳ đầu + gia hạn) và tổng tiền còn phải thu. BE cũ không trả. */
  unpaidInvoices?: number;
  outstandingAmount?: number;
  generatedAt: string;
};

export type PlatformRevenueGroupBy = "day" | "month" | "year";

export type PlatformRevenueReport = {
  range: { from: string; to: string; groupBy: PlatformRevenueGroupBy };
  summary: {
    revenue: number;
    invoiceCount: number;
    /** 30.4: MRR tại cuối kỳ xem (hoặc hiện tại nếu kỳ tới hôm nay), gồm giá gói và phần mua thêm. */
    mrr: number;
    /** Thời điểm đọc MRR (ISO). BE cũ không trả. */
    mrrAt?: string;
    paidBusinesses: number;
    trialBusinesses: number;
    expiredBusinesses: number;
    suspendedBusinesses: number;
    /** Đã trả kỳ đầu / số doanh nghiệp BẮT ĐẦU dùng thử trong kỳ (theo tháng bắt đầu dùng thử). */
    trialConversionRate: number;
    trialStarted?: number;
    trialConverted?: number;
    /** Còn trong 14 ngày dùng thử, chưa trả — nhóm chưa "chín", nên tỷ lệ còn thay đổi. */
    trialInProgress?: number;
    unpaidInvoices: number;
    reviewInvoices: number;
    outstandingAmount: number;
    manualRenewals: number;
  };
  series: { period: string; revenue: number; invoiceCount: number }[];
  plans: { planId: string; planName: string; revenue: number; invoiceCount: number }[];
  /** 30.4: chuyển đổi dùng thử theo tháng bắt đầu dùng thử. `settledConversionRate` bỏ các doanh nghiệp còn đang dùng thử. */
  trialCohorts?: { month: string; started: number; converted: number; inTrial: number; conversionRate: number; settledConversionRate: number | null }[];
};

export type PlatformInvoiceStatus = "PENDING" | "PAID" | "FAILED" | "NEEDS_REVIEW";
export type PlatformInvoiceSource = "REGISTRATION" | "SUBSCRIPTION";

export type PlatformInvoice = {
  source: PlatformInvoiceSource;
  id: string;
  referenceCode: string;
  businessId: string | null;
  businessCode: string;
  businessName: string;
  planId: string;
  planName: string;
  amount: number;
  status: PlatformInvoiceStatus;
  paidAt: string | null;
  reviewReason: string | null;
  createdAt: string;
};
