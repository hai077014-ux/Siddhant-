import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { jsPDF } from 'jspdf';
import type { MonthlyReportData, PaymentItem, StudentWithSummary } from '../types.ts';
import {
  exportAdmissionFormPdf,
  exportMonthlyReportPdf,
  exportPaymentReceiptPdf,
  exportStudentIdCardPdf,
  exportStudentLedgerPdf,
} from './exporters.ts';

const sampleStudent: StudentWithSummary = {
  id: 1,
  studentCode: 'STU-2026-0048',
  studentName: 'Rahul',
  fatherName: 'Suresh Kumar',
  parentMobile: '9876543210',
  altMobile: null,
  village: 'Sagar churaman',
  className: 'Class 10',
  monthlyFee: 500,
  admissionDate: '2026-01-10',
  photoUrl: null,
  status: 'active',
  preferredLanguage: 'hi',
  callConsent: true,
  createdAt: '2026-01-10T08:00:00.000Z',
  feeSummary: {
    totalCycleFees: 1500,
    totalDiscounts: 0,
    totalExtraCharges: 0,
    totalFeeDue: 1500,
    totalFeePaid: 1000,
    pendingVerificationAmount: 0,
    remainingFee: 500,
    verifiedPaymentsCount: 2,
    latestPayment: {
      id: 10,
      receiptNo: 'RCP-20261202-001',
      amount: 500,
      paymentDate: '2026-12-02',
      paymentTime: '10:30 AM',
      paymentMethod: 'PhonePe QR',
    },
    dueCyclesCount: 3,
    nextDueDate: '2026-12-10',
    isDueOrOverdue: false,
  },
};

const samplePayment: PaymentItem = {
  id: 10,
  receiptNo: 'RCP-20261202-001',
  studentId: 1,
  studentName: 'Rahul',
  studentCode: 'STU-2026-0048',
  fatherName: 'Suresh Kumar',
  parentMobile: '9876543210',
  className: 'Class 10',
  village: 'Sagar churaman',
  amount: 500,
  paymentDate: '2026-12-02',
  paymentTime: '10:30 AM',
  paymentMethod: 'PhonePe QR',
  utrNumber: '123456789012',
  status: 'verified',
  submittedBy: 'parent',
  notes: null,
  verifiedBy: 'GUDDU SIR',
  verifiedAt: '2026-12-02T05:05:00.000Z',
  rejectionReason: null,
  totalPaidAfter: 1000,
  balanceAfter: 500,
  createdAt: '2026-12-02T05:00:00.000Z',
};

const sampleReport: MonthlyReportData = {
  month: '2026-12',
  totalFeesGenerated: 5000,
  totalFeesCollected: 3500,
  totalRemainingFees: 1500,
  paidStudentsCount: 5,
  pendingStudentsCount: 2,
  students: [
    {
      studentCode: 'STU-2026-0048',
      studentName: 'Rahul',
      fatherName: 'Suresh Kumar',
      className: 'Class 10',
      village: 'Sagar churaman',
      parentMobile: '9876543210',
      monthlyFee: 500,
      totalDue: 1500,
      totalPaid: 1000,
      remainingFee: 500,
      monthCollected: 500,
      status: 'active',
    },
  ],
};

function captureSavedPdf(fn: () => string): { savedFilename: string; returnedFilename: string; pdfHeader: string; pdfBytes: number } {
  const api = (jsPDF as any).API || (jsPDF as any).jsPDF?.API;
  assert.ok(api, 'jsPDF.API must exist');
  const originalSave = api.save;
  let capturedFilename = '';
  let capturedOutput = '';

  api.save = function (this: jsPDF, filename: string) {
    capturedFilename = filename;
    capturedOutput = this.output();
    return this;
  };

  try {
    const returnedFilename = fn();
    return {
      savedFilename: capturedFilename,
      returnedFilename,
      pdfHeader: capturedOutput.slice(0, 5),
      pdfBytes: capturedOutput.length,
    };
  } finally {
    api.save = originalSave;
  }
}

describe('Real PDF exporters with standardized Siddhant_Mathematics_Class filenames', () => {
  it('generates real Fee Receipt PDF with exact filename format', () => {
    const res = captureSavedPdf(() =>
      exportPaymentReceiptPdf({
        payment: samplePayment,
        studentName: 'Rahul',
        fatherName: 'Suresh Kumar',
        studentCode: 'STU-2026-0048',
        className: 'Class 10',
        village: 'Sagar churaman',
        instituteName: 'SIDDHANT MATHEMATICS CLASS',
        ownerName: 'GUDDU SIR',
      })
    );
    assert.equal(res.savedFilename, 'Siddhant_Mathematics_Class_Fee_Receipt_Rahul_2026-12-02.pdf');
    assert.equal(res.returnedFilename, res.savedFilename);
    assert.equal(res.pdfHeader, '%PDF-');
    assert.ok(res.pdfBytes > 1000, 'Fee Receipt PDF must contain real PDF bytes');
  });

  it('generates real Admission Form PDF with exact filename format', () => {
    const res = captureSavedPdf(() =>
      exportAdmissionFormPdf({
        student: sampleStudent,
        instituteName: 'SIDDHANT MATHEMATICS CLASS',
        ownerName: 'GUDDU SIR',
        contactPhone: '+91 73720 35506',
        contactAddress: 'Sagar churaman',
      })
    );
    assert.equal(res.savedFilename, 'Siddhant_Mathematics_Class_Admission_Form_Rahul.pdf');
    assert.equal(res.pdfHeader, '%PDF-');
    assert.ok(res.pdfBytes > 1000, 'Admission Form PDF must contain real PDF bytes');
  });

  it('generates real Student ID Card PDF with exact filename format', () => {
    const res = captureSavedPdf(() =>
      exportStudentIdCardPdf({
        student: sampleStudent,
        instituteName: 'SIDDHANT MATHEMATICS CLASS',
        contactPhone: '+91 73720 35506',
      })
    );
    assert.equal(res.savedFilename, 'Siddhant_Mathematics_Class_Student_ID_Card_Rahul.pdf');
    assert.equal(res.pdfHeader, '%PDF-');
    assert.ok(res.pdfBytes > 1000, 'Student ID Card PDF must contain real PDF bytes');
  });

  it('generates real Student Fee Ledger PDF with standardized filename', () => {
    const res = captureSavedPdf(() =>
      exportStudentLedgerPdf({
        student: sampleStudent,
        summary: { totalCourseFee: 1500, totalPaid: 1000, remainingFee: 500 },
        payments: [samplePayment],
        instituteName: 'SIDDHANT MATHEMATICS CLASS',
      })
    );
    assert.match(res.savedFilename, /^Siddhant_Mathematics_Class_Fee_Ledger_Rahul_\d{4}-\d{2}-\d{2}\.pdf$/);
    assert.equal(res.pdfHeader, '%PDF-');
    assert.ok(res.pdfBytes > 1000);
  });

  it('generates real Monthly Fee Report PDF without student placeholder', () => {
    const res = captureSavedPdf(() =>
      exportMonthlyReportPdf(sampleReport, 'SIDDHANT MATHEMATICS CLASS')
    );
    assert.equal(res.savedFilename, 'Siddhant_Mathematics_Class_Monthly_Fee_Report_2026-12.pdf');
    assert.equal(res.savedFilename.includes('undefined'), false);
    assert.equal(res.pdfHeader, '%PDF-');
    assert.ok(res.pdfBytes > 1000);
  });
});
