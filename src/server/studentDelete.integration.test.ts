import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendance,
  auditLogs,
  feeAdjustments,
  feeCycles,
  licenseKeys,
  notifications,
  otpCodes,
  payments,
  students,
} from '../db/schema.ts';
import {
  getStudentDeletionPreview,
  permanentlyDeleteStudentTx,
  StudentDeleteError,
} from './services.ts';

test('Real PostgreSQL Permanent Student Deletion: full cascade, sibling protection, payment retention mode & confirmation guard', async () => {
  const tag = crypto.randomBytes(4).toString('hex').toUpperCase();
  const soloMobile = '9000011111';
  const siblingMobile = '9000022222';
  const testLicenseCode = `SMC-TEST-${tag}-DEL`;
  const createdStudentIds: number[] = [];
  const createdPaymentReceipts: string[] = [];

  try {
    // 1. Seed 3 isolated temporary students (1 solo + 2 siblings sharing parentMobile)
    const [solo] = await db
      .insert(students)
      .values({
        studentCode: `TEST-DEL-SOLO-${tag}`,
        studentName: 'Test Solo Delete Student',
        fatherName: 'Test Father Solo',
        parentMobile: soloMobile,
        altMobile: '9000011112',
        village: 'Test Village Solo',
        className: 'Class 10th',
        monthlyFee: 1000,
        admissionDate: '2026-01-10',
        photoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        status: 'active',
        preferredLanguage: 'hi',
        callConsent: true,
      })
      .returning();
    createdStudentIds.push(solo.id);

    const [sibA] = await db
      .insert(students)
      .values({
        studentCode: `TEST-DEL-SIBA-${tag}`,
        studentName: 'Test Sibling A',
        fatherName: 'Test Shared Parent',
        parentMobile: siblingMobile,
        village: 'Test Village Shared',
        className: 'Class 9th',
        monthlyFee: 800,
        admissionDate: '2026-01-12',
        status: 'active',
        preferredLanguage: 'hi',
        callConsent: true,
      })
      .returning();
    createdStudentIds.push(sibA.id);

    const [sibB] = await db
      .insert(students)
      .values({
        studentCode: `TEST-DEL-SIBB-${tag}`,
        studentName: 'Test Sibling B (Must Remain Untouched)',
        fatherName: 'Test Shared Parent',
        parentMobile: siblingMobile,
        village: 'Test Village Shared',
        className: 'Class 12th',
        monthlyFee: 1200,
        admissionDate: '2026-01-12',
        status: 'active',
        preferredLanguage: 'hi',
        callConsent: true,
      })
      .returning();
    createdStudentIds.push(sibB.id);

    // Seed related records for ALL 3 students
    for (const s of [solo, sibA, sibB]) {
      await db.insert(feeCycles).values({
        studentId: s.id,
        cycleMonth: '2026-02',
        dueDate: '2026-02-10',
        feeAmount: s.monthlyFee,
      });
      await db.insert(feeAdjustments).values({
        studentId: s.id,
        type: 'discount',
        amount: 100,
        reason: 'Test discount',
        createdBy: 'test-suite',
      });
      const receipt = `TEST-REC-${tag}-${s.id}`;
      createdPaymentReceipts.push(receipt);
      await db.insert(payments).values({
        receiptNo: receipt,
        studentId: s.id,
        amount: 500,
        paymentDate: '2026-02-11',
        paymentTime: '10:00 AM',
        paymentMethod: 'Cash',
        status: 'verified',
        submittedBy: 'owner',
        verifiedBy: 'test-suite',
        totalPaidAfter: 500,
        balanceAfter: s.monthlyFee - 600,
      });
      await db.insert(attendance).values({
        studentId: s.id,
        date: '2026-02-11',
        status: 'present',
        markedBy: 'test-suite',
      });
      await db.insert(notifications).values({
        studentId: s.id,
        recipientMobile: s.parentMobile,
        channel: 'sms',
        eventType: 'test_notice',
        language: 'hi',
        messageBody: 'Test message',
        status: 'logged',
      });
    }

    // Seed OTP login records for both mobiles + a test license key for soloMobile
    await db.insert(otpCodes).values([
      {
        mobile: soloMobile,
        codeHash: 'test:hash1',
        expiresAt: new Date(Date.now() + 300_000),
      },
      {
        mobile: siblingMobile,
        codeHash: 'test:hash2',
        expiresAt: new Date(Date.now() + 300_000),
      },
    ]);

    await db.insert(licenseKeys).values({
      keyCode: testLicenseCode,
      durationDays: 7,
      status: 'active',
      activatedBy: soloMobile,
      activatedUserLabel: 'Test Solo Parent',
      activatedAt: new Date(),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
      createdBy: 'test-suite',
    });

    // 2. Verify preview counts & sibling detection
    const soloPreview = await getStudentDeletionPreview(solo.id);
    assert.equal(soloPreview.counts.feeCycles, 1);
    assert.equal(soloPreview.counts.feeAdjustments, 1);
    assert.equal(soloPreview.counts.payments, 1);
    assert.equal(soloPreview.counts.verifiedPaymentsTotal, 500);
    assert.equal(soloPreview.counts.attendance, 1);
    assert.equal(soloPreview.counts.notifications, 1);
    assert.equal(soloPreview.counts.otpRecords, 1);
    assert.equal(soloPreview.counts.licenseKeysLinked, 1);
    assert.equal(soloPreview.counts.siblingStudentsSharingMobile, 0);
    assert.equal(soloPreview.counts.hasUploadedPhoto, true);

    const sibAPreview = await getStudentDeletionPreview(sibA.id);
    assert.equal(sibAPreview.counts.siblingStudentsSharingMobile, 1);

    // 3. Verify confirmation guard blocks wrong Student ID and missing acknowledgement
    await assert.rejects(
      () =>
        permanentlyDeleteStudentTx({
          studentId: solo.id,
          confirmStudentCode: 'WRONG-ID',
          acknowledgedIrreversible: true,
          deletePaymentHistory: true,
          actor: 'test-admin',
        }),
      (err: unknown) => err instanceof StudentDeleteError && err.statusCode === 400 && err.code === 'CONFIRMATION_FAILED'
    );

    await assert.rejects(
      () =>
        permanentlyDeleteStudentTx({
          studentId: solo.id,
          confirmStudentCode: solo.studentCode,
          acknowledgedIrreversible: false,
          deletePaymentHistory: true,
          actor: 'test-admin',
        }),
      (err: unknown) => err instanceof StudentDeleteError && err.statusCode === 400 && err.code === 'CONFIRMATION_FAILED'
    );

    // Confirm solo student still exists after blocked attempts
    const stillThere = await db.select().from(students).where(eq(students.id, solo.id));
    assert.equal(stillThere.length, 1);

    // 4. MODE 1: Permanently delete solo student WITH payment history deletion
    const soloResult = await permanentlyDeleteStudentTx({
      studentId: solo.id,
      confirmStudentCode: solo.studentCode.toLowerCase(),
      acknowledgedIrreversible: true,
      deletePaymentHistory: true,
      actor: 'test-admin',
    });

    assert.equal(soloResult.ok, true);
    assert.equal(soloResult.deletedCounts.studentProfile, 1);
    assert.equal(soloResult.deletedCounts.feeCycles, 1);
    assert.equal(soloResult.deletedCounts.feeAdjustments, 1);
    assert.equal(soloResult.deletedCounts.paymentsDeleted, 1);
    assert.equal(soloResult.deletedCounts.paymentsAnonymized, 0);
    assert.equal(soloResult.deletedCounts.attendance, 1);
    assert.equal(soloResult.deletedCounts.notifications, 1);
    assert.equal(soloResult.deletedCounts.otpRecords, 1);
    assert.equal(soloResult.deletedCounts.licenseKeysCleared, 1);
    assert.equal(soloResult.sharedMobileProtected, false);

    // Assert ZERO orphaned records remain for solo student across EVERY table
    assert.equal((await db.select().from(students).where(eq(students.id, solo.id))).length, 0);
    assert.equal((await db.select().from(feeCycles).where(eq(feeCycles.studentId, solo.id))).length, 0);
    assert.equal((await db.select().from(feeAdjustments).where(eq(feeAdjustments.studentId, solo.id))).length, 0);
    assert.equal((await db.select().from(payments).where(eq(payments.studentId, solo.id))).length, 0);
    assert.equal((await db.select().from(attendance).where(eq(attendance.studentId, solo.id))).length, 0);
    assert.equal((await db.select().from(notifications).where(eq(notifications.studentId, solo.id))).length, 0);
    assert.equal((await db.select().from(otpCodes).where(eq(otpCodes.mobile, soloMobile))).length, 0);

    const [revokedLic] = await db.select().from(licenseKeys).where(eq(licenseKeys.keyCode, testLicenseCode));
    assert.equal(revokedLic.activatedBy, null);
    assert.equal(revokedLic.status, 'revoked');

    // 5. MODE 2: Permanently delete sibling A WITHOUT deleting payment history (anonymized accounting)
    //    AND verify sibling B + shared parent mobile OTPs remain 100% untouched!
    const sibAResult = await permanentlyDeleteStudentTx({
      studentId: sibA.id,
      confirmStudentCode: sibA.studentCode,
      acknowledgedIrreversible: true,
      deletePaymentHistory: false,
      actor: 'test-admin',
    });

    assert.equal(sibAResult.ok, true);
    assert.equal(sibAResult.deletedCounts.paymentsDeleted, 0);
    assert.equal(sibAResult.deletedCounts.paymentsAnonymized, 1);
    assert.equal(sibAResult.deletedCounts.otpRecords, 0);
    assert.equal(sibAResult.sharedMobileProtected, true);

    // Sibling A profile & academic rows gone
    assert.equal((await db.select().from(students).where(eq(students.id, sibA.id))).length, 0);
    assert.equal((await db.select().from(attendance).where(eq(attendance.studentId, sibA.id))).length, 0);
    assert.equal((await db.select().from(feeCycles).where(eq(feeCycles.studentId, sibA.id))).length, 0);
    assert.equal((await db.select().from(notifications).where(eq(notifications.studentId, sibA.id))).length, 0);

    // Sibling A payment row anonymized (studentId === null)
    const [archivedPayment] = await db
      .select()
      .from(payments)
      .where(eq(payments.receiptNo, `TEST-REC-${tag}-${sibA.id}`));
    assert.ok(archivedPayment);
    assert.equal(archivedPayment.studentId, null);
    assert.equal(archivedPayment.amount, 500);

    // Shared mobile OTP still exists for Sibling B
    assert.equal((await db.select().from(otpCodes).where(eq(otpCodes.mobile, siblingMobile))).length, 1);

    // Sibling B is 100% UNTOUCHED across every table!
    assert.equal((await db.select().from(students).where(eq(students.id, sibB.id))).length, 1);
    assert.equal((await db.select().from(feeCycles).where(eq(feeCycles.studentId, sibB.id))).length, 1);
    assert.equal((await db.select().from(feeAdjustments).where(eq(feeAdjustments.studentId, sibB.id))).length, 1);
    assert.equal((await db.select().from(payments).where(eq(payments.studentId, sibB.id))).length, 1);
    assert.equal((await db.select().from(attendance).where(eq(attendance.studentId, sibB.id))).length, 1);
    assert.equal((await db.select().from(notifications).where(eq(notifications.studentId, sibB.id))).length, 1);
  } finally {
    // Clean up all temporary test artifacts so live DB remains 100% untouched
    if (createdPaymentReceipts.length > 0) {
      await db.delete(payments).where(inArray(payments.receiptNo, createdPaymentReceipts));
    }
    if (createdStudentIds.length > 0) {
      await db.delete(notifications).where(inArray(notifications.studentId, createdStudentIds));
      await db.delete(students).where(inArray(students.id, createdStudentIds));
      await db
        .delete(auditLogs)
        .where(inArray(auditLogs.entityId, createdStudentIds.map((id) => String(id))));
    }
    await db.delete(otpCodes).where(inArray(otpCodes.mobile, [soloMobile, siblingMobile]));
    await db.delete(licenseKeys).where(eq(licenseKeys.keyCode, testLicenseCode));
  }
});
