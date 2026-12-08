import { MoneyDecimal } from './financialCalculator.ts';

export interface FeeCycleRecord {
  id?: number;
  studentId: number;
  cycleMonth: string; // YYYY-MM
  dueDate: string; // YYYY-MM-DD
  feeAmount: number;
}

export interface FeeAdjustmentRecord {
  id?: number;
  studentId: number;
  type: 'discount' | 'extra_charge' | 'fee_change';
  amount: number;
  previousFee?: number | null;
  newFee?: number | null;
  reason: string;
  createdBy?: string;
  createdAt?: string | Date;
}

export interface PaymentRecord {
  id?: number;
  receiptNo?: string;
  studentId: number;
  amount: number;
  status: 'pending' | 'verified' | 'rejected' | 'failed' | 'cancelled';
  paymentDate: string; // YYYY-MM-DD
  paymentTime?: string;
  paymentMethod?: string;
  createdAt?: string | Date;
}

export interface StudentLatestPayment {
  id?: number;
  receiptNo?: string;
  amount: number;
  paymentDate: string;
  paymentTime?: string;
  paymentMethod?: string;
}

export interface StudentFeeSummary {
  totalCycleFees: number;
  totalDiscounts: number;
  totalExtraCharges: number;
  totalFeeDue: number;
  totalFeePaid: number;
  pendingVerificationAmount: number;
  remainingFee: number;
  advanceCredit: number;
  verifiedPaymentsCount: number;
  latestPayment: StudentLatestPayment | null;
  dueCyclesCount: number;
  nextDueDate: string;
  isDueOrOverdue: boolean;
}

/**
 * Returns the number of days in a given 1-indexed month/year.
 */
export function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

/**
 * Formats YYYY-MM-DD safely from UTC components.
 */
export function formatIsoDate(year: number, month1Based: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month1Based).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses YYYY-MM-DD into numeric year, 1-based month, day.
 */
export function parseIsoDate(iso: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/**
 * Computes the billing cycle due date for a target (year, month) given an admission day-of-month.
 * Clamps safely for shorter months (e.g. admission day 31 -> Feb 28 / Feb 29).
 */
export function getBillingDateForMonth(year: number, month1Based: number, admissionDay: number): string {
  const maxDay = daysInMonth(year, month1Based);
  const clampedDay = Math.min(admissionDay, maxDay);
  return formatIsoDate(year, month1Based, clampedDay);
}

/**
 * Generates any missing monthly fee cycles from `admissionDate` up to `asOfDate` (inclusive),
 * anchored to the exact admission day-of-month.
 *
 * Existing cycle months are NEVER duplicated or overwritten (preserving historical fee amounts
 * even after the Owner changes the student's monthlyFee).
 */
export function computeMissingFeeCycles(params: {
  studentId: number;
  admissionDate: string; // YYYY-MM-DD
  currentMonthlyFee: number;
  status: 'active' | 'inactive';
  existingCycles: Pick<FeeCycleRecord, 'cycleMonth'>[];
  asOfDate: string; // YYYY-MM-DD
}): Omit<FeeCycleRecord, 'id'>[] {
  const { studentId, admissionDate, currentMonthlyFee, status, existingCycles, asOfDate } = params;

  if (status !== 'active' || currentMonthlyFee <= 0) {
    return [];
  }

  const start = parseIsoDate(admissionDate);
  const end = parseIsoDate(asOfDate);

  if (admissionDate > asOfDate) {
    return [];
  }

  const existingMonthSet = new Set(existingCycles.map((c) => c.cycleMonth));
  const missing: Omit<FeeCycleRecord, 'id'>[] = [];

  let cursorYear = start.year;
  let cursorMonth = start.month;

  while (cursorYear < end.year || (cursorYear === end.year && cursorMonth <= end.month)) {
    const dueDate = getBillingDateForMonth(cursorYear, cursorMonth, start.day);
    if (dueDate <= asOfDate) {
      const cycleMonth = `${String(cursorYear).padStart(4, '0')}-${String(cursorMonth).padStart(2, '0')}`;
      if (!existingMonthSet.has(cycleMonth)) {
        missing.push({
          studentId,
          cycleMonth,
          dueDate,
          feeAmount: currentMonthlyFee,
        });
      }
    }

    cursorMonth += 1;
    if (cursorMonth > 12) {
      cursorMonth = 1;
      cursorYear += 1;
    }
  }

  return missing;
}

/**
 * Computes the next upcoming monthly billing date strictly after `asOfDate`.
 */
export function computeNextDueDate(admissionDate: string, asOfDate: string): string {
  const start = parseIsoDate(admissionDate);
  const now = parseIsoDate(asOfDate);

  if (admissionDate > asOfDate) {
    return admissionDate;
  }

  const currentMonthDue = getBillingDateForMonth(now.year, now.month, start.day);
  if (currentMonthDue > asOfDate) {
    return currentMonthDue;
  }

  const nextYear = now.month === 12 ? now.year + 1 : now.year;
  const nextMonth = now.month === 12 ? 1 : now.month + 1;
  return getBillingDateForMonth(nextYear, nextMonth, start.day);
}

/**
 * Calculates authoritative fee totals for a student.
 * CRITICAL: Only `verified` payments count toward `totalFeePaid`.
 * `pending` and `rejected` payments NEVER reduce `remainingFee`.
 */
export function calculateStudentFeeSummary(params: {
  admissionDate: string;
  cycles: Pick<FeeCycleRecord, 'feeAmount' | 'dueDate'>[];
  adjustments: Pick<FeeAdjustmentRecord, 'type' | 'amount'>[];
  payments: Array<
    Pick<PaymentRecord, 'amount' | 'status'> &
      Partial<Pick<PaymentRecord, 'id' | 'receiptNo' | 'paymentDate' | 'paymentTime' | 'paymentMethod' | 'createdAt'>>
  >;
  asOfDate: string;
}): StudentFeeSummary {
  const { admissionDate, cycles, adjustments, payments, asOfDate } = params;

  let totalCycleFeesDec = new MoneyDecimal(0);
  for (const c of cycles) {
    const val = Number(c.feeAmount);
    if (Number.isFinite(val) && val > 0) {
      totalCycleFeesDec = totalCycleFeesDec.plus(val);
    }
  }

  let totalDiscountsDec = new MoneyDecimal(0);
  let totalExtraChargesDec = new MoneyDecimal(0);
  for (const adj of adjustments) {
    const val = Number(adj.amount);
    if (!Number.isFinite(val) || val <= 0) continue;
    if (adj.type === 'discount') totalDiscountsDec = totalDiscountsDec.plus(val);
    if (adj.type === 'extra_charge') totalExtraChargesDec = totalExtraChargesDec.plus(val);
  }

  const rawFeeDue = totalCycleFeesDec.plus(totalExtraChargesDec).minus(totalDiscountsDec);
  const totalFeeDueDec = rawFeeDue.isNegative() ? new MoneyDecimal(0) : rawFeeDue;

  let totalFeePaidDec = new MoneyDecimal(0);
  let pendingVerificationDec = new MoneyDecimal(0);
  let verifiedPaymentsCount = 0;
  let latestVerified: (typeof payments)[number] | null = null;

  for (const p of payments) {
    const val = Number(p.amount);
    if (!Number.isFinite(val) || val <= 0) continue;
    if (p.status === 'verified') {
      totalFeePaidDec = totalFeePaidDec.plus(val);
      verifiedPaymentsCount += 1;

      if (!latestVerified) {
        latestVerified = p;
      } else {
        const curDate = String(p.paymentDate || '');
        const bestDate = String(latestVerified.paymentDate || '');
        const dateCmp = curDate.localeCompare(bestDate);
        if (dateCmp > 0) {
          latestVerified = p;
        } else if (dateCmp === 0) {
          const curTs = p.createdAt ? Date.parse(String(p.createdAt)) || 0 : 0;
          const bestTs = latestVerified.createdAt ? Date.parse(String(latestVerified.createdAt)) || 0 : 0;
          if (curTs > bestTs || (curTs === bestTs && (p.id ?? 0) > (latestVerified.id ?? 0))) {
            latestVerified = p;
          }
        }
      }
    } else if (p.status === 'pending') {
      pendingVerificationDec = pendingVerificationDec.plus(val);
    }
    // Note: 'rejected', 'failed', and 'cancelled' payments NEVER deduct from remainingFee
  }

  const rawRemaining = totalFeeDueDec.minus(totalFeePaidDec);
  const remainingFeeDec = rawRemaining.isNegative() ? new MoneyDecimal(0) : rawRemaining;
  const advanceCreditDec = rawRemaining.isNegative() ? rawRemaining.abs() : new MoneyDecimal(0);
  const nextDueDate = computeNextDueDate(admissionDate, asOfDate);

  const totalCycleFees = totalCycleFeesDec.toDecimalPlaces(2).toNumber();
  const totalDiscounts = totalDiscountsDec.toDecimalPlaces(2).toNumber();
  const totalExtraCharges = totalExtraChargesDec.toDecimalPlaces(2).toNumber();
  const totalFeeDue = totalFeeDueDec.toDecimalPlaces(2).toNumber();
  const totalFeePaid = totalFeePaidDec.toDecimalPlaces(2).toNumber();
  const pendingVerificationAmount = pendingVerificationDec.toDecimalPlaces(2).toNumber();
  const remainingFee = remainingFeeDec.toDecimalPlaces(2).toNumber();
  const advanceCredit = advanceCreditDec.toDecimalPlaces(2).toNumber();

  const latestPayment: StudentLatestPayment | null = latestVerified
    ? {
        id: latestVerified.id,
        receiptNo: latestVerified.receiptNo,
        amount: Number(latestVerified.amount),
        paymentDate: latestVerified.paymentDate || asOfDate,
        paymentTime: latestVerified.paymentTime,
        paymentMethod: latestVerified.paymentMethod,
      }
    : null;

  return {
    totalCycleFees,
    totalDiscounts,
    totalExtraCharges,
    totalFeeDue,
    totalFeePaid,
    pendingVerificationAmount,
    remainingFee,
    advanceCredit,
    verifiedPaymentsCount,
    latestPayment,
    dueCyclesCount: cycles.length,
    nextDueDate,
    isDueOrOverdue: remainingFee > 0,
  };
}

/**
 * Generates an upcoming 6-month smart fee calendar schedule for display.
 */
export function buildSmartFeeCalendar(
  admissionDate: string,
  monthlyFee: number,
  existingCycles: FeeCycleRecord[],
  asOfDate: string,
  monthsAhead = 4
): Array<{ cycleMonth: string; dueDate: string; feeAmount: number; state: 'generated' | 'upcoming' }> {
  const start = parseIsoDate(admissionDate);
  const now = parseIsoDate(asOfDate);
  const existingMap = new Map(existingCycles.map((c) => [c.cycleMonth, c]));

  const items: Array<{ cycleMonth: string; dueDate: string; feeAmount: number; state: 'generated' | 'upcoming' }> =
    existingCycles
      .slice()
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map((c) => ({
        cycleMonth: c.cycleMonth,
        dueDate: c.dueDate,
        feeAmount: c.feeAmount,
        state: 'generated' as const,
      }));

  let cursorYear = now.year;
  let cursorMonth = now.month;

  for (let i = 0; i < monthsAhead + 1; i++) {
    const cycleMonth = `${String(cursorYear).padStart(4, '0')}-${String(cursorMonth).padStart(2, '0')}`;
    const dueDate = getBillingDateForMonth(cursorYear, cursorMonth, start.day);
    if (!existingMap.has(cycleMonth) && dueDate >= admissionDate) {
      items.push({
        cycleMonth,
        dueDate,
        feeAmount: monthlyFee,
        state: 'upcoming',
      });
    }
    cursorMonth += 1;
    if (cursorMonth > 12) {
      cursorMonth = 1;
      cursorYear += 1;
    }
  }

  return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/**
 * Normalizes a 10-digit Indian mobile number (strips +91, spaces, hyphens).
 */
export function normalizeMobile(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Validates that a normalized mobile number is a valid 10-digit Indian mobile number.
 */
export function isValidIndianMobile(mobile: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizeMobile(mobile));
}
