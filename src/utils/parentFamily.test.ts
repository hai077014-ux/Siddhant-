import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isChildOwnedByParent,
  resolveParentViewState,
  sortChildrenForIdCards,
  summarizeParentFamily,
} from './parentFamily.ts';
import type { StudentWithSummary } from '../types.ts';

function makeChild(overrides: Partial<StudentWithSummary> & { id: number; studentCode: string; studentName: string }): StudentWithSummary {
  return {
    id: overrides.id,
    studentCode: overrides.studentCode,
    studentName: overrides.studentName,
    fatherName: overrides.fatherName ?? 'Ramesh Kumar',
    parentMobile: overrides.parentMobile ?? '7372035506',
    altMobile: null,
    village: overrides.village ?? 'Sagar churaman',
    className: overrides.className ?? 'Class 10th',
    monthlyFee: overrides.monthlyFee ?? 500,
    admissionDate: overrides.admissionDate ?? '2026-08-01',
    photoUrl: overrides.photoUrl ?? null,
    status: overrides.status ?? 'active',
    preferredLanguage: 'hi',
    callConsent: true,
    createdAt: '2026-08-01T09:00:00.000Z',
    feeSummary: overrides.feeSummary ?? {
      totalCycleFees: 1000,
      totalDiscounts: 0,
      totalExtraCharges: 0,
      totalFeeDue: 1000,
      totalFeePaid: 500,
      pendingVerificationAmount: 0,
      remainingFee: 500,
      advanceCredit: 0,
      verifiedPaymentsCount: 1,
      latestPayment: null,
      dueCyclesCount: 2,
      nextDueDate: '2026-12-01',
      isDueOrOverdue: true,
    },
    payments: overrides.payments ?? [],
  };
}

test('isChildOwnedByParent enforces strict 10-digit Indian mobile match and rejects empty/mismatched numbers', () => {
  assert.equal(isChildOwnedByParent('7372035506', '+91 73720 35506'), true);
  assert.equal(isChildOwnedByParent('7372035506', '9876543210'), false);
  assert.equal(isChildOwnedByParent('', ''), false);
  assert.equal(isChildOwnedByParent(null, '7372035506'), false);
});

test('resolveParentViewState handles 0 children, default cards list for 1 or 3 children, and isolated child detail', () => {
  assert.deepEqual(resolveParentViewState([], null), { mode: 'empty', activeChild: null });
  assert.deepEqual(resolveParentViewState([], 42), { mode: 'empty', activeChild: null });

  const c1 = makeChild({ id: 1, studentCode: 'STU-2026-0001', studentName: 'Aarav Kumar' });
  const c2 = makeChild({ id: 2, studentCode: 'STU-2026-0002', studentName: 'Ananya Kumari' });
  const c3 = makeChild({ id: 3, studentCode: 'STU-2026-0003', studentName: 'Rohan Kumar' });

  // Single child still lands on 'cards' first until tapped
  assert.equal(resolveParentViewState([c1], null).mode, 'cards');
  // 3 children lands on 'cards' until one card is clicked
  assert.equal(resolveParentViewState([c1, c2, c3], null).mode, 'cards');

  // Clicking Child 2 isolates ONLY Child 2
  const detail = resolveParentViewState([c1, c2, c3], 2);
  assert.equal(detail.mode, 'child_detail');
  assert.equal(detail.activeChild?.id, 2);
  assert.equal(detail.activeChild?.studentName, 'Ananya Kumari');

  // Stale/deleted selectedChildId falls back safely to 'cards'
  assert.equal(resolveParentViewState([c1, c2, c3], 999).mode, 'cards');
});

test('sortChildrenForIdCards places active children first and orders deterministically by Student ID', () => {
  const inactiveOld = makeChild({ id: 1, studentCode: 'STU-2026-0001', studentName: 'Inactive Sibling', status: 'inactive' });
  const activeThird = makeChild({ id: 3, studentCode: 'STU-2026-0010', studentName: 'Third Sibling', status: 'active' });
  const activeFirst = makeChild({ id: 2, studentCode: 'STU-2026-0002', studentName: 'First Sibling', status: 'active' });

  const sorted = sortChildrenForIdCards([inactiveOld, activeThird, activeFirst]);
  assert.deepEqual(
    sorted.map((c) => c.studentCode),
    ['STU-2026-0002', 'STU-2026-0010', 'STU-2026-0001']
  );
});

test('summarizeParentFamily aggregates 3 siblings accurately while keeping individual balances independent', () => {
  const c1 = makeChild({
    id: 1,
    studentCode: 'STU-2026-0001',
    studentName: 'Child One',
    monthlyFee: 500,
    feeSummary: {
      totalCycleFees: 1500,
      totalDiscounts: 0,
      totalExtraCharges: 0,
      totalFeeDue: 1500,
      totalFeePaid: 1000,
      pendingVerificationAmount: 500,
      remainingFee: 500,
      verifiedPaymentsCount: 2,
      latestPayment: null,
      dueCyclesCount: 3,
      nextDueDate: '2026-12-01',
      isDueOrOverdue: true,
    },
  });
  const c2 = makeChild({
    id: 2,
    studentCode: 'STU-2026-0002',
    studentName: 'Child Two',
    monthlyFee: 600,
    feeSummary: {
      totalCycleFees: 1200,
      totalDiscounts: 0,
      totalExtraCharges: 0,
      totalFeeDue: 1200,
      totalFeePaid: 1200,
      pendingVerificationAmount: 0,
      remainingFee: 0,
      verifiedPaymentsCount: 2,
      latestPayment: null,
      dueCyclesCount: 2,
      nextDueDate: '2026-12-01',
      isDueOrOverdue: false,
    },
  });
  const c3 = makeChild({
    id: 3,
    studentCode: 'STU-2026-0003',
    studentName: 'Child Three',
    monthlyFee: 400,
    status: 'inactive',
    feeSummary: {
      totalCycleFees: 800,
      totalDiscounts: 0,
      totalExtraCharges: 0,
      totalFeeDue: 800,
      totalFeePaid: 0,
      pendingVerificationAmount: 0,
      remainingFee: 800,
      verifiedPaymentsCount: 0,
      latestPayment: null,
      dueCyclesCount: 2,
      nextDueDate: '2026-12-01',
      isDueOrOverdue: true,
    },
  });

  const summary = summarizeParentFamily([c1, c2, c3]);
  assert.equal(summary.totalChildren, 3);
  assert.equal(summary.activeChildren, 2);
  assert.equal(summary.totalMonthlyFee, 1500);
  assert.equal(summary.totalRemainingFee, 1300);
  assert.equal(summary.totalPendingVerificationAmount, 500);
  assert.equal(summary.childrenWithPendingPayments, 1);
});
