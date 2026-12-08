export interface StudentDeletionCounts {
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
}

export interface StudentDeletionScope {
  studentId: number;
  studentCode: string;
  deletePaymentHistory: boolean;
  willDeleteStudentProfile: true;
  willDeleteUploadedPhoto: boolean;
  willDeleteAttendance: boolean;
  willDeleteFeeCyclesAndAdjustments: true;
  willDeletePayments: boolean;
  willAnonymizePayments: boolean;
  willDeleteNotifications: boolean;
  willPurgeLoginAccount: boolean;
  sharedMobileProtected: boolean;
  backupRetentionNotice: string;
}

export interface ConfirmationValidationInput {
  expectedStudentCode: string;
  typedConfirmation: string;
  acknowledgedIrreversible: boolean;
}

export interface ConfirmationValidationResult {
  valid: boolean;
  error?: string;
}

export const BACKUP_RETENTION_POLICY_NOTICE =
  'Active database records for this student are permanently removed immediately. Previously exported JSON backup files or automated Cloud SQL point-in-time recovery backups may retain historical snapshots until their scheduled backup retention window expires.';

/**
 * Normalizes a student ID confirmation string for safe case-insensitive comparison.
 */
export function normalizeStudentCodeInput(value: string): string {
  return String(value || '')
    .trim()
    .toUpperCase();
}

/**
 * Validates the second-step confirmation required before permanent student deletion.
 * Admin must both check the irreversible-action acknowledgement AND type the exact Student ID.
 */
export function validateStudentDeletionConfirmation(
  input: ConfirmationValidationInput
): ConfirmationValidationResult {
  const expected = normalizeStudentCodeInput(input.expectedStudentCode);
  const typed = normalizeStudentCodeInput(input.typedConfirmation);

  if (!expected) {
    return { valid: false, error: 'Missing target Student ID.' };
  }

  if (!input.acknowledgedIrreversible) {
    return {
      valid: false,
      error: 'Please confirm that you understand this deletion is permanent and cannot be undone.',
    };
  }

  if (!typed) {
    return {
      valid: false,
      error: `Please type the exact Student ID (${expected}) to confirm permanent deletion.`,
    };
  }

  if (typed !== expected) {
    return {
      valid: false,
      error: `Confirmation mismatch: typed "${typed}" does not match Student ID "${expected}".`,
    };
  }

  return { valid: true };
}

/**
 * Computes the exact transactional deletion scope for a student while safeguarding
 * sibling students who may share the same parent mobile number.
 */
export function planStudentDeletionScope(params: {
  studentId: number;
  studentCode: string;
  deletePaymentHistory: boolean;
  counts: StudentDeletionCounts;
}): StudentDeletionScope {
  const sharedMobileProtected = params.counts.siblingStudentsSharingMobile > 0;
  const willPurgeLoginAccount = !sharedMobileProtected;

  return {
    studentId: params.studentId,
    studentCode: params.studentCode,
    deletePaymentHistory: params.deletePaymentHistory,
    willDeleteStudentProfile: true,
    willDeleteUploadedPhoto: params.counts.hasUploadedPhoto,
    willDeleteAttendance: params.counts.attendance > 0,
    willDeleteFeeCyclesAndAdjustments: true,
    willDeletePayments: params.deletePaymentHistory,
    willAnonymizePayments: !params.deletePaymentHistory && params.counts.payments > 0,
    willDeleteNotifications: params.counts.notifications > 0,
    willPurgeLoginAccount,
    sharedMobileProtected,
    backupRetentionNotice: BACKUP_RETENTION_POLICY_NOTICE,
  };
}
