import { parseStrictPaymentAmount, validatePartialPaymentRequest } from './paymentLedger.ts';

/**
 * Existing PhonePe recipient UPI details decoded verbatim from the Owner's
 * Bank of Baroda PhonePe QR (`AccountQRCodeBank_Of_Baroda_-_6826_LIGHT_THEME_130db7e2.png`).
 * Preserved unchanged unless overridden via server environment variable `OWNER_UPI_ID`.
 */
export const DEFAULT_OWNER_UPI_ID = '123456789pksp@ybl';
export const DEFAULT_OWNER_UPI_NAME = 'GUDDU SIR';
export const DEFAULT_UPI_MC = '0000';
export const DEFAULT_UPI_MODE = '02';
export const DEFAULT_UPI_PURPOSE = '00';

export interface DynamicUpiQrRequestParams {
  recipientUpiId?: string;
  recipientName?: string;
  amount: number | string;
  totalCourseFee: number;
  currentTotalPaid: number;
  studentCode: string;
  studentName: string;
  requestRef?: string;
}

export interface BuiltDynamicUpiUriResult {
  ok: boolean;
  code?: 'INVALID_AMOUNT' | 'ALREADY_PAID' | 'EXCEEDS_REMAINING' | 'INVALID_UPI_ID';
  error?: string;
  amount?: number;
  formattedAmount?: string;
  requestRef?: string;
  recipientUpiId?: string;
  recipientName?: string;
  upiUri?: string;
  projectedTotalPaid?: number;
  projectedRemainingFee?: number;
}

/**
 * Validates standard NPCI UPI VPA format (e.g. `123456789pksp@ybl`).
 */
export function isValidUpiId(vpa: string): boolean {
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/.test(vpa.trim());
}

/**
 * Generates a unique, human-readable transaction reference (`tr`) per payment request
 * so every QR code generated is distinct even for the same student and amount.
 */
export function generatePaymentRequestRef(now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  let suffix = '';
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    suffix = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  } else {
    suffix = Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, '0');
  }
  return `REQ${yyyy}${mm}${dd}${suffix}`;
}

/**
 * Sanitizes UPI transaction note (`tn`) to alphanumeric + safe punctuation within NPCI 50-char limit.
 */
export function sanitizeUpiTransactionNote(studentCode: string, studentName: string, requestRef: string): string {
  const cleanCode = studentCode.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 18);
  const cleanName = studentName.replace(/[^a-zA-Z0-9 ]/g, '').trim().slice(0, 20);
  const raw = `Fee ${cleanCode} ${cleanName} ${requestRef.slice(-6)}`.replace(/\s+/g, ' ').trim();
  return raw.slice(0, 50);
}

/**
 * Builds a valid, exact-amount NPCI UPI payment URI (`upi://pay?...`) dynamically
 * from the validated fee amount and the Owner's existing PhonePe recipient details.
 *
 * - Never uses a hardcoded or default payment amount (e.g. ₹300)
 * - Strictly rejects amounts <= 0, non-integers, formatted strings ("₹500"),
 *   already-paid accounts (remaining ₹0), or amounts greater than remainingFee
 * - Encodes exact amount as `am=<amount>.00` and `cu=INR` with a unique `tr` per request
 */
export function buildDynamicUpiPaymentUri(params: DynamicUpiQrRequestParams): BuiltDynamicUpiUriResult {
  const recipientUpiId = (params.recipientUpiId || DEFAULT_OWNER_UPI_ID).trim();
  if (!isValidUpiId(recipientUpiId)) {
    return {
      ok: false,
      code: 'INVALID_UPI_ID',
      error: 'Configured recipient UPI ID is invalid.',
    };
  }

  // Strictly enforce 1 <= amount <= remainingFee (allowExcess: false)
  const check = validatePartialPaymentRequest({
    amount: params.amount,
    totalCourseFee: params.totalCourseFee,
    currentTotalPaid: params.currentTotalPaid,
    allowExcess: false,
  });

  if (!check.ok || check.amount === undefined) {
    return {
      ok: false,
      code: (check.code as BuiltDynamicUpiUriResult['code']) || 'INVALID_AMOUNT',
      error: check.error || 'Please enter a valid payment amount within the remaining fee.',
    };
  }

  const recipientName = (params.recipientName || DEFAULT_OWNER_UPI_NAME).trim() || DEFAULT_OWNER_UPI_NAME;
  const requestRef = (params.requestRef || generatePaymentRequestRef()).trim().toUpperCase().slice(0, 35);
  const formattedAmount = `${check.amount}.00`;
  const note = sanitizeUpiTransactionNote(params.studentCode, params.studentName, requestRef);

  const query = new URLSearchParams();
  query.set('pa', recipientUpiId);
  query.set('pn', recipientName);
  query.set('am', formattedAmount);
  query.set('cu', 'INR');
  query.set('tr', requestRef);
  query.set('tn', note);
  query.set('mc', DEFAULT_UPI_MC);
  query.set('mode', DEFAULT_UPI_MODE);
  query.set('purpose', DEFAULT_UPI_PURPOSE);

  // Use %20 for spaces for maximum compatibility across PhonePe, Google Pay, Paytm, and BHIM
  const encodedQuery = query.toString().replace(/\+/g, '%20');

  return {
    ok: true,
    amount: check.amount,
    formattedAmount,
    requestRef,
    recipientUpiId,
    recipientName,
    upiUri: `upi://pay?${encodedQuery}`,
    projectedTotalPaid: check.projectedTotalPaid,
    projectedRemainingFee: check.projectedRemainingFee,
  };
}

/**
 * Enforces exact amount match during Owner verification:
 * Verified Bank/PhonePe received amount MUST exactly equal the requested payment amount
 * before marking the transaction verified/successful.
 */
export function validateVerifiedAmountMatchesRequest(params: {
  requestedAmount: number;
  verifiedAmountInput: unknown;
}): {
  ok: boolean;
  code?: 'INVALID_AMOUNT' | 'AMOUNT_MISMATCH';
  amount?: number;
  error?: string;
} {
  const parsed = parseStrictPaymentAmount(params.verifiedAmountInput);
  if (!parsed.ok || parsed.amount === undefined) {
    return {
      ok: false,
      code: 'INVALID_AMOUNT',
      error: parsed.error || 'Please enter the exact actual amount received in Bank / PhonePe (minimum ₹1).',
    };
  }

  if (parsed.amount !== params.requestedAmount) {
    return {
      ok: false,
      code: 'AMOUNT_MISMATCH',
      amount: parsed.amount,
      error: `Amount mismatch: Requested ₹${params.requestedAmount.toLocaleString('en-IN')}, but Bank / PhonePe received ₹${parsed.amount.toLocaleString('en-IN')}. The verified amount must exactly match the requested amount before marking this payment successful. Reject this request and record the actual received amount separately.`,
    };
  }

  return {
    ok: true,
    amount: parsed.amount,
  };
}

export type UpiAppId = 'phonepe' | 'gpay' | 'paytm' | 'other_upi';

export interface UpiPaymentAppOption {
  id: UpiAppId;
  name: string;
  shortName: string;
  subtitle: string;
  paymentMethodLabel: string;
  androidPackage: string | null;
}

export const UPI_PAYMENT_APPS: readonly UpiPaymentAppOption[] = [
  {
    id: 'phonepe',
    name: 'PhonePe',
    shortName: 'PhonePe',
    subtitle: 'Instant UPI App',
    paymentMethodLabel: 'PhonePe UPI',
    androidPackage: 'com.phonepe.app',
  },
  {
    id: 'gpay',
    name: 'Google Pay (GPay)',
    shortName: 'Google Pay',
    subtitle: 'Fast UPI Transfer',
    paymentMethodLabel: 'Google Pay (GPay)',
    androidPackage: 'com.google.android.apps.nbu.paisa.user',
  },
  {
    id: 'paytm',
    name: 'Paytm',
    shortName: 'Paytm',
    subtitle: 'UPI & Bank Pay',
    paymentMethodLabel: 'Paytm UPI',
    androidPackage: 'net.one97.paytm',
  },
  {
    id: 'other_upi',
    name: 'Other UPI Apps',
    shortName: 'Other UPI',
    subtitle: 'BHIM, Amazon Pay, Bank UPI',
    paymentMethodLabel: 'UPI App',
    androidPackage: null,
  },
] as const;

export function getUpiAppOption(appId?: string | null): UpiPaymentAppOption | null {
  if (!appId) return null;
  return UPI_PAYMENT_APPS.find((item) => item.id === appId) || null;
}

export function getUpiPaymentMethodLabel(appId?: string | null, hasRequestRef = true): string {
  const found = getUpiAppOption(appId);
  if (found) return found.paymentMethodLabel;
  return hasRequestRef ? 'Dynamic UPI QR' : 'PhonePe QR';
}

export interface FeeAmountPreset {
  amount: number;
  label: string;
  tag: 'monthly' | 'full' | 'standard';
}

export const STANDARD_FEE_PRESETS = [300, 500, 1000, 2000, 2500, 5000] as const;

/**
 * Dynamically builds the list of available fee payment amounts for a student.
 * - Includes standard amounts (₹300, ₹500, ₹1,000, etc.), the student's owner-configured
 *   monthly fee, and the student's Full Remaining Fee.
 * - Strictly filters every option to `1 <= amount <= remainingFee` so an invalid/excess
 *   amount is never offered.
 * - Deduplicates amounts while prioritizing semantic tags (`full`, `monthly`, `standard`).
 */
export function buildAvailableFeeAmountPresets(params: {
  remainingFee: number;
  monthlyFee?: number | null;
  basePresets?: readonly number[];
}): FeeAmountPreset[] {
  const remaining = Math.floor(Number(params.remainingFee) || 0);
  if (remaining <= 0) return [];

  const monthly = Math.floor(Number(params.monthlyFee) || 0);
  const baseList = params.basePresets && params.basePresets.length > 0 ? params.basePresets : STANDARD_FEE_PRESETS;

  const byAmount = new Map<number, FeeAmountPreset>();

  for (const raw of baseList) {
    const amt = Math.floor(Number(raw) || 0);
    if (amt >= 1 && amt <= remaining && !byAmount.has(amt)) {
      byAmount.set(amt, {
        amount: amt,
        label: `₹${amt.toLocaleString('en-IN')}`,
        tag: 'standard',
      });
    }
  }

  if (monthly >= 1 && monthly <= remaining) {
    byAmount.set(monthly, {
      amount: monthly,
      label: monthly === remaining ? 'Full & Monthly Fee' : 'Monthly Fee',
      tag: monthly === remaining ? 'full' : 'monthly',
    });
  }

  // Always include the exact full remaining fee if > 0
  byAmount.set(remaining, {
    amount: remaining,
    label: monthly === remaining ? 'Full Remaining (1 Month)' : 'Full Remaining',
    tag: 'full',
  });

  return Array.from(byAmount.values()).sort((a, b) => a.amount - b.amount);
}

export interface AppSpecificUpiLinks {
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

/**
 * Derives secure, app-specific UPI deep links from a validated NPCI `upi://pay?...` URI.
 * Every link strictly preserves the exact `pa`, `pn`, `am`, `cu`, `tr`, `tn`, `mc`, `mode`, `purpose`
 * query parameters from the backend-generated payment request.
 */
export function buildAppSpecificUpiLinks(upiUri: string): AppSpecificUpiLinks | null {
  const trimmed = upiUri.trim();
  if (!trimmed.startsWith('upi://pay?')) return null;

  const rawQuery = trimmed.slice('upi://pay?'.length);
  if (!rawQuery) return null;

  // Validate required parameters exist and are non-empty
  const params = new URLSearchParams(rawQuery);
  const pa = params.get('pa')?.trim() || '';
  const am = params.get('am')?.trim() || '';
  const cu = params.get('cu')?.trim() || '';
  const tr = params.get('tr')?.trim() || '';
  if (!isValidUpiId(pa) || !/^\d+(\.\d{2})?$/.test(am) || cu !== 'INR' || !tr) {
    return null;
  }

  return {
    phonepe: `phonepe://pay?${rawQuery}`,
    gpay: `tez://upi/pay?${rawQuery}`,
    paytm: `paytmmp://pay?${rawQuery}`,
    other_upi: `upi://pay?${rawQuery}`,
    androidIntent: {
      phonepe: `intent://pay?${rawQuery}#Intent;scheme=phonepe;package=com.phonepe.app;end`,
      gpay: `intent://upi/pay?${rawQuery}#Intent;scheme=tez;package=com.google.android.apps.nbu.paisa.user;end`,
      paytm: `intent://pay?${rawQuery}#Intent;scheme=paytmmp;package=net.one97.paytm;end`,
      other_upi: `upi://pay?${rawQuery}`,
    },
  };
}

