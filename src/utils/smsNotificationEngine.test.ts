import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdmissionSmsMessage,
  buildMonthlyFeeReminderSmsMessage,
  buildSmsDedupeKey,
  buildVerifiedPaymentConfirmationSmsMessage,
  computeMonthlyFeeBreakdown,
  isFirstDayOfMonthIst,
  summarizeNotificationStats,
  validateSmsRecipient,
} from './smsNotificationEngine.ts';

test('Requirement 4 exact example: Previous ₹1,000 + Current ₹500 - Verified ₹500 = Remaining ₹1,000', () => {
  const breakdown = computeMonthlyFeeBreakdown({
    monthlyFee: 500,
    totalFeeDue: 1500, // Previous ₹1,000 + Current ₹500
    totalFeePaid: 500, // Verified payments only
    currentMonthCycleFee: 500,
    dueDate: '2026-12-01',
  });

  assert.equal(breakdown.previousOutstandingFee, 1000);
  assert.equal(breakdown.currentMonthFee, 500);
  assert.equal(breakdown.verifiedPayments, 500);
  assert.equal(breakdown.remainingFee, 1000);
  assert.equal(breakdown.shouldSendReminder, true);
});

test('Skips monthly fee reminder when full fee has already been paid (remaining ₹0)', () => {
  const paidFull = computeMonthlyFeeBreakdown({
    monthlyFee: 500,
    totalFeeDue: 1500,
    totalFeePaid: 1500,
    currentMonthCycleFee: 500,
  });

  assert.equal(paidFull.remainingFee, 0);
  assert.equal(paidFull.shouldSendReminder, false);
});

test('Builds admission SMS with Student Name, Application ID, Class, Website Link, and Contact Number', () => {
  const msg = buildAdmissionSmsMessage({
    studentName: 'Aarav Kumar',
    applicationId: 'STU-2026-0002',
    className: 'Class 10th',
    coachingName: 'Siddhant Mathematics Class',
    portalUrl: 'https://yourname.getmaya.cloud',
    contactPhone: '+91 96938 92528',
    stage: 'confirmed',
  });

  assert.ok(msg.includes('Dear Parent,'));
  assert.ok(msg.includes('Siddhant Mathematics Class'));
  assert.ok(msg.includes('Aarav Kumar'));
  assert.ok(msg.includes('Admission Application Number: STU-2026-0002'));
  assert.ok(msg.includes('Student Class: Class 10th'));
  assert.ok(msg.includes('https://yourname.getmaya.cloud'));
  assert.ok(msg.includes('+91 96938 92528'));
});

test('Builds monthly fee reminder SMS with exact breakdown, due date, and payment link', () => {
  const msg = buildMonthlyFeeReminderSmsMessage({
    studentName: 'GUDDU SIR',
    className: 'Class 10th',
    currentMonthFee: 500,
    previousOutstandingFee: 1000,
    verifiedPayments: 500,
    remainingFee: 1000,
    dueDate: '2026-12-01',
    paymentUrl: 'https://yourname.getmaya.cloud',
    coachingName: 'Siddhant Mathematics Class',
  });

  assert.ok(msg.includes('GUDDU SIR (Class 10th)'));
  assert.ok(msg.includes('Current Month Fee: ₹500'));
  assert.ok(msg.includes('Previous Outstanding Fee: ₹1,000'));
  assert.ok(msg.includes('Verified Payments: ₹500'));
  assert.ok(msg.includes('Total Remaining Fee: ₹1,000'));
  assert.ok(msg.includes('Payment Due Date: 01/12/2026'));
  assert.ok(msg.includes('https://yourname.getmaya.cloud'));
});

test('Builds payment confirmation SMS distinguishing partial payment remaining balance vs full clearance', () => {
  const partialMsg = buildVerifiedPaymentConfirmationSmsMessage({
    studentName: 'GUDDU SIR',
    amountPaid: 500,
    paymentDate: '2026-11-28',
    paymentReference: 'TXN-20261128-ABCD',
    remainingBalance: 1000,
    paymentHistoryUrl: 'https://yourname.getmaya.cloud',
    coachingName: 'Siddhant Mathematics Class',
  });
  assert.ok(partialMsg.includes('Amount Paid: ₹500'));
  assert.ok(partialMsg.includes('Payment Date: 28/11/2026'));
  assert.ok(partialMsg.includes('Payment Reference: TXN-20261128-ABCD'));
  assert.ok(partialMsg.includes('₹1,000'));

  const fullMsg = buildVerifiedPaymentConfirmationSmsMessage({
    studentName: 'GUDDU SIR',
    amountPaid: 1000,
    paymentDate: '2026-11-28',
    paymentReference: 'TXN-20261128-EFGH',
    remainingBalance: 0,
    paymentHistoryUrl: 'https://yourname.getmaya.cloud',
  });
  assert.ok(fullMsg.includes('Remaining Fee Balance: ₹0 (All Dues Cleared)'));
});

test('Validates Indian mobile numbers, consent opt-out, and inactive student guards', () => {
  assert.equal(
    validateSmsRecipient({ mobile: '+91 96938 92528', consent: true, studentStatus: 'active', requireActive: true }).ok,
    true
  );
  assert.equal(
    validateSmsRecipient({ mobile: '12345', consent: true }).code,
    'INVALID_MOBILE'
  );
  assert.equal(
    validateSmsRecipient({ mobile: '9693892528', consent: false }).code,
    'NO_CONSENT'
  );
  assert.equal(
    validateSmsRecipient({ mobile: '9693892528', consent: true, studentStatus: 'inactive', requireActive: true }).code,
    'INACTIVE_STUDENT'
  );
});

test('Generates deterministic deduplication keys, detects 1st of month, and summarizes dashboard stats', () => {
  assert.equal(
    buildSmsDedupeKey({ kind: 'admission_confirmed', studentId: 15, applicationId: 'STU-2026-0001' }),
    'sms:admission_confirmed:STU-2026-0001'
  );
  assert.equal(
    buildSmsDedupeKey({ kind: 'monthly_fee_reminder', studentId: 15, cycleMonth: '2026-12' }),
    'sms:monthly_fee:15:2026-12'
  );
  assert.equal(
    buildSmsDedupeKey({ kind: 'payment_confirmed', studentId: 15, paymentId: 88 }),
    'sms:payment_confirmed:88'
  );

  assert.equal(isFirstDayOfMonthIst('2026-12-01'), true);
  assert.equal(isFirstDayOfMonthIst('2026-11-28'), false);

  const stats = summarizeNotificationStats([
    { channel: 'sms', eventType: 'admission_confirmed', status: 'sent' },
    { channel: 'sms', eventType: 'monthly_fee_reminder', status: 'failed' },
    { channel: 'sms', eventType: 'payment_verified', status: 'delivered' },
    { channel: 'sms', eventType: 'partial_payment_verified', status: 'provider_not_configured' },
    { channel: 'whatsapp', eventType: 'payment_verified', status: 'sent' },
  ]);

  assert.deepEqual(stats, {
    totalSms: 4,
    deliveredSms: 2,
    failedSms: 2,
    admissionSms: 1,
    monthlyFeeSms: 1,
    paymentConfirmationSms: 2,
  });
});
