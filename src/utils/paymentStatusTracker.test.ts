import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoRefreshIntervalMs,
  detectNewlyVerifiedPayments,
  getPaymentStatusDisplay,
  summarizePendingPayments,
} from './paymentStatusTracker.ts';

test('summarizePendingPayments counts only pending transactions and sums exact amounts', () => {
  const empty = summarizePendingPayments([]);
  assert.deepEqual(empty, {
    pendingCount: 0,
    pendingTotalAmount: 0,
    hasPending: false,
  });

  const mixed = summarizePendingPayments([
    { status: 'verified', amount: 500 },
    { status: 'pending', amount: 300 },
    { status: 'rejected', amount: 1000 },
    { status: 'pending', amount: 200 },
  ]);
  assert.deepEqual(mixed, {
    pendingCount: 2,
    pendingTotalAmount: 500,
    hasPending: true,
  });
});

test('detectNewlyVerifiedPayments detects transactions transitioning from pending to verified', () => {
  const prev = [
    { id: 10, status: 'verified' as const },
    { id: 11, status: 'pending' as const },
    { id: 12, status: 'pending' as const },
  ];
  const next = [
    { id: 10, status: 'verified' as const },
    { id: 11, status: 'verified' as const },
    { id: 12, status: 'rejected' as const },
    { id: 13, status: 'verified' as const }, // newly created already-verified direct payment
  ];

  const newlyVerified = detectNewlyVerifiedPayments(prev, next);
  assert.equal(newlyVerified.length, 1);
  assert.equal(newlyVerified[0].id, 11);
});

test('getPaymentStatusDisplay always surfaces Awaiting Verification for pending and Verified for approved', () => {
  for (const lang of ['en', 'hi', 'bho', 'mai'] as const) {
    const pending = getPaymentStatusDisplay('pending', lang);
    assert.equal(pending.tone, 'pending');
    assert.ok(pending.badgeLabel.includes('Awaiting Verification'));

    const verified = getPaymentStatusDisplay('verified', lang);
    assert.equal(verified.tone, 'verified');
    assert.ok(verified.badgeLabel.includes('Verified'));

    const rejected = getPaymentStatusDisplay('rejected', lang);
    assert.equal(rejected.tone, 'rejected');
    assert.ok(rejected.badgeLabel.includes('Rejected'));
  }
});

test('computeAutoRefreshIntervalMs polls fast for pending payments and pauses when hidden', () => {
  assert.equal(
    computeAutoRefreshIntervalMs({
      hasPendingPayments: true,
      isViewingHistory: false,
      isDocumentVisible: true,
    }),
    6000
  );
  assert.equal(
    computeAutoRefreshIntervalMs({
      hasPendingPayments: true,
      isViewingHistory: true,
      isDocumentVisible: false,
    }),
    null
  );
  assert.equal(
    computeAutoRefreshIntervalMs({
      hasPendingPayments: false,
      isViewingHistory: true,
      isDocumentVisible: true,
    }),
    20000
  );
  assert.equal(
    computeAutoRefreshIntervalMs({
      hasPendingPayments: false,
      isViewingHistory: false,
      isDocumentVisible: true,
    }),
    null
  );
});
