import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCloudDocumentFilename,
  buildDocumentFilename,
  normalizeDocumentDate,
  sanitizeFilenameSegment,
} from './documentFilename.ts';

describe('buildDocumentFilename', () => {
  it('matches exact requested examples for Fee Receipt, Admission Form, and Student ID Card', () => {
    assert.equal(
      buildDocumentFilename({
        schoolName: 'SIDDHANT MATHEMATICS CLASS',
        documentType: 'Fee Receipt',
        studentName: 'Rahul',
        date: '2026-12-02',
      }),
      'Siddhant_Mathematics_Class_Fee_Receipt_Rahul_2026-12-02.pdf'
    );

    assert.equal(
      buildDocumentFilename({
        schoolName: 'SIDDHANT MATHEMATICS CLASS',
        documentType: 'Admission Form',
        studentName: 'Rahul',
      }),
      'Siddhant_Mathematics_Class_Admission_Form_Rahul.pdf'
    );

    assert.equal(
      buildDocumentFilename({
        schoolName: 'SIDDHANT MATHEMATICS CLASS',
        documentType: 'Student ID Card',
        studentName: 'Rahul',
      }),
      'Siddhant_Mathematics_Class_Student_ID_Card_Rahul.pdf'
    );
  });

  it('omits missing, empty, or placeholder student names and dates cleanly without undefined', () => {
    const noStudent = buildDocumentFilename({
      schoolName: 'SIDDHANT MATHEMATICS CLASS',
      documentType: 'Monthly Fee Report',
      studentName: undefined,
      date: '2026-12',
    });
    assert.equal(noStudent, 'Siddhant_Mathematics_Class_Monthly_Fee_Report_2026-12.pdf');
    assert.equal(noStudent.includes('undefined'), false);
    assert.equal(noStudent.includes('__'), false);

    const placeholderInputs = buildDocumentFilename({
      schoolName: 'SIDDHANT MATHEMATICS CLASS',
      documentType: 'Fee Receipt',
      studentName: 'undefined',
      date: 'null',
    });
    assert.equal(placeholderInputs, 'Siddhant_Mathematics_Class_Fee_Receipt.pdf');

    const emptyDash = buildDocumentFilename({
      schoolName: 'SIDDHANT MATHEMATICS CLASS',
      documentType: 'Admission Form',
      studentName: '—',
      date: '',
    });
    assert.equal(emptyDash, 'Siddhant_Mathematics_Class_Admission_Form.pdf');
  });

  it('falls back cleanly to Siddhant_Mathematics_Class when schoolName is non-ASCII or empty', () => {
    assert.equal(
      buildDocumentFilename({
        schoolName: 'विद्यासेतु कोचिंग संस्थान',
        documentType: 'Student ID Card',
        studentName: 'Pawan Kumar',
      }),
      'Siddhant_Mathematics_Class_Student_ID_Card_Pawan_Kumar.pdf'
    );

    assert.equal(
      buildDocumentFilename({
        schoolName: '',
        documentType: 'Fee Receipt',
        studentName: 'Angad kumar',
        date: '2026-12-02',
      }),
      'Siddhant_Mathematics_Class_Fee_Receipt_Angad_Kumar_2026-12-02.pdf'
    );
  });

  it('removes illegal Windows and Android characters and prevents path traversal', () => {
    const filename = buildDocumentFilename({
      schoolName: 'Siddhant Mathematics Class',
      documentType: 'Fee Receipt',
      studentName: '../Rahul: *Sharma? <1>/\\|"',
      date: '2026-12-02T10:15:00Z',
    });
    assert.equal(filename, 'Siddhant_Mathematics_Class_Fee_Receipt_Rahul_Sharma_1_2026-12-02.pdf');
    assert.equal(/[<>:"/\\|?*\x00-\x1f]/.test(filename), false);
    assert.equal(filename.includes('..'), false);
  });

  it('normalizes DD-MM-YYYY and Date objects and supports custom extensions', () => {
    assert.equal(normalizeDocumentDate('02/12/2026'), '2026-12-02');
    assert.equal(normalizeDocumentDate('2026-12-02T09:00:00.000Z'), '2026-12-02');
    assert.equal(normalizeDocumentDate('invalid-date'), '');

    const xlsName = buildDocumentFilename({
      schoolName: 'SIDDHANT MATHEMATICS CLASS',
      documentType: 'Monthly Fee Report',
      date: '2026-12',
      extension: '.XLS',
    });
    assert.equal(xlsName, 'Siddhant_Mathematics_Class_Monthly_Fee_Report_2026-12.xls');
  });

  it('keeps very long student names short and readable', () => {
    const filename = buildDocumentFilename({
      schoolName: 'SIDDHANT MATHEMATICS CLASS',
      documentType: 'Admission Form',
      studentName: 'Rahul Kumar Verma Pratap Singh Chaudhary Bihar India',
      date: '2026-12-02',
    });
    assert.ok(filename.length <= 105, `Expected concise filename, got length ${filename.length}: ${filename}`);
    assert.equal(filename.endsWith('_2026-12-02.pdf'), true);
    assert.equal(filename.includes('__'), false);
  });

  it('falls back to studentCode when student name is non-ASCII Devanagari', () => {
    const filename = buildDocumentFilename({
      schoolName: 'SIDDHANT MATHEMATICS CLASS',
      documentType: 'Student ID Card',
      studentName: 'राहुल कुमार',
      fallbackStudentIdentifier: 'STU-2026-0048',
    });
    assert.equal(filename, 'Siddhant_Mathematics_Class_Student_ID_Card_STU_2026_0048.pdf');
  });

  it('prefixes cloud document downloads cleanly without duplicating school name', () => {
    assert.equal(
      buildCloudDocumentFilename({
        schoolName: 'SIDDHANT MATHEMATICS CLASS',
        originalFileName: 'class_10_algebra_notes.pdf',
      }),
      'Siddhant_Mathematics_Class_Class_10_Algebra_Notes.pdf'
    );

    assert.equal(
      buildCloudDocumentFilename({
        schoolName: 'SIDDHANT MATHEMATICS CLASS',
        originalFileName: 'Siddhant_Mathematics_Class_Syllabus.pdf',
      }),
      'Siddhant_Mathematics_Class_Syllabus.pdf'
    );
  });

  it('sanitizes segments while preserving acronyms', () => {
    assert.equal(sanitizeFilenameSegment('Student ID Card'), 'Student_ID_Card');
    assert.equal(sanitizeFilenameSegment('Fee QR Code'), 'Fee_QR_Code');
  });
});
