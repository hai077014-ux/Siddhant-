import test from 'node:test';
import assert from 'node:assert/strict';
import { inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { feeCycles, payments, students } from '../db/schema.ts';
import { computeMissingFeeCycles } from '../utils/feeEngine.ts';
import { isChildOwnedByParent } from '../utils/parentFamily.ts';
import { createDynamicQrPaymentRequest, getEnrichedStudents } from './services.ts';

test('one parent mobile links 3 separate children with isolated IDs, fees, and payments, auto-adds 4th sibling, and blocks cross-parent access', async () => {
  const suffix = String(Date.now()).slice(-6);
  const sharedParentMobile = `7890${suffix}`;
  const otherParentMobile = `8901${suffix}`;
  const createdIds: number[] = [];
  const todayIso = new Date().toISOString().slice(0, 10);

  async function insertChild(params: {
    code: string;
    name: string;
    className: string;
    monthlyFee: number;
    parentMobile: string;
    admissionDate: string;
  }) {
    const [row] = await db
      .insert(students)
      .values({
        studentCode: params.code,
        studentName: params.name,
        fatherName: 'Rajesh Verma',
        parentMobile: params.parentMobile,
        altMobile: null,
        village: 'Sagar churaman',
        className: params.className,
        monthlyFee: params.monthlyFee,
        admissionDate: params.admissionDate,
        status: 'active',
        preferredLanguage: 'hi',
        callConsent: true,
        photoUrl: null,
      })
      .returning();
    createdIds.push(row.id);

    const cycles = computeMissingFeeCycles({
      studentId: row.id,
      admissionDate: row.admissionDate,
      currentMonthlyFee: row.monthlyFee,
      status: 'active',
      existingCycles: [],
      asOfDate: todayIso,
    });
    if (cycles.length > 0) {
      await db.insert(feeCycles).values(cycles).onConflictDoNothing();
    }
    return row;
  }

  try {
    // 1. Admit 3 separate siblings under the EXACT SAME parent mobile number + 1 unrelated student under another mobile
    const child1 = await insertChild({
      code: `MC1-${suffix}`,
      name: 'Aarav Verma',
      className: 'Class 10th',
      monthlyFee: 600,
      parentMobile: sharedParentMobile,
      admissionDate: todayIso,
    });
    const child2 = await insertChild({
      code: `MC2-${suffix}`,
      name: 'Ananya Verma',
      className: 'Class 8th',
      monthlyFee: 500,
      parentMobile: sharedParentMobile,
      admissionDate: todayIso,
    });
    const child3 = await insertChild({
      code: `MC3-${suffix}`,
      name: 'Rohan Verma',
      className: 'Class 6th',
      monthlyFee: 400,
      parentMobile: sharedParentMobile,
      admissionDate: todayIso,
    });
    const unrelatedChild = await insertChild({
      code: `MCX-${suffix}`,
      name: 'Other Family Child',
      className: 'Class 12th',
      monthlyFee: 900,
      parentMobile: otherParentMobile,
      admissionDate: todayIso,
    });

    // 2. Record completely separate payments for Child 1 (partial ₹200 verified) & Child 2 (full ₹500 verified)
    //    while Child 3 has ₹0 paid (full ₹400 remaining).
    await db.insert(payments).values([
      {
        receiptNo: `RCP-MC1-${suffix}`,
        studentId: child1.id,
        amount: 200,
        paymentDate: todayIso,
        paymentTime: '10:00 AM',
        paymentMethod: 'Cash',
        status: 'verified',
        submittedBy: 'owner',
        verifiedBy: 'owner',
        verifiedAt: new Date(),
        totalPaidAfter: 200,
        balanceAfter: 400,
      },
      {
        receiptNo: `RCP-MC2-${suffix}`,
        studentId: child2.id,
        amount: 500,
        paymentDate: todayIso,
        paymentTime: '10:05 AM',
        paymentMethod: 'PhonePe QR',
        status: 'verified',
        submittedBy: 'owner',
        verifiedBy: 'owner',
        verifiedAt: new Date(),
        totalPaidAfter: 500,
        balanceAfter: 0,
      },
    ]);

    // 3. Parent logs in once with sharedParentMobile -> retrieves ALL 3 separate children, never unrelatedChild
    const linked = await getEnrichedStudents({
      parentMobile: sharedParentMobile,
      includeDetails: true,
    });

    assert.equal(linked.length, 3, 'Parent with 3 children must receive all 3 separate student records');
    assert.equal(
      linked.some((c) => c.id === unrelatedChild.id),
      false,
      'Must never include students belonging to another parent mobile'
    );

    const byCode = new Map(linked.map((c) => [c.studentCode, c]));
    const c1 = byCode.get(`MC1-${suffix}`)!;
    const c2 = byCode.get(`MC2-${suffix}`)!;
    const c3 = byCode.get(`MC3-${suffix}`)!;

    // Verify complete isolation of fees, remaining balance, and payment history across siblings
    assert.equal(c1.monthlyFee, 600);
    assert.equal(c1.feeSummary.totalFeePaid, 200);
    assert.equal(c1.feeSummary.remainingFee, 400);
    assert.equal(c1.payments?.length, 1);

    assert.equal(c2.monthlyFee, 500);
    assert.equal(c2.feeSummary.totalFeePaid, 500);
    assert.equal(c2.feeSummary.remainingFee, 0);
    assert.equal(c2.payments?.length, 1);

    assert.equal(c3.monthlyFee, 400);
    assert.equal(c3.feeSummary.totalFeePaid, 0);
    assert.equal(c3.feeSummary.remainingFee, 400);
    assert.equal(c3.payments?.length, 0);

    // 4. Admit a 4th child under the existing parent mobile -> automatically appears under same parent login!
    const child4 = await insertChild({
      code: `MC4-${suffix}`,
      name: 'Kavya Verma',
      className: 'Class 5th',
      monthlyFee: 350,
      parentMobile: sharedParentMobile,
      admissionDate: todayIso,
    });
    const linkedAfterFourth = await getEnrichedStudents({
      parentMobile: sharedParentMobile,
      includeDetails: true,
    });
    assert.equal(linkedAfterFourth.length, 4, 'Newly admitted sibling must automatically appear under existing parent mobile');
    assert.ok(linkedAfterFourth.some((c) => c.id === child4.id && c.studentCode === `MC4-${suffix}`));

    // 5. Verify strict cross-parent access control: sharedParentMobile CANNOT access or pay for unrelatedChild
    assert.equal(isChildOwnedByParent(unrelatedChild.parentMobile, sharedParentMobile), false);
    await assert.rejects(
      () =>
        createDynamicQrPaymentRequest({
          studentId: unrelatedChild.id,
          amount: 500,
          parentMobile: sharedParentMobile,
        }),
      /forbidden|own linked child|not linked/i
    );
  } finally {
    if (createdIds.length > 0) {
      await db.delete(payments).where(inArray(payments.studentId, createdIds));
      await db.delete(feeCycles).where(inArray(feeCycles.studentId, createdIds));
      await db.delete(students).where(inArray(students.id, createdIds));
    }
  }
});
