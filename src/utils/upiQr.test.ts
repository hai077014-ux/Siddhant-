import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {
  buildAppSpecificUpiLinks,
  buildAvailableFeeAmountPresets,
  buildDynamicUpiPaymentUri,
  DEFAULT_OWNER_UPI_ID,
  DEFAULT_OWNER_UPI_NAME,
  generatePaymentRequestRef,
  getUpiPaymentMethodLabel,
  UPI_PAYMENT_APPS,
  validateVerifiedAmountMatchesRequest,
} from './upiQr.ts';

test('Generates exact-amount UPI URIs for ₹500, ₹1,000, ₹2,500, and ₹5,000 with existing PhonePe UPI details', async () => {
  const cases = [
    { amount: 500, totalDue: 5000, paid: 0, expectedRem: 4500 },
    { amount: 1000, totalDue: 5000, paid: 0, expectedRem: 4000 },
    { amount: 2500, totalDue: 5000, paid: 0, expectedRem: 2500 },
    { amount: 5000, totalDue: 5000, paid: 0, expectedRem: 0 },
  ];

  const qrImages = new Set<string>();
  const requestRefs = new Set<string>();

  for (const tc of cases) {
    const built = buildDynamicUpiPaymentUri({
      amount: tc.amount,
      totalCourseFee: tc.totalDue,
      currentTotalPaid: tc.paid,
      studentCode: 'STU-2026-0001',
      studentName: 'GUDDU SIR',
    });

    assert.equal(built.ok, true);
    assert.equal(built.amount, tc.amount);
    assert.equal(built.formattedAmount, `${tc.amount}.00`);
    assert.equal(built.projectedRemainingFee, tc.expectedRem);
    assert.equal(built.recipientUpiId, DEFAULT_OWNER_UPI_ID);
    assert.equal(built.recipientName, DEFAULT_OWNER_UPI_NAME);
    assert.ok(built.upiUri);
    assert.ok(built.requestRef);

    // Parse UPI URI strictly and assert every parameter
    const parsedUrl = new URL(built.upiUri);
    assert.equal(parsedUrl.protocol, 'upi:');
    assert.equal(parsedUrl.searchParams.get('pa'), '123456789pksp@ybl');
    assert.equal(parsedUrl.searchParams.get('pn'), 'GUDDU SIR');
    assert.equal(parsedUrl.searchParams.get('am'), `${tc.amount}.00`);
    assert.equal(parsedUrl.searchParams.get('cu'), 'INR');
    assert.equal(parsedUrl.searchParams.get('tr'), built.requestRef);
    assert.equal(parsedUrl.searchParams.get('mc'), '0000');
    assert.equal(parsedUrl.searchParams.get('mode'), '02');
    assert.equal(parsedUrl.searchParams.get('purpose'), '00');

    // Generate actual QR image and confirm each amount produces a distinct QR data URL
    const dataUrl = await QRCode.toDataURL(built.upiUri, { errorCorrectionLevel: 'M', width: 320 });
    assert.ok(dataUrl.startsWith('data:image/png;base64,'));
    assert.equal(qrImages.has(dataUrl), false, `QR image for ₹${tc.amount} must be unique`);
    assert.equal(requestRefs.has(built.requestRef), false, 'Request ref must be unique');
    qrImages.add(dataUrl);
    requestRefs.add(built.requestRef);
  }
});

test('Generates a brand-new unique QR code even for two requests of the same amount', async () => {
  const first = buildDynamicUpiPaymentUri({
    amount: 500,
    totalCourseFee: 1000,
    currentTotalPaid: 0,
    studentCode: 'STU-2026-0001',
    studentName: 'GUDDU SIR',
  });
  const second = buildDynamicUpiPaymentUri({
    amount: 500,
    totalCourseFee: 1000,
    currentTotalPaid: 0,
    studentCode: 'STU-2026-0001',
    studentName: 'GUDDU SIR',
  });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.notEqual(first.requestRef, second.requestRef);
  assert.notEqual(first.upiUri, second.upiUri);
  assert.equal(first.projectedRemainingFee, 500);

  const qr1 = await QRCode.toDataURL(first.upiUri!, { width: 256 });
  const qr2 = await QRCode.toDataURL(second.upiUri!, { width: 256 });
  assert.notEqual(qr1, qr2);
});

test('Requirement 11-13: Partial ₹500 on ₹1,000 leaves ₹500; full ₹1,000 leaves ₹0; > ₹1,000 is rejected', () => {
  const partial = buildDynamicUpiPaymentUri({
    amount: 500,
    totalCourseFee: 1000,
    currentTotalPaid: 0,
    studentCode: 'STU-2026-0002',
    studentName: 'Ravi',
  });
  assert.equal(partial.ok, true);
  assert.equal(partial.amount, 500);
  assert.equal(partial.projectedRemainingFee, 500);

  const full = buildDynamicUpiPaymentUri({
    amount: 1000,
    totalCourseFee: 1000,
    currentTotalPaid: 0,
    studentCode: 'STU-2026-0002',
    studentName: 'Ravi',
  });
  assert.equal(full.ok, true);
  assert.equal(full.amount, 1000);
  assert.equal(full.projectedRemainingFee, 0);

  const excess = buildDynamicUpiPaymentUri({
    amount: 1001,
    totalCourseFee: 1000,
    currentTotalPaid: 0,
    studentCode: 'STU-2026-0002',
    studentName: 'Ravi',
  });
  assert.equal(excess.ok, false);
  assert.equal(excess.code, 'EXCEEDS_REMAINING');

  const alreadyPaid = buildDynamicUpiPaymentUri({
    amount: 500,
    totalCourseFee: 1000,
    currentTotalPaid: 1000,
    studentCode: 'STU-2026-0002',
    studentName: 'Ravi',
  });
  assert.equal(alreadyPaid.ok, false);
  assert.equal(alreadyPaid.code, 'ALREADY_PAID');
});

test('Rejects hardcoded currency strings, empty strings, decimals, zero, and negative amounts', () => {
  for (const bad of ['', '₹300', '0', '-500', '500.5']) {
    const res = buildDynamicUpiPaymentUri({
      amount: bad,
      totalCourseFee: 2500,
      currentTotalPaid: 0,
      studentCode: 'STU-2026-0001',
      studentName: 'GUDDU SIR',
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'INVALID_AMOUNT');
  }
});

test('Owner verification strictly requires verified received amount to match requested amount', () => {
  const match = validateVerifiedAmountMatchesRequest({
    requestedAmount: 2500,
    verifiedAmountInput: '2500',
  });
  assert.equal(match.ok, true);
  assert.equal(match.amount, 2500);

  const lowerMismatch = validateVerifiedAmountMatchesRequest({
    requestedAmount: 2500,
    verifiedAmountInput: 300,
  });
  assert.equal(lowerMismatch.ok, false);
  assert.equal(lowerMismatch.code, 'AMOUNT_MISMATCH');

  const higherMismatch = validateVerifiedAmountMatchesRequest({
    requestedAmount: 500,
    verifiedAmountInput: 1000,
  });
  assert.equal(higherMismatch.ok, false);
  assert.equal(higherMismatch.code, 'AMOUNT_MISMATCH');

  assert.match(generatePaymentRequestRef(), /^REQ\d{8}[A-Z0-9]{8}$/);
});

test('Builds available fee presets dynamically, strictly capped at remainingFee', () => {
  // Full coaching case: remaining ₹6,500, monthly fee ₹500
  const large = buildAvailableFeeAmountPresets({ remainingFee: 6500, monthlyFee: 500 });
  assert.deepEqual(
    large.map((p) => p.amount),
    [300, 500, 1000, 2000, 2500, 5000, 6500]
  );
  assert.equal(large.find((p) => p.amount === 500)?.tag, 'monthly');
  assert.equal(large.find((p) => p.amount === 6500)?.tag, 'full');

  // Owner custom monthly fee ₹750 with remaining ₹1,000
  const mid = buildAvailableFeeAmountPresets({ remainingFee: 1000, monthlyFee: 750 });
  assert.deepEqual(
    mid.map((p) => p.amount),
    [300, 500, 750, 1000]
  );
  assert.equal(mid.find((p) => p.amount === 750)?.tag, 'monthly');
  assert.equal(mid.find((p) => p.amount === 1000)?.tag, 'full');

  // Remaining ₹400 (< ₹500) must exclude ₹500 & ₹1,000
  const small = buildAvailableFeeAmountPresets({ remainingFee: 400, monthlyFee: 500 });
  assert.deepEqual(
    small.map((p) => p.amount),
    [300, 400]
  );
  assert.equal(small.every((p) => p.amount <= 400), true);

  // Remaining ₹250 (< ₹300) shows only ₹250 Full Remaining
  const tiny = buildAvailableFeeAmountPresets({ remainingFee: 250, monthlyFee: 500 });
  assert.deepEqual(
    tiny.map((p) => p.amount),
    [250]
  );
  assert.equal(tiny[0].tag, 'full');

  // Remaining ₹0 returns empty array
  assert.deepEqual(buildAvailableFeeAmountPresets({ remainingFee: 0, monthlyFee: 500 }), []);
});

test('Builds app-specific UPI deep links for PhonePe, Google Pay, Paytm, and Other UPI preserving exact parameters', () => {
  const built = buildDynamicUpiPaymentUri({
    amount: 1000,
    totalCourseFee: 6500,
    currentTotalPaid: 0,
    studentCode: 'STU-2026-0001',
    studentName: 'GUDDU SIR',
  });
  assert.equal(built.ok, true);
  assert.ok(built.upiUri);

  const links = buildAppSpecificUpiLinks(built.upiUri);
  assert.ok(links);
  assert.ok(links.phonepe.startsWith('phonepe://pay?'));
  assert.ok(links.gpay.startsWith('tez://upi/pay?'));
  assert.ok(links.paytm.startsWith('paytmmp://pay?'));
  assert.ok(links.other_upi.startsWith('upi://pay?'));
  assert.ok(links.androidIntent.phonepe.includes('package=com.phonepe.app'));
  assert.ok(links.androidIntent.gpay.includes('package=com.google.android.apps.nbu.paisa.user'));
  assert.ok(links.androidIntent.paytm.includes('package=net.one97.paytm'));

  for (const href of [links.phonepe, links.gpay, links.paytm, links.other_upi]) {
    const parsed = new URL(href);
    assert.equal(parsed.searchParams.get('pa'), '123456789pksp@ybl');
    assert.equal(parsed.searchParams.get('pn'), 'GUDDU SIR');
    assert.equal(parsed.searchParams.get('am'), '1000.00');
    assert.equal(parsed.searchParams.get('cu'), 'INR');
    assert.equal(parsed.searchParams.get('tr'), built.requestRef);
  }

  // Rejects malformed or unsafe URI schemes
  assert.equal(buildAppSpecificUpiLinks('javascript:alert(1)'), null);
  assert.equal(buildAppSpecificUpiLinks('https://example.com'), null);
  assert.equal(buildAppSpecificUpiLinks('upi://pay?pa=badvpa&am=500.00&cu=INR&tr=REQ1'), null);
});

test('Maps all 4 UPI apps to human-readable payment method labels', () => {
  assert.equal(UPI_PAYMENT_APPS.length, 4);
  assert.equal(getUpiPaymentMethodLabel('phonepe'), 'PhonePe UPI');
  assert.equal(getUpiPaymentMethodLabel('gpay'), 'Google Pay (GPay)');
  assert.equal(getUpiPaymentMethodLabel('paytm'), 'Paytm UPI');
  assert.equal(getUpiPaymentMethodLabel('other_upi'), 'UPI App');
  assert.equal(getUpiPaymentMethodLabel(null, true), 'Dynamic UPI QR');
});

