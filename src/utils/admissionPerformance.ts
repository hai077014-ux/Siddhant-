import { isValidIndianMobile, normalizeMobile } from './feeEngine.ts';
import type { DashboardStats, StudentWithSummary } from '../types.ts';

export interface AdmissionDraftInput {
  studentName: string;
  fatherName: string;
  parentMobile: string;
  altMobile?: string;
  village: string;
  className: string;
  monthlyFee: number | string;
  admissionDate: string;
}

export interface AdmissionValidationResult {
  ok: boolean;
  error: string | null;
  normalizedMobile: string;
  normalizedAltMobile: string | null;
  parsedMonthlyFee: number;
}

/**
 * Pure, zero-latency client/server validation for student admission forms.
 * Prevents wasted network round-trips on invalid inputs.
 */
export function validateAdmissionDraft(input: AdmissionDraftInput): AdmissionValidationResult {
  const studentName = String(input.studentName || '').trim();
  const fatherName = String(input.fatherName || '').trim();
  const village = String(input.village || '').trim();
  const className = String(input.className || '').trim();
  const normalizedMobile = normalizeMobile(String(input.parentMobile || ''));
  const altRaw = String(input.altMobile || '').trim();
  const normalizedAltMobile = altRaw ? normalizeMobile(altRaw) : null;
  const parsedMonthlyFee = Math.round(Number(input.monthlyFee));
  const admissionDate = String(input.admissionDate || '').trim();

  if (!studentName || !fatherName || !village || !className) {
    return {
      ok: false,
      error: 'Student Name, Father Name, Village, and Class are required.',
      normalizedMobile,
      normalizedAltMobile,
      parsedMonthlyFee,
    };
  }

  if (!isValidIndianMobile(normalizedMobile)) {
    return {
      ok: false,
      error: 'Please enter a valid 10-digit Indian Parent Mobile Number starting with 6, 7, 8, or 9.',
      normalizedMobile,
      normalizedAltMobile,
      parsedMonthlyFee,
    };
  }

  if (normalizedAltMobile && !isValidIndianMobile(normalizedAltMobile)) {
    return {
      ok: false,
      error: 'Alternative mobile number must be a valid 10-digit Indian number.',
      normalizedMobile,
      normalizedAltMobile,
      parsedMonthlyFee,
    };
  }

  if (!Number.isFinite(parsedMonthlyFee) || parsedMonthlyFee <= 0 || parsedMonthlyFee > 200000) {
    return {
      ok: false,
      error: 'Monthly Fee must be a valid amount between ₹1 and ₹2,00,000.',
      normalizedMobile,
      normalizedAltMobile,
      parsedMonthlyFee,
    };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(admissionDate)) {
    return {
      ok: false,
      error: 'Please select a valid Admission Date.',
      normalizedMobile,
      normalizedAltMobile,
      parsedMonthlyFee,
    };
  }

  return {
    ok: true,
    error: null,
    normalizedMobile,
    normalizedAltMobile,
    parsedMonthlyFee,
  };
}

/**
 * Computes crisp thumbnail dimensions preserving aspect ratio so huge Android/iOS camera
 * photos shrink dramatically without distortion.
 */
export function computeCompressedPhotoDimensions(
  origWidth: number,
  origHeight: number,
  maxEdge = 360
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(origWidth || 1));
  const safeH = Math.max(1, Math.round(origHeight || 1));
  const limit = Math.max(64, Math.round(maxEdge));

  if (safeW <= limit && safeH <= limit) {
    return { width: safeW, height: safeH };
  }

  if (safeW >= safeH) {
    return {
      width: limit,
      height: Math.max(1, Math.round((safeH * limit) / safeW)),
    };
  }

  return {
    width: Math.max(1, Math.round((safeW * limit) / safeH)),
    height: limit,
  };
}

export interface CompressedPhotoResult {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

/**
 * Browser-side fast photo compression using HTMLCanvasElement.
 * Accepts phone photos up to 10 MB and compresses them to ~15–45 KB WebP/JPEG in milliseconds.
 */
export async function compressStudentPhotoFile(
  file: File,
  options: { maxEdge?: number; quality?: number } = {}
): Promise<CompressedPhotoResult> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Please upload a PNG, JPG, or WebP photo.');
  }
  if (file.size > 10_000_000) {
    throw new Error('Photo must be smaller than 10 MB.');
  }

  const maxEdge = options.maxEdge ?? 360;
  const quality = options.quality ?? 0.78;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const { width, height } = computeCompressedPhotoDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }

    // White backdrop prevents black transparency artifacts when converting PNG -> JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    // If still unexpectedly large (> 180 KB), do one lower-quality JPEG pass
    if (dataUrl.length > 240_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }

    const base64Part = dataUrl.split(',')[1] || '';
    const compressedBytes = Math.round((base64Part.length * 3) / 4);

    return {
      dataUrl,
      originalBytes: file.size,
      compressedBytes,
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Classifies whether a failed SMS attempt is transient (network timeout, HTTP 429/5xx)
 * and safe to retry automatically in the background queue, vs permanent (invalid number,
 * missing credentials, 401 Unauthorized, insufficient balance).
 */
export function isTransientSmsFailure(errorMessage: string | null | undefined): boolean {
  const msg = String(errorMessage || '').toLowerCase();
  if (!msg) return false;
  if (
    msg.includes('not configured') ||
    msg.includes('invalid') ||
    msg.includes('unauthorized') ||
    msg.includes('authentication') ||
    msg.includes('insufficient') ||
    msg.includes('blocked by security') ||
    msg.includes('http 400') ||
    msg.includes('http 401') ||
    msg.includes('http 403') ||
    msg.includes('http 404')
  ) {
    return false;
  }
  return (
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('aborted') ||
    msg.includes('connection error') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed') ||
    msg.includes('http 429') ||
    msg.includes('http 500') ||
    msg.includes('http 502') ||
    msg.includes('http 503') ||
    msg.includes('http 504')
  );
}

/**
 * Immediately inserts or updates a single student inside the OwnerDashboard students array
 * so the UI reflects the saved admission in 0 ms without re-fetching the entire database.
 */
export function upsertStudentInList(
  existingList: ReadonlyArray<StudentWithSummary>,
  savedStudent: StudentWithSummary
): StudentWithSummary[] {
  const idx = existingList.findIndex((s) => s.id === savedStudent.id);
  if (idx === -1) {
    return [savedStudent, ...existingList];
  }
  const next = existingList.slice();
  next[idx] = savedStudent;
  return next;
}

/**
 * Formats a byte count into a clean human-readable label (e.g. "2.4 MB" or "28 KB").
 */
export function formatBytesLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Applies an incremental admission update to cached dashboard KPI stats immediately.
 */
export function applyAdmissionToDashboardStats(
  prevStats: DashboardStats | null,
  savedStudent: StudentWithSummary,
  isEdit: boolean
): DashboardStats | null {
  if (!prevStats || isEdit) return prevStats;
  return {
    ...prevStats,
    totalStudents: prevStats.totalStudents + 1,
    activeStudents: prevStats.activeStudents + (savedStudent.status === 'active' ? 1 : 0),
    newAdmissionsThisMonth: prevStats.newAdmissionsThisMonth + 1,
    totalFees: prevStats.totalFees + (savedStudent.feeSummary?.totalFeeDue ?? 0),
    remainingFees: prevStats.remainingFees + (savedStudent.feeSummary?.remainingFee ?? 0),
  };
}
