import { MoneyDecimal } from './financialCalculator.ts';

export type PaymentStatus = 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled';

export interface LedgerPaymentInput {
  id: number;
  receiptNo: string;
  studentId: number | null;
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  paymentTime: string;
  paymentMethod: string;
  utrNumber: string | null;
  status: string;
  submittedBy?: string;
  notes?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | Date | null;
  rejectionReason?: string | null;
  totalPaidAfter?: number | null;
  balanceAfter?: number | null;
  createdAt: string | Date;
}

export interface LatestPaymentInfo {
  id: number;
  receiptNo: string;
  amount: number;
  paymentDate: string;
  paymentTime: string;
  paymentMethod: string;
  totalPaidAfter: number;
  balanceAfter: number;
}

export interface ComputedLedgerEntry<T extends LedgerPaymentInput = LedgerPaymentInput> {
  payment: T;
  /** 1-based sequence number among verified payments (null for pending/rejected/failed/cancelled) */
  transactionIndex: number | null;
  /** Cumulative verified total paid immediately after this transaction */
  totalPaidAfter: number | null;
  /** Remaining fee immediately after this transaction */
  balanceAfter: number | null;
  countsTowardBalance: boolean;
}

export interface StudentPaymentLedgerResult<T extends LedgerPaymentInput = LedgerPaymentInput> {
  totalCourseFee: number;
  totalPaid: number;
  remainingFee: number;
  advanceCredit: number;
  pendingAmount: number;
  verifiedPaymentsCount: number;
  totalTransactionsCount: number;
  latestPayment: LatestPaymentInfo | null;
  /** Ordered newest-first for dashboard / history display */
  entriesNewestFirst: ComputedLedgerEntry<T>[];
  /** Ordered chronologically oldest-first */
  entriesChronological: ComputedLedgerEntry<T>[];
}

export interface PartialPaymentValidationResult {
  ok: boolean;
  code?: 'INVALID_AMOUNT' | 'INVALID_DATE' | 'ALREADY_PAID' | 'EXCEEDS_REMAINING';
  error?: string;
  amount?: number;
  projectedTotalPaid?: number;
  projectedRemainingFee?: number;
  excessAmount?: number;
  projectedAdvanceCredit?: number;
}

/**
 * Strictly parses a payment amount into a positive whole-Rupee integer.
 * Rejects formatted strings (e.g. "₹300", "300.5", "300 INR"), empty values,
 * null/undefined, NaN, zero, negative numbers, and amounts above ₹1,00,00,000.
 * Never falls back to any default or hardcoded amount.
 */
export function parseStrictPaymentAmount(rawInput: unknown): {
  ok: boolean;
  amount?: number;
  error?: string;
} {
  if (rawInput === null || rawInput === undefined || typeof rawInput === 'boolean') {
    return {
      ok: false,
      error: 'Please enter the exact payment amount in whole Rupees (minimum ₹1).',
    };
  }

  let raw: string;
  if (typeof rawInput === 'number') {
    if (!Number.isFinite(rawInput) || !Number.isInteger(rawInput)) {
      return {
        ok: false,
        error: 'Please enter a valid whole Rupee amount (minimum ₹1).',
      };
    }
    raw = String(rawInput);
  } else if (typeof rawInput === 'string') {
    raw = rawInput.trim();
  } else {
    return {
      ok: false,
      error: 'Please enter a valid whole Rupee amount (minimum ₹1).',
    };
  }

  if (!raw || !/^\d+$/.test(raw)) {
    return {
      ok: false,
      error: 'Please enter a valid whole Rupee amount using digits only (minimum ₹1).',
    };
  }

  const amountDec = new MoneyDecimal(raw);
  if (!amountDec.isFinite() || amountDec.lte(0) || amountDec.gt(10000000)) {
    return {
      ok: false,
      error: 'Please enter a valid payment amount between ₹1 and ₹1,00,00,000.',
    };
  }

  return { ok: true, amount: amountDec.toNumber() };
}

/**
 * Only strictly verified / successful payments reduce the student's remaining fee.
 * Pending, rejected, failed, and cancelled payments NEVER deduct from the balance.
 */
export function isSuccessfulPaymentStatus(status: string): boolean {
  return status === 'verified';
}

/**
 * Validates that a string is a real YYYY-MM-DD calendar date (including leap years).
 */
export function isValidPaymentDate(dateStr: string): boolean {
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Validates an incoming payment against authoritative student fee balances.
 * - Rejects <= 0, formatted strings ("₹300"), or non-integer amounts (no silent rounding/defaults)
 * - When `allowExcess` is false (default): enforces strict cap against `remainingFee`
 * - When `allowExcess` is true: NEVER silently reduces or alters the actual amount received;
 *   records the exact amount and computes `excessAmount` / `projectedAdvanceCredit` cleanly.
 * - Validates payment date when provided
 */
export function validatePartialPaymentRequest(params: {
  amount: number | string | null | undefined;
  totalCourseFee: number;
  currentTotalPaid: number;
  paymentDate?: string;
  allowExcess?: boolean;
}): PartialPaymentValidationResult {
  const parsed = parseStrictPaymentAmount(params.amount);
  if (!parsed.ok || parsed.amount === undefined) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      error: parsed.error || 'Please enter a valid whole Rupee amount (minimum ₹1).',
    };
  }

  const amountDec = new MoneyDecimal(parsed.amount);

  if (params.paymentDate !== undefined && !isValidPaymentDate(params.paymentDate)) {
    return {
      ok: false,
      code: 'INVALID_DATE',
      error: 'Please select a valid payment date (YYYY-MM-DD).',
    };
  }

  const courseFeeDec = new MoneyDecimal(Math.max(0, Number(params.totalCourseFee) || 0));
  const paidDec = new MoneyDecimal(Math.max(0, Number(params.currentTotalPaid) || 0));
  const rawRemaining = courseFeeDec.minus(paidDec);
  const remainingDec = rawRemaining.isNegative() ? new MoneyDecimal(0) : rawRemaining;

  if (!params.allowExcess) {
    if (remainingDec.lte(0)) {
      return {
        ok: false,
        code: 'ALREADY_PAID',
        error: 'All due fees for this student are already fully paid (Remaining Fee: ₹0).',
      };
    }

    if (amountDec.gt(remainingDec)) {
      return {
        ok: false,
        code: 'EXCEEDS_REMAINING',
        error: `Payment amount (₹${amountDec.toNumber().toLocaleString('en-IN')}) cannot exceed the remaining fee (₹${remainingDec.toNumber().toLocaleString('en-IN')}).`,
      };
    }
  }

  const projectedPaid = paidDec.plus(amountDec);
  const rawProjectedRemaining = courseFeeDec.minus(projectedPaid);
  const projectedRemaining = rawProjectedRemaining.isNegative()
    ? new MoneyDecimal(0)
    : rawProjectedRemaining;
  const projectedAdvanceCredit = rawProjectedRemaining.isNegative()
    ? rawProjectedRemaining.abs()
    : new MoneyDecimal(0);
  const excessAmount = amountDec.gt(remainingDec)
    ? amountDec.minus(remainingDec)
    : new MoneyDecimal(0);

  return {
    ok: true,
    amount: amountDec.toNumber(),
    projectedTotalPaid: projectedPaid.toNumber(),
    projectedRemainingFee: projectedRemaining.toNumber(),
    excessAmount: excessAmount.toNumber(),
    projectedAdvanceCredit: projectedAdvanceCredit.toNumber(),
  };
}

function toTimestampMs(val: string | Date | null | undefined): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Recalculates an authoritative unlimited partial-payment ledger from raw payment records
 * using arbitrary-precision decimal arithmetic (`MoneyDecimal`).
 *
 * - Supports unlimited transactions (1, 10, 100, 300, 500, 5000+) with zero hard cap
 * - Never overwrites or mutates input payment records
 * - Never deducts pending, rejected, failed, or cancelled payments
 * - Computes exact running `totalPaidAfter` and `balanceAfter` for every verified transaction
 */
export function computeStudentPaymentLedger<T extends LedgerPaymentInput>(params: {
  totalCourseFee: number;
  payments: T[];
}): StudentPaymentLedgerResult<T> {
  const courseFeeDec = new MoneyDecimal(Math.max(0, Number(params.totalCourseFee) || 0));

  // Deterministic chronological ordering: paymentDate ASC, then createdAt ASC, then id ASC
  const sortedAsc = params.payments.slice().sort((a, b) => {
    const dateCmp = String(a.paymentDate || '').localeCompare(String(b.paymentDate || ''));
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt);
    if (timeCmp !== 0) return timeCmp;
    return (a.id ?? 0) - (b.id ?? 0);
  });

  let cumulativePaidDec = new MoneyDecimal(0);
  let pendingDec = new MoneyDecimal(0);
  let verifiedCount = 0;
  let latestPayment: LatestPaymentInfo | null = null;

  const entriesChronological: ComputedLedgerEntry<T>[] = [];

  for (const payment of sortedAsc) {
    const amt = Number(payment.amount);
    const validAmt = Number.isFinite(amt) && amt > 0 ? amt : 0;

    if (isSuccessfulPaymentStatus(payment.status) && validAmt > 0) {
      verifiedCount += 1;
      cumulativePaidDec = cumulativePaidDec.plus(validAmt);
      const rawRem = courseFeeDec.minus(cumulativePaidDec);
      const remAfter = rawRem.isNegative() ? new MoneyDecimal(0) : rawRem;

      const totalPaidNum = cumulativePaidDec.toDecimalPlaces(2).toNumber();
      const remAfterNum = remAfter.toDecimalPlaces(2).toNumber();

      entriesChronological.push({
        payment,
        transactionIndex: verifiedCount,
        totalPaidAfter: totalPaidNum,
        balanceAfter: remAfterNum,
        countsTowardBalance: true,
      });

      latestPayment = {
        id: payment.id,
        receiptNo: payment.receiptNo,
        amount: validAmt,
        paymentDate: payment.paymentDate,
        paymentTime: payment.paymentTime,
        paymentMethod: payment.paymentMethod,
        totalPaidAfter: totalPaidNum,
        balanceAfter: remAfterNum,
      };
    } else {
      if (payment.status === 'pending' && validAmt > 0) {
        pendingDec = pendingDec.plus(validAmt);
      }
      entriesChronological.push({
        payment,
        transactionIndex: null,
        totalPaidAfter: null,
        balanceAfter: null,
        countsTowardBalance: false,
      });
    }
  }

  const rawFinalRemaining = courseFeeDec.minus(cumulativePaidDec);
  const finalRemainingDec = rawFinalRemaining.isNegative()
    ? new MoneyDecimal(0)
    : rawFinalRemaining;
  const advanceCreditDec = rawFinalRemaining.isNegative()
    ? rawFinalRemaining.abs()
    : new MoneyDecimal(0);

  const entriesNewestFirst = entriesChronological.slice().reverse();

  return {
    totalCourseFee: courseFeeDec.toDecimalPlaces(2).toNumber(),
    totalPaid: cumulativePaidDec.toDecimalPlaces(2).toNumber(),
    remainingFee: finalRemainingDec.toDecimalPlaces(2).toNumber(),
    advanceCredit: advanceCreditDec.toDecimalPlaces(2).toNumber(),
    pendingAmount: pendingDec.toDecimalPlaces(2).toNumber(),
    verifiedPaymentsCount: verifiedCount,
    totalTransactionsCount: sortedAsc.length,
    latestPayment,
    entriesNewestFirst,
    entriesChronological,
  };
}

/**
 * Generates a unique client-side idempotency token for a single payment submission attempt.
 */
export function createClientIdempotencyKey(prefix = 'pay'): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
