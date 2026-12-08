import type { StudentWithSummary } from '../types.ts';
import { normalizeMobile } from './feeEngine.ts';

export type ParentDashboardViewMode = 'empty' | 'cards' | 'child_detail';

export interface ParentFamilySummary {
  totalChildren: number;
  activeChildren: number;
  totalMonthlyFee: number;
  totalRemainingFee: number;
  totalPendingVerificationAmount: number;
  childrenWithPendingPayments: number;
}

export interface ParentViewResolution {
  mode: ParentDashboardViewMode;
  activeChild: StudentWithSummary | null;
}

/**
 * Strictly checks whether a student record belongs to the verified parent mobile number.
 * Uses normalized 10-digit Indian mobile numbers so formatting differences never cause false mismatches
 * and empty/invalid mobiles can never match.
 */
export function isChildOwnedByParent(
  studentParentMobile: string | null | undefined,
  verifiedParentMobile: string | null | undefined
): boolean {
  const a = normalizeMobile(String(studentParentMobile || ''));
  const b = normalizeMobile(String(verifiedParentMobile || ''));
  return a.length === 10 && a === b;
}

/**
 * Orders children consistently for the Student ID Cards screen:
 * Active students first, then ordered by studentCode / ID ascending so each child's card
 * stays in a predictable, familiar position across refreshes.
 */
export function sortChildrenForIdCards(
  children: ReadonlyArray<StudentWithSummary>
): StudentWithSummary[] {
  return [...children].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'active' ? -1 : 1;
    }
    const codeCompare = a.studentCode.localeCompare(b.studentCode, 'en', { numeric: true });
    if (codeCompare !== 0) return codeCompare;
    return a.id - b.id;
  });
}

/**
 * Computes aggregate family totals for the Parent ID Cards header without ever merging
 * individual children's separate ledgers or fee summaries.
 */
export function summarizeParentFamily(
  children: ReadonlyArray<StudentWithSummary>
): ParentFamilySummary {
  let activeChildren = 0;
  let totalMonthlyFee = 0;
  let totalRemainingFee = 0;
  let totalPendingVerificationAmount = 0;
  let childrenWithPendingPayments = 0;

  for (const child of children) {
    if (child.status === 'active') activeChildren += 1;
    totalMonthlyFee += Math.max(0, Number(child.monthlyFee || 0));
    totalRemainingFee += Math.max(0, Number(child.feeSummary?.remainingFee || 0));
    const pendingAmt = Math.max(0, Number(child.feeSummary?.pendingVerificationAmount || 0));
    totalPendingVerificationAmount += pendingAmt;
    if (pendingAmt > 0 || (child.payments || []).some((p) => p.status === 'pending')) {
      childrenWithPendingPayments += 1;
    }
  }

  return {
    totalChildren: children.length,
    activeChildren,
    totalMonthlyFee,
    totalRemainingFee,
    totalPendingVerificationAmount,
    childrenWithPendingPayments,
  };
}

/**
 * Pure state machine deciding whether the Parent Dashboard shows:
 * - 'empty': 0 registered children linked to this mobile
 * - 'cards': the list of separate Student ID Cards (default landing screen after login!)
 * - 'child_detail': an individual child's isolated dashboard when selected
 */
export function resolveParentViewState(
  children: ReadonlyArray<StudentWithSummary>,
  selectedChildId: number | null
): ParentViewResolution {
  if (children.length === 0) {
    return { mode: 'empty', activeChild: null };
  }
  if (selectedChildId !== null) {
    const matched = children.find((c) => c.id === selectedChildId) ?? null;
    if (matched) {
      return { mode: 'child_detail', activeChild: matched };
    }
  }
  return { mode: 'cards', activeChild: null };
}
