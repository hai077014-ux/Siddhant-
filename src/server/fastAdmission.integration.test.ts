import test from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { feeCycles, notifications, students } from '../db/schema.ts';
import { computeMissingFeeCycles } from '../utils/feeEngine.ts';
import {
  enqueueAdmissionSmsJob,
  waitForIdleBackgroundJobs,
} from './backgroundJobQueue.ts';

test('fast admission DB save + async background SMS queue with transient retry + deduplication + decoupled photo update', async () => {
  const uniqueCode = `FAST-${Date.now()}`;
  const testMobile = '7372035506';
  let createdStudentId: number | null = null;

  try {
    // 1. Measure fast student admission insert + single-query fee cycle insert (same critical path as POST /api/owner/students)
    const startMs = Date.now();
    const [created] = await db
      .insert(students)
      .values({
        studentCode: uniqueCode,
        studentName: 'Speed Test Student',
        fatherName: 'Speed Test Father',
        parentMobile: testMobile,
        altMobile: null,
        village: 'Sagar churaman',
        className: 'Class 10th',
        monthlyFee: 500,
        admissionDate: new Date().toISOString().slice(0, 10),
        status: 'active',
        preferredLanguage: 'en',
        callConsent: true,
        photoUrl: null,
      })
      .returning();

    createdStudentId = created.id;

    const missingCycles = computeMissingFeeCycles({
      studentId: created.id,
      admissionDate: created.admissionDate,
      currentMonthlyFee: created.monthlyFee,
      status: 'active',
      existingCycles: [],
      asOfDate: created.admissionDate,
    });
    if (missingCycles.length > 0) {
      await db
        .insert(feeCycles)
        .values(
          missingCycles.map((c) => ({
            studentId: created.id,
            cycleMonth: c.cycleMonth,
            dueDate: c.dueDate,
            feeAmount: c.feeAmount,
          }))
        )
        .onConflictDoNothing();
    }

    const dbSaveElapsedMs = Date.now() - startMs;
    assert.ok(dbSaveElapsedMs < 5000, `Expected fast DB save, took ${dbSaveElapsedMs}ms`);

    // 2. Enqueue admission SMS in server-side background queue with a simulated slow/flaky gateway:
    //    Attempt 1 returns transient HTTP 503 after 120ms, Attempt 2 succeeds with Fast2SMS HTTP 200.
    let fetchCalls = 0;
    const flakyFast2SmsFetch = (async (_url: string | URL | Request, _init?: RequestInit) => {
      fetchCalls += 1;
      await new Promise((r) => setTimeout(r, 120));
      if (fetchCalls === 1) {
        return new Response('Service Unavailable', { status: 503 });
      }
      return new Response(
        JSON.stringify({ return: true, request_id: 'fast2sms-bg-retry-ok', message: ['SMS sent successfully.'] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const enqueueStart = Date.now();
    const firstJob = enqueueAdmissionSmsJob({
      student: {
        id: created.id,
        studentCode: created.studentCode,
        studentName: created.studentName,
        className: created.className,
        parentMobile: created.parentMobile,
        preferredLanguage: created.preferredLanguage,
        callConsent: created.callConsent,
      },
      stage: 'confirmed',
      retryDelaysMs: [80],
      env: { FAST2SMS_API_KEY: 'test-key-bg-queue' },
      fetchImpl: flakyFast2SmsFetch,
    });
    const enqueueElapsedMs = Date.now() - enqueueStart;

    // Enqueueing MUST return immediately without waiting for the 120ms+ HTTP call or retry!
    assert.equal(firstJob.queued, true);
    assert.ok(enqueueElapsedMs < 50, `Expected non-blocking enqueue (<50ms), took ${enqueueElapsedMs}ms`);

    // A duplicate enqueue while in-flight must be blocked immediately
    const duplicateWhileInFlight = enqueueAdmissionSmsJob({
      student: {
        id: created.id,
        studentCode: created.studentCode,
        studentName: created.studentName,
        className: created.className,
        parentMobile: created.parentMobile,
        preferredLanguage: created.preferredLanguage,
        callConsent: created.callConsent,
      },
      stage: 'confirmed',
      retryDelaysMs: [80],
      env: { FAST2SMS_API_KEY: 'test-key-bg-queue' },
      fetchImpl: flakyFast2SmsFetch,
    });
    assert.equal(duplicateWhileInFlight.queued, false);

    // 3. Meanwhile, perform the decoupled photo update without affecting any other student columns
    const sampleTinyPhoto = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    await db
      .update(students)
      .set({ photoUrl: sampleTinyPhoto, updatedAt: new Date() })
      .where(eq(students.id, created.id));

    const [afterPhoto] = await db.select().from(students).where(eq(students.id, created.id)).limit(1);
    assert.equal(afterPhoto.photoUrl, sampleTinyPhoto);
    assert.equal(afterPhoto.studentName, 'Speed Test Student');

    // 4. Wait for background SMS job to finish its automatic retry
    await waitForIdleBackgroundJobs(10_000);
    assert.equal(fetchCalls, 2, 'Should have tried once (503) and automatically succeeded on retry #1');

    const savedNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.studentId, created.id));
    assert.equal(savedNotifications.length, 1, 'Should maintain a single deduplicated notification row');
    assert.equal(savedNotifications[0].status, 'sent');
    assert.equal(savedNotifications[0].providerRef, 'fast2sms-bg-retry-ok');

    // 5. Enqueueing again after delivery must NOT re-send SMS (PostgreSQL dedupeKey protection)
    enqueueAdmissionSmsJob({
      student: {
        id: created.id,
        studentCode: created.studentCode,
        studentName: created.studentName,
        className: created.className,
        parentMobile: created.parentMobile,
        preferredLanguage: created.preferredLanguage,
        callConsent: created.callConsent,
      },
      stage: 'confirmed',
      retryDelaysMs: [50],
      env: { FAST2SMS_API_KEY: 'test-key-bg-queue' },
      fetchImpl: flakyFast2SmsFetch,
    });
    await waitForIdleBackgroundJobs(5_000);
    assert.equal(fetchCalls, 2, 'Already-sent admission SMS must not be sent a second time');
  } finally {
    if (createdStudentId !== null) {
      await db.delete(notifications).where(eq(notifications.studentId, createdStudentId));
      await db.delete(feeCycles).where(eq(feeCycles.studentId, createdStudentId));
      await db.delete(students).where(eq(students.id, createdStudentId));
    }
  }
});
