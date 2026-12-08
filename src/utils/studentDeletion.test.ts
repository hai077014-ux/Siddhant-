import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_RETENTION_POLICY_NOTICE,
  normalizeStudentCodeInput,
  planStudentDeletionScope,
  validateStudentDeletionConfirmation,
} from './studentDeletion.ts';

test('normalizeStudentCodeInput trims whitespace and uppercases Student ID', () => {
  assert.equal(normalizeStudentCodeInput('  vs-2026-001  '), 'VS-2026-001');
  assert.equal(normalizeStudentCodeInput(''), '');
});

test('validateStudentDeletionConfirmation blocks missing acknowledgement or wrong Student ID', () => {
  const missingAck = validateStudentDeletionConfirmation({
    expectedStudentCode: 'VS-2026-001',
    typedConfirmation: 'VS-2026-001',
    acknowledgedIrreversible: false,
  });
  assert.equal(missingAck.valid, false);
  assert.match(missingAck.error || '', /permanent/i);

  const emptyTyped = validateStudentDeletionConfirmation({
    expectedStudentCode: 'VS-2026-001',
    typedConfirmation: '   ',
    acknowledgedIrreversible: true,
  });
  assert.equal(emptyTyped.valid, false);
  assert.match(emptyTyped.error || '', /VS-2026-001/);

  const mismatch = validateStudentDeletionConfirmation({
    expectedStudentCode: 'VS-2026-001',
    typedConfirmation: 'VS-2026-002',
    acknowledgedIrreversible: true,
  });
  assert.equal(mismatch.valid, false);
  assert.match(mismatch.error || '', /mismatch/i);
});

test('validateStudentDeletionConfirmation passes when acknowledgement and exact Student ID match', () => {
  const ok = validateStudentDeletionConfirmation({
    expectedStudentCode: 'VS-2026-001',
    typedConfirmation: ' vs-2026-001 ',
    acknowledgedIrreversible: true,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.error, undefined);
});

test('planStudentDeletionScope purges login account when no sibling shares parent mobile', () => {
  const scope = planStudentDeletionScope({
    studentId: 42,
    studentCode: 'VS-2026-042',
    deletePaymentHistory: true,
    counts: {
      feeCycles: 5,
      feeAdjustments: 1,
      payments: 8,
      verifiedPaymentsTotal: 4500,
      attendance: 22,
      notifications: 6,
      otpRecords: 3,
      licenseKeysLinked: 1,
      siblingStudentsSharingMobile: 0,
      hasUploadedPhoto: true,
    },
  });

  assert.equal(scope.willDeleteStudentProfile, true);
  assert.equal(scope.willDeleteUploadedPhoto, true);
  assert.equal(scope.willDeleteAttendance, true);
  assert.equal(scope.willDeletePayments, true);
  assert.equal(scope.willAnonymizePayments, false);
  assert.equal(scope.willDeleteNotifications, true);
  assert.equal(scope.willPurgeLoginAccount, true);
  assert.equal(scope.sharedMobileProtected, false);
  assert.equal(scope.backupRetentionNotice, BACKUP_RETENTION_POLICY_NOTICE);
});

test('planStudentDeletionScope protects shared parent mobile login when sibling exists and supports anonymized payment retention', () => {
  const scope = planStudentDeletionScope({
    studentId: 43,
    studentCode: 'VS-2026-043',
    deletePaymentHistory: false,
    counts: {
      feeCycles: 3,
      feeAdjustments: 0,
      payments: 4,
      verifiedPaymentsTotal: 2000,
      attendance: 10,
      notifications: 2,
      otpRecords: 2,
      licenseKeysLinked: 1,
      siblingStudentsSharingMobile: 1,
      hasUploadedPhoto: false,
    },
  });

  assert.equal(scope.willDeletePayments, false);
  assert.equal(scope.willAnonymizePayments, true);
  assert.equal(scope.willPurgeLoginAccount, false);
  assert.equal(scope.sharedMobileProtected, true);
  assert.equal(scope.willDeleteUploadedPhoto, false);
});
