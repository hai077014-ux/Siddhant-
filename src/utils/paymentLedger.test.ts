import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStudentPaymentLedger,
  isValidPaymentDate,
  parseStrictPaymentAmount,
  validatePartialPaymentRequest,
  type LedgerPaymentInput,
} from './paymentLedger.ts';

function makePayment(
  id: number,
  amount: number,
  paymentDate: string,
  status: LedgerPaymentInput['status'] = 'verified',
  paymentMethod = 'Cash'
): LedgerPaymentInput {
  return {
    id,
    receiptNo: `TXN-${paymentDate.replace(/-/g, '')}-${String(id).padStart(6, '0')}`,
    studentId: 101,
    amount,
    paymentDate,
    paymentTime: '10:30 AM',
    paymentMethod,
    utrNumber: paymentMethod === 'Cash' ? null : `UTR${String(id).padStart(10, '0')}`,
    status,
    createdAt: new Date(Date.UTC(2026, 0, 1) + id * 60_000).toISOString(),
  };
}

test('Exact user example: ₹10,000 course fee with 5 partial payments (5000, 500, 200, 100, 500 -> remaining 3700)', () => {
  const payments: LedgerPaymentInput[] = [
    makePayment(1, 5000, '2026-01-05', 'verified', 'PhonePe QR'),
    makePayment(2, 500, '2026-01-12', 'verified', 'Cash'),
    makePayment(3, 200, '2026-01-19', 'verified', 'UPI'),
    makePayment(4, 100, '2026-01-25', 'verified', 'Cash'),
    makePayment(5, 500, '2026-02-02', 'verified', 'PhonePe QR'),
  ];

  const ledger = computeStudentPaymentLedger({
    totalCourseFee: 10000,
    payments,
  });

  assert.equal(ledger.totalCourseFee, 10000);
  assert.equal(ledger.totalPaid, 6300);
  assert.equal(ledger.remainingFee, 3700);
  assert.equal(ledger.verifiedPaymentsCount, 5);
  assert.equal(ledger.latestPayment?.amount, 500);
  assert.equal(ledger.latestPayment?.balanceAfter, 3700);

  // Verify exact step-by-step running totals
  const expectedSteps = [
    { amt: 5000, paid: 5000, rem: 5000 },
    { amt: 500, paid: 5500, rem: 4500 },
    { amt: 200, paid: 5700, rem: 4300 },
    { amt: 100, paid: 5800, rem: 4200 },
    { amt: 500, paid: 6300, rem: 3700 },
  ];

  ledger.entriesChronological.forEach((entry, i) => {
    assert.equal(entry.transactionIndex, i + 1);
    assert.equal(entry.payment.amount, expectedSteps[i].amt);
    assert.equal(entry.totalPaidAfter, expectedSteps[i].paid);
    assert.equal(entry.balanceAfter, expectedSteps[i].rem);
  });
});

test('Never deducts pending, rejected, failed, or cancelled payments', () => {
  const payments: LedgerPaymentInput[] = [
    makePayment(1, 500, '2026-01-01', 'verified'),
    makePayment(2, 1000, '2026-01-02', 'pending', 'PhonePe QR'),
    makePayment(3, 2000, '2026-01-03', 'rejected', 'PhonePe QR'),
    makePayment(4, 1500, '2026-01-04', 'failed', 'UPI'),
    makePayment(5, 700, '2026-01-05', 'cancelled', 'UPI'),
    makePayment(6, 300, '2026-01-06', 'verified'),
  ];

  const ledger = computeStudentPaymentLedger({
    totalCourseFee: 5000,
    payments,
  });

  assert.equal(ledger.totalPaid, 800);
  assert.equal(ledger.remainingFee, 4200);
  assert.equal(ledger.pendingAmount, 1000);
  assert.equal(ledger.verifiedPaymentsCount, 2);
  assert.equal(ledger.totalTransactionsCount, 6);

  const nonVerified = ledger.entriesChronological.filter((e) => !e.countsTowardBalance);
  assert.equal(nonVerified.length, 4);
  for (const row of nonVerified) {
    assert.equal(row.totalPaidAfter, null);
    assert.equal(row.balanceAfter, null);
    assert.equal(row.transactionIndex, null);
  }
});

test('Overpayment guard, invalid amount, invalid date, and zero remaining balance checks', () => {
  // Overpayment blocked
  const over = validatePartialPaymentRequest({
    amount: 4501,
    totalCourseFee: 10000,
    currentTotalPaid: 5500,
    paymentDate: '2026-03-15',
  });
  assert.equal(over.ok, false);
  assert.equal(over.code, 'EXCEEDS_REMAINING');

  // Exact remaining fee allowed (settles to ₹0)
  const exact = validatePartialPaymentRequest({
    amount: 4500,
    totalCourseFee: 10000,
    currentTotalPaid: 5500,
    paymentDate: '2026-03-15',
  });
  assert.equal(exact.ok, true);
  assert.equal(exact.projectedTotalPaid, 10000);
  assert.equal(exact.projectedRemainingFee, 0);

  // Already paid blocked
  const alreadyPaid = validatePartialPaymentRequest({
    amount: 100,
    totalCourseFee: 10000,
    currentTotalPaid: 10000,
    paymentDate: '2026-03-16',
  });
  assert.equal(alreadyPaid.ok, false);
  assert.equal(alreadyPaid.code, 'ALREADY_PAID');

  // Zero, negative, decimal, non-numeric blocked
  assert.equal(
    validatePartialPaymentRequest({ amount: 0, totalCourseFee: 5000, currentTotalPaid: 0 }).code,
    'INVALID_AMOUNT'
  );
  assert.equal(
    validatePartialPaymentRequest({ amount: -200, totalCourseFee: 5000, currentTotalPaid: 0 }).code,
    'INVALID_AMOUNT'
  );
  assert.equal(
    validatePartialPaymentRequest({ amount: '12.5', totalCourseFee: 5000, currentTotalPaid: 0 }).code,
    'INVALID_AMOUNT'
  );

  // Date validation including leap years
  assert.equal(isValidPaymentDate('2026-02-28'), true);
  assert.equal(isValidPaymentDate('2026-02-29'), false);
  assert.equal(isValidPaymentDate('2024-02-29'), true);
  assert.equal(isValidPaymentDate('2026-13-01'), false);
  assert.equal(
    validatePartialPaymentRequest({
      amount: 100,
      totalCourseFee: 5000,
      currentTotalPaid: 0,
      paymentDate: '2026-02-31',
    }).code,
    'INVALID_DATE'
  );
});

test('Stress test: 1, 10, 100, 300, and 500 unlimited partial payments for one student', () => {
  const counts = [1, 10, 100, 300, 500];
  const patternAmounts = [100, 200, 300, 500];
  const totalCourseFee = 200000; // ₹2,00,000 course fee

  for (const count of counts) {
    const payments: LedgerPaymentInput[] = [];
    let expectedTotalPaid = 0;

    for (let i = 1; i <= count; i++) {
      const amount = patternAmounts[(i - 1) % patternAmounts.length];
      // Spread across multiple dates cleanly
      const dayOffset = Math.floor((i - 1) / 3);
      const dt = new Date(Date.UTC(2026, 0, 1 + dayOffset));
      const iso = dt.toISOString().slice(0, 10);

      // Validate before recording
      const check = validatePartialPaymentRequest({
        amount,
        totalCourseFee,
        currentTotalPaid: expectedTotalPaid,
        paymentDate: iso,
      });
      assert.equal(check.ok, true, `Payment #${i} of ${count} must validate`);

      payments.push(makePayment(i, amount, iso, 'verified', i % 2 === 0 ? 'PhonePe QR' : 'Cash'));
      expectedTotalPaid += amount;
    }

    const ledger = computeStudentPaymentLedger({
      totalCourseFee,
      payments,
    });

    assert.equal(ledger.verifiedPaymentsCount, count);
    assert.equal(ledger.totalTransactionsCount, count);
    assert.equal(ledger.totalPaid, expectedTotalPaid);
    assert.equal(ledger.remainingFee, totalCourseFee - expectedTotalPaid);
    assert.equal(ledger.entriesChronological.length, count);
    assert.equal(ledger.entriesNewestFirst.length, count);

    // Every payment recorded exactly once with strictly monotonic cumulative totalPaidAfter
    const seenIds = new Set<number>();
    let prevPaid = 0;
    for (let idx = 0; idx < ledger.entriesChronological.length; idx++) {
      const entry = ledger.entriesChronological[idx];
      assert.equal(seenIds.has(entry.payment.id), false);
      seenIds.add(entry.payment.id);
      assert.equal(entry.transactionIndex, idx + 1);
      assert.equal(entry.totalPaidAfter, prevPaid + entry.payment.amount);
      assert.equal(entry.balanceAfter, totalCourseFee - entry.totalPaidAfter!);
      prevPaid = entry.totalPaidAfter!;
    }

    assert.equal(ledger.latestPayment?.totalPaidAfter, expectedTotalPaid);
    assert.equal(ledger.latestPayment?.balanceAfter, totalCourseFee - expectedTotalPaid);
  }
});

test('Exact QR payment amounts (₹1, ₹200, ₹300, ₹400, ₹500) are preserved verbatim with zero default ₹300 substitution', () => {
  const testAmounts = [1, 200, 300, 400, 500];
  for (const amt of testAmounts) {
    const parsedNum = parseStrictPaymentAmount(amt);
    assert.equal(parsedNum.ok, true);
    assert.equal(parsedNum.amount, amt);

    const parsedStr = parseStrictPaymentAmount(String(amt));
    assert.equal(parsedStr.ok, true);
    assert.equal(parsedStr.amount, amt);

    const check = validatePartialPaymentRequest({
      amount: amt,
      totalCourseFee: 500,
      currentTotalPaid: 0,
      paymentDate: '2026-04-01',
      allowExcess: true,
    });
    assert.equal(check.ok, true);
    assert.equal(check.amount, amt);
    assert.equal(check.projectedTotalPaid, amt);
    assert.equal(check.projectedRemainingFee, 500 - amt);

    const ledger = computeStudentPaymentLedger({
      totalCourseFee: 500,
      payments: [makePayment(amt, amt, '2026-04-01', 'verified', 'PhonePe QR')],
    });
    assert.equal(ledger.totalPaid, amt);
    assert.equal(ledger.remainingFee, 500 - amt);
    assert.equal(ledger.latestPayment?.amount, amt);
    assert.equal(ledger.entriesChronological[0].payment.amount, amt);
  }
});

test('Required fee deduction scenarios: ₹500 - ₹200 = ₹300 and ₹500 - ₹400 = ₹100', () => {
  const paid200 = computeStudentPaymentLedger({
    totalCourseFee: 500,
    payments: [makePayment(1, 200, '2026-04-01', 'verified', 'PhonePe QR')],
  });
  assert.equal(paid200.totalPaid, 200);
  assert.equal(paid200.remainingFee, 300);
  assert.equal(paid200.advanceCredit, 0);

  const paid400 = computeStudentPaymentLedger({
    totalCourseFee: 500,
    payments: [makePayment(2, 400, '2026-04-01', 'verified', 'PhonePe QR')],
  });
  assert.equal(paid400.totalPaid, 400);
  assert.equal(paid400.remainingFee, 100);
  assert.equal(paid400.advanceCredit, 0);
});

test('Excess payment is NEVER silently reduced: remaining ₹300 + verified ₹500 records ₹500 with ₹0 remaining and ₹200 advance credit', () => {
  const check = validatePartialPaymentRequest({
    amount: 500,
    totalCourseFee: 500,
    currentTotalPaid: 200,
    paymentDate: '2026-04-05',
    allowExcess: true,
  });
  assert.equal(check.ok, true);
  assert.equal(check.amount, 500);
  assert.equal(check.projectedTotalPaid, 700);
  assert.equal(check.projectedRemainingFee, 0);
  assert.equal(check.excessAmount, 200);
  assert.equal(check.projectedAdvanceCredit, 200);

  const ledger = computeStudentPaymentLedger({
    totalCourseFee: 500,
    payments: [
      makePayment(1, 200, '2026-04-01', 'verified', 'PhonePe QR'),
      makePayment(2, 500, '2026-04-05', 'verified', 'PhonePe QR'),
    ],
  });
  assert.equal(ledger.totalPaid, 700);
  assert.equal(ledger.remainingFee, 0);
  assert.equal(ledger.advanceCredit, 200);
  assert.equal(ledger.latestPayment?.amount, 500);
});

test('Strict numeric validation rejects currency symbols, formatted strings, empty values, decimals, zero, and negatives', () => {
  const invalidValues: unknown[] = [
    '',
    '   ',
    null,
    undefined,
    '₹300',
    'Rs. 300',
    '300 INR',
    '300.50',
    300.5,
    0,
    '0',
    -200,
    '-200',
    NaN,
    Infinity,
  ];
  for (const bad of invalidValues) {
    const res = parseStrictPaymentAmount(bad);
    assert.equal(res.ok, false, `Expected invalid amount rejection for ${String(bad)}`);
  }
});

