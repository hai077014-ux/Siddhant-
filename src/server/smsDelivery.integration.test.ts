import test from 'node:test';
import assert from 'node:assert/strict';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, feeCycles, notifications, payments, students } from '../db/schema.ts';
import {
  runAutomaticMonthlyFeeReminders,
  sendAutomaticAdmissionSms,
} from './smsService.ts';
import { syncStudentFeeCycles } from './services.ts';

test('End-to-end SMS pipeline: Admission & Monthly Fee Reminders, failure recovery, provider confirmation, and strict deduplication', async () => {
  const createdStudentIds: number[] = [];
  const createdNotificationIds: number[] = [];
  const testCode = `STU-TEST-SMS-${Date.now()}`;

  try {
    // 1. Insert a realistic student admitted 2 months ago (so Previous + Current Month fee breakdown applies)
    const now = new Date();
    const prevDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const admissionDate = prevDate.toISOString().slice(0, 10);

    const [student] = await db
      .insert(students)
      .values({
        studentCode: testCode,
        studentName: 'Rohan Test Kumar',
        fatherName: 'Mahesh Kumar',
        parentMobile: '9876543210',
        village: 'Sagar churaman',
        className: 'Class 10th',
        monthlyFee: 500,
        admissionDate,
        status: 'active',
        preferredLanguage: 'en',
        callConsent: true,
      })
      .returning();
    createdStudentIds.push(student.id);

    await syncStudentFeeCycles(student.id);

    // Record one verified ₹300 partial payment so breakdown has Previous + Current - Verified = Remaining
    await db.insert(payments).values({
      receiptNo: `REC-SMS-TEST-${Date.now()}`,
      studentId: student.id,
      amount: 300,
      paymentDate: admissionDate,
      paymentTime: '10:00 AM',
      paymentMethod: 'PhonePe UPI',
      utrNumber: 'TESTUTR123456',
      status: 'verified',
      submittedBy: 'owner',
      verifiedBy: 'owner',
      verifiedAt: new Date(),
    });

    // 2A. Simulate Fast2SMS HTTP 200 logical failure (must NOT fake delivery!)
    let providerCallCount = 0;
    const rejectingFast2SmsFetch: typeof fetch = async () => {
      providerCallCount += 1;
      return new Response(
        JSON.stringify({ return: false, status_code: 411, message: 'Insufficient SMS balance' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const failAttempt = await sendAutomaticAdmissionSms({
      student,
      stage: 'confirmed',
      env: { FAST2SMS_API_KEY: 'test-key-f2s', SMS_SENDER_ID: 'SIDMTH' },
      fetchImpl: rejectingFast2SmsFetch,
    });

    assert.equal(failAttempt.skipped, false);
    assert.equal(failAttempt.reason, 'FAILED');
    assert.equal(failAttempt.notification?.status, 'failed');
    assert.ok(failAttempt.notification?.errorMessage?.includes('Insufficient SMS balance'));
    if (failAttempt.notification) createdNotificationIds.push(failAttempt.notification.id);

    // 2B. Provider now accepts SMS -> retry on SAME dedupe key MUST NOT be blocked by prior failure!
    const sentPayloads: Array<{ url: string; body: string }> = [];
    const acceptingFast2SmsFetch: typeof fetch = async (input, init) => {
      providerCallCount += 1;
      sentPayloads.push({
        url: typeof input === 'string' ? input : input.toString(),
        body: String(init?.body || ''),
      });
      return new Response(
        JSON.stringify({
          return: true,
          request_id: `f2s-confirmed-${providerCallCount}`,
          message: ['SMS sent successfully.'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const recoveredAttempt = await sendAutomaticAdmissionSms({
      student,
      stage: 'confirmed',
      env: { FAST2SMS_API_KEY: 'test-key-f2s', SMS_SENDER_ID: 'SIDMTH' },
      fetchImpl: acceptingFast2SmsFetch,
    });

    assert.equal(recoveredAttempt.skipped, false);
    assert.equal(recoveredAttempt.reason, 'SENT');
    assert.equal(recoveredAttempt.notification?.id, failAttempt.notification?.id); // Updated in-place!
    assert.equal(recoveredAttempt.notification?.status, 'sent');
    assert.equal(recoveredAttempt.notification?.retryCount, 1);
    assert.ok(recoveredAttempt.notification?.providerRef?.startsWith('f2s-confirmed-'));
    assert.equal(recoveredAttempt.notification?.recipientMobile, '9876543210');

    const admissionReqJson = JSON.parse(sentPayloads[0].body);
    assert.equal(admissionReqJson.numbers, '9876543210');
    assert.ok(admissionReqJson.message.includes('Rohan Test Kumar'));
    assert.ok(admissionReqJson.message.includes('completed'));

    // 2C. Second Admission SMS after successful delivery MUST be strictly blocked (no duplicates!)
    const callsBeforeDedupe = sentPayloads.length;
    const duplicateAttempt = await sendAutomaticAdmissionSms({
      student,
      stage: 'confirmed',
      env: { FAST2SMS_API_KEY: 'test-key-f2s', SMS_SENDER_ID: 'SIDMTH' },
      fetchImpl: acceptingFast2SmsFetch,
    });
    assert.equal(duplicateAttempt.skipped, true);
    assert.equal(duplicateAttempt.reason, 'DUPLICATE_PREVENTED');
    assert.equal(sentPayloads.length, callsBeforeDedupe);

    // 3A. Monthly Fee Reminder batch for this student -> sends exact fee breakdown & confirms delivery
    const monthlyRun1 = await runAutomaticMonthlyFeeReminders({
      triggeredBy: 'integration_test',
      role: 'system',
      studentId: student.id,
      env: { FAST2SMS_API_KEY: 'test-key-f2s', SMS_SENDER_ID: 'SIDMTH' },
      fetchImpl: acceptingFast2SmsFetch,
    });

    assert.equal(monthlyRun1.eligibleCount, 1);
    assert.equal(monthlyRun1.sentCount, 1);
    assert.equal(monthlyRun1.failedCount, 0);
    assert.equal(monthlyRun1.results[0].outcome, 'sent');
    if (monthlyRun1.results[0].notificationId) {
      createdNotificationIds.push(monthlyRun1.results[0].notificationId);
    }

    const monthlyReqJson = JSON.parse(sentPayloads[sentPayloads.length - 1].body);
    assert.equal(monthlyReqJson.numbers, '9876543210');
    assert.ok(monthlyReqJson.message.includes('Rohan Test Kumar'));
    assert.ok(monthlyReqJson.message.includes('Current Month Fee: ₹500'));
    assert.ok(monthlyReqJson.message.includes('Previous Outstanding Fee: ₹500'));
    assert.ok(monthlyReqJson.message.includes('Verified Payments: ₹300'));
    assert.ok(monthlyReqJson.message.includes('Total Remaining Fee: ₹700'));

    // 3B. Second Monthly Fee Reminder run in the same month MUST skip as duplicate (zero extra SMS!)
    const callsBeforeMonthlyDedupe = sentPayloads.length;
    const monthlyRun2 = await runAutomaticMonthlyFeeReminders({
      triggeredBy: 'integration_test',
      role: 'system',
      studentId: student.id,
      env: { FAST2SMS_API_KEY: 'test-key-f2s', SMS_SENDER_ID: 'SIDMTH' },
      fetchImpl: acceptingFast2SmsFetch,
    });

    assert.equal(monthlyRun2.sentCount, 0);
    assert.equal(monthlyRun2.skippedDuplicateCount, 1);
    assert.equal(monthlyRun2.results[0].outcome, 'skipped_duplicate');
    assert.equal(sentPayloads.length, callsBeforeMonthlyDedupe);
  } finally {
    // Clean up all synthetic test records so PostgreSQL remains spotless
    if (createdNotificationIds.length > 0) {
      await db.delete(notifications).where(inArray(notifications.id, createdNotificationIds));
    }
    if (createdStudentIds.length > 0) {
      await db.delete(notifications).where(inArray(notifications.studentId, createdStudentIds));
      await db.delete(payments).where(inArray(payments.studentId, createdStudentIds));
      await db.delete(feeCycles).where(inArray(feeCycles.studentId, createdStudentIds));
      await db.delete(students).where(inArray(students.id, createdStudentIds));
    }
    await db.delete(auditLogs).where(eq(auditLogs.actor, 'integration_test'));
  }
});
