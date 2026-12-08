import type { Language } from './utils/i18n';

export interface InstituteSettings {
  id: number;
  instituteName: string;
  ownerName: string;
  contactPhone: string;
  contactWhatsapp: string;
  contactAddress: string;
  upiAccountName: string;
  aiCallingEnabled: boolean;
  reminderDaysBefore: number;
  callingStartHour: number;
  callingEndHour: number;
  username?: string | null;
  credentialsManagedByEnv?: boolean;
  hasRecoveryCode?: boolean;
}

export interface FeeCycleItem {
  id: number;
  studentId: number;
  cycleMonth: string;
  dueDate: string;
  feeAmount: number;
}

export interface FeeAdjustmentItem {
  id: number;
  studentId: number;
  type: 'discount' | 'extra_charge' | 'fee_change';
  amount: number;
  previousFee: number | null;
  newFee: number | null;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface PaymentItem {
  id: number;
  receiptNo: string;
  studentId: number | null;
  studentName?: string;
  studentCode?: string;
  fatherName?: string;
  parentMobile?: string;
  className?: string;
  village?: string;
  amount: number;
  paymentDate: string;
  paymentTime: string;
  paymentMethod: string;
  utrNumber: string | null;
  idempotencyKey?: string | null;
  status: 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled';
  submittedBy: 'parent' | 'owner';
  notes: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  totalPaidAfter?: number | null;
  balanceAfter: number | null;
  transactionIndex?: number | null;
  createdAt: string;
}

export interface AttendanceItem {
  id: number;
  studentId: number;
  date: string;
  status: 'present' | 'absent' | 'late';
  markedBy: string;
}

export interface AttendanceStreakSummary {
  streakDays: number;
  priorStreakDays: number;
  streakDates: string[];
  priorStreakDates: string[];
  triggersAlert: boolean;
  alertedOnDate: boolean;
}

export interface TriggeredAbsenceAlert {
  studentId: number;
  studentCode: string;
  studentName: string;
  className: string;
  parentMobile: string;
  streakDays: number;
  streakDates: string[];
  channel: 'sms';
  status: string;
  messageBody: string;
  notificationId: number | null;
}

export interface StudentWithSummary {
  id: number;
  studentCode: string;
  studentName: string;
  fatherName: string;
  parentMobile: string;
  altMobile: string | null;
  village: string;
  className: string;
  monthlyFee: number;
  admissionDate: string;
  photoUrl: string | null;
  status: 'active' | 'inactive';
  preferredLanguage: Language;
  callConsent: boolean;
  createdAt: string;
  feeSummary: {
    totalCycleFees: number;
    totalDiscounts: number;
    totalExtraCharges: number;
    totalFeeDue: number;
    totalFeePaid: number;
    pendingVerificationAmount: number;
    remainingFee: number;
    advanceCredit?: number;
    verifiedPaymentsCount: number;
    latestPayment: {
      id?: number;
      receiptNo?: string;
      amount: number;
      paymentDate: string;
      paymentTime?: string;
      paymentMethod?: string;
    } | null;
    dueCyclesCount: number;
    nextDueDate: string;
    isDueOrOverdue: boolean;
  };
  cycles?: FeeCycleItem[];
  adjustments?: FeeAdjustmentItem[];
  payments?: PaymentItem[];
  attendance?: AttendanceItem[];
}

export interface DashboardStats {
  totalStudents: number;
  activeStudents: number;
  totalFees: number;
  feesReceived: number;
  remainingFees: number;
  todaysPayments: number;
  pendingPaymentsCount: number;
  pendingPaymentsAmount: number;
  newAdmissionsThisMonth: number;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  message: string;
  category: 'holiday' | 'exam' | 'notice' | 'fee';
  eventDate: string | null;
  createdBy: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  studentId: number | null;
  studentName?: string | null;
  studentCode?: string | null;
  recipientMobile: string;
  channel: 'sms' | 'whatsapp' | 'voice_call';
  eventType: string;
  language: string;
  messageBody: string;
  status: string;
  providerRef: string | null;
  dedupeKey?: string | null;
  errorMessage?: string | null;
  dltTemplateId?: string | null;
  retryCount?: number;
  lastAttemptAt?: string | null;
  createdAt: string;
}

export interface NotificationDashboardStats {
  totalSms: number;
  deliveredSms: number;
  failedSms: number;
  admissionSms: number;
  monthlyFeeSms: number;
  paymentConfirmationSms: number;
}

export interface SmsGatewayStatus {
  configured: boolean;
  providerLabel?: string;
  providerHost: string | null;
  senderId: string;
  dltConfigured: boolean;
  configError?: string | null;
  monthlySchedulerActive: boolean;
  cronEndpointProtected: boolean;
  currentIstDate: string;
  currentIstMonth: string;
  lastMonthlyRunAt: string | null;
  lastMonthlyRunMonth: string | null;
}

export interface AuditLogItem {
  id: number;
  actor: string;
  role: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string;
  createdAt: string;
}

export interface MonthlyReportData {
  month: string;
  totalFeesGenerated: number;
  totalFeesCollected: number;
  totalRemainingFees: number;
  paidStudentsCount: number;
  pendingStudentsCount: number;
  students: Array<{
    studentCode: string;
    studentName: string;
    fatherName: string;
    className: string;
    village: string;
    parentMobile: string;
    monthlyFee: number;
    totalDue: number;
    totalPaid: number;
    remainingFee: number;
    monthCollected: number;
    status: string;
  }>;
}

export interface StudentDeletePreviewResponse {
  student: {
    id: number;
    studentCode: string;
    studentName: string;
    fatherName: string;
    parentMobile: string;
    className: string;
    village: string;
    admissionDate: string;
    hasUploadedPhoto: boolean;
  };
  counts: {
    feeCycles: number;
    feeAdjustments: number;
    payments: number;
    verifiedPaymentsTotal: number;
    attendance: number;
    notifications: number;
    otpRecords: number;
    licenseKeysLinked: number;
    siblingStudentsSharingMobile: number;
    hasUploadedPhoto: boolean;
  };
  backupRetentionNotice: string;
}

export interface StudentDeleteResultResponse {
  ok: true;
  deletedStudentId: number;
  deletedStudentCode: string;
  deletedStudentName: string;
  deletePaymentHistory: boolean;
  deletedCounts: {
    studentProfile: number;
    feeCycles: number;
    feeAdjustments: number;
    paymentsDeleted: number;
    paymentsAnonymized: number;
    attendance: number;
    notifications: number;
    otpRecords: number;
    licenseKeysCleared: number;
  };
  sharedMobileProtected: boolean;
  backupRetentionNotice: string;
  message: string;
}

export interface FacultyProfileItem {
  id: number;
  roleType: 'director' | 'teacher';
  fullName: string;
  designation: string;
  subject: string | null;
  mobileNumber: string;
  shortIntro: string | null;
  photoUrl: string | null;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface FacultyDirectoryResponse {
  director: FacultyProfileItem | null;
  teachers: FacultyProfileItem[];
}

export type UpiAppId = 'phonepe' | 'gpay' | 'paytm' | 'other_upi';

export interface UpiAppLinks {
  phonepe: string;
  gpay: string;
  paytm: string;
  other_upi: string;
  androidIntent: {
    phonepe: string;
    gpay: string;
    paytm: string;
    other_upi: string;
  };
}

export interface DynamicQrPaymentRequestResponse {
  requestRef: string;
  studentId: number;
  studentCode: string;
  studentName: string;
  coachingName?: string;
  requestedAmount: number;
  formattedAmount: string;
  recipientUpiId: string;
  recipientName: string;
  upiUri: string | null;
  appLinks?: UpiAppLinks | null;
  qrDataUrl: string | null;
  qrImageUrl: string | null;
  mode: 'gateway_locked' | 'dynamic_upi';
  amountLockedByGateway: boolean;
  gatewayProvider: string | null;
  gatewayQrId: string | null;
  gatewayConfigured?: boolean;
  razorpayKeyId?: string | null;
  remainingFeeBefore: number;
  projectedTotalPaid: number;
  projectedRemainingFee: number;
  limitationNotice: string;
  createdAt: string;
}

export interface CloudStorageFileItem {
  id: number;
  fileId: string;
  fileName: string;
  mimeType: string;
  category: 'image' | 'pdf' | 'document';
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string | null;
  storageProvider: string;
  status: 'reserved' | 'committed' | 'deleted' | 'aborted';
  uploadedByUid: string;
  uploadedByEmail: string;
  uploadedByName: string;
  uploadedByRole: string;
  visibility: 'private' | 'authorized';
  firestoreSynced: boolean;
  createdAt: string;
  committedAt: string | null;
}

export interface CloudStorageSummaryResponse {
  summary: {
    totalCapacityBytes: number;
    usedBytes: number;
    reservedBytes: number;
    effectiveUsedBytes: number;
    availableBytes: number;
    usagePercent: number;
    fileCount: number;
    isLimitReached: boolean;
  };
  files: CloudStorageFileItem[];
  firebase: {
    projectId: string;
    storageBucket: string;
    firestoreDatabaseId: string;
  };
}

export interface CloudStorageReserveResponse {
  fileId: string;
  storagePath: string;
  sanitizedFileName: string;
  normalizedMimeType: string;
  category: 'image' | 'pdf' | 'document';
  sizeBytes: number;
  summary: CloudStorageSummaryResponse['summary'];
}



