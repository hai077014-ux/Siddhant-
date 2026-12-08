import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAdmissionToDashboardStats,
  computeCompressedPhotoDimensions,
  isTransientSmsFailure,
  upsertStudentInList,
  validateAdmissionDraft,
} from './admissionPerformance.ts';
import type { DashboardStats, StudentWithSummary } from '../types.ts';

test('validateAdmissionDraft rejects invalid fields instantly and normalizes valid Indian mobile', () => {
  const badMobile = validateAdmissionDraft({
    studentName: 'Aarav',
    fatherName: 'Rajesh',
    parentMobile: '12345',
    village: 'Sagar churaman',
    className: '10th',
    monthlyFee: 500,
    admissionDate: '2026-11-28',
  });
  assert.equal(badMobile.ok, false);
  assert.ok(badMobile.error?.includes('10-digit'));

  const valid = validateAdmissionDraft({
    studentName: '  Aarav Kumar ',
    fatherName: ' Rajesh Kumar ',
    parentMobile: '+91 73720 35506',
    altMobile: '',
    village: 'Sagar churaman',
    className: '10th',
    monthlyFee: '500',
    admissionDate: '2026-11-28',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.normalizedMobile, '7372035506');
  assert.equal(valid.parsedMonthlyFee, 500);
});

test('computeCompressedPhotoDimensions shrinks high-res Android camera photos preserving aspect ratio', () => {
  // 4000x3000 12MP landscape Android photo -> 360x270
  assert.deepEqual(computeCompressedPhotoDimensions(4000, 3000, 360), { width: 360, height: 270 });
  // 3000x4000 portrait photo -> 270x360
  assert.deepEqual(computeCompressedPhotoDimensions(3000, 4000, 360), { width: 270, height: 360 });
  // Already small 200x200 photo -> unchanged
  assert.deepEqual(computeCompressedPhotoDimensions(200, 200, 360), { width: 200, height: 200 });
});

test('isTransientSmsFailure retries network/5xx errors only and skips permanent 4xx/config errors', () => {
  assert.equal(isTransientSmsFailure('SMS gateway connection error: Request timed out'), true);
  assert.equal(isTransientSmsFailure('SMS provider rejected request (HTTP 503): Service Unavailable'), true);
  assert.equal(isTransientSmsFailure('SMS provider rejected request (HTTP 429): Too Many Requests'), true);

  assert.equal(isTransientSmsFailure('SMS gateway credentials are not configured on the server.'), false);
  assert.equal(isTransientSmsFailure('Fast2SMS rejected SMS: Insufficient balance'), false);
  assert.equal(isTransientSmsFailure('SMS provider rejected request (HTTP 401): Unauthorized'), false);
  assert.equal(isTransientSmsFailure('Invalid or unverified 10-digit Indian mobile number.'), false);
});

test('upsertStudentInList and applyAdmissionToDashboardStats update dashboard state immediately without full DB reload', () => {
  const s1 = {
    id: 1,
    studentCode: 'STU-2026-0001',
    studentName: 'Old Student',
    status: 'active',
    feeSummary: { totalFeeDue: 500, remainingFee: 500 },
  } as unknown as StudentWithSummary;
  const s2 = {
    id: 2,
    studentCode: 'STU-2026-0002',
    studentName: 'New Student',
    status: 'active',
    feeSummary: { totalFeeDue: 600, remainingFee: 600 },
  } as unknown as StudentWithSummary;

  const afterInsert = upsertStudentInList([s1], s2);
  assert.equal(afterInsert.length, 2);
  assert.equal(afterInsert[0].id, 2);

  const updatedS2 = { ...s2, photoUrl: 'data:image/webp;base64,AAA' };
  const afterPhoto = upsertStudentInList(afterInsert, updatedS2);
  assert.equal(afterPhoto.length, 2);
  assert.equal(afterPhoto[0].photoUrl, 'data:image/webp;base64,AAA');

  const stats: DashboardStats = {
    totalStudents: 10,
    activeStudents: 9,
    totalFees: 5000,
    feesReceived: 3000,
    remainingFees: 2000,
    todaysPayments: 500,
    pendingPaymentsCount: 1,
    pendingPaymentsAmount: 500,
    newAdmissionsThisMonth: 2,
  };
  const nextStats = applyAdmissionToDashboardStats(stats, s2, false);
  assert.equal(nextStats?.totalStudents, 11);
  assert.equal(nextStats?.activeStudents, 10);
  assert.equal(nextStats?.newAdmissionsThisMonth, 3);
  assert.equal(nextStats?.totalFees, 5600);
  assert.equal(nextStats?.remainingFees, 2600);
});
