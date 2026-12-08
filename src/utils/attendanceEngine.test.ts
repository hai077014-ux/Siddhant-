import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shiftIsoDate,
  getConsecutiveAbsentStreak,
  findStudentsTriggeringAbsenceAlert,
  buildBulkAttendancePayload,
} from './attendanceEngine';

test('shiftIsoDate crosses month and leap-year boundaries cleanly', () => {
  assert.equal(shiftIsoDate('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftIsoDate('2024-03-01', -1), '2024-02-29');
  assert.equal(shiftIsoDate('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftIsoDate('2026-11-21', -2), '2026-11-19');
});

test('triggers alert when a student is marked absent for 3 consecutive calendar days', () => {
  const info = getConsecutiveAbsentStreak(
    [
      { date: '2026-11-19', status: 'absent' },
      { date: '2026-11-20', status: 'absent' },
      { date: '2026-11-21', status: 'absent' },
    ],
    '2026-11-21'
  );

  assert.equal(info.streakDays, 3);
  assert.equal(info.priorStreakDays, 2);
  assert.equal(info.triggersAlert, true);
  assert.deepEqual(info.streakDates, ['2026-11-19', '2026-11-20', '2026-11-21']);
});

test('does not trigger alert on only 2 consecutive absent days, but reports priorStreakDays', () => {
  const info = getConsecutiveAbsentStreak(
    [
      { date: '2026-11-19', status: 'absent' },
      { date: '2026-11-20', status: 'absent' },
    ],
    '2026-11-21'
  );

  assert.equal(info.streakDays, 0);
  assert.equal(info.priorStreakDays, 2);
  assert.equal(info.triggersAlert, false);
  assert.deepEqual(info.priorStreakDates, ['2026-11-19', '2026-11-20']);
});

test('breaks consecutive absence streak on a present day, late day, or missing gap day', () => {
  const presentInMiddle = getConsecutiveAbsentStreak(
    [
      { date: '2026-11-18', status: 'absent' },
      { date: '2026-11-19', status: 'present' },
      { date: '2026-11-20', status: 'absent' },
      { date: '2026-11-21', status: 'absent' },
    ],
    '2026-11-21'
  );
  assert.equal(presentInMiddle.streakDays, 2);
  assert.equal(presentInMiddle.triggersAlert, false);

  const lateOnRefDate = getConsecutiveAbsentStreak(
    [
      { date: '2026-11-19', status: 'absent' },
      { date: '2026-11-20', status: 'absent' },
      { date: '2026-11-21', status: 'late' },
    ],
    '2026-11-21'
  );
  assert.equal(lateOnRefDate.streakDays, 0);
  assert.equal(lateOnRefDate.triggersAlert, false);

  const missingGapDay = getConsecutiveAbsentStreak(
    [
      { date: '2026-11-18', status: 'absent' },
      // 2026-11-19 missing
      { date: '2026-11-20', status: 'absent' },
      { date: '2026-11-21', status: 'absent' },
    ],
    '2026-11-21'
  );
  assert.equal(missingGapDay.streakDays, 2);
  assert.equal(missingGapDay.triggersAlert, false);
});

test('handles month-end crossover and deduplicates already alerted student+date pairs', () => {
  const records = [
    // Student 1: 3 consecutive absent across Feb -> Mar
    { studentId: 1, date: '2026-02-27', status: 'absent' },
    { studentId: 1, date: '2026-02-28', status: 'absent' },
    { studentId: 1, date: '2026-03-01', status: 'absent' },
    // Student 2: 4 consecutive absent, already alerted on 2026-03-01
    { studentId: 2, date: '2026-02-26', status: 'absent' },
    { studentId: 2, date: '2026-02-27', status: 'absent' },
    { studentId: 2, date: '2026-02-28', status: 'absent' },
    { studentId: 2, date: '2026-03-01', status: 'absent' },
    // Student 3: only 2 consecutive absent
    { studentId: 3, date: '2026-02-28', status: 'absent' },
    { studentId: 3, date: '2026-03-01', status: 'absent' },
  ];

  const triggered = findStudentsTriggeringAbsenceAlert({
    studentIds: [1, 2, 3],
    records,
    referenceDate: '2026-03-01',
    alreadyAlertedKeys: new Set(['2:2026-03-01']),
  });

  assert.equal(triggered.length, 1);
  assert.equal(triggered[0].studentId, 1);
  assert.equal(triggered[0].streakDays, 3);
  assert.deepEqual(triggered[0].streakDates, ['2026-02-27', '2026-02-28', '2026-03-01']);
});

test('buildBulkAttendancePayload targets only active students in selected class or all classes', () => {
  const roster = [
    { id: 1, className: 'Class 10', status: 'active' },
    { id: 2, className: 'Class 10', status: 'active' },
    { id: 3, className: 'Class 10', status: 'inactive' },
    { id: 4, className: 'Class 12', status: 'active' },
  ];

  const class10Absent = buildBulkAttendancePayload(roster, 'Class 10', 'absent');
  assert.deepEqual(class10Absent.targetIds, [1, 2]);
  assert.deepEqual(class10Absent.records, [
    { studentId: 1, status: 'absent' },
    { studentId: 2, status: 'absent' },
  ]);

  const allPresent = buildBulkAttendancePayload(roster, 'all', 'present');
  assert.deepEqual(allPresent.targetIds, [1, 2, 4]);
  assert.equal(allPresent.records.length, 3);
  assert.ok(allPresent.records.every((r) => r.status === 'present'));
});
