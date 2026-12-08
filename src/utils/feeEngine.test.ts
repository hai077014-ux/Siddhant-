import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMissingFeeCycles,
  calculateStudentFeeSummary,
  computeNextDueDate,
  getBillingDateForMonth,
  normalizeMobile,
  isValidIndianMobile,
} from './feeEngine';

test('generates monthly fee cycles anchored to admission day (21st of each month)', () => {
  const cycles = computeMissingFeeCycles({
    studentId: 1,
    admissionDate: '2026-08-21',
    currentMonthlyFee: 500,
    status: 'active',
    existingCycles: [],
    asOfDate: '2026-11-21',
  });

  assert.equal(cycles.length, 4);
  assert.deepEqual(
    cycles.map((c) => ({ m: c.cycleMonth, d: c.dueDate, f: c.feeAmount })),
    [
      { m: '2026-08', d: '2026-08-21', f: 500 },
      { m: '2026-09', d: '2026-09-21', f: 500 },
      { m: '2026-10', d: '2026-10-21', f: 500 },
      { m: '2026-11', d: '2026-11-21', f: 500 },
    ]
  );
});

test('does not generate cycle before anniversary day of current month', () => {
  const cycles = computeMissingFeeCycles({
    studentId: 1,
    admissionDate: '2026-08-21',
    currentMonthlyFee: 500,
    status: 'active',
    existingCycles: [],
    asOfDate: '2026-11-20',
  });

  assert.equal(cycles.length, 3);
  assert.equal(cycles[cycles.length - 1].dueDate, '2026-10-21');
  assert.equal(computeNextDueDate('2026-08-21', '2026-11-20'), '2026-11-21');
});

test('clamps month-end admission dates cleanly (31st -> Feb 28 / Apr 30)', () => {
  assert.equal(getBillingDateForMonth(2026, 2, 31), '2026-02-28');
  assert.equal(getBillingDateForMonth(2028, 2, 31), '2028-02-29'); // leap year
  assert.equal(getBillingDateForMonth(2026, 4, 31), '2026-04-30');
});

test('prevents duplicate cycles and preserves old monthly fee when fee changes', () => {
  const existing = [
    { studentId: 1, cycleMonth: '2026-09', dueDate: '2026-09-21', feeAmount: 500 },
    { studentId: 1, cycleMonth: '2026-10', dueDate: '2026-10-21', feeAmount: 500 },
  ];

  // Owner updates monthlyFee from 500 to 650 before November cycle
  const newlyGenerated = computeMissingFeeCycles({
    studentId: 1,
    admissionDate: '2026-09-21',
    currentMonthlyFee: 650,
    status: 'active',
    existingCycles: existing,
    asOfDate: '2026-11-21',
  });

  assert.equal(newlyGenerated.length, 1);
  assert.equal(newlyGenerated[0].cycleMonth, '2026-11');
  assert.equal(newlyGenerated[0].feeAmount, 650);

  const allCycles = [...existing, ...newlyGenerated];
  const summary = calculateStudentFeeSummary({
    admissionDate: '2026-09-21',
    cycles: allCycles,
    adjustments: [],
    payments: [],
    asOfDate: '2026-11-21',
  });

  // 500 + 500 + 650 = 1650 (old records unchanged!)
  assert.equal(summary.totalFeeDue, 1650);
  assert.equal(summary.remainingFee, 1650);
});

test('partial payment only reduces remaining balance after verified status (never pending/rejected)', () => {
  const cycles = [{ feeAmount: 500, dueDate: '2026-11-21' }];

  // Pending ₹200 payment MUST NOT reduce remaining balance
  const beforeVerify = calculateStudentFeeSummary({
    admissionDate: '2026-11-21',
    cycles,
    adjustments: [],
    payments: [{ amount: 200, status: 'pending' }],
    asOfDate: '2026-11-21',
  });
  assert.equal(beforeVerify.totalFeeDue, 500);
  assert.equal(beforeVerify.totalFeePaid, 0);
  assert.equal(beforeVerify.pendingVerificationAmount, 200);
  assert.equal(beforeVerify.remainingFee, 500);

  // After Owner verifies ₹200 payment
  const afterVerify = calculateStudentFeeSummary({
    admissionDate: '2026-11-21',
    cycles,
    adjustments: [],
    payments: [
      { amount: 200, status: 'verified' },
      { amount: 100, status: 'rejected' },
    ],
    asOfDate: '2026-11-21',
  });
  assert.equal(afterVerify.totalFeeDue, 500);
  assert.equal(afterVerify.totalFeePaid, 200);
  assert.equal(afterVerify.remainingFee, 300);
});

test('applies fee discounts and extra charges accurately', () => {
  const summary = calculateStudentFeeSummary({
    admissionDate: '2026-10-21',
    cycles: [
      { feeAmount: 500, dueDate: '2026-10-21' },
      { feeAmount: 500, dueDate: '2026-11-21' },
    ],
    adjustments: [
      { type: 'discount', amount: 150 },
      { type: 'extra_charge', amount: 50 },
    ],
    payments: [{ amount: 400, status: 'verified' }],
    asOfDate: '2026-11-21',
  });

  // 1000 + 50 - 150 = 900 due; 400 paid; 500 remaining
  assert.equal(summary.totalFeeDue, 900);
  assert.equal(summary.totalDiscounts, 150);
  assert.equal(summary.totalExtraCharges, 50);
  assert.equal(summary.remainingFee, 500);
});

test('inactive student does not generate new monthly charges', () => {
  const cycles = computeMissingFeeCycles({
    studentId: 2,
    admissionDate: '2026-08-21',
    currentMonthlyFee: 500,
    status: 'inactive',
    existingCycles: [],
    asOfDate: '2026-11-21',
  });
  assert.equal(cycles.length, 0);
});

test('normalizes and validates Indian mobile numbers', () => {
  assert.equal(normalizeMobile('+91 98765-43210'), '9876543210');
  assert.equal(normalizeMobile('09876543210'), '9876543210');
  assert.equal(isValidIndianMobile('+91 9876543210'), true);
  assert.equal(isValidIndianMobile('1234567890'), false);
  assert.equal(isValidIndianMobile('98765'), false);
});
