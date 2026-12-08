export interface DocumentFilenameOptions {
  schoolName?: string | null;
  documentType: string;
  studentName?: string | null;
  fallbackStudentIdentifier?: string | null;
  date?: string | Date | null;
  extension?: string;
}

export const DEFAULT_SCHOOL_NAME = 'Siddhant Mathematics Class';

const PRESERVED_ACRONYMS = new Set([
  'ID',
  'QR',
  'UPI',
  'PDF',
  'CSV',
  'XLS',
  'JSON',
  'SMS',
  'DB',
  'STU',
  'RCP',
  'TXN',
]);

const PLACEHOLDER_VALUES = new Set([
  'undefined',
  'null',
  'nan',
  'n/a',
  'na',
  'none',
  'unknown',
  'student',
  '-',
  '--',
  '—',
]);

const WINDOWS_RESERVED_BASENAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

function formatWord(word: string, preserveMixedCase: boolean): string {
  const upper = word.toUpperCase();
  if (PRESERVED_ACRONYMS.has(upper)) {
    return upper;
  }
  if (/^\d+$/.test(word)) {
    return word;
  }
  // If all uppercase or all lowercase, apply clean Title Case (e.g. "SIDDHANT" -> "Siddhant")
  if (!preserveMixedCase || word === upper || word === word.toLowerCase()) {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }
  return word;
}

/**
 * Converts free-form text into an Android/Windows-safe underscore segment.
 * Removes illegal path/filesystem characters, collapses whitespace/punctuation,
 * and omits empty or placeholder values.
 */
export function sanitizeFilenameSegment(
  raw: string | null | undefined,
  options?: { maxLength?: number; preserveMixedCase?: boolean; rejectPlaceholders?: boolean }
): string {
  if (raw == null) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';

  if (options?.rejectPlaceholders && PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) {
    return '';
  }

  // Strip accents from Latin diacritics, then remove any character unsafe on Windows/Android
  const ascii = trimmed
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim();

  if (!ascii) return '';

  const words = ascii
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => formatWord(w, Boolean(options?.preserveMixedCase)));

  if (words.length === 0) return '';

  const maxLen = options?.maxLength ?? 40;
  let joined = '';
  for (const word of words) {
    const candidate = joined ? `${joined}_${word}` : word;
    if (candidate.length <= maxLen) {
      joined = candidate;
    } else if (!joined) {
      joined = word.slice(0, maxLen);
      break;
    } else {
      break;
    }
  }

  return joined.replace(/^_+|_+$/g, '');
}

/**
 * Formats a date input into YYYY-MM-DD (or YYYY-MM for monthly reports).
 * Returns empty string if missing or invalid so callers cleanly omit it.
 */
export function normalizeDocumentDate(raw: string | Date | null | undefined): string {
  if (raw == null) return '';
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return '';
    return raw.toISOString().slice(0, 10);
  }
  const str = String(raw).trim();
  if (!str || PLACEHOLDER_VALUES.has(str.toLowerCase())) return '';

  // Exact YYYY-MM-DD or ISO timestamp starting with YYYY-MM-DD
  const isoDay = str.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/);
  if (isoDay) {
    return isoDay[1];
  }

  // Exact YYYY-MM (monthly reports)
  const isoMonth = str.match(/^(\d{4}-\d{2})$/);
  if (isoMonth) {
    return isoMonth[1];
  }

  // DD/MM/YYYY or DD-MM-YYYY -> YYYY-MM-DD
  const dmy = str.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  }

  return '';
}

function sanitizeExtension(ext?: string): string {
  const cleaned = String(ext || 'pdf')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toLowerCase();
  return cleaned || 'pdf';
}

/**
 * Generates a standardized, Android/Windows-compatible document filename:
 * "Siddhant_Mathematics_Class_[DocumentType]_[StudentName]_[Date].pdf"
 *
 * Missing studentName or date parts are cleanly omitted (never "undefined" or empty gaps).
 */
export function buildDocumentFilename(options: DocumentFilenameOptions): string {
  const schoolSegment =
    sanitizeFilenameSegment(options.schoolName, {
      maxLength: 36,
      preserveMixedCase: false,
      rejectPlaceholders: true,
    }) || sanitizeFilenameSegment(DEFAULT_SCHOOL_NAME, { maxLength: 36 });

  const docTypeSegment =
    sanitizeFilenameSegment(options.documentType, {
      maxLength: 28,
      preserveMixedCase: false,
      rejectPlaceholders: true,
    }) || 'Document';

  let studentSegment = sanitizeFilenameSegment(options.studentName, {
    maxLength: 28,
    preserveMixedCase: true,
    rejectPlaceholders: true,
  });

  // If student name was pure non-ASCII (e.g. Devanagari) and yielded empty, optionally fall back to clean student code
  if (!studentSegment && options.fallbackStudentIdentifier) {
    studentSegment = sanitizeFilenameSegment(options.fallbackStudentIdentifier, {
      maxLength: 20,
      preserveMixedCase: true,
      rejectPlaceholders: true,
    });
  }

  const dateSegment = normalizeDocumentDate(options.date);
  const ext = sanitizeExtension(options.extension);

  const parts = [schoolSegment, docTypeSegment];
  if (studentSegment) parts.push(studentSegment);
  if (dateSegment) parts.push(dateSegment);

  let baseName = parts.join('_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');

  // Keep full base name concise for Android Downloads and Windows paths
  if (baseName.length > 96) {
    baseName = baseName.slice(0, 96).replace(/_+$/g, '');
  }

  if (!baseName || WINDOWS_RESERVED_BASENAMES.has(baseName.toUpperCase())) {
    baseName = 'Siddhant_Mathematics_Class_Document';
  }

  return `${baseName}.${ext}`;
}

/**
 * Formats a cloud-stored file's download name with the school/coaching prefix
 * while preserving the original file extension.
 */
export function buildCloudDocumentFilename(params: {
  schoolName?: string | null;
  originalFileName: string;
  date?: string | Date | null;
}): string {
  const raw = String(params.originalFileName || '').trim();
  const lastDot = raw.lastIndexOf('.');
  const hasExt = lastDot > 0 && lastDot < raw.length - 1;
  const rawBase = hasExt ? raw.slice(0, lastDot) : raw;
  const ext = hasExt ? raw.slice(lastDot + 1) : 'pdf';

  const schoolPrefix =
    sanitizeFilenameSegment(params.schoolName, {
      maxLength: 36,
      preserveMixedCase: false,
      rejectPlaceholders: true,
    }) || sanitizeFilenameSegment(DEFAULT_SCHOOL_NAME, { maxLength: 36 });

  const cleanDocTitle = sanitizeFilenameSegment(rawBase, {
    maxLength: 40,
    preserveMixedCase: true,
    rejectPlaceholders: true,
  });

  // Avoid duplicating school name if the uploaded file already starts with it
  const strippedDocTitle =
    cleanDocTitle.toLowerCase().startsWith(schoolPrefix.toLowerCase())
      ? cleanDocTitle.slice(schoolPrefix.length).replace(/^_+/, '') || 'Document'
      : cleanDocTitle || 'Document';

  return buildDocumentFilename({
    schoolName: params.schoolName,
    documentType: strippedDocTitle,
    date: params.date,
    extension: ext,
  });
}
