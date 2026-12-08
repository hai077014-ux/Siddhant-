import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { feeAdjustments, feeCycles, payments, students } from '../db/schema.ts';
import {
  getEnrichedStudents,
  PaymentTxError,
  recordVerifiedDirectPaymentTx,
} from './services.ts';
import { computeStudentPaymentLedger } from '../utils/paymentLedger.ts';

test(
  'Real PostgreSQL ACID Transaction Stress Test: 1, 10, 100, 300, and 500 unlimited partial payments + duplicate & overpayment guards',
  async () => {
    const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
    const studentCode = `TST-STRESS-${suffix}`;

    // Create an isolated temporary test student (guaranteed cleanup in finally)
    const [testStudent] = await db
      .insert(students)
      .values({
        studentCode,
        studentName: `Stress Test Student ${suffix}`,
        fatherName: 'Test Father',
        parentMobile: '9999900001',
        village: 'Test Village',
        className: 'Class 12',
        monthlyFee: 10000,
        admissionDate: '2026-11-01',
        status: 'active',
        preferredLanguage: 'en',
        callConsent: false,
      })
      .returning();

    try {
      // Establish a ₹1,50,000 total course fee (₹10,000 cycle + ₹1,40,000 course extra charge)
      await db.insert(feeCycles).values({
        studentId: testStudent.id,
        cycleMonth: '2026-11',
        dueDate: '2026-11-01',
        feeAmount: 10000,
      });
      await db.insert(feeAdjustments).values({
        studentId: testStudent.id,
        type: 'extra_charge',
        amount: 140000,
        reason: 'Annual course fee setup for 500-payment stress test',
        createdBy: 'automated_test',
      });

      // Also insert a rejected & failed payment — must NEVER deduct from remaining fee
      await db.insert(payments).values([
        {
          receiptNo: `TXN-FAIL-${suffix}-1`,
          studentId: testStudent.id,
          amount: 5000,
          paymentDate: '2026-11-01',
          paymentTime: '09:00 AM',
          paymentMethod: 'PhonePe QR',
          utrNumber: `FAILUTR${suffix}1`,
          status: 'failed',
          submittedBy: 'parent',
        },
        {
          receiptNo: `TXN-CANC-${suffix}-2`,
          studentId: testStudent.id,
          amount: 3000,
          paymentDate: '2026-11-01',
          paymentTime: '09:05 AM',
          paymentMethod: 'PhonePe QR',
          utrNumber: `CANCUTR${suffix}2`,
          status: 'cancelled',
          submittedBy: 'parent',
        },
      ]);

      const totalCourseFee = 150000;
      const checkpoints = new Set([1, 10, 100, 300, 500]);
      const amountsPattern = [100, 200, 300, 500];
      let expectedTotalPaid = 0;

      // Record 500 consecutive partial payments through the real ACID DB transaction
      for (let i = 1; i <= 500; i++) {
        const amt = amountsPattern[(i - 1) % amountsPattern.length];
        const dayNum = ((i - 1) % 20) + 1;
        const payDate = `2026-11-${String(dayNum).padStart(2, '0')}`;
        const idemKey = `stress_${suffix}_${i}`;

        const res = await recordVerifiedDirectPaymentTx({
          studentId: testStudent.id,
          amount: amt,
          paymentMethod: i % 3 === 0 ? 'PhonePe QR' : i % 2 === 0 ? 'UPI' : 'Cash',
          paymentDate: payDate,
          idempotencyKey: idemKey,
          notes: `Installment #${i}`,
          verifiedBy: 'automated_test',
        });

        expectedTotalPaid += amt;

        assert.equal(res.payment.amount, amt);
        assert.equal(res.payment.status, 'verified');
        assert.equal(res.payment.totalPaidAfter, expectedTotalPaid);
        assert.equal(res.payment.balanceAfter, totalCourseFee - expectedTotalPaid);
        assert.equal(res.feeSummary.totalFeePaid, expectedTotalPaid);
        assert.equal(res.feeSummary.remainingFee, totalCourseFee - expectedTotalPaid);

        // At milestone checkpoints (1, 10, 100, 300, 500), verify full DB ledger consistency
        if (checkpoints.has(i)) {
          // Test duplicate idempotency key is strictly blocked at checkpoint
          await assert.rejects(
            () =>
              recordVerifiedDirectPaymentTx({
                studentId: testStudent.id,
                amount: amt,
                paymentMethod: 'Cash',
                paymentDate: payDate,
                idempotencyKey: idemKey,
                verifiedBy: 'automated_test',
              }),
            (err: unknown) => err instanceof PaymentTxError && err.statusCode === 409
          );

          // Test overpayment (> remainingFee) is strictly blocked at checkpoint
          const overAmount = totalCourseFee - expectedTotalPaid + 1;
          await assert.rejects(
            () =>
              recordVerifiedDirectPaymentTx({
                studentId: testStudent.id,
                amount: overAmount,
                paymentMethod: 'Cash',
                paymentDate: payDate,
                idempotencyKey: `over_${suffix}_${i}`,
                verifiedBy: 'automated_test',
              }),
            (err: unknown) =>
              err instanceof PaymentTxError &&
              err.statusCode === 400 &&
              err.code === 'EXCEEDS_REMAINING'
          );

          const [enriched] = await getEnrichedStudents({
            studentId: testStudent.id,
            includeDetails: true,
          });
          assert.ok(enriched, `Student must exist at checkpoint ${i}`);
          assert.equal(enriched.feeSummary.totalFeeDue, totalCourseFee);
          assert.equal(enriched.feeSummary.totalFeePaid, expectedTotalPaid);
          assert.equal(enriched.feeSummary.remainingFee, totalCourseFee - expectedTotalPaid);
          assert.equal(enriched.feeSummary.verifiedPaymentsCount, i);

          const ledger = computeStudentPaymentLedger({
            totalCourseFee,
            payments: enriched.payments || [],
          });
          assert.equal(ledger.verifiedPaymentsCount, i);
          assert.equal(ledger.totalTransactionsCount, i + 2); // +2 failed/cancelled rows never deducted
          assert.equal(ledger.totalPaid, expectedTotalPaid);
          assert.equal(ledger.remainingFee, totalCourseFee - expectedTotalPaid);
        }
      }

      // Final DB row count verification: exactly 500 verified + 2 non-verified = 502 rows, zero duplicates
      const dbRows = await db
        .select()
        .from(payments)
        .where(eq(payments.studentId, testStudent.id));
      assert.equal(dbRows.length, 502);
      const uniqueReceipts = new Set(dbRows.map((r) => r.receiptNo));
      assert.equal(uniqueReceipts.size, 502);
    } finally {
      // Clean up temporary test student (cascades to its fee_cycles, fee_adjustments, payments)
      await db.delete(students).where(eq(students.id, testStudent.id));
    }
  }
);
