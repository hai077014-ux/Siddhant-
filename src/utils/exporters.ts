import { jsPDF } from 'jspdf';
import autoTableImport from 'jspdf-autotable';
import type { MonthlyReportData, PaymentItem, StudentWithSummary } from '../types';
import {
  buildCloudDocumentFilename,
  buildDocumentFilename,
  DEFAULT_SCHOOL_NAME,
} from './documentFilename';
import { formatDateDDMMYYYY } from './i18n';

const autoTable: typeof autoTableImport =
  typeof autoTableImport === 'function'
    ? autoTableImport
    : ((autoTableImport as unknown as { default?: typeof autoTableImport })?.default ?? autoTableImport);

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toPdfAscii(value: unknown, fallback = '—'): string {
  const cleaned = String(value ?? '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function getPdfSchoolLabel(instituteName?: string | null): string {
  return toPdfAscii(instituteName, DEFAULT_SCHOOL_NAME);
}

function detectImageFormat(dataUrl: string): 'JPEG' | 'PNG' | 'WEBP' | null {
  const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,/i);
  if (!match) return null;
  const fmt = match[1].toUpperCase();
  if (fmt === 'JPG') return 'JPEG';
  if (fmt === 'JPEG' || fmt === 'PNG' || fmt === 'WEBP') return fmt;
  return null;
}

function tryAddPhotoToPdf(
  doc: jsPDF,
  photoUrl: string | null | undefined,
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  if (!photoUrl || !photoUrl.startsWith('data:image/')) return false;
  const format = detectImageFormat(photoUrl);
  if (!format) return false;
  try {
    doc.addImage(photoUrl, format, x, y, width, height);
    return true;
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): string {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return filename;
}

export async function downloadRemoteDocument(params: {
  url: string;
  originalFileName: string;
  instituteName?: string | null;
  date?: string | Date | null;
}): Promise<string> {
  const filename = buildCloudDocumentFilename({
    schoolName: params.instituteName,
    originalFileName: params.originalFileName,
    date: params.date,
  });

  try {
    const response = await fetch(params.url);
    if (response.ok) {
      const blob = await response.blob();
      return triggerBlobDownload(blob, filename);
    }
  } catch {
    // Fallback to direct anchor download when cross-origin fetch is restricted
  }

  const a = document.createElement('a');
  a.href = params.url;
  a.download = filename;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return filename;
}

function buildWorksheetXml(name: string, headers: string[], rows: Array<Array<string | number>>): string {
  const headerCells = headers
    .map((h) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('');
  const bodyRows = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          const isNum = typeof cell === 'number' && Number.isFinite(cell);
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(cell)}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('');

  return `<Worksheet ss:Name="${escapeXml(name)}"><Table><Row>${headerCells}</Row>${bodyRows}</Table></Worksheet>`;
}

export function exportMonthlyReportPdf(report: MonthlyReportData, instituteName?: string): string {
  const schoolLabel = getPdfSchoolLabel(instituteName);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(`${schoolLabel} - Monthly Fee Report`, 40, 44);

  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text(`Report Month: ${report.month}   |   Institute: ${schoolLabel}`, 40, 64);

  autoTable(doc, {
    startY: 80,
    head: [
      [
        'Fees Generated (INR)',
        'Fees Collected (INR)',
        'Remaining Fees (INR)',
        'Students Fully Paid',
        'Students With Pending Fees',
      ],
    ],
    body: [
      [
        `Rs. ${report.totalFeesGenerated.toLocaleString('en-IN')}`,
        `Rs. ${report.totalFeesCollected.toLocaleString('en-IN')}`,
        `Rs. ${report.totalRemainingFees.toLocaleString('en-IN')}`,
        String(report.paidStudentsCount),
        String(report.pendingStudentsCount),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 140;

  autoTable(doc, {
    startY: finalY + 20,
    head: [
      [
        'Student ID',
        'Student Name',
        'Father Name',
        'Class',
        'Village',
        'Mobile',
        'Monthly Fee',
        'Total Due',
        'Total Paid',
        'Remaining',
        'Month Paid',
      ],
    ],
    body: report.students.map((s) => [
      toPdfAscii(s.studentCode),
      toPdfAscii(s.studentName),
      toPdfAscii(s.fatherName),
      toPdfAscii(s.className),
      toPdfAscii(s.village),
      toPdfAscii(s.parentMobile),
      `Rs. ${s.monthlyFee}`,
      `Rs. ${s.totalDue}`,
      `Rs. ${s.totalPaid}`,
      `Rs. ${s.remainingFee}`,
      `Rs. ${s.monthCollected}`,
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
  });

  const filename = buildDocumentFilename({
    schoolName: instituteName,
    documentType: 'Monthly Fee Report',
    date: report.month,
    extension: 'pdf',
  });
  doc.save(filename);
  return filename;
}

export function exportMonthlyReportExcel(report: MonthlyReportData, instituteName?: string): string {
  const summarySheet = buildWorksheetXml(
    'Summary',
    [
      'Month',
      'Monthly Fees Generated (INR)',
      'Monthly Fees Collected (INR)',
      'Total Remaining Fees (INR)',
      'Paid Students Count',
      'Pending Students Count',
    ],
    [
      [
        report.month,
        report.totalFeesGenerated,
        report.totalFeesCollected,
        report.totalRemainingFees,
        report.paidStudentsCount,
        report.pendingStudentsCount,
      ],
    ]
  );

  const studentsSheet = buildWorksheetXml(
    'Students',
    [
      'Student ID',
      'Student Name',
      'Father Name',
      'Class',
      'Village',
      'Parent Mobile',
      'Monthly Fee (INR)',
      'Total Fee Due (INR)',
      'Total Fee Paid (INR)',
      'Remaining Fee (INR)',
      'Collected This Month (INR)',
      'Status',
    ],
    report.students.map((s) => [
      s.studentCode,
      s.studentName,
      s.fatherName,
      s.className,
      s.village,
      s.parentMobile,
      s.monthlyFee,
      s.totalDue,
      s.totalPaid,
      s.remainingFee,
      s.monthCollected,
      s.status,
    ])
  );

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<?mso-application progid="Excel.Sheet"?>` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    `<Styles><Style ss:ID="Header"><Font ss:Bold="1"/></Style></Styles>` +
    summarySheet +
    studentsSheet +
    `</Workbook>`;

  const filename = buildDocumentFilename({
    schoolName: instituteName,
    documentType: 'Monthly Fee Report',
    date: report.month,
    extension: 'xls',
  });
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  return triggerBlobDownload(blob, filename);
}

export function exportPaymentReceiptPdf(params: {
  payment: PaymentItem;
  studentName: string;
  fatherName: string;
  studentCode: string;
  className: string;
  village: string;
  instituteName: string;
  ownerName: string;
}): string {
  const { payment, studentName, fatherName, studentCode, className, village, instituteName, ownerName } = params;
  const schoolLabel = getPdfSchoolLabel(instituteName);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a5' });

  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, 420, 82, 'F');

  doc.setTextColor(191, 219, 254);
  doc.setFontSize(9.5);
  doc.text(schoolLabel.toUpperCase(), 28, 24);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text('FEE PAYMENT RECEIPT', 28, 46);
  doc.setFontSize(10);
  doc.text(`Receipt No: ${toPdfAscii(payment.receiptNo)}`, 28, 65);

  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 98,
    theme: 'striped',
    head: [['Field', 'Details']],
    body: [
      ['Student Name', toPdfAscii(studentName)],
      ['Student ID', toPdfAscii(studentCode)],
      ["Father's Name", toPdfAscii(fatherName)],
      ['Class / Village', `${toPdfAscii(className)} - ${toPdfAscii(village)}`],
      ['Current Payment', `Rs. ${payment.amount.toLocaleString('en-IN')}`],
      [
        'Total Paid (Cumulative)',
        payment.totalPaidAfter != null ? `Rs. ${payment.totalPaidAfter.toLocaleString('en-IN')}` : '-',
      ],
      [
        'Remaining Fee',
        payment.balanceAfter != null ? `Rs. ${payment.balanceAfter.toLocaleString('en-IN')}` : '-',
      ],
      ['Payment Date', formatDateDDMMYYYY(payment.paymentDate)],
      ['Payment Time', toPdfAscii(payment.paymentTime)],
      ['Payment Method', toPdfAscii(payment.paymentMethod)],
      ['UPI UTR / Reference', toPdfAscii(payment.utrNumber, 'N/A')],
      ['Verification Status', toPdfAscii(payment.status).toUpperCase()],
      ['Verified By', toPdfAscii(payment.verifiedBy || ownerName)],
    ],
    headStyles: { fillColor: [30, 58, 138] },
    styles: { fontSize: 9.5, cellPadding: 6.5 },
  });

  const endY = (doc as any).lastAutoTable?.finalY || 440;
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Computer-generated verified fee receipt - ${schoolLabel}`, 28, endY + 24);
  doc.text(`Authorized Signatory: ${toPdfAscii(ownerName)}`, 28, endY + 40);

  const filename = buildDocumentFilename({
    schoolName: instituteName,
    documentType: 'Fee Receipt',
    studentName,
    fallbackStudentIdentifier: studentCode,
    date: payment.paymentDate,
    extension: 'pdf',
  });
  doc.save(filename);
  return filename;
}

export function exportStudentIdCardPdf(params: {
  student: StudentWithSummary;
  instituteName?: string;
  contactPhone?: string;
}): string {
  const { student, instituteName, contactPhone } = params;
  const schoolLabel = getPdfSchoolLabel(instituteName);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: [340, 490] });

  // Outer Card Border
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(1.5);
  doc.roundedRect(14, 14, 312, 462, 14, 14, 'S');

  // Top Header Band
  doc.setFillColor(15, 23, 62);
  doc.roundedRect(14, 14, 312, 74, 14, 14, 'F');
  doc.rect(14, 62, 312, 26, 'F');

  doc.setTextColor(251, 191, 36);
  doc.setFontSize(8.5);
  doc.text('DIGITAL STUDENT ID CARD', 170, 36, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(schoolLabel.toUpperCase(), 170, 56, { align: 'center' });

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8);
  doc.text(`ID: ${toPdfAscii(student.studentCode)}  |  Status: ${student.status.toUpperCase()}`, 170, 74, {
    align: 'center',
  });

  // Student Photo or Initials Badge
  const photoAdded = tryAddPhotoToPdf(doc, student.photoUrl, 130, 102, 80, 80);
  if (!photoAdded) {
    doc.setFillColor(224, 231, 255);
    doc.roundedRect(130, 102, 80, 80, 12, 12, 'F');
    doc.setTextColor(30, 58, 138);
    doc.setFontSize(22);
    const initials = toPdfAscii(student.studentName, 'ST')
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    doc.text(initials, 170, 149, { align: 'center' });
  } else {
    doc.setDrawColor(99, 102, 241);
    doc.setLineWidth(1.5);
    doc.roundedRect(130, 102, 80, 80, 6, 6, 'S');
  }

  // Student Name & Code
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text(toPdfAscii(student.studentName), 170, 204, { align: 'center' });

  doc.setTextColor(67, 56, 202);
  doc.setFontSize(10);
  doc.text(toPdfAscii(student.studentCode), 170, 220, { align: 'center' });

  // Details Table
  autoTable(doc, {
    startY: 234,
    margin: { left: 28, right: 28 },
    theme: 'plain',
    styles: { fontSize: 9.5, cellPadding: 5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: [71, 85, 105], cellWidth: 105 },
      1: { halign: 'right' },
    },
    body: [
      ["Father's Name", toPdfAscii(student.fatherName)],
      ['Class / Batch', toPdfAscii(student.className)],
      ['Village / Address', toPdfAscii(student.village)],
      ['Admission Date', formatDateDDMMYYYY(student.admissionDate)],
      ['Parent Mobile', `+91 ${toPdfAscii(student.parentMobile)}`],
      ['Monthly Fee', `Rs. ${student.monthlyFee.toLocaleString('en-IN')}`],
      ['Remaining Fee', `Rs. ${Math.max(0, student.feeSummary.remainingFee).toLocaleString('en-IN')}`],
    ],
  });

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(28, 434, 312, 434);
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(8.5);
  doc.text(`Helpline: ${toPdfAscii(contactPhone, '+91 73720 35506')}`, 170, 452, { align: 'center' });
  doc.text(`Valid Digital ID Card - ${schoolLabel}`, 170, 466, { align: 'center' });

  const filename = buildDocumentFilename({
    schoolName: instituteName,
    documentType: 'Student ID Card',
    studentName: student.studentName,
    fallbackStudentIdentifier: student.studentCode,
    extension: 'pdf',
  });
  doc.save(filename);
  return filename;
}

export function exportAdmissionFormPdf(params: {
  student: StudentWithSummary;
  instituteName?: string;
  ownerName?: string;
  contactPhone?: string;
  contactAddress?: string;
}): string {
  const { student, instituteName, ownerName, contactPhone, contactAddress } = params;
  const schoolLabel = getPdfSchoolLabel(instituteName);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  // Institutional Header
  doc.setFillColor(15, 23, 62);
  doc.rect(0, 0, 595, 96, 'F');

  doc.setTextColor(251, 191, 36);
  doc.setFontSize(10);
  doc.text('STUDENT ADMISSION FORM & ENROLLMENT RECORD', 40, 32);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(schoolLabel.toUpperCase(), 40, 56);

  doc.setTextColor(203, 213, 225);
  doc.setFontSize(9.5);
  const subtitleParts = [
    contactAddress ? toPdfAscii(contactAddress, '') : '',
    contactPhone ? `Helpline: ${toPdfAscii(contactPhone, '')}` : '',
  ].filter(Boolean);
  if (subtitleParts.length > 0) {
    doc.text(subtitleParts.join('   |   '), 40, 76);
  }

  // Student Summary & Photo Block
  const photoAdded = tryAddPhotoToPdf(doc, student.photoUrl, 470, 114, 84, 84);
  if (photoAdded) {
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(1);
    doc.rect(470, 114, 84, 84, 'S');
  }

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text(toPdfAscii(student.studentName), 40, 134);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Student ID: ${toPdfAscii(student.studentCode)}`, 40, 154);
  doc.text(`Admission Date: ${formatDateDDMMYYYY(student.admissionDate)}`, 40, 170);
  doc.text(`Admission Status: ${student.status.toUpperCase()}`, 40, 186);

  // Student & Parent Details Table
  autoTable(doc, {
    startY: 214,
    margin: { left: 40, right: 40 },
    theme: 'striped',
    head: [['Student & Admission Details', 'Information']],
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
    styles: { fontSize: 10, cellPadding: 8 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 190 } },
    body: [
      ['Student Full Name', toPdfAscii(student.studentName)],
      ['Unique Student ID', toPdfAscii(student.studentCode)],
      ["Father's / Guardian's Name", toPdfAscii(student.fatherName)],
      ['Class / Batch', toPdfAscii(student.className)],
      ['Village / Address', toPdfAscii(student.village)],
      ['Registered Parent Mobile', `+91 ${toPdfAscii(student.parentMobile)}`],
      ['Alternative Mobile', student.altMobile ? `+91 ${toPdfAscii(student.altMobile)}` : 'N/A'],
      ['Admission Date', formatDateDDMMYYYY(student.admissionDate)],
      ['Monthly Coaching Fee', `Rs. ${student.monthlyFee.toLocaleString('en-IN')}`],
      ['Preferred Language', toPdfAscii(student.preferredLanguage).toUpperCase()],
      ['SMS & Reminder Consent', student.callConsent ? 'Enabled' : 'Opted Out'],
    ],
  });

  const midY = (doc as any).lastAutoTable?.finalY || 520;

  // Fee Summary Section
  autoTable(doc, {
    startY: midY + 18,
    margin: { left: 40, right: 40 },
    theme: 'grid',
    head: [['Total Course Fee', 'Total Verified Paid', 'Remaining Balance', 'Next Due Date']],
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    styles: { fontSize: 10, cellPadding: 8, halign: 'center' },
    body: [
      [
        `Rs. ${student.feeSummary.totalFeeDue.toLocaleString('en-IN')}`,
        `Rs. ${student.feeSummary.totalFeePaid.toLocaleString('en-IN')}`,
        `Rs. ${Math.max(0, student.feeSummary.remainingFee).toLocaleString('en-IN')}`,
        formatDateDDMMYYYY(student.feeSummary.nextDueDate),
      ],
    ],
  });

  const endY = (doc as any).lastAutoTable?.finalY || 640;
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Declaration: This admission record confirms official student enrollment at the coaching institute.', 40, endY + 32);

  doc.setDrawColor(148, 163, 184);
  doc.line(40, endY + 76, 200, endY + 76);
  doc.line(395, endY + 76, 555, endY + 76);
  doc.setFontSize(9);
  doc.text('Parent / Guardian Signature', 40, endY + 92);
  doc.text(`Director / Authorized Signatory (${toPdfAscii(ownerName, 'Director')})`, 395, endY + 92);

  const filename = buildDocumentFilename({
    schoolName: instituteName,
    documentType: 'Admission Form',
    studentName: student.studentName,
    fallbackStudentIdentifier: student.studentCode,
    extension: 'pdf',
  });
  doc.save(filename);
  return filename;
}

export function exportStudentLedgerPdf(params: {
  student: Pick<
    StudentWithSummary,
    'studentName' | 'studentCode' | 'fatherName' | 'className' | 'village' | 'parentMobile' | 'monthlyFee' | 'admissionDate'
  >;
  summary: {
    totalCourseFee: number;
    totalPaid: number;
    remainingFee: number;
  };
  payments: PaymentItem[];
  instituteName?: string;
}): string {
  const { student, summary, payments, instituteName } = params;
  const schoolLabel = getPdfSchoolLabel(instituteName);
  const todayIso = new Date().toISOString().slice(0, 10);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  doc.setFillColor(15, 23, 62);
  doc.rect(0, 0, 595, 86, 'F');

  doc.setTextColor(191, 219, 254);
  doc.setFontSize(9.5);
  doc.text(schoolLabel.toUpperCase(), 40, 28);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('STUDENT FEE & PAYMENT LEDGER', 40, 50);

  doc.setTextColor(203, 213, 225);
  doc.setFontSize(9.5);
  doc.text(
    `${toPdfAscii(student.studentName)} (${toPdfAscii(student.studentCode)})  |  ${toPdfAscii(student.className)}  |  Generated: ${formatDateDDMMYYYY(todayIso)}`,
    40,
    70
  );

  autoTable(doc, {
    startY: 104,
    margin: { left: 40, right: 40 },
    theme: 'grid',
    head: [['Monthly Fee', 'Total Course Fee', 'Total Verified Paid', 'Remaining Balance']],
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
    styles: { fontSize: 10, cellPadding: 8, halign: 'center' },
    body: [
      [
        `Rs. ${student.monthlyFee.toLocaleString('en-IN')}`,
        `Rs. ${summary.totalCourseFee.toLocaleString('en-IN')}`,
        `Rs. ${summary.totalPaid.toLocaleString('en-IN')}`,
        `Rs. ${Math.max(0, summary.remainingFee).toLocaleString('en-IN')}`,
      ],
    ],
  });

  const midY = (doc as any).lastAutoTable?.finalY || 170;

  autoTable(doc, {
    startY: midY + 18,
    margin: { left: 40, right: 40 },
    theme: 'striped',
    head: [['Receipt No', 'Date', 'Amount', 'Total Paid', 'Remaining', 'Method', 'Status']],
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    styles: { fontSize: 8.5, cellPadding: 6 },
    body:
      payments.length > 0
        ? payments.map((p) => [
            toPdfAscii(p.receiptNo),
            formatDateDDMMYYYY(p.paymentDate),
            `Rs. ${p.amount.toLocaleString('en-IN')}`,
            p.totalPaidAfter != null ? `Rs. ${p.totalPaidAfter.toLocaleString('en-IN')}` : '-',
            p.balanceAfter != null ? `Rs. ${p.balanceAfter.toLocaleString('en-IN')}` : '-',
            toPdfAscii(p.paymentMethod),
            toPdfAscii(p.status).toUpperCase(),
          ])
        : [['No payment transactions recorded yet', '-', '-', '-', '-', '-', '-']],
  });

  const filename = buildDocumentFilename({
    schoolName: instituteName,
    documentType: 'Fee Ledger',
    studentName: student.studentName,
    fallbackStudentIdentifier: student.studentCode,
    date: todayIso,
    extension: 'pdf',
  });
  doc.save(filename);
  return filename;
}
