import { formatDateDDMMYYYY } from './i18n.ts';
import { isValidIndianMobile, normalizeMobile } from './feeEngine.ts';

export type SmsEventType =
  | 'admission_received'
  | 'admission_confirmed'
  | 'new_admission'
  | 'monthly_fee_reminder'
  | 'remaining_fee_reminder'
  | 'payment_verified'
  | 'partial_payment_verified'
  | 'consecutive_absence_alert';

export interface MonthlyFeeBreakdownInput {
  monthlyFee: number;
  totalFeeDue: number;
  totalFeePaid: number;
  remainingFee?: number;
  currentMonthCycleFee?: number | null;
  dueDate?: string | null;
}

export interface MonthlyFeeBreakdownResult {
  currentMonthFee: number;
  previousOutstandingFee: number;
  verifiedPayments: number;
  totalOutstandingBeforePayments: number;
  remainingFee: number;
  dueDate: string | null;
  shouldSendReminder: boolean;
}

/**
 * Authoritative fee breakdown for automated Monthly Fee Reminder SMS:
 *   Previous Outstanding Fee + Current Month Fee - Verified Payments = Remaining Fee Balance
 *
 * Example:
 *   Previous Outstanding Fee: ₹1,000
 *   Current Month Fee: ₹500
 *   Verified Payments: ₹500
 *   Remaining Fee Balance: ₹1,000
 *
 * Never deducts pending, failed, rejected, or cancelled payments (`totalFeePaid` is strictly verified).
 */
export function computeMonthlyFeeBreakdown(
  input: MonthlyFeeBreakdownInput
): MonthlyFeeBreakdownResult {
  const totalFeeDue = Math.max(0, Math.round(Number(input.totalFeeDue) || 0));
  const verifiedPayments = Math.max(0, Math.round(Number(input.totalFeePaid) || 0));
  const rawCurrentFee =
    input.currentMonthCycleFee != null && Number.isFinite(Number(input.currentMonthCycleFee))
      ? Math.max(0, Math.round(Number(input.currentMonthCycleFee)))
      : Math.max(0, Math.round(Number(input.monthlyFee) || 0));

  const currentMonthFee = Math.min(totalFeeDue, rawCurrentFee);
  const previousOutstandingFee = Math.max(0, totalFeeDue - currentMonthFee);
  const computedRemaining = Math.max(
    0,
    previousOutstandingFee + currentMonthFee - verifiedPayments
  );
  const remainingFee =
    input.remainingFee != null && Number.isFinite(Number(input.remainingFee))
      ? Math.max(0, Math.round(Number(input.remainingFee)))
      : computedRemaining;

  return {
    currentMonthFee,
    previousOutstandingFee,
    verifiedPayments,
    totalOutstandingBeforePayments: previousOutstandingFee + currentMonthFee,
    remainingFee,
    dueDate: input.dueDate || null,
    shouldSendReminder: remainingFee > 0,
  };
}

export function formatRupees(amount: number): string {
  const clean = Math.max(0, Math.round(Number(amount) || 0));
  return `₹${clean.toLocaleString('en-IN')}`;
}

export function buildCoachingPortalUrl(baseUrl?: string | null, query = ''): string {
  const fallback = 'https://yourname.getmaya.cloud';
  const candidate = (baseUrl || '').trim();
  let normalized = fallback;
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        normalized = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
      }
    } catch {
      normalized = fallback;
    }
  }
  return query ? `${normalized}${query}` : normalized;
}

/**
 * 1. Automatic New Admission SMS Builder
 * Supports both `received` (when application requires owner approval) and `confirmed` (active admission).
 */
export function buildAdmissionSmsMessage(params: {
  studentName: string;
  applicationId: string;
  className: string;
  coachingName?: string;
  portalUrl?: string | null;
  contactPhone?: string | null;
  stage?: 'received' | 'confirmed';
}): string {
  const coaching = (params.coachingName || 'Siddhant Mathematics Class').trim();
  const stage = params.stage || 'confirmed';
  const websiteLink = buildCoachingPortalUrl(params.portalUrl);
  const contact = (params.contactPhone || '').trim();

  const statusLine =
    stage === 'received'
      ? `We have successfully received the admission application for ${params.studentName}.`
      : `We are pleased to confirm that the admission for ${params.studentName} has been completed at ${coaching}.`;

  const lines = [
    'Dear Parent,',
    '',
    `Thank you for choosing ${coaching} for your child's education.`,
    '',
    statusLine,
    '',
    `Admission Application Number: ${params.applicationId}`,
    `Student Class: ${params.className}`,
    '',
    "You can view your child's admission details, fee information, and payment options using the link below:",
    websiteLink,
    '',
    `Thank you for trusting ${coaching}.`,
  ];

  if (contact) {
    lines.push(`For assistance, please contact: ${contact}`);
  }

  return lines.join('\n');
}

/**
 * 2. Automatic Monthly Fee Reminder SMS Builder (1st of every month)
 * Includes Student Name, Class, Current Month Fee, Previous Outstanding Fee,
 * Verified Payments, Total Remaining Fee, Payment Due Date, and Secure Payment Link.
 */
export function buildMonthlyFeeReminderSmsMessage(params: {
  studentName: string;
  className: string;
  currentMonthFee: number;
  previousOutstandingFee: number;
  verifiedPayments: number;
  remainingFee: number;
  dueDate?: string | null;
  paymentUrl?: string | null;
  coachingName?: string;
}): string {
  const coaching = (params.coachingName || 'Siddhant Mathematics Class').trim();
  const paymentLink = buildCoachingPortalUrl(params.paymentUrl);
  const formattedDueDate = params.dueDate ? formatDateDDMMYYYY(params.dueDate) : null;

  const lines = [
    'Dear Parent,',
    '',
    `The monthly fee for ${params.studentName} (${params.className}) is now due.`,
    '',
    `Current Month Fee: ${formatRupees(params.currentMonthFee)}`,
    `Previous Outstanding Fee: ${formatRupees(params.previousOutstandingFee)}`,
    `Verified Payments: ${formatRupees(params.verifiedPayments)}`,
    `Total Remaining Fee: ${formatRupees(params.remainingFee)}`,
  ];

  if (formattedDueDate) {
    lines.push(`Payment Due Date: ${formattedDueDate}`);
  }

  lines.push(
    '',
    'Please complete your payment using the secure link below:',
    paymentLink,
    '',
    "You can view your child's complete fee history and payment details on the website.",
    '',
    'Thank you,',
    coaching
  );

  return lines.join('\n');
}

/**
 * 3. Automatic Verified Payment Confirmation SMS Builder
 * Strictly called ONLY after payment is verified via Gateway or Owner verification.
 */
export function buildVerifiedPaymentConfirmationSmsMessage(params: {
  studentName: string;
  amountPaid: number;
  paymentDate: string;
  paymentReference: string;
  remainingBalance: number;
  paymentHistoryUrl?: string | null;
  coachingName?: string;
}): string {
  const coaching = (params.coachingName || 'Siddhant Mathematics Class').trim();
  const historyLink = buildCoachingPortalUrl(params.paymentHistoryUrl);
  const formattedDate = formatDateDDMMYYYY(params.paymentDate);
  const remaining = Math.max(0, Math.round(Number(params.remainingBalance) || 0));
  const partialLine =
    remaining > 0
      ? `Remaining Fee Balance (Partial Payment): ${formatRupees(remaining)}`
      : `Remaining Fee Balance: ₹0 (All Dues Cleared)`;

  return [
    'Dear Parent,',
    '',
    `Thank you! Your payment for ${params.studentName} has been successfully verified.`,
    '',
    `Amount Paid: ${formatRupees(params.amountPaid)}`,
    `Payment Date: ${formattedDate}`,
    `Payment Reference: ${params.paymentReference}`,
    partialLine,
    '',
    'You can view your complete payment history and receipt here:',
    historyLink,
    '',
    'Thank you for your payment.',
    coaching,
  ].join('\n');
}

/**
 * Deterministic deduplication key builder to prevent duplicate automated SMS messages.
 */
export function buildSmsDedupeKey(params: {
  kind: 'admission_received' | 'admission_confirmed' | 'monthly_fee_reminder' | 'payment_confirmed';
  studentId: number;
  applicationId?: string;
  cycleMonth?: string;
  paymentId?: number;
}): string {
  if (params.kind === 'admission_received' || params.kind === 'admission_confirmed') {
    const appKey = (params.applicationId || String(params.studentId)).trim().toUpperCase();
    return `sms:${params.kind}:${appKey}`;
  }
  if (params.kind === 'monthly_fee_reminder') {
    const month = (params.cycleMonth || '').trim();
    return `sms:monthly_fee:${params.studentId}:${month}`;
  }
  return `sms:payment_confirmed:${params.paymentId ?? 0}`;
}

export interface SmsRecipientValidation {
  ok: boolean;
  normalizedMobile: string;
  reason?: string;
  code?: 'INVALID_MOBILE' | 'NO_CONSENT' | 'INACTIVE_STUDENT';
}

/**
 * Validates parent mobile number, consent, and active status before any SMS dispatch.
 */
export function validateSmsRecipient(params: {
  mobile: string;
  consent: boolean;
  requireConsent?: boolean;
  studentStatus?: 'active' | 'inactive';
  requireActive?: boolean;
}): SmsRecipientValidation {
  const normalized = normalizeMobile(params.mobile || '');
  if (!isValidIndianMobile(normalized)) {
    return {
      ok: false,
      normalizedMobile: normalized,
      code: 'INVALID_MOBILE',
      reason: 'Parent mobile number is invalid or unverified (must be a valid 10-digit Indian mobile starting with 6–9).',
    };
  }
  if (params.requireActive && params.studentStatus === 'inactive') {
    return {
      ok: false,
      normalizedMobile: normalized,
      code: 'INACTIVE_STUDENT',
      reason: 'Student status is inactive; automated SMS skipped.',
    };
  }
  if (params.requireConsent !== false && !params.consent) {
    return {
      ok: false,
      normalizedMobile: normalized,
      code: 'NO_CONSENT',
      reason: 'Parent has not opted in for SMS notifications (consent disabled).',
    };
  }
  return { ok: true, normalizedMobile: normalized };
}

/**
 * Returns true strictly on the 1st day of the month (YYYY-MM-01 in IST).
 */
export function isFirstDayOfMonthIst(isoDate: string): boolean {
  return /^\d{4}-\d{2}-01$/.test(isoDate.trim());
}

/**
 * Computes dashboard summary counters from notification rows.
 */
export function summarizeNotificationStats(
  items: Array<{ channel: string; eventType: string; status: string }>
): {
  totalSms: number;
  deliveredSms: number;
  failedSms: number;
  admissionSms: number;
  monthlyFeeSms: number;
  paymentConfirmationSms: number;
} {
  const smsOnly = items.filter((item) => item.channel === 'sms');
  let deliveredSms = 0;
  let failedSms = 0;
  let admissionSms = 0;
  let monthlyFeeSms = 0;
  let paymentConfirmationSms = 0;

  for (const row of smsOnly) {
    if (row.status === 'sent' || row.status === 'delivered') {
      deliveredSms += 1;
    } else if (row.status === 'failed' || row.status === 'provider_not_configured') {
      failedSms += 1;
    }

    if (
      row.eventType === 'new_admission' ||
      row.eventType === 'admission_received' ||
      row.eventType === 'admission_confirmed'
    ) {
      admissionSms += 1;
    } else if (
      row.eventType === 'monthly_fee_reminder' ||
      row.eventType === 'remaining_fee_reminder'
    ) {
      monthlyFeeSms += 1;
    } else if (
      row.eventType === 'payment_verified' ||
      row.eventType === 'partial_payment_verified'
    ) {
      paymentConfirmationSms += 1;
    }
  }

  return {
    totalSms: smsOnly.length,
    deliveredSms,
    failedSms,
    admissionSms,
    monthlyFeeSms,
    paymentConfirmationSms,
  };
}
