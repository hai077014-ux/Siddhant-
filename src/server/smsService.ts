import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { notifications, students } from '../db/schema.ts';
import { isValidIndianMobile, normalizeMobile } from '../utils/feeEngine.ts';
import {
  buildAdmissionSmsMessage,
  buildMonthlyFeeReminderSmsMessage,
  buildSmsDedupeKey,
  buildVerifiedPaymentConfirmationSmsMessage,
  computeMonthlyFeeBreakdown,
  isFirstDayOfMonthIst,
  validateSmsRecipient,
} from '../utils/smsNotificationEngine.ts';
import {
  getEnrichedStudents,
  getIstNow,
  getOrInitSettings,
  logAudit,
  syncAllActiveStudentsFeeCycles,
} from './services.ts';
import type { SmsGatewayStatus } from '../types.ts';

import {
  buildSmsProviderRequest,
  parseSmsProviderResponse,
  resolveSmsProviderConfig,
} from '../utils/smsProviderAdapter.ts';

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let lastMonthlyRunAt: string | null = null;
let lastMonthlyRunMonth: string | null = null;
let monthlyRunInProgress = false;

function getPublicWebsiteUrl(): string {
  const raw = (process.env.PUBLIC_WEBSITE_URL || process.env.APP_URL || '').trim();
  if (raw && !raw.includes('MY_APP_URL')) {
    return raw;
  }
  return 'https://yourname.getmaya.cloud';
}

export function getSmsGatewayStatus(env: Record<string, string | undefined> = process.env): SmsGatewayStatus {
  const resolved = resolveSmsProviderConfig(env);
  const { isoDate, monthKey } = getIstNow();

  return {
    configured: resolved.configured,
    providerLabel: resolved.providerLabel,
    providerHost: resolved.providerHost,
    senderId: resolved.senderId,
    dltConfigured: resolved.dltConfigured,
    configError: resolved.configError,
    monthlySchedulerActive: Boolean(schedulerTimer),
    cronEndpointProtected: Boolean((env.CRON_SECRET || '').trim()),
    currentIstDate: isoDate,
    currentIstMonth: monthKey,
    lastMonthlyRunAt,
    lastMonthlyRunMonth,
  };
}

export interface GatewaySmsAttemptResult {
  ok: boolean;
  status: 'sent' | 'failed';
  providerRef: string | null;
  errorMessage: string | null;
}

/**
 * Sends a real SMS through the configured SMS provider (Fast2SMS, MSG91, Twilio, or Custom REST API).
 * NEVER fakes delivery: if credentials are missing or the gateway returns an error (including HTTP 200
 * logical errors from Fast2SMS/MSG91), returns `status: 'failed'` with a clear, actionable `errorMessage`.
 */
export async function deliverSmsViaIndianGateway(params: {
  mobile: string;
  messageBody: string;
  dltTemplateId?: string | null;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<GatewaySmsAttemptResult> {
  const normalized = normalizeMobile(params.mobile || '');
  if (!isValidIndianMobile(normalized)) {
    return {
      ok: false,
      status: 'failed',
      providerRef: null,
      errorMessage: 'Invalid or unverified 10-digit Indian mobile number.',
    };
  }

  const resolved = resolveSmsProviderConfig(params.env ?? process.env);
  if (!resolved.configured || !resolved.providerKind) {
    return {
      ok: false,
      status: 'failed',
      providerRef: null,
      errorMessage:
        resolved.configError ||
        'SMS gateway credentials are not configured on the server. Add FAST2SMS_API_KEY, MSG91_AUTH_KEY, TWILIO_*, or SMS_PROVIDER_URL + SMS_PROVIDER_API_KEY in Settings -> Secrets.',
    };
  }

  let builtRequest;
  try {
    builtRequest = buildSmsProviderRequest({
      config: resolved,
      mobile: normalized,
      messageBody: params.messageBody,
      dltTemplateId: params.dltTemplateId,
    });
  } catch (err: any) {
    return {
      ok: false,
      status: 'failed',
      providerRef: null,
      errorMessage: err?.message || 'Failed to build SMS provider request.',
    };
  }

  try {
    const activeFetch = params.fetchImpl ?? fetch;
    const resp = await activeFetch(builtRequest.url, {
      method: builtRequest.method,
      headers: builtRequest.headers,
      body: builtRequest.body,
      signal: AbortSignal.timeout(10000),
    });

    const respText = await resp.text().catch(() => '');
    return parseSmsProviderResponse({
      providerKind: builtRequest.providerKind,
      httpStatus: resp.status,
      httpOk: resp.ok,
      responseText: respText,
    });
  } catch (err: any) {
    return {
      ok: false,
      status: 'failed',
      providerRef: null,
      errorMessage: `SMS gateway connection error: ${err?.message || 'Request timed out or failed.'}`,
    };
  }
}

/**
 * Deduplicated, consent-aware SMS dispatcher backed by PostgreSQL `notifications`.
 */
export async function sendDeduplicatedSms(params: {
  studentId?: number | null;
  recipientMobile: string;
  consent: boolean;
  requireConsent?: boolean;
  studentStatus?: 'active' | 'inactive';
  requireActive?: boolean;
  eventType: string;
  language: string;
  messageBody: string;
  dedupeKey?: string | null;
  dltTemplateId?: string | null;
  allowDuplicate?: boolean;
  maxAutoRetries?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}) {
  const cleanDedupeKey = params.dedupeKey?.trim() || null;
  let failedRowToUpdate: typeof notifications.$inferSelect | null = null;

  if (cleanDedupeKey && !params.allowDuplicate) {
    const existingRows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.dedupeKey, cleanDedupeKey))
      .limit(5);

    // Strictly block duplicates ONLY if an SMS with this dedupeKey was already accepted/delivered!
    const alreadyDelivered = existingRows.find(
      (r) => r.status === 'sent' || r.status === 'delivered'
    );
    if (alreadyDelivered) {
      return {
        skipped: true,
        reason: 'DUPLICATE_PREVENTED' as const,
        notification: alreadyDelivered,
      };
    }

    // If a prior attempt failed, update that row on retry instead of permanently blocking or creating duplicates.
    if (existingRows.length > 0) {
      failedRowToUpdate = existingRows[0];
      if (
        typeof params.maxAutoRetries === 'number' &&
        (failedRowToUpdate.retryCount || 0) >= params.maxAutoRetries
      ) {
        return {
          skipped: true,
          reason: 'RETRY_LIMIT_REACHED' as const,
          notification: failedRowToUpdate,
        };
      }
    }
  }

  const recipientCheck = validateSmsRecipient({
    mobile: params.recipientMobile,
    consent: params.consent,
    requireConsent: params.requireConsent,
    studentStatus: params.studentStatus,
    requireActive: params.requireActive,
  });

  if (!recipientCheck.ok && recipientCheck.code === 'NO_CONSENT') {
    return {
      skipped: true,
      reason: 'NO_CONSENT' as const,
      notification: null,
    };
  }

  if (!recipientCheck.ok && recipientCheck.code === 'INACTIVE_STUDENT') {
    return {
      skipped: true,
      reason: 'INACTIVE_STUDENT' as const,
      notification: null,
    };
  }

  const attempt = recipientCheck.ok
    ? await deliverSmsViaIndianGateway({
        mobile: recipientCheck.normalizedMobile,
        messageBody: params.messageBody,
        dltTemplateId: params.dltTemplateId,
        env: params.env,
        fetchImpl: params.fetchImpl,
      })
    : {
        ok: false,
        status: 'failed' as const,
        providerRef: null,
        errorMessage: recipientCheck.reason || 'Invalid parent mobile number.',
      };

  if (failedRowToUpdate) {
    const [updated] = await db
      .update(notifications)
      .set({
        recipientMobile: recipientCheck.normalizedMobile || params.recipientMobile,
        messageBody: params.messageBody,
        status: attempt.status,
        providerRef: attempt.providerRef,
        errorMessage: attempt.errorMessage,
        dltTemplateId: params.dltTemplateId?.trim() || null,
        retryCount: (failedRowToUpdate.retryCount || 0) + 1,
        lastAttemptAt: new Date(),
      })
      .where(eq(notifications.id, failedRowToUpdate.id))
      .returning();

    return {
      skipped: false,
      reason: attempt.ok ? ('SENT' as const) : ('FAILED' as const),
      notification: updated,
    };
  }

  const [saved] = await db
    .insert(notifications)
    .values({
      studentId: params.studentId ?? null,
      recipientMobile: recipientCheck.normalizedMobile || params.recipientMobile,
      channel: 'sms',
      eventType: params.eventType,
      language: params.language,
      messageBody: params.messageBody,
      status: attempt.status,
      providerRef: attempt.providerRef,
      dedupeKey: cleanDedupeKey,
      errorMessage: attempt.errorMessage,
      dltTemplateId: params.dltTemplateId?.trim() || null,
      retryCount: 0,
      lastAttemptAt: new Date(),
    })
    .returning();

  return {
    skipped: false,
    reason: attempt.ok ? ('SENT' as const) : ('FAILED' as const),
    notification: saved,
  };
}

/**
 * 1. Automatic New Admission SMS (Application Received or Admission Confirmed)
 */
export async function sendAutomaticAdmissionSms(params: {
  student: {
    id: number;
    studentCode: string;
    studentName: string;
    className: string;
    parentMobile: string;
    preferredLanguage: string;
    callConsent: boolean;
  };
  stage?: 'received' | 'confirmed';
  allowDuplicate?: boolean;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}) {
  const settings = await getOrInitSettings();
  const stage = params.stage || 'confirmed';
  const eventType = stage === 'received' ? 'admission_received' : 'admission_confirmed';
  const messageBody = buildAdmissionSmsMessage({
    studentName: params.student.studentName,
    applicationId: params.student.studentCode,
    className: params.student.className,
    coachingName: settings.instituteName,
    portalUrl: getPublicWebsiteUrl(),
    contactPhone: settings.contactPhone,
    stage,
  });

  const dedupeKey = buildSmsDedupeKey({
    kind: eventType,
    studentId: params.student.id,
    applicationId: params.student.studentCode,
  });

  return await sendDeduplicatedSms({
    studentId: params.student.id,
    recipientMobile: params.student.parentMobile,
    consent: params.student.callConsent,
    requireConsent: true,
    eventType,
    language: params.student.preferredLanguage || 'en',
    messageBody,
    dedupeKey,
    dltTemplateId: (params.env ?? process.env).SMS_DLT_TEMPLATE_ADMISSION || null,
    allowDuplicate: params.allowDuplicate,
    env: params.env,
    fetchImpl: params.fetchImpl,
  });
}

/**
 * 3. Automatic Verified Payment Confirmation SMS (strictly verified payments only!)
 */
export async function sendAutomaticPaymentConfirmationSms(params: {
  student: {
    id: number;
    studentName: string;
    parentMobile: string;
    preferredLanguage: string;
    callConsent: boolean;
  };
  payment: {
    id: number;
    receiptNo: string;
    amount: number;
    paymentDate: string;
    status: string;
  };
  remainingBalance: number;
  allowDuplicate?: boolean;
}) {
  if (params.payment.status !== 'verified') {
    return {
      skipped: true,
      reason: 'NOT_VERIFIED' as const,
      notification: null,
    };
  }

  const settings = await getOrInitSettings();
  const remaining = Math.max(0, Math.round(params.remainingBalance));
  const messageBody = buildVerifiedPaymentConfirmationSmsMessage({
    studentName: params.student.studentName,
    amountPaid: params.payment.amount,
    paymentDate: params.payment.paymentDate,
    paymentReference: params.payment.receiptNo,
    remainingBalance: remaining,
    paymentHistoryUrl: getPublicWebsiteUrl(),
    coachingName: settings.instituteName,
  });

  const dedupeKey = buildSmsDedupeKey({
    kind: 'payment_confirmed',
    studentId: params.student.id,
    paymentId: params.payment.id,
  });

  return await sendDeduplicatedSms({
    studentId: params.student.id,
    recipientMobile: params.student.parentMobile,
    consent: params.student.callConsent,
    requireConsent: true,
    eventType: remaining > 0 ? 'partial_payment_verified' : 'payment_verified',
    language: params.student.preferredLanguage || 'en',
    messageBody,
    dedupeKey,
    dltTemplateId: process.env.SMS_DLT_TEMPLATE_PAYMENT_CONFIRMED || null,
    allowDuplicate: params.allowDuplicate,
  });
}

/**
 * 2. Automatic Monthly Fee Reminder Runner (runs automatically on 1st of every month IST,
 *    or manually by Owner / external Cloud Scheduler cron webhook).
 *    Strictly skips students with ₹0 remaining balance, inactive status, or opted-out consent.
 */
export async function runAutomaticMonthlyFeeReminders(params: {
  triggeredBy: string;
  role: 'system' | 'owner';
  studentId?: number;
  forceResend?: boolean;
  maxAutoRetries?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}) {
  if (monthlyRunInProgress && !params.studentId) {
    return {
      monthKey: getIstNow().monthKey,
      eligibleCount: 0,
      sentCount: 0,
      failedCount: 0,
      skippedPaidCount: 0,
      skippedDuplicateCount: 0,
      skippedNoConsentCount: 0,
      results: [],
      alreadyRunning: true,
    };
  }

  if (!params.studentId) {
    monthlyRunInProgress = true;
  }

  try {
    await syncAllActiveStudentsFeeCycles();
    const { monthKey } = getIstNow();
    const settings = await getOrInitSettings();
    const enriched = await getEnrichedStudents({
      studentId: params.studentId,
      includeDetails: true,
    });

    let eligibleCount = 0;
    let sentCount = 0;
    let failedCount = 0;
    let skippedPaidCount = 0;
    let skippedDuplicateCount = 0;
    let skippedNoConsentCount = 0;

    const results: Array<{
      studentId: number;
      studentName: string;
      mobile: string;
      remainingFee: number;
      outcome: string;
      errorMessage?: string | null;
      notificationId?: number | null;
    }> = [];

    for (const student of enriched) {
      if (student.status !== 'active') continue;

      const currentCycle = (student.cycles || []).find((c) => c.cycleMonth === monthKey);
      const breakdown = computeMonthlyFeeBreakdown({
        monthlyFee: student.monthlyFee,
        totalFeeDue: student.feeSummary.totalFeeDue,
        totalFeePaid: student.feeSummary.totalFeePaid,
        remainingFee: student.feeSummary.remainingFee,
        currentMonthCycleFee: currentCycle?.feeAmount ?? student.monthlyFee,
        dueDate: currentCycle?.dueDate ?? student.feeSummary.nextDueDate,
      });

      if (!breakdown.shouldSendReminder) {
        skippedPaidCount += 1;
        continue;
      }

      eligibleCount += 1;

      const messageBody = buildMonthlyFeeReminderSmsMessage({
        studentName: student.studentName,
        className: student.className,
        currentMonthFee: breakdown.currentMonthFee,
        previousOutstandingFee: breakdown.previousOutstandingFee,
        verifiedPayments: breakdown.verifiedPayments,
        remainingFee: breakdown.remainingFee,
        dueDate: breakdown.dueDate,
        paymentUrl: getPublicWebsiteUrl(),
        coachingName: settings.instituteName,
      });

      const dedupeKey = buildSmsDedupeKey({
        kind: 'monthly_fee_reminder',
        studentId: student.id,
        cycleMonth: monthKey,
      });

      const dispatch = await sendDeduplicatedSms({
        studentId: student.id,
        recipientMobile: student.parentMobile,
        consent: student.callConsent,
        requireConsent: true,
        studentStatus: student.status,
        requireActive: true,
        eventType: 'monthly_fee_reminder',
        language: student.preferredLanguage || 'en',
        messageBody,
        dedupeKey,
        dltTemplateId: (params.env ?? process.env).SMS_DLT_TEMPLATE_FEE_REMINDER || null,
        allowDuplicate: Boolean(params.forceResend),
        maxAutoRetries: params.maxAutoRetries,
        env: params.env,
        fetchImpl: params.fetchImpl,
      });

      if (dispatch.skipped && (dispatch.reason === 'DUPLICATE_PREVENTED' || dispatch.reason === 'RETRY_LIMIT_REACHED')) {
        skippedDuplicateCount += 1;
        results.push({
          studentId: student.id,
          studentName: student.studentName,
          mobile: student.parentMobile,
          remainingFee: breakdown.remainingFee,
          outcome: dispatch.reason === 'RETRY_LIMIT_REACHED' ? 'skipped_retry_limit' : 'skipped_duplicate',
          notificationId: dispatch.notification?.id ?? null,
        });
      } else if (dispatch.skipped && dispatch.reason === 'NO_CONSENT') {
        skippedNoConsentCount += 1;
        results.push({
          studentId: student.id,
          studentName: student.studentName,
          mobile: student.parentMobile,
          remainingFee: breakdown.remainingFee,
          outcome: 'skipped_no_consent',
        });
      } else if (dispatch.notification?.status === 'sent') {
        sentCount += 1;
        results.push({
          studentId: student.id,
          studentName: student.studentName,
          mobile: student.parentMobile,
          remainingFee: breakdown.remainingFee,
          outcome: 'sent',
          notificationId: dispatch.notification.id,
        });
      } else {
        failedCount += 1;
        results.push({
          studentId: student.id,
          studentName: student.studentName,
          mobile: student.parentMobile,
          remainingFee: breakdown.remainingFee,
          outcome: 'failed',
          errorMessage: dispatch.notification?.errorMessage ?? 'Delivery failed.',
          notificationId: dispatch.notification?.id ?? null,
        });
      }
    }

    if (!params.studentId) {
      lastMonthlyRunAt = new Date().toISOString();
      if (failedCount === 0) {
        lastMonthlyRunMonth = monthKey;
      }
    }

    await logAudit({
      actor: params.triggeredBy,
      role: params.role,
      action: 'RUN_MONTHLY_FEE_SMS_REMINDERS',
      entityType: 'notifications',
      entityId: monthKey,
      details: `Monthly fee SMS run (${monthKey}): ${eligibleCount} due student(s), ${sentCount} sent, ${failedCount} failed, ${skippedPaidCount} paid-skipped, ${skippedDuplicateCount} duplicate-skipped, ${skippedNoConsentCount} no-consent-skipped`,
    });

    return {
      monthKey,
      eligibleCount,
      sentCount,
      failedCount,
      skippedPaidCount,
      skippedDuplicateCount,
      skippedNoConsentCount,
      results,
      alreadyRunning: false,
    };
  } finally {
    if (!params.studentId) {
      monthlyRunInProgress = false;
    }
  }
}

/**
 * 5 & 6. Resend a failed (or gateway-not-configured) SMS notification.
 * Automatically picks up any updated parent mobile number from the student's database record!
 */
export async function resendNotificationById(params: {
  notificationId: number;
  actor: string;
}) {
  const [existing] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, params.notificationId))
    .limit(1);

  if (!existing) {
    return { ok: false as const, statusCode: 404, error: 'Notification record not found.' };
  }

  let targetMobile = existing.recipientMobile;
  if (existing.studentId) {
    const [studentRow] = await db
      .select({ parentMobile: students.parentMobile, callConsent: students.callConsent })
      .from(students)
      .where(eq(students.id, existing.studentId))
      .limit(1);
    if (studentRow) {
      targetMobile = studentRow.parentMobile;
    }
  }

  const normalized = normalizeMobile(targetMobile || '');
  const attempt = await deliverSmsViaIndianGateway({
    mobile: normalized,
    messageBody: existing.messageBody,
    dltTemplateId: existing.dltTemplateId,
  });

  const nextRetry = (existing.retryCount || 0) + 1;

  const [updated] = await db
    .update(notifications)
    .set({
      recipientMobile: normalized || targetMobile,
      status: attempt.status,
      providerRef: attempt.providerRef,
      errorMessage: attempt.errorMessage,
      retryCount: nextRetry,
      lastAttemptAt: new Date(),
    })
    .where(eq(notifications.id, existing.id))
    .returning();

  await logAudit({
    actor: params.actor,
    role: 'owner',
    action: 'RESEND_NOTIFICATION_SMS',
    entityType: 'notification',
    entityId: existing.id,
    details: `Resend attempt #${nextRetry} for ${existing.eventType} to +91 ${updated.recipientMobile}: ${updated.status}${updated.errorMessage ? ` (${updated.errorMessage.slice(0, 120)})` : ''}`,
  });

  return {
    ok: true as const,
    notification: updated,
    delivered: attempt.ok,
  };
}

/**
 * Constant-time check for external cron webhook authentication (`CRON_SECRET`).
 */
export function verifyCronSecretHeader(authHeader?: string | null): boolean {
  const expected = (process.env.CRON_SECRET || '').trim();
  if (!expected || !authHeader) return false;
  const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim();
  if (!provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * 7. Background Scheduler: Automatically triggers 1st-of-month fee reminder SMS
 *    even when no browser tab is open. Runs safely on server startup + every 30 minutes.
 */
export function startMonthlyFeeReminderScheduler() {
  if (schedulerTimer) return;

  async function tick() {
    try {
      const { isoDate, monthKey, hour24 } = getIstNow();
      if (!isFirstDayOfMonthIst(isoDate)) return;
      if (hour24 < 8) return; // Respect morning hours (send at/after 8:00 AM IST on the 1st)
      if (lastMonthlyRunMonth === monthKey) return;

      console.log(`[SMS Scheduler] Running automatic 1st-of-month fee reminders for ${monthKey} (IST ${isoDate})`);
      await runAutomaticMonthlyFeeReminders({
        triggeredBy: 'monthly_scheduler',
        role: 'system',
        maxAutoRetries: 3,
      });
    } catch (err) {
      console.error('[SMS Scheduler] Monthly fee reminder tick failed:', err);
    }
  }

  // Initial delayed check after server boots + periodic 30-minute heartbeat
  setTimeout(() => void tick(), 5000);
  schedulerTimer = setInterval(() => void tick(), 30 * 60 * 1000);
}
