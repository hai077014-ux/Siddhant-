export const CONSECUTIVE_ABSENCE_THRESHOLD = 3;

export interface AttendanceRecordLite {
  studentId: number;
  date: string; // YYYY-MM-DD
  status: 'present' | 'absent' | 'late' | string;
}

export interface AbsenceStreakInfo {
  streakDays: number;
  priorStreakDays: number;
  streakDates: string[];
  priorStreakDates: string[];
  triggersAlert: boolean;
}

export interface TriggeredAbsenceCandidate {
  studentId: number;
  streakDays: number;
  streakDates: string[];
}

/**
 * Shifts an ISO date (YYYY-MM-DD) by deltaDays using UTC arithmetic
 * so timezone/DST boundaries never skew calendar days.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return isoDate;
  }
  const [year, month, day] = parts;
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function countConsecutiveAbsentEndingAt(
  statusByDate: Map<string, string>,
  endDate: string,
  maxLookbackDays = 30
): string[] {
  const datesDesc: string[] = [];
  for (let offset = 0; offset < maxLookbackDays; offset += 1) {
    const cursor = shiftIsoDate(endDate, -offset);
    if (statusByDate.get(cursor) === 'absent') {
      datesDesc.push(cursor);
    } else {
      break;
    }
  }
  return datesDesc.reverse();
}

/**
 * Computes consecutive calendar-day absence streaks ending on `referenceDate`
 * as well as ending on `referenceDate - 1 day` (used to warn the Owner before saving).
 */
export function getConsecutiveAbsentStreak(
  records: Array<{ date: string; status: string }>,
  referenceDate: string,
  threshold = CONSECUTIVE_ABSENCE_THRESHOLD
): AbsenceStreakInfo {
  const statusByDate = new Map<string, string>();
  for (const r of records) {
    statusByDate.set(r.date, r.status);
  }

  const streakDates = countConsecutiveAbsentEndingAt(statusByDate, referenceDate);
  const previousDay = shiftIsoDate(referenceDate, -1);
  const priorStreakDates = countConsecutiveAbsentEndingAt(statusByDate, previousDay);

  return {
    streakDays: streakDates.length,
    priorStreakDays: priorStreakDates.length,
    streakDates,
    priorStreakDates,
    triggersAlert: streakDates.length >= threshold,
  };
}

/**
 * Computes consecutive absence streak metadata for every requested student ID.
 */
export function computeAttendanceStreaksByStudent(
  studentIds: number[],
  records: AttendanceRecordLite[],
  referenceDate: string,
  threshold = CONSECUTIVE_ABSENCE_THRESHOLD
): Record<number, AbsenceStreakInfo> {
  const grouped = new Map<number, Array<{ date: string; status: string }>>();
  for (const r of records) {
    const list = grouped.get(r.studentId);
    if (list) {
      list.push({ date: r.date, status: r.status });
    } else {
      grouped.set(r.studentId, [{ date: r.date, status: r.status }]);
    }
  }

  const result: Record<number, AbsenceStreakInfo> = {};
  for (const studentId of studentIds) {
    result[studentId] = getConsecutiveAbsentStreak(
      grouped.get(studentId) ?? [],
      referenceDate,
      threshold
    );
  }
  return result;
}

/**
 * Returns students who reached `threshold` (default: 3) or more consecutive absent days
 * ending on `referenceDate`, excluding any `${studentId}:${referenceDate}` keys already alerted.
 */
export function findStudentsTriggeringAbsenceAlert(params: {
  studentIds: number[];
  records: AttendanceRecordLite[];
  referenceDate: string;
  alreadyAlertedKeys?: Set<string>;
  threshold?: number;
}): TriggeredAbsenceCandidate[] {
  const threshold = params.threshold ?? CONSECUTIVE_ABSENCE_THRESHOLD;
  const alreadyAlerted = params.alreadyAlertedKeys ?? new Set<string>();
  const streaks = computeAttendanceStreaksByStudent(
    params.studentIds,
    params.records,
    params.referenceDate,
    threshold
  );

  const triggered: TriggeredAbsenceCandidate[] = [];
  for (const studentId of params.studentIds) {
    const info = streaks[studentId];
    if (!info || !info.triggersAlert) continue;
    const dedupeKey = `${studentId}:${params.referenceDate}`;
    if (alreadyAlerted.has(dedupeKey)) continue;
    triggered.push({
      studentId,
      streakDays: info.streakDays,
      streakDates: info.streakDates,
    });
  }
  return triggered;
}

export interface BulkAttendanceStudentLite {
  id: number;
  className: string;
  status: string;
}

/**
 * Builds the bulk attendance update payload for active students in either a specific class
 * or across all classes ('all'). Inactive students are always excluded.
 */
export function buildBulkAttendancePayload(
  students: BulkAttendanceStudentLite[],
  selectedClass: string,
  targetStatus: 'present' | 'absent' | 'late'
): {
  targetIds: number[];
  records: Array<{ studentId: number; status: 'present' | 'absent' | 'late' }>;
} {
  const normalizedClass = selectedClass.trim();
  const matching = students.filter(
    (s) =>
      s.status === 'active' &&
      (normalizedClass === 'all' || normalizedClass === '' || s.className === normalizedClass)
  );
  return {
    targetIds: matching.map((s) => s.id),
    records: matching.map((s) => ({ studentId: s.id, status: targetStatus })),
  };
}
