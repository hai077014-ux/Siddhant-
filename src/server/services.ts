import crypto from 'node:crypto';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendance,
  auditLogs,
  feeAdjustments,
  feeCycles,
  licenseKeys,
  notifications,
  otpCodes,
  ownerSettings,
  payments,
  students,
} from '../db/schema.ts';
import {
  calculateStudentFeeSummary,
  computeMissingFeeCycles,
} from '../utils/feeEngine.ts';
import {
  computeStudentPaymentLedger,
  validatePartialPaymentRequest,
} from '../utils/paymentLedger.ts';
import {
  BACKUP_RETENTION_POLICY_NOTICE,
  planStudentDeletionScope,
  validateStudentDeletionConfirmation,
} from '../utils/studentDeletion.ts';
import QRCode from 'qrcode';
import {
  buildAppSpecificUpiLinks,
  buildDynamicUpiPaymentUri,
  DEFAULT_OWNER_UPI_ID,
  DEFAULT_OWNER_UPI_NAME,
  getUpiPaymentMethodLabel,
  validateVerifiedAmountMatchesRequest,
} from '../utils/upiQr.ts';
import type { Language } from '../utils/i18n.ts';

const IST_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const IST_TIME_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const IST_HOUR_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  hour12: false,
});

/**
 * Returns today's date in Asia/Kolkata (IST) as YYYY-MM-DD and human-readable 12h time (e.g., 10:30 AM).
 */
export function getIstNow(): { isoDate: string; timeLabel: string; hour24: number; monthKey: string } {
  const now = new Date();
  const isoDate = IST_DATE_FMT.format(now);
  return {
    isoDate,
    timeLabel: IST_TIME_FMT.format(now),
    hour24: Number(IST_HOUR_FMT.format(now)),
    monthKey: isoDate.slice(0, 7),
  };
}

export async function getOrInitSettings() {
  try {
    const rows = await db.select().from(ownerSettings).limit(1);
    if (rows.length > 0) return rows[0];
    const inserted = await db
      .insert(ownerSettings)
      .values({
        instituteName: 'विद्यासेतु कोचिंग संस्थान',
        ownerName: 'GUDDU SIR',
        contactPhone: '+91 98765 43210',
        contactWhatsapp: '+91 98765 43210',
        contactAddress: 'Main Market Road, Near High School',
        upiAccountName: 'GUDDU SIR',
        aiCallingEnabled: false,
        reminderDaysBefore: 2,
        callingStartHour: 9,
        callingEndHour: 19,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to load owner settings:', error);
    throw new Error('Could not load coaching institute settings.', { cause: error });
  }
}

export async function logAudit(params: {
  actor: string;
  role: 'owner' | 'parent' | 'system';
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actor: params.actor,
      role: params.role,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      details: params.details,
    });
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}

/**
 * Generates any missing monthly billing cycles for one student up to today (IST),
 * anchored strictly to their admissionDate. Uses onConflictDoNothing to guarantee zero duplicates.
 */
export async function syncStudentFeeCycles(studentId: number) {
  try {
    const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
    if (!student) return;

    const existing = await db.select().from(feeCycles).where(eq(feeCycles.studentId, studentId));
    const { isoDate } = getIstNow();

    const missing = computeMissingFeeCycles({
      studentId: student.id,
      admissionDate: student.admissionDate,
      currentMonthlyFee: student.monthlyFee,
      status: student.status === 'inactive' ? 'inactive' : 'active',
      existingCycles: existing,
      asOfDate: isoDate,
    });

    if (missing.length > 0) {
      await db.insert(feeCycles).values(missing).onConflictDoNothing();
    }
  } catch (error) {
    console.error('Failed to sync student fee cycles:', error);
    throw new Error('Failed to synchronize monthly fee cycles.', { cause: error });
  }
}

let inFlightFeeSync: Promise<void> | null = null;
let lastFeeSyncAt = 0;
let lastFeeSyncIsoDate = '';
const FEE_SYNC_COOLDOWN_MS = 15_000;

export function invalidateFeeCycleSyncCache(): void {
  lastFeeSyncAt = 0;
  lastFeeSyncIsoDate = '';
}

/**
 * Syncs monthly fee cycles for all active students in batch.
 * Coalesces simultaneous calls (e.g. parallel dashboard + students requests) so Postgres is hit once.
 */
export async function syncAllActiveStudentsFeeCycles() {
  const now = Date.now();
  const { isoDate } = getIstNow();
  if (lastFeeSyncIsoDate === isoDate && now - lastFeeSyncAt < FEE_SYNC_COOLDOWN_MS) {
    return;
  }
  if (inFlightFeeSync) {
    return inFlightFeeSync;
  }

  inFlightFeeSync = (async () => {
    try {
      const allStudents = await db.select().from(students).where(eq(students.status, 'active'));
      if (allStudents.length === 0) {
        lastFeeSyncAt = Date.now();
        lastFeeSyncIsoDate = isoDate;
        return;
      }

      const ids = allStudents.map((s) => s.id);
      const existingCycles = await db.select().from(feeCycles).where(inArray(feeCycles.studentId, ids));
      const cyclesByStudent = new Map<number, typeof existingCycles>();
      for (const c of existingCycles) {
        let list = cyclesByStudent.get(c.studentId);
        if (!list) {
          list = [];
          cyclesByStudent.set(c.studentId, list);
        }
        list.push(c);
      }

      const toInsert: Array<{ studentId: number; cycleMonth: string; dueDate: string; feeAmount: number }> = [];

      for (const s of allStudents) {
        const missing = computeMissingFeeCycles({
          studentId: s.id,
          admissionDate: s.admissionDate,
          currentMonthlyFee: s.monthlyFee,
          status: 'active',
          existingCycles: cyclesByStudent.get(s.id) ?? [],
          asOfDate: isoDate,
        });
        toInsert.push(...missing);
      }

      if (toInsert.length > 0) {
        await db.insert(feeCycles).values(toInsert).onConflictDoNothing();
      }
      lastFeeSyncAt = Date.now();
      lastFeeSyncIsoDate = isoDate;
    } catch (error) {
      console.error('Failed to sync all student fee cycles:', error);
      throw new Error('Failed to synchronize fee cycles.', { cause: error });
    } finally {
      inFlightFeeSync = null;
    }
  })();

  return inFlightFeeSync;
}

export async function getEnrichedStudents(options?: {
  parentMobile?: string;
  studentId?: number;
  includeDetails?: boolean;
}) {
  try {
    let studentRows;
    if (options?.studentId) {
      studentRows = await db.select().from(students).where(eq(students.id, options.studentId));
    } else if (options?.parentMobile) {
      studentRows = await db
        .select()
        .from(students)
        .where(eq(students.parentMobile, options.parentMobile))
        .orderBy(desc(students.createdAt));
    } else {
      studentRows = await db.select().from(students).orderBy(desc(students.createdAt));
    }

    if (studentRows.length === 0) return [];

    const ids = studentRows.map((s) => s.id);
    const [allCycles, allAdjustments, allPayments, allAttendance] = await Promise.all([
      db.select().from(feeCycles).where(inArray(feeCycles.studentId, ids)),
      db
        .select()
        .from(feeAdjustments)
        .where(inArray(feeAdjustments.studentId, ids))
        .orderBy(desc(feeAdjustments.createdAt)),
      db
        .select()
        .from(payments)
        .where(inArray(payments.studentId, ids))
        .orderBy(desc(payments.createdAt)),
      options?.includeDetails
        ? db
            .select()
            .from(attendance)
            .where(inArray(attendance.studentId, ids))
            .orderBy(desc(attendance.date))
        : Promise.resolve([]),
    ]);

    const { isoDate } = getIstNow();

    // Index child collections into O(1) lookup Maps instead of O(N*M) nested .filter()
    const cyclesByStudent = new Map<number, typeof allCycles>();
    for (const c of allCycles) {
      let list = cyclesByStudent.get(c.studentId);
      if (!list) {
        list = [];
        cyclesByStudent.set(c.studentId, list);
      }
      list.push(c);
    }

    const adjByStudent = new Map<number, typeof allAdjustments>();
    for (const a of allAdjustments) {
      let list = adjByStudent.get(a.studentId);
      if (!list) {
        list = [];
        adjByStudent.set(a.studentId, list);
      }
      list.push(a);
    }

    const payByStudent = new Map<number, typeof allPayments>();
    for (const p of allPayments) {
      if (p.studentId == null) continue;
      let list = payByStudent.get(p.studentId);
      if (!list) {
        list = [];
        payByStudent.set(p.studentId, list);
      }
      list.push(p);
    }

    const attByStudent = new Map<number, Array<typeof attendance.$inferSelect>>();
    for (const a of allAttendance) {
      let list = attByStudent.get(a.studentId);
      if (!list) {
        list = [];
        attByStudent.set(a.studentId, list);
      }
      list.push(a);
    }

    return studentRows.map((s) => {
      const sCycles = cyclesByStudent.get(s.id) ?? [];
      const sAdj = adjByStudent.get(s.id) ?? [];
      const sPay = payByStudent.get(s.id) ?? [];
      const sAtt = attByStudent.get(s.id) ?? [];

      const feeSummary = calculateStudentFeeSummary({
        admissionDate: s.admissionDate,
        cycles: sCycles,
        adjustments: sAdj.map((a) => ({
          type: a.type as 'discount' | 'extra_charge' | 'fee_change',
          amount: a.amount,
        })),
        payments: sPay.map((p) => ({
          id: p.id,
          receiptNo: p.receiptNo,
          amount: p.amount,
          status: p.status as 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled',
          paymentDate: p.paymentDate,
          paymentTime: p.paymentTime,
          paymentMethod: p.paymentMethod,
          createdAt: p.createdAt,
        })),
        asOfDate: isoDate,
      });

      let enrichedPayments = sPay;
      if (options?.includeDetails) {
        const ledger = computeStudentPaymentLedger({
          totalCourseFee: feeSummary.totalFeeDue,
          payments: sPay,
        });
        enrichedPayments = ledger.entriesNewestFirst.map((entry) => ({
          ...entry.payment,
          transactionIndex: entry.transactionIndex,
          totalPaidAfter: entry.countsTowardBalance
            ? entry.totalPaidAfter
            : entry.payment.totalPaidAfter,
          balanceAfter: entry.countsTowardBalance
            ? entry.balanceAfter
            : entry.payment.balanceAfter,
        }));
      }

      return {
        ...s,
        preferredLanguage: (['hi', 'en', 'bho', 'mai'].includes(s.preferredLanguage)
          ? s.preferredLanguage
          : 'hi') as Language,
        feeSummary,
        ...(options?.includeDetails
          ? {
              cycles: sCycles.sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
              adjustments: sAdj,
              payments: enrichedPayments,
              attendance: sAtt,
            }
          : {}),
      };
    });
  } catch (error) {
    console.error('Failed to query enriched students:', error);
    throw new Error('Failed to load student records.', { cause: error });
  }
}

/**
 * Dispatches real SMS / WhatsApp / Voice Call when provider env vars are configured,
 * otherwise records an honest 'provider_not_configured' log entry in PostgreSQL.
 */
export async function dispatchNotification(params: {
  studentId?: number | null;
  recipientMobile: string;
  channel: 'sms' | 'whatsapp' | 'voice_call';
  eventType: string;
  language: string;
  messageBody: string;
  logMessageBody?: string;
}) {
  let status = 'provider_not_configured';
  let providerRef: string | null = null;
  let errorMessage: string | null = null;

  try {
    if (params.channel === 'sms') {
      const { resolveSmsProviderConfig, buildSmsProviderRequest, parseSmsProviderResponse } = await import(
        '../utils/smsProviderAdapter.ts'
      );
      const resolved = resolveSmsProviderConfig(process.env);
      if (resolved.configured && resolved.providerKind) {
        const reqSpec = buildSmsProviderRequest({
          config: resolved,
          mobile: params.recipientMobile,
          messageBody: params.messageBody,
        });
        const resp = await fetch(reqSpec.url, {
          method: reqSpec.method,
          headers: reqSpec.headers,
          body: reqSpec.body,
          signal: AbortSignal.timeout(10000),
        });
        const respText = await resp.text().catch(() => '');
        const parsed = parseSmsProviderResponse({
          providerKind: reqSpec.providerKind,
          httpStatus: resp.status,
          httpOk: resp.ok,
          responseText: respText,
        });
        status = parsed.status;
        providerRef = parsed.providerRef;
        errorMessage = parsed.errorMessage;
      } else {
        status = 'failed';
        errorMessage = resolved.configError || 'SMS gateway not configured on server.';
      }
    } else if (
      params.channel === 'whatsapp' &&
      process.env.WHATSAPP_API_TOKEN &&
      process.env.WHATSAPP_PHONE_NUMBER_ID
    ) {
      const url = `https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.WHATSAPP_API_TOKEN}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: `91${params.recipientMobile}`,
          type: 'text',
          text: { body: params.messageBody },
        }),
        signal: AbortSignal.timeout(8000),
      });
      status = resp.ok ? 'sent' : 'failed';
      providerRef = `wa_http_${resp.status}`;
    } else if (
      params.channel === 'voice_call' &&
      process.env.VOICE_CALL_PROVIDER_URL &&
      process.env.VOICE_CALL_API_KEY
    ) {
      const resp = await fetch(process.env.VOICE_CALL_PROVIDER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.VOICE_CALL_API_KEY}`,
        },
        body: JSON.stringify({
          from: process.env.VOICE_CALL_FROM_NUMBER || '',
          to: `+91${params.recipientMobile}`,
          language: params.language,
          script: params.messageBody,
        }),
        signal: AbortSignal.timeout(8000),
      });
      status = resp.ok ? 'sent' : 'failed';
      providerRef = `voice_http_${resp.status}`;
    }
  } catch (err: any) {
    console.error(`Notification dispatch (${params.channel}) failed:`, err);
    status = 'failed';
    errorMessage = err?.message || 'Notification delivery request failed.';
  }

  try {
    const [saved] = await db
      .insert(notifications)
      .values({
        studentId: params.studentId ?? null,
        recipientMobile: params.recipientMobile,
        channel: params.channel,
        eventType: params.eventType,
        language: params.language,
        messageBody: params.logMessageBody ?? params.messageBody,
        status,
        providerRef,
        errorMessage,
        lastAttemptAt: new Date(),
      })
      .returning();
    return saved;
  } catch (error) {
    console.error('Failed to persist notification log:', error);
    return null;
  }
}

export async function generateNextStudentCode(): Promise<string> {
  const { isoDate } = getIstNow();
  const year = isoDate.slice(0, 4);
  const existing = await db.select({ id: students.id }).from(students).orderBy(desc(students.id)).limit(1);
  const nextNum = (existing[0]?.id ?? 0) + 1;
  return `STU-${year}-${String(nextNum).padStart(4, '0')}`;
}

export function generateReceiptNumber(): string {
  const { isoDate } = getIstNow();
  const compact = isoDate.replace(/-/g, '');
  const hex = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `TXN-${compact}-${hex}`;
}

export class PaymentTxError extends Error {
  statusCode: number;
  code: string;
  constructor(message: string, statusCode = 400, code = 'PAYMENT_ERROR') {
    super(message);
    this.name = 'PaymentTxError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Atomically records a verified partial/full payment inside a PostgreSQL transaction
 * with a row-level lock (`FOR UPDATE`) on the student record:
 * - Prevents duplicate submissions via idempotencyKey and unique UTR
 * - Recalculates authoritative balances from verified DB records inside the transaction
 * - Blocks overpayment (`amount > remainingFee`) and zero-remaining payments
 * - Always inserts a new payment record (never overwrites previous payments)
 */
export async function recordVerifiedDirectPaymentTx(params: {
  studentId: number;
  amount: number | string;
  paymentMethod: string;
  paymentDate?: string;
  paymentTime?: string;
  utrNumber?: string | null;
  idempotencyKey?: string | null;
  notes?: string | null;
  verifiedBy: string;
}) {
  const { isoDate, timeLabel } = getIstNow();
  const effectiveDate = params.paymentDate?.trim() || isoDate;
  const effectiveTime = params.paymentTime?.trim() || timeLabel;
  const cleanUtr = params.utrNumber?.trim().toUpperCase() || null;
  const cleanIdempotency = params.idempotencyKey?.trim().slice(0, 128) || null;
  const cleanNotes = params.notes?.trim().slice(0, 250) || null;

  await syncStudentFeeCycles(params.studentId);

  return await db.transaction(async (tx) => {
    // Row-level lock on student serializes concurrent payments for the same student
    await tx.execute(sql`SELECT id FROM students WHERE id = ${params.studentId} FOR UPDATE`);

    const [student] = await tx
      .select()
      .from(students)
      .where(eq(students.id, params.studentId))
      .limit(1);

    if (!student) {
      throw new PaymentTxError('Student not found.', 404, 'STUDENT_NOT_FOUND');
    }

    if (cleanIdempotency) {
      const existingByKey = await tx
        .select({ id: payments.id, receiptNo: payments.receiptNo })
        .from(payments)
        .where(eq(payments.idempotencyKey, cleanIdempotency))
        .limit(1);
      if (existingByKey.length > 0) {
        throw new PaymentTxError(
          `Duplicate payment request blocked (already recorded as ${existingByKey[0].receiptNo}).`,
          409,
          'DUPLICATE_TRANSACTION'
        );
      }
    }

    if (cleanUtr) {
      const existingByUtr = await tx
        .select({ id: payments.id, receiptNo: payments.receiptNo })
        .from(payments)
        .where(eq(payments.utrNumber, cleanUtr))
        .limit(1);
      if (existingByUtr.length > 0) {
        throw new PaymentTxError(
          `Duplicate UPI / Reference Number (${cleanUtr}) is already recorded.`,
          409,
          'DUPLICATE_UTR'
        );
      }
    }

    const sCycles = await tx.select().from(feeCycles).where(eq(feeCycles.studentId, student.id));
    const sAdj = await tx.select().from(feeAdjustments).where(eq(feeAdjustments.studentId, student.id));
    const sPay = await tx.select().from(payments).where(eq(payments.studentId, student.id));

    const currentSummary = calculateStudentFeeSummary({
      admissionDate: student.admissionDate,
      cycles: sCycles,
      adjustments: sAdj.map((a) => ({
        type: a.type as 'discount' | 'extra_charge' | 'fee_change',
        amount: a.amount,
      })),
      payments: sPay.map((p) => ({
        id: p.id,
        receiptNo: p.receiptNo,
        amount: p.amount,
        status: p.status as 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled',
        paymentDate: p.paymentDate,
        paymentTime: p.paymentTime,
        paymentMethod: p.paymentMethod,
        createdAt: p.createdAt,
      })),
      asOfDate: isoDate,
    });

    const validation = validatePartialPaymentRequest({
      amount: params.amount,
      totalCourseFee: currentSummary.totalFeeDue,
      currentTotalPaid: currentSummary.totalFeePaid,
      paymentDate: effectiveDate,
      allowExcess: true,
    });

    if (!validation.ok || !validation.amount) {
      throw new PaymentTxError(
        validation.error || 'Invalid payment amount.',
        400,
        validation.code || 'INVALID_PAYMENT'
      );
    }

    const receiptNo = generateReceiptNumber();
    const totalPaidAfter = validation.projectedTotalPaid ?? currentSummary.totalFeePaid + validation.amount;
    const balanceAfter = validation.projectedRemainingFee ?? 0;
    const advanceCreditAfter = validation.projectedAdvanceCredit ?? 0;

    const [created] = await tx
      .insert(payments)
      .values({
        receiptNo,
        studentId: student.id,
        amount: validation.amount,
        paymentDate: effectiveDate,
        paymentTime: effectiveTime,
        paymentMethod: params.paymentMethod || 'Cash',
        utrNumber: cleanUtr,
        idempotencyKey: cleanIdempotency,
        status: 'verified',
        submittedBy: 'owner',
        verifiedBy: params.verifiedBy,
        verifiedAt: new Date(),
        notes: cleanNotes,
        totalPaidAfter,
        balanceAfter,
      })
      .returning();

    return {
      payment: created,
      student,
      feeSummary: {
        ...currentSummary,
        totalFeePaid: totalPaidAfter,
        remainingFee: balanceAfter,
        advanceCredit: advanceCreditAfter,
        verifiedPaymentsCount: currentSummary.verifiedPaymentsCount + 1,
        isDueOrOverdue: balanceAfter > 0,
      },
    };
  });
}

/**
 * Generates a fresh, unique, exact-amount UPI QR payment request for a student.
 * - Preserves the Owner's existing PhonePe recipient UPI ID (`123456789pksp@ybl`) & name (`GUDDU SIR`)
 * - Strictly rejects amounts <= 0, non-integers, or amounts greater than the student's remaining fee
 * - If Razorpay Merchant credentials (`RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET`) are configured on the server,
 *   creates a single-use `fixed_amount: true` gateway-locked UPI QR so the payer cannot alter the amount.
 * - Otherwise generates a valid dynamic `upi://pay?...&am=<amount>.00&cu=INR&tr=<requestRef>` QR PNG
 *   and returns an explicit, honest notice about plain UPI QR editability plus strict Owner verification.
 */
export async function createDynamicQrPaymentRequest(params: {
  studentId: number;
  amount: number | string;
  parentMobile?: string;
}) {
  await syncStudentFeeCycles(params.studentId);

  const [student] = await getEnrichedStudents({
    studentId: params.studentId,
    includeDetails: false,
  });

  if (!student) {
    throw new PaymentTxError('Student record not found.', 404, 'STUDENT_NOT_FOUND');
  }

  if (params.parentMobile && student.parentMobile !== params.parentMobile) {
    throw new PaymentTxError(
      'Forbidden: You can only generate payment QR codes for your own linked child.',
      403,
      'FORBIDDEN'
    );
  }

  const settings = await getOrInitSettings();
  const recipientUpiId = (process.env.OWNER_UPI_ID || DEFAULT_OWNER_UPI_ID).trim() || DEFAULT_OWNER_UPI_ID;
  const recipientName = (settings.upiAccountName || DEFAULT_OWNER_UPI_NAME).trim() || DEFAULT_OWNER_UPI_NAME;

  const built = buildDynamicUpiPaymentUri({
    recipientUpiId,
    recipientName,
    amount: params.amount,
    totalCourseFee: student.feeSummary.totalFeeDue,
    currentTotalPaid: student.feeSummary.totalFeePaid,
    studentCode: student.studentCode,
    studentName: student.studentName,
  });

  if (!built.ok || !built.amount || !built.upiUri || !built.requestRef) {
    throw new PaymentTxError(
      built.error || 'Invalid payment amount for QR generation.',
      400,
      built.code || 'INVALID_AMOUNT'
    );
  }

  const remainingFeeBefore = Math.max(0, student.feeSummary.remainingFee);
  const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim() || null;
  const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || null;
  const gatewayConfigured = Boolean(razorpayKeyId && razorpayKeySecret);
  const appLinks = buildAppSpecificUpiLinks(built.upiUri);

  // Optional payment-gateway mode: Razorpay UPI QR API enforces `fixed_amount: true` at the UPI network level
  if (razorpayKeyId && razorpayKeySecret) {
    try {
      const authHeader = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${authHeader}`,
        },
        body: JSON.stringify({
          type: 'upi_qr',
          name: `${settings.instituteName} - ${student.studentName}`.slice(0, 80),
          usage: 'single_use',
          fixed_amount: true,
          payment_amount: built.amount * 100, // paise
          description: `Fee ${student.studentCode} (${built.requestRef})`.slice(0, 200),
          notes: {
            studentId: String(student.id),
            studentCode: student.studentCode,
            requestRef: built.requestRef,
          },
        }),
      });

      if (rzpRes.ok) {
        const rzpData = (await rzpRes.json()) as { id?: string; image_url?: string };
        if (rzpData?.image_url) {
          return {
            requestRef: built.requestRef,
            studentId: student.id,
            studentCode: student.studentCode,
            studentName: student.studentName,
            coachingName: settings.instituteName,
            requestedAmount: built.amount,
            formattedAmount: built.formattedAmount!,
            recipientUpiId,
            recipientName,
            upiUri: built.upiUri,
            appLinks,
            qrDataUrl: null,
            qrImageUrl: rzpData.image_url,
            mode: 'gateway_locked' as const,
            amountLockedByGateway: true,
            gatewayProvider: 'Razorpay UPI QR',
            gatewayQrId: rzpData.id || null,
            gatewayConfigured,
            razorpayKeyId,
            remainingFeeBefore,
            projectedTotalPaid: built.projectedTotalPaid ?? student.feeSummary.totalFeePaid + built.amount,
            projectedRemainingFee: built.projectedRemainingFee ?? Math.max(0, remainingFeeBefore - built.amount),
            limitationNotice:
              'Gateway-locked single-use UPI QR generated via Razorpay (`fixed_amount: true`). The UPI app enforces this exact amount and blocks editing.',
            createdAt: new Date().toISOString(),
          };
        }
      } else {
        console.warn('Razorpay QR API returned non-OK status; falling back to dynamic UPI QR:', rzpRes.status);
      }
    } catch (gwErr) {
      console.warn('Razorpay QR API unavailable; falling back to dynamic UPI QR:', gwErr);
    }
  }

  // Dynamic exact-amount UPI QR using existing PhonePe recipient UPI ID (`123456789pksp@ybl`)
  const qrDataUrl = await QRCode.toDataURL(built.upiUri, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 360,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  return {
    requestRef: built.requestRef,
    studentId: student.id,
    studentCode: student.studentCode,
    studentName: student.studentName,
    coachingName: settings.instituteName,
    requestedAmount: built.amount,
    formattedAmount: built.formattedAmount!,
    recipientUpiId,
    recipientName,
    upiUri: built.upiUri,
    appLinks,
    qrDataUrl,
    qrImageUrl: null,
    mode: 'dynamic_upi' as const,
    amountLockedByGateway: false,
    gatewayProvider: null,
    gatewayQrId: null,
    gatewayConfigured,
    razorpayKeyId: gatewayConfigured ? razorpayKeyId : null,
    remainingFeeBefore,
    projectedTotalPaid: built.projectedTotalPaid ?? student.feeSummary.totalFeePaid + built.amount,
    projectedRemainingFee: built.projectedRemainingFee ?? Math.max(0, remainingFeeBefore - built.amount),
    limitationNotice: `This UPI payment request pre-fills ₹${built.amount.toLocaleString('en-IN')} in PhonePe, Google Pay, Paytm, and other UPI apps. Your remaining fee balance updates only after payment verification (via the Owner's verification system or configured payment gateway).`,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Constant-time HMAC-SHA256 verification for Razorpay Checkout payment signatures.
 */
export function verifyRazorpayHmacSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  const orderId = params.orderId.trim();
  const paymentId = params.paymentId.trim();
  const signature = params.signature.trim();
  const keySecret = params.keySecret.trim();
  if (!orderId || !paymentId || !signature || !keySecret) return false;

  const expectedHex = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const providedBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Creates a server-side Razorpay Order for exact-amount automatic UPI verification.
 * Requires `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in server environment variables.
 */
export async function createParentGatewayOrder(params: {
  studentId: number;
  parentMobile: string;
  amount: number | string;
  requestRef?: string | null;
}) {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new PaymentTxError(
      'Automatic payment gateway is not configured on the server yet. Use UPI app payment + Owner verification, or configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
      503,
      'GATEWAY_NOT_CONFIGURED'
    );
  }

  await syncStudentFeeCycles(params.studentId);
  const [student] = await getEnrichedStudents({
    studentId: params.studentId,
    includeDetails: false,
  });

  if (!student) {
    throw new PaymentTxError('Student record not found.', 404, 'STUDENT_NOT_FOUND');
  }
  if (student.parentMobile !== params.parentMobile) {
    throw new PaymentTxError(
      'Forbidden: You can only pay fees for your own linked child.',
      403,
      'FORBIDDEN'
    );
  }

  const check = validatePartialPaymentRequest({
    amount: params.amount,
    totalCourseFee: student.feeSummary.totalFeeDue,
    currentTotalPaid: student.feeSummary.totalFeePaid,
    allowExcess: false,
  });

  if (!check.ok || !check.amount) {
    throw new PaymentTxError(
      check.error || 'Invalid payment amount.',
      400,
      check.code || 'INVALID_AMOUNT'
    );
  }

  const settings = await getOrInitSettings();
  const cleanRef = params.requestRef
    ? params.requestRef.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 36)
    : `REQ${Date.now()}`;

  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const orderRes = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${authHeader}`,
    },
    body: JSON.stringify({
      amount: check.amount * 100,
      currency: 'INR',
      receipt: cleanRef.slice(0, 40),
      notes: {
        studentId: String(student.id),
        studentCode: student.studentCode,
        studentName: student.studentName,
        requestRef: cleanRef,
      },
    }),
  });

  if (!orderRes.ok) {
    throw new PaymentTxError(
      'Payment gateway order could not be initialized. Please pay via UPI app and submit UTR for Owner verification.',
      502,
      'GATEWAY_ORDER_FAILED'
    );
  }

  const orderData = (await orderRes.json()) as { id?: string; amount?: number; currency?: string };
  if (!orderData?.id) {
    throw new PaymentTxError('Payment gateway returned an incomplete order response.', 502, 'GATEWAY_ORDER_FAILED');
  }

  return {
    orderId: orderData.id,
    amountRupees: check.amount,
    amountPaise: orderData.amount ?? check.amount * 100,
    currency: orderData.currency || 'INR',
    keyId,
    requestRef: cleanRef,
    coachingName: settings.instituteName,
    studentName: student.studentName,
    studentCode: student.studentCode,
    parentMobile: student.parentMobile,
  };
}

/**
 * Verifies a completed Razorpay UPI payment via HMAC-SHA256 signature AND server-side Razorpay API lookup,
 * and ONLY after confirmed `captured` status + exact amount match updates the student's remaining balance.
 */
export async function verifyAndRecordParentGatewayPaymentTx(params: {
  studentId: number;
  parentMobile: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  expectedAmount: number | string;
  requestRef?: string | null;
  paymentApp?: string | null;
}) {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new PaymentTxError('Payment gateway is not configured on this server.', 503, 'GATEWAY_NOT_CONFIGURED');
  }

  const orderId = params.razorpayOrderId.trim();
  const paymentId = params.razorpayPaymentId.trim();
  const signature = params.razorpaySignature.trim();

  if (!/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
    throw new PaymentTxError('Invalid payment gateway reference identifiers.', 400, 'INVALID_GATEWAY_IDS');
  }

  const signatureOk = verifyRazorpayHmacSignature({
    orderId,
    paymentId,
    signature,
    keySecret,
  });

  if (!signatureOk) {
    throw new PaymentTxError(
      'Payment signature verification failed. Remaining fee balance was not changed.',
      400,
      'INVALID_SIGNATURE'
    );
  }

  // Authoritative server-to-server verification against Razorpay Payments API
  const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const payRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
    headers: { Authorization: `Basic ${authHeader}` },
  });

  if (!payRes.ok) {
    throw new PaymentTxError(
      'Could not verify payment status with gateway. Remaining fee balance was not changed.',
      502,
      'GATEWAY_VERIFY_FAILED'
    );
  }

  const gatewayPay = (await payRes.json()) as {
    id?: string;
    order_id?: string;
    status?: string;
    amount?: number;
    currency?: string;
    method?: string;
    acquirer_data?: { rrn?: string; upi_transaction_id?: string };
  };

  if (gatewayPay.order_id !== orderId) {
    throw new PaymentTxError(
      'Gateway order mismatch detected. Remaining fee balance was not changed.',
      400,
      'ORDER_MISMATCH'
    );
  }

  if (gatewayPay.status !== 'captured') {
    throw new PaymentTxError(
      `Payment is currently "${gatewayPay.status || 'pending'}" and not captured. Remaining fee balance was not reduced.`,
      409,
      'PAYMENT_NOT_CAPTURED'
    );
  }

  if (gatewayPay.currency !== 'INR' || !Number.isInteger(gatewayPay.amount) || (gatewayPay.amount ?? 0) % 100 !== 0) {
    throw new PaymentTxError('Invalid gateway currency or amount.', 400, 'INVALID_GATEWAY_AMOUNT');
  }

  const capturedRupees = Math.round((gatewayPay.amount as number) / 100);
  const expectedMatch = validateVerifiedAmountMatchesRequest({
    requestedAmount: capturedRupees,
    verifiedAmountInput: params.expectedAmount,
  });
  if (!expectedMatch.ok) {
    throw new PaymentTxError(
      'Gateway captured amount does not match requested fee amount.',
      400,
      'AMOUNT_MISMATCH'
    );
  }

  const { isoDate, timeLabel } = getIstNow();
  const utrRef = (
    gatewayPay.acquirer_data?.rrn ||
    gatewayPay.acquirer_data?.upi_transaction_id ||
    paymentId
  )
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 36);
  const idempotencyKey = `rzp_${paymentId}`;
  const cleanRef = params.requestRef
    ? params.requestRef.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40)
    : null;
  const methodLabel = `${getUpiPaymentMethodLabel(params.paymentApp, true)} (Gateway Verified)`;

  await syncStudentFeeCycles(params.studentId);

  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM students WHERE id = ${params.studentId} FOR UPDATE`);

    const [child] = await tx
      .select()
      .from(students)
      .where(and(eq(students.id, params.studentId), eq(students.parentMobile, params.parentMobile)))
      .limit(1);

    if (!child) {
      throw new PaymentTxError('Forbidden: Linked student not found.', 403, 'FORBIDDEN');
    }

    const existing = await tx
      .select({ id: payments.id, receiptNo: payments.receiptNo })
      .from(payments)
      .where(eq(payments.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing.length > 0) {
      throw new PaymentTxError(
        `This gateway payment is already verified and recorded (Receipt: ${existing[0].receiptNo}).`,
        409,
        'DUPLICATE_TRANSACTION'
      );
    }

    const sCycles = await tx.select().from(feeCycles).where(eq(feeCycles.studentId, child.id));
    const sAdj = await tx.select().from(feeAdjustments).where(eq(feeAdjustments.studentId, child.id));
    const sPay = await tx.select().from(payments).where(eq(payments.studentId, child.id));

    const summaryBefore = calculateStudentFeeSummary({
      admissionDate: child.admissionDate,
      cycles: sCycles,
      adjustments: sAdj.map((a) => ({
        type: a.type as 'discount' | 'extra_charge' | 'fee_change',
        amount: a.amount,
      })),
      payments: sPay.map((p) => ({
        id: p.id,
        receiptNo: p.receiptNo,
        amount: p.amount,
        status: p.status as 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled',
        paymentDate: p.paymentDate,
        paymentTime: p.paymentTime,
        paymentMethod: p.paymentMethod,
        createdAt: p.createdAt,
      })),
      asOfDate: isoDate,
    });

    const validation = validatePartialPaymentRequest({
      amount: capturedRupees,
      totalCourseFee: summaryBefore.totalFeeDue,
      currentTotalPaid: summaryBefore.totalFeePaid,
      allowExcess: false,
    });

    if (!validation.ok || !validation.amount) {
      throw new PaymentTxError(
        validation.error || 'Captured amount exceeds current remaining fee.',
        400,
        validation.code || 'EXCEEDS_REMAINING'
      );
    }

    const receiptNo = generateReceiptNumber();
    const totalPaidAfter = validation.projectedTotalPaid ?? summaryBefore.totalFeePaid + validation.amount;
    const balanceAfter = validation.projectedRemainingFee ?? 0;

    const [created] = await tx
      .insert(payments)
      .values({
        receiptNo,
        studentId: child.id,
        amount: validation.amount,
        paymentDate: isoDate,
        paymentTime: timeLabel,
        paymentMethod: methodLabel,
        utrNumber: utrRef,
        idempotencyKey,
        status: 'verified',
        submittedBy: 'parent',
        verifiedBy: 'Razorpay Gateway',
        verifiedAt: new Date(),
        notes: [cleanRef ? `[Ref: ${cleanRef}]` : '', `Razorpay Order ${orderId} / ${paymentId}`]
          .filter(Boolean)
          .join(' | ')
          .slice(0, 300),
        totalPaidAfter,
        balanceAfter,
      })
      .returning();

    return {
      payment: created,
      student: child,
      totalPaidAfter,
      balanceAfter,
    };
  });
}

/**
 * Atomically submits a parent Dynamic UPI QR payment (strictly status = 'pending') inside a
 * PostgreSQL transaction with strict remaining-fee cap + duplicate UTR/requestRef/idempotency checks.
 */
export async function submitParentPendingPaymentTx(params: {
  studentId: number;
  parentMobile: string;
  amount: number | string;
  utrNumber: string;
  paymentDate?: string;
  paymentApp?: string | null;
  requestRef?: string | null;
  idempotencyKey?: string | null;
  notes?: string | null;
}) {
  const { isoDate, timeLabel } = getIstNow();
  const effectiveDate = params.paymentDate?.trim() || isoDate;
  const cleanUtr = params.utrNumber.trim().toUpperCase();
  const cleanRequestRef = params.requestRef
    ? params.requestRef.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40)
    : null;
  const cleanIdempotency =
    params.idempotencyKey?.trim().slice(0, 128) || (cleanRequestRef ? `qr_${cleanRequestRef}` : null);
  const baseNotes = params.notes?.trim().slice(0, 220) || '';
  const mergedNotes = [baseNotes, cleanRequestRef ? `[QR Ref: ${cleanRequestRef}]` : '']
    .filter(Boolean)
    .join(' | ')
    .slice(0, 300) || null;

  if (!/^[A-Z0-9]{6,36}$/.test(cleanUtr)) {
    throw new PaymentTxError(
      'Please enter a valid UPI Transaction ID / UTR number (6–36 letters/digits).',
      400,
      'INVALID_UTR'
    );
  }

  await syncStudentFeeCycles(params.studentId);

  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM students WHERE id = ${params.studentId} FOR UPDATE`);

    const [child] = await tx
      .select()
      .from(students)
      .where(and(eq(students.id, params.studentId), eq(students.parentMobile, params.parentMobile)))
      .limit(1);

    if (!child) {
      throw new PaymentTxError(
        'Forbidden: You can only submit payments for your own linked child.',
        403,
        'FORBIDDEN'
      );
    }

    if (cleanIdempotency) {
      const existingByKey = await tx
        .select({ id: payments.id, receiptNo: payments.receiptNo })
        .from(payments)
        .where(eq(payments.idempotencyKey, cleanIdempotency))
        .limit(1);
      if (existingByKey.length > 0) {
        throw new PaymentTxError(
          `Duplicate payment submission blocked (Reference: ${existingByKey[0].receiptNo}).`,
          409,
          'DUPLICATE_TRANSACTION'
        );
      }
    }

    const existingByUtr = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.utrNumber, cleanUtr))
      .limit(1);

    if (existingByUtr.length > 0) {
      throw new PaymentTxError(
        'This UPI Transaction ID / UTR has already been submitted. Duplicate transactions are not allowed.',
        409,
        'DUPLICATE_UTR'
      );
    }

    const sCycles = await tx.select().from(feeCycles).where(eq(feeCycles.studentId, child.id));
    const sAdj = await tx.select().from(feeAdjustments).where(eq(feeAdjustments.studentId, child.id));
    const sPay = await tx.select().from(payments).where(eq(payments.studentId, child.id));

    const currentSummary = calculateStudentFeeSummary({
      admissionDate: child.admissionDate,
      cycles: sCycles,
      adjustments: sAdj.map((a) => ({
        type: a.type as 'discount' | 'extra_charge' | 'fee_change',
        amount: a.amount,
      })),
      payments: sPay.map((p) => ({
        id: p.id,
        receiptNo: p.receiptNo,
        amount: p.amount,
        status: p.status as 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled',
        paymentDate: p.paymentDate,
        paymentTime: p.paymentTime,
        paymentMethod: p.paymentMethod,
        createdAt: p.createdAt,
      })),
      asOfDate: isoDate,
    });

    // Strictly reject amounts greater than remainingFee (Requirement #13)
    const validation = validatePartialPaymentRequest({
      amount: params.amount,
      totalCourseFee: currentSummary.totalFeeDue,
      currentTotalPaid: currentSummary.totalFeePaid,
      paymentDate: effectiveDate,
      allowExcess: false,
    });

    if (!validation.ok || !validation.amount) {
      throw new PaymentTxError(
        validation.error || 'Invalid payment amount.',
        400,
        validation.code || 'INVALID_PAYMENT'
      );
    }

    const receiptNo = generateReceiptNumber();

    // CRITICAL: UPI QR submissions ALWAYS begin as 'pending'. Owner verifies Bank/PhonePe receipt!
    const [created] = await tx
      .insert(payments)
      .values({
        receiptNo,
        studentId: child.id,
        amount: validation.amount,
        paymentDate: effectiveDate,
        paymentTime: timeLabel,
        paymentMethod: getUpiPaymentMethodLabel(params.paymentApp, Boolean(cleanRequestRef)),
        utrNumber: cleanUtr,
        idempotencyKey: cleanIdempotency,
        status: 'pending',
        submittedBy: 'parent',
        notes: mergedNotes,
      })
      .returning();

    return { payment: created, student: child };
  });
}

/**
 * Atomically verifies a pending payment inside a row-locked PostgreSQL transaction:
 * - Requires the Owner to confirm the exact `verifiedAmount` received in Bank / PhonePe
 * - Never uses a hardcoded or default amount; never silently reduces excess payments
 * - Prevents duplicate verification race conditions via row lock + pending-status check
 * - Stores authoritative numeric `amount`, `totalPaidAfter`, and `balanceAfter`
 */
export async function verifyPendingPaymentTx(params: {
  paymentId: number;
  verifiedBy: string;
  verifiedAmount: number | string;
  verificationNote?: string | null;
}) {
  const { isoDate } = getIstNow();

  return await db.transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, params.paymentId))
      .limit(1);

    if (!target) {
      throw new PaymentTxError('Payment transaction not found.', 404, 'PAYMENT_NOT_FOUND');
    }
    if (target.studentId == null) {
      throw new PaymentTxError('Cannot verify an archived payment with no active student.', 400, 'STUDENT_NOT_FOUND');
    }

    // Lock the student row first to serialize concurrent verifications/direct payments
    await tx.execute(sql`SELECT id FROM students WHERE id = ${target.studentId} FOR UPDATE`);

    const [freshPayment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, params.paymentId))
      .limit(1);

    if (!freshPayment || freshPayment.status !== 'pending') {
      throw new PaymentTxError(
        'Payment is already verified or rejected. Duplicate verification is blocked.',
        409,
        'ALREADY_PROCESSED'
      );
    }

    if (freshPayment.studentId == null) {
      throw new PaymentTxError('Linked student record not found.', 404, 'STUDENT_NOT_FOUND');
    }

    const [student] = await tx
      .select()
      .from(students)
      .where(eq(students.id, freshPayment.studentId))
      .limit(1);

    if (!student) {
      throw new PaymentTxError('Linked student record not found.', 404, 'STUDENT_NOT_FOUND');
    }

    const sCycles = await tx.select().from(feeCycles).where(eq(feeCycles.studentId, student.id));
    const sAdj = await tx.select().from(feeAdjustments).where(eq(feeAdjustments.studentId, student.id));
    const sPay = await tx.select().from(payments).where(eq(payments.studentId, student.id));

    const summaryBefore = calculateStudentFeeSummary({
      admissionDate: student.admissionDate,
      cycles: sCycles,
      adjustments: sAdj.map((a) => ({
        type: a.type as 'discount' | 'extra_charge' | 'fee_change',
        amount: a.amount,
      })),
      payments: sPay.map((p) => ({
        id: p.id,
        receiptNo: p.receiptNo,
        amount: p.amount,
        status: p.status as 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled',
        paymentDate: p.paymentDate,
        paymentTime: p.paymentTime,
        paymentMethod: p.paymentMethod,
        createdAt: p.createdAt,
      })),
      asOfDate: isoDate,
    });

    // Strictly enforce that the Owner-verified Bank/PhonePe received amount
    // EXACTLY matches the requested payment amount before marking successful.
    const matchCheck = validateVerifiedAmountMatchesRequest({
      requestedAmount: freshPayment.amount,
      verifiedAmountInput: params.verifiedAmount,
    });

    if (!matchCheck.ok || !matchCheck.amount) {
      throw new PaymentTxError(
        matchCheck.error || 'Verified amount must match the requested payment amount.',
        400,
        matchCheck.code || 'AMOUNT_MISMATCH'
      );
    }

    // Re-validate against current remaining fee (strict allowExcess: false)
    const validation = validatePartialPaymentRequest({
      amount: matchCheck.amount,
      totalCourseFee: summaryBefore.totalFeeDue,
      currentTotalPaid: summaryBefore.totalFeePaid,
      allowExcess: false,
    });

    if (!validation.ok || !validation.amount) {
      throw new PaymentTxError(
        validation.error || 'Cannot verify payment: amount exceeds current remaining fee.',
        400,
        validation.code || 'EXCEEDS_REMAINING'
      );
    }

    const finalVerifiedAmount = validation.amount;
    const submittedAmount = freshPayment.amount;
    const totalPaidAfter = validation.projectedTotalPaid ?? summaryBefore.totalFeePaid + finalVerifiedAmount;
    const balanceAfter = validation.projectedRemainingFee ?? 0;
    const advanceCreditAfter = validation.projectedAdvanceCredit ?? 0;

    const noteParts: string[] = [];
    if (freshPayment.notes) noteParts.push(freshPayment.notes);
    const extraNote = params.verificationNote?.trim().slice(0, 140);
    if (extraNote) {
      noteParts.push(extraNote);
    }
    const mergedNotes = noteParts.length > 0 ? noteParts.join(' | ').slice(0, 480) : null;

    const [verifiedPayment] = await tx
      .update(payments)
      .set({
        amount: finalVerifiedAmount,
        status: 'verified',
        verifiedBy: params.verifiedBy,
        verifiedAt: new Date(),
        notes: mergedNotes,
        totalPaidAfter,
        balanceAfter,
      })
      .where(and(eq(payments.id, freshPayment.id), eq(payments.status, 'pending')))
      .returning();

    if (!verifiedPayment) {
      throw new PaymentTxError(
        'Payment is already verified or rejected. Duplicate verification is blocked.',
        409,
        'ALREADY_PROCESSED'
      );
    }

    return {
      payment: verifiedPayment,
      submittedAmount,
      student,
      feeSummary: {
        ...summaryBefore,
        totalFeePaid: totalPaidAfter,
        remainingFee: balanceAfter,
        advanceCredit: advanceCreditAfter,
        pendingVerificationAmount: Math.max(0, summaryBefore.pendingVerificationAmount - submittedAmount),
        verifiedPaymentsCount: summaryBefore.verifiedPaymentsCount + 1,
        isDueOrOverdue: balanceAfter > 0,
      },
    };
  });
}

export class StudentDeleteError extends Error {
  statusCode: number;
  code: string;
  constructor(message: string, statusCode = 400, code = 'STUDENT_DELETE_ERROR') {
    super(message);
    this.name = 'StudentDeleteError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Inspects all database relationships for a single student before permanent deletion
 * so the Admin sees exact record counts and whether a sibling shares the parent mobile.
 */
export async function getStudentDeletionPreview(studentId: number) {
  const [student] = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (!student) {
    throw new StudentDeleteError('Student not found.', 404, 'STUDENT_NOT_FOUND');
  }

  const [
    sCycles,
    sAdj,
    sPay,
    sAtt,
    sNotif,
    sSiblings,
    sOtps,
    sLicenses,
  ] = await Promise.all([
    db.select({ id: feeCycles.id }).from(feeCycles).where(eq(feeCycles.studentId, student.id)),
    db.select({ id: feeAdjustments.id }).from(feeAdjustments).where(eq(feeAdjustments.studentId, student.id)),
    db
      .select({ id: payments.id, amount: payments.amount, status: payments.status })
      .from(payments)
      .where(eq(payments.studentId, student.id)),
    db.select({ id: attendance.id }).from(attendance).where(eq(attendance.studentId, student.id)),
    db.select({ id: notifications.id }).from(notifications).where(eq(notifications.studentId, student.id)),
    db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.parentMobile, student.parentMobile), ne(students.id, student.id))),
    db.select({ id: otpCodes.id }).from(otpCodes).where(eq(otpCodes.mobile, student.parentMobile)),
    db.select({ id: licenseKeys.id }).from(licenseKeys).where(eq(licenseKeys.activatedBy, student.parentMobile)),
  ]);

  const verifiedPaymentsTotal = sPay
    .filter((p) => p.status === 'verified')
    .reduce((acc, p) => acc + p.amount, 0);

  return {
    student: {
      id: student.id,
      studentCode: student.studentCode,
      studentName: student.studentName,
      fatherName: student.fatherName,
      parentMobile: student.parentMobile,
      className: student.className,
      village: student.village,
      admissionDate: student.admissionDate,
      hasUploadedPhoto: Boolean(student.photoUrl),
    },
    counts: {
      feeCycles: sCycles.length,
      feeAdjustments: sAdj.length,
      payments: sPay.length,
      verifiedPaymentsTotal,
      attendance: sAtt.length,
      notifications: sNotif.length,
      otpRecords: sOtps.length,
      licenseKeysLinked: sLicenses.length,
      siblingStudentsSharingMobile: sSiblings.length,
      hasUploadedPhoto: Boolean(student.photoUrl),
    },
    backupRetentionNotice: BACKUP_RETENTION_POLICY_NOTICE,
  };
}

/**
 * Permanently deletes a single student and all associated database records inside an atomic
 * row-locked PostgreSQL transaction.
 * - Requires exact Student ID confirmation + irreversible acknowledgement.
 * - Strictly scoped to the unique student.id; never touches any other student.
 * - Protects shared parent login OTP/license records if a sibling shares parentMobile.
 * - Supports deleting associated fee & payment history (default) OR anonymizing payment rows
 *   for accounting retention when deletePaymentHistory is explicitly false.
 */
export async function permanentlyDeleteStudentTx(params: {
  studentId: number;
  confirmStudentCode: string;
  acknowledgedIrreversible: boolean;
  deletePaymentHistory: boolean;
  actor: string;
}) {
  return await db.transaction(async (tx) => {
    // Row-level lock prevents concurrent edits/payments while deleting this student
    await tx.execute(sql`SELECT id FROM students WHERE id = ${params.studentId} FOR UPDATE`);

    const [student] = await tx
      .select()
      .from(students)
      .where(eq(students.id, params.studentId))
      .limit(1);

    if (!student) {
      throw new StudentDeleteError('Student not found or already deleted.', 404, 'STUDENT_NOT_FOUND');
    }

    const confirmation = validateStudentDeletionConfirmation({
      expectedStudentCode: student.studentCode,
      typedConfirmation: params.confirmStudentCode,
      acknowledgedIrreversible: params.acknowledgedIrreversible,
    });

    if (!confirmation.valid) {
      throw new StudentDeleteError(
        confirmation.error || 'Confirmation failed. Permanent deletion aborted.',
        400,
        'CONFIRMATION_FAILED'
      );
    }

    // Sequential awaits on transactional client (avoids pg concurrency warnings)
    const siblings = await tx
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.parentMobile, student.parentMobile), ne(students.id, student.id)));

    const existingPayments = await tx
      .select({ id: payments.id, amount: payments.amount, status: payments.status })
      .from(payments)
      .where(eq(payments.studentId, student.id));

    const scope = planStudentDeletionScope({
      studentId: student.id,
      studentCode: student.studentCode,
      deletePaymentHistory: params.deletePaymentHistory,
      counts: {
        feeCycles: 0,
        feeAdjustments: 0,
        payments: existingPayments.length,
        verifiedPaymentsTotal: 0,
        attendance: 0,
        notifications: 0,
        otpRecords: 0,
        licenseKeysLinked: 0,
        siblingStudentsSharingMobile: siblings.length,
        hasUploadedPhoto: Boolean(student.photoUrl),
      },
    });

    // 1. Delete student attendance records
    const deletedAttendance = await tx
      .delete(attendance)
      .where(eq(attendance.studentId, student.id))
      .returning({ id: attendance.id });

    // 2. Delete student fee cycles & fee adjustments
    const deletedCycles = await tx
      .delete(feeCycles)
      .where(eq(feeCycles.studentId, student.id))
      .returning({ id: feeCycles.id });

    const deletedAdjustments = await tx
      .delete(feeAdjustments)
      .where(eq(feeAdjustments.studentId, student.id))
      .returning({ id: feeAdjustments.id });

    // 3. Delete student-specific notifications (SMS, WhatsApp, AI Voice logs)
    const deletedNotifications = await tx
      .delete(notifications)
      .where(eq(notifications.studentId, student.id))
      .returning({ id: notifications.id });

    // 4. Delete OR anonymize associated fee & payment history per admin choice
    let paymentsDeleted = 0;
    let paymentsAnonymized = 0;
    if (scope.willDeletePayments) {
      const removedPayments = await tx
        .delete(payments)
        .where(eq(payments.studentId, student.id))
        .returning({ id: payments.id });
      paymentsDeleted = removedPayments.length;
    } else if (existingPayments.length > 0) {
      const anonymizedPayments = await tx
        .update(payments)
        .set({
          studentId: null,
          notes: sql`CASE WHEN ${payments.notes} IS NULL OR ${payments.notes} = '' THEN '[Archived financial record — student profile permanently deleted]' ELSE ${payments.notes} || ' | [Archived financial record — student profile permanently deleted]' END`,
        })
        .where(eq(payments.studentId, student.id))
        .returning({ id: payments.id });
      paymentsAnonymized = anonymizedPayments.length;
    }

    // 5. Purge parent/student login OTP account & unlink license keys ONLY if no sibling shares this mobile
    let otpRecordsDeleted = 0;
    let licenseKeysCleared = 0;
    if (scope.willPurgeLoginAccount) {
      const removedOtps = await tx
        .delete(otpCodes)
        .where(eq(otpCodes.mobile, student.parentMobile))
        .returning({ id: otpCodes.id });
      otpRecordsDeleted = removedOtps.length;

      const clearedLicenses = await tx
        .update(licenseKeys)
        .set({
          activatedBy: null,
          activatedUserLabel: null,
          status: 'revoked',
          revokedAt: new Date(),
          revokedBy: params.actor,
          revokeReason: 'Linked student account permanently deleted by Admin',
        })
        .where(eq(licenseKeys.activatedBy, student.parentMobile))
        .returning({ id: licenseKeys.id });
      licenseKeysCleared = clearedLicenses.length;
    }

    // 6. Delete the student profile row (removes name, fatherName, mobile, village, class, admissionDate, photoUrl)
    const deletedStudentRows = await tx
      .delete(students)
      .where(eq(students.id, student.id))
      .returning({ id: students.id });

    // 7. Record non-PII administrative audit trail
    await tx.insert(auditLogs).values({
      actor: params.actor,
      role: 'owner',
      action: 'DELETE_STUDENT',
      entityType: 'student',
      entityId: String(student.id),
      details: `Permanently deleted student record #${student.id} (Cycles: ${deletedCycles.length}, Adjustments: ${deletedAdjustments.length}, Attendance: ${deletedAttendance.length}, Notifications: ${deletedNotifications.length}, Payments Deleted: ${paymentsDeleted}, Payments Anonymized: ${paymentsAnonymized}, Login OTPs Cleared: ${otpRecordsDeleted}, Shared Sibling Mobile Protected: ${scope.sharedMobileProtected ? 'Yes' : 'No'})`,
    });

    return {
      ok: true as const,
      deletedStudentId: student.id,
      deletedStudentCode: student.studentCode,
      deletedStudentName: student.studentName,
      deletePaymentHistory: params.deletePaymentHistory,
      deletedCounts: {
        studentProfile: deletedStudentRows.length,
        feeCycles: deletedCycles.length,
        feeAdjustments: deletedAdjustments.length,
        paymentsDeleted,
        paymentsAnonymized,
        attendance: deletedAttendance.length,
        notifications: deletedNotifications.length,
        otpRecords: otpRecordsDeleted,
        licenseKeysCleared,
      },
      sharedMobileProtected: scope.sharedMobileProtected,
      backupRetentionNotice: BACKUP_RETENTION_POLICY_NOTICE,
      message: params.deletePaymentHistory
        ? `Student ${student.studentName} (${student.studentCode}) and all associated records including fee & payment history have been permanently deleted.`
        : `Student ${student.studentName} (${student.studentCode}) and all personal/academic records have been permanently deleted. Associated payment entries (${paymentsAnonymized}) were anonymized for accounting.`,
    };
  });
}


