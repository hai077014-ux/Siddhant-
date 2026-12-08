import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CLOUD_STORAGE_BYTES,
  MAX_SINGLE_FILE_BYTES,
  STORAGE_LIMIT_REACHED_MESSAGE,
  buildCloudStoragePath,
  computeStorageSummary,
  formatStorageBytes,
  validateFileForUpload,
} from './cloudStorage.ts';

test('MAX_CLOUD_STORAGE_BYTES is exact 10 GB (10,737,418,240 bytes)', () => {
  assert.equal(MAX_CLOUD_STORAGE_BYTES, 10_737_418_240);
  assert.equal(formatStorageBytes(MAX_CLOUD_STORAGE_BYTES), '10 GB');
});

test('Allows valid images, PDFs, and documents within 10GB limit', () => {
  const samples = [
    { fileName: 'student-photo.jpg', mimeType: 'image/jpeg', sizeBytes: 450_000, expectedCategory: 'image' },
    { fileName: 'fee-syllabus.pdf', mimeType: 'application/pdf', sizeBytes: 2_500_000, expectedCategory: 'pdf' },
    { fileName: 'attendance-sheet.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sizeBytes: 120_000, expectedCategory: 'document' },
    { fileName: 'notes.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sizeBytes: 300_000, expectedCategory: 'document' },
  ];

  for (const s of samples) {
    const res = validateFileForUpload({
      fileName: s.fileName,
      mimeType: s.mimeType,
      sizeBytes: s.sizeBytes,
      currentEffectiveUsedBytes: 0,
    });
    assert.equal(res.ok, true);
    assert.equal(res.category, s.expectedCategory);
  }
});

test('Blocks unsafe executables and scripts (XSS/malware protection)', () => {
  const blocked = [
    { fileName: 'payload.html', mimeType: 'text/html' },
    { fileName: 'xss.svg', mimeType: 'image/svg+xml' },
    { fileName: 'script.js', mimeType: 'application/javascript' },
    { fileName: 'virus.exe', mimeType: 'application/octet-stream' },
  ];

  for (const b of blocked) {
    const res = validateFileForUpload({
      fileName: b.fileName,
      mimeType: b.mimeType,
      sizeBytes: 1024,
      currentEffectiveUsedBytes: 0,
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'UNSUPPORTED_FILE_TYPE');
  }
});

test('Strictly enforces the exact 10GB limit and returns required message', () => {
  const almostFull = MAX_CLOUD_STORAGE_BYTES - 1024;

  // Fits exactly at 10 GB ceiling -> allowed
  const exactFit = validateFileForUpload({
    fileName: 'exact.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    currentEffectiveUsedBytes: almostFull,
  });
  assert.equal(exactFit.ok, true);

  // Exceeds 10 GB by even 1 byte -> rejected with exact required message
  const overByOneByte = validateFileForUpload({
    fileName: 'over.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 1025,
    currentEffectiveUsedBytes: almostFull,
  });
  assert.equal(overByOneByte.ok, false);
  assert.equal(overByOneByte.code, 'STORAGE_LIMIT_REACHED');
  assert.equal(overByOneByte.error, STORAGE_LIMIT_REACHED_MESSAGE);
});

test('Rejects empty files and oversized single files (> 500MB)', () => {
  const empty = validateFileForUpload({
    fileName: 'empty.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 0,
    currentEffectiveUsedBytes: 0,
  });
  assert.equal(empty.ok, false);
  assert.equal(empty.code, 'INVALID_FILE_SIZE');

  const huge = validateFileForUpload({
    fileName: 'huge.pdf',
    mimeType: 'application/pdf',
    sizeBytes: MAX_SINGLE_FILE_BYTES + 1,
    currentEffectiveUsedBytes: 0,
  });
  assert.equal(huge.ok, false);
  assert.equal(huge.code, 'SINGLE_FILE_TOO_LARGE');
});

test('computeStorageSummary deduplicates by fileId and accurately updates after deletion', () => {
  const summaryWithDup = computeStorageSummary({
    committedFiles: [
      { fileId: 'file_a', sizeBytes: 1024 * 1024 * 100 }, // 100 MB
      { fileId: 'file_a', sizeBytes: 1024 * 1024 * 100 }, // duplicate entry ignored
      { fileId: 'file_b', sizeBytes: 1024 * 1024 * 50 },  // 50 MB
    ],
  });
  assert.equal(summaryWithDup.fileCount, 2);
  assert.equal(summaryWithDup.usedBytes, 150 * 1024 * 1024);
  assert.equal(summaryWithDup.availableBytes, MAX_CLOUD_STORAGE_BYTES - 150 * 1024 * 1024);

  // After deleting file_a
  const afterDelete = computeStorageSummary({
    committedFiles: [{ fileId: 'file_b', sizeBytes: 1024 * 1024 * 50 }],
  });
  assert.equal(afterDelete.fileCount, 1);
  assert.equal(afterDelete.usedBytes, 50 * 1024 * 1024);
  assert.equal(afterDelete.availableBytes, MAX_CLOUD_STORAGE_BYTES - 50 * 1024 * 1024);
});

test('buildCloudStoragePath produces safe collision-free Firebase Storage path', () => {
  const path = buildCloudStoragePath('cf_20261128_abc123', 'Class 12 Maths Notes.pdf');
  assert.equal(path, 'cloud-storage/cf_20261128_abc123/Class_12_Maths_Notes.pdf');
});
