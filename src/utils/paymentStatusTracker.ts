import type { PaymentItem } from '../types';
import type { Language } from './i18n';

export interface PendingPaymentsSummary {
  pendingCount: number;
  pendingTotalAmount: number;
  hasPending: boolean;
}

export interface PaymentStatusDisplay {
  tone: 'pending' | 'verified' | 'rejected';
  badgeLabel: string;
  helperText: string;
}

/**
 * Summarizes payments currently awaiting owner approval (`status === 'pending'`).
 */
export function summarizePendingPayments(
  payments: ReadonlyArray<Pick<PaymentItem, 'status' | 'amount'>>
): PendingPaymentsSummary {
  let pendingCount = 0;
  let pendingTotalAmount = 0;

  for (const p of payments) {
    if (p.status === 'pending') {
      pendingCount += 1;
      pendingTotalAmount += Math.max(0, Number(p.amount) || 0);
    }
  }

  return {
    pendingCount,
    pendingTotalAmount,
    hasPending: pendingCount > 0,
  };
}

/**
 * Compares previous and newly fetched payment snapshots to detect transactions
 * that transitioned automatically from `pending` -> `verified`.
 */
export function detectNewlyVerifiedPayments<T extends Pick<PaymentItem, 'id' | 'status'>>(
  previousPayments: ReadonlyArray<Pick<PaymentItem, 'id' | 'status'>>,
  nextPayments: ReadonlyArray<T>
): T[] {
  if (previousPayments.length === 0 || nextPayments.length === 0) return [];

  const prevStatusById = new Map<number, string>();
  for (const prev of previousPayments) {
    prevStatusById.set(prev.id, prev.status);
  }

  const newlyVerified: T[] = [];
  for (const next of nextPayments) {
    if (next.status === 'verified' && prevStatusById.get(next.id) === 'pending') {
      newlyVerified.push(next);
    }
  }

  return newlyVerified;
}

/**
 * Returns crisp, consistent status badge metadata for every payment state.
 * Always displays 'Awaiting Verification' clearly for pending payments.
 */
export function getPaymentStatusDisplay(
  status: PaymentItem['status'] | string,
  language: Language = 'en'
): PaymentStatusDisplay {
  if (status === 'verified') {
    const labelByLang: Record<Language, string> = {
      en: 'Verified',
      hi: 'Verified · सत्यापित',
      bho: 'Verified · सत्यापित',
      mai: 'Verified · सत्यापित',
    };
    const helperByLang: Record<Language, string> = {
      en: 'Approved by owner & credited',
      hi: 'संचालक द्वारा सत्यापित व फीस में जुड़ा',
      bho: 'संचालक द्वारा जाँचल गइल',
      mai: 'संचालक द्वारा सत्यापित',
    };
    return {
      tone: 'verified',
      badgeLabel: labelByLang[language] || 'Verified',
      helperText: helperByLang[language] || 'Approved by owner & credited',
    };
  }

  if (status === 'pending') {
    const labelByLang: Record<Language, string> = {
      en: 'Awaiting Verification',
      hi: 'Awaiting Verification · सत्यापन लंबित',
      bho: 'Awaiting Verification · जाँच बाकी बा',
      mai: 'Awaiting Verification · सत्यापन बाकी',
    };
    const helperByLang: Record<Language, string> = {
      en: 'Pending owner approval',
      hi: 'संचालक के सत्यापन की प्रतीक्षा में',
      bho: 'संचालक के मंजूरी के इंतजार में',
      mai: 'संचालक केर स्वीकृति केर प्रतीक्षा में',
    };
    return {
      tone: 'pending',
      badgeLabel: labelByLang[language] || 'Awaiting Verification',
      helperText: helperByLang[language] || 'Pending owner approval',
    };
  }

  const normalizedLabel =
    status === 'rejected'
      ? language === 'en'
        ? 'Rejected'
        : 'Rejected · अस्वीकृत'
      : status.charAt(0).toUpperCase() + status.slice(1);

  return {
    tone: 'rejected',
    badgeLabel: normalizedLabel,
    helperText: 'Not credited to fee balance',
  };
}

/**
 * Determines the optimal automatic polling interval (ms) for live payment verification updates.
 * - Pauses completely (`null`) when the browser tab is hidden.
 * - Polls every 6 seconds when any payment is `pending` so verification updates automatically.
 * - Polls every 20 seconds when viewing the Payment History tab without pending items.
 */
export function computeAutoRefreshIntervalMs(params: {
  hasPendingPayments: boolean;
  isViewingHistory: boolean;
  isDocumentVisible: boolean;
}): number | null {
  if (!params.isDocumentVisible) return null;
  if (params.hasPendingPayments) return 6000;
  if (params.isViewingHistory) return 20000;
  return null;
}
