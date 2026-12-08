// Pure 10GB Cloud Storage quota, file validation, path sanitization, and calculation engine.

export const MAX_CLOUD_STORAGE_BYTES = 10 * 1024 * 1024 * 1024; // 10,737,418,240 bytes (exact 10 GB)
export const MAX_SINGLE_FILE_BYTES = 500 * 1024 * 1024; // 500 MB per individual upload
export const RESERVATION_TTL_MS = 15 * 60 * 1000; // 15 minutes for abandoned uploads

export const STORAGE_LIMIT_REACHED_MESSAGE =
  'Storage limit reached. Please delete unnecessary files or contact the administrator.';

export type CloudFileCategory = 'image' | 'pdf' | 'document';

export const ALLOWED_CLOUD_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export const ALLOWED_CLOUD_EXTENSIONS: ReadonlySet<string> = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.txt',
  '.csv',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
]);

export const BLOCKED_CLOUD_EXTENSIONS: ReadonlySet<string> = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.js',
  '.mjs',
  '.cjs',
  '.html',
  '.htm',
  '.svg',
  '.php',
  '.py',
  '.ps1',
  '.jar',
  '.apk',
  '.dll',
  '.msi',
]);

export const CLOUD_STORAGE_FILE_ACCEPT =
  '.jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv';

export interface CloudStorageSummaryStats {
  totalCapacityBytes: number;
  usedBytes: number;
  reservedBytes: number;
  effectiveUsedBytes: number;
  availableBytes: number;
  usagePercent: number;
  fileCount: number;
  isLimitReached: boolean;
}

export interface FileUploadValidationResult {
  ok: boolean;
  error?: string;
  code?:
    | 'INVALID_FILE_NAME'
    | 'UNSUPPORTED_FILE_TYPE'
    | 'INVALID_FILE_SIZE'
    | 'SINGLE_FILE_TOO_LARGE'
    | 'STORAGE_LIMIT_REACHED';
  sanitizedFileName?: string;
  category?: CloudFileCategory;
  normalizedMimeType?: string;
}

export function extractFileExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) return '';
  return trimmed.slice(lastDot);
}

export function sanitizeCloudFileName(rawName: string): string {
  const base = rawName.replace(/[\\/]/g, '_').trim();
  const cleaned = base
    .replace(/[^\w.\- ()]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/\.{2,}/g, '.')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > 180 ? cleaned.slice(0, 180) : cleaned;
}

export function classifyFileCategory(mimeType: string, fileName: string): CloudFileCategory | null {
  const normalizedMime = mimeType.trim().toLowerCase();
  const ext = extractFileExtension(fileName);

  if (BLOCKED_CLOUD_EXTENSIONS.has(ext)) return null;

  if (normalizedMime.startsWith('image/') && ALLOWED_CLOUD_MIME_TYPES.has(normalizedMime)) {
    return 'image';
  }
  if (normalizedMime === 'application/pdf' || ext === '.pdf') {
    return 'pdf';
  }
  if (ALLOWED_CLOUD_MIME_TYPES.has(normalizedMime) || ALLOWED_CLOUD_EXTENSIONS.has(ext)) {
    if (['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) return 'image';
    if (ext === '.pdf') return 'pdf';
    return 'document';
  }
  return null;
}

export function inferSafeMimeType(mimeType: string, fileName: string): string {
  const normalized = mimeType.trim().toLowerCase();
  if (normalized === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_CLOUD_MIME_TYPES.has(normalized)) return normalized;
  const ext = extractFileExtension(fileName);
  const byExt: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.csv': 'text/csv',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };
  return byExt[ext] || '';
}

export function validateFileForUpload(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  currentEffectiveUsedBytes: number;
  maxCapacityBytes?: number;
}): FileUploadValidationResult {
  const maxCapacity = params.maxCapacityBytes ?? MAX_CLOUD_STORAGE_BYTES;
  const sanitizedFileName = sanitizeCloudFileName(params.fileName);

  if (!sanitizedFileName || sanitizedFileName.length < 1 || sanitizedFileName.length > 200) {
    return {
      ok: false,
      code: 'INVALID_FILE_NAME',
      error: 'Please choose a valid file name.',
    };
  }

  const ext = extractFileExtension(sanitizedFileName);
  if (BLOCKED_CLOUD_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FILE_TYPE',
      error: 'Executable or script files are blocked for security. Upload images, PDFs, or office documents.',
    };
  }

  const normalizedMimeType = inferSafeMimeType(params.mimeType || '', sanitizedFileName);
  const category = classifyFileCategory(normalizedMimeType, sanitizedFileName);
  if (!category || !normalizedMimeType) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FILE_TYPE',
      error: 'Unsupported file type. Allowed formats: Images (JPG, PNG, WebP, GIF), PDF, Word, Excel, PowerPoint, TXT, CSV.',
    };
  }

  if (!Number.isSafeInteger(params.sizeBytes) || params.sizeBytes <= 0) {
    return {
      ok: false,
      code: 'INVALID_FILE_SIZE',
      error: 'File is empty or has an invalid file size.',
    };
  }

  if (params.sizeBytes > MAX_SINGLE_FILE_BYTES) {
    return {
      ok: false,
      code: 'SINGLE_FILE_TOO_LARGE',
      error: `Single file exceeds the maximum upload size of ${formatStorageBytes(MAX_SINGLE_FILE_BYTES)}.`,
    };
  }

  const used = Math.max(0, Math.floor(params.currentEffectiveUsedBytes));
  if (used + params.sizeBytes > maxCapacity) {
    return {
      ok: false,
      code: 'STORAGE_LIMIT_REACHED',
      error: STORAGE_LIMIT_REACHED_MESSAGE,
    };
  }

  return {
    ok: true,
    sanitizedFileName,
    category,
    normalizedMimeType,
  };
}

export function buildCloudStoragePath(fileId: string, sanitizedFileName: string): string {
  const safeId = fileId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeName = sanitizedFileName.replace(/\s+/g, '_').slice(0, 160);
  return `cloud-storage/${safeId}/${safeName}`;
}

export function computeStorageSummary(params: {
  committedFiles: Array<{ fileId: string; sizeBytes: number }>;
  activeReservedBytes?: number;
  maxCapacityBytes?: number;
}): CloudStorageSummaryStats {
  const totalCapacityBytes = params.maxCapacityBytes ?? MAX_CLOUD_STORAGE_BYTES;

  // Deduplicate by fileId so duplicate rows can never double-count storage
  const uniqueById = new Map<string, number>();
  for (const f of params.committedFiles) {
    if (!f.fileId || !Number.isFinite(f.sizeBytes) || f.sizeBytes <= 0) continue;
    uniqueById.set(f.fileId, Math.floor(f.sizeBytes));
  }

  let usedBytes = 0;
  for (const bytes of uniqueById.values()) {
    usedBytes += bytes;
  }

  const reservedBytes = Math.max(0, Math.floor(params.activeReservedBytes ?? 0));
  const effectiveUsedBytes = usedBytes + reservedBytes;
  const availableBytes = Math.max(0, totalCapacityBytes - effectiveUsedBytes);
  const rawPercent = totalCapacityBytes > 0 ? (usedBytes / totalCapacityBytes) * 100 : 0;
  const usagePercent = Math.min(100, Math.max(0, Number(rawPercent.toFixed(2))));

  return {
    totalCapacityBytes,
    usedBytes,
    reservedBytes,
    effectiveUsedBytes,
    availableBytes,
    usagePercent,
    fileCount: uniqueById.size,
    isLimitReached: availableBytes === 0,
  };
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  if (unitIdx === 0) return `${Math.round(value)} B`;
  const formatted = value >= 100 ? value.toFixed(1) : value.toFixed(2);
  return `${formatted.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')} ${units[unitIdx]}`;
}
