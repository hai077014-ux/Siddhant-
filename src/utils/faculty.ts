import { BRAND_LOGO_URL } from './brand.ts';

export interface FacultyInput {
  fullName: unknown;
  designation: unknown;
  subject?: unknown;
  mobileNumber: unknown;
  shortIntro?: unknown;
  photoUrl?: unknown;
  isActive?: unknown;
  displayOrder?: unknown;
}

export interface SanitizedDirectorPayload {
  fullName: string;
  designation: string;
  mobileNumber: string;
  shortIntro: string;
  photoUrl: string | null;
  isActive: boolean;
}

export interface SanitizedTeacherPayload {
  fullName: string;
  designation: string;
  subject: string;
  mobileNumber: string;
  photoUrl: string | null;
  isActive: boolean;
  displayOrder: number;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_DATA_URL_LENGTH = 2_500_000;

/**
 * Extracts a clean 10-digit Indian mobile number when possible,
 * or returns digits stripped of formatting.
 */
export function normalizeFacultyPhone(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidFacultyMobile(raw: unknown): boolean {
  const normalized = normalizeFacultyPhone(raw);
  return /^[6-9]\d{9}$/.test(normalized);
}

/**
 * Formats a 10-digit Indian mobile number cleanly for display: "+91 98765 43210".
 */
export function formatFacultyPhone(raw: string): string {
  const normalized = normalizeFacultyPhone(raw);
  if (normalized.length === 10) {
    return `+91 ${normalized.slice(0, 5)} ${normalized.slice(5)}`;
  }
  return raw.trim();
}

/**
 * Builds a safe tel: URI containing only '+' and digits.
 */
export function buildTelHref(raw: string): string {
  const normalized = normalizeFacultyPhone(raw);
  if (normalized.length === 10) {
    return `tel:+91${normalized}`;
  }
  const digitsOnly = String(raw || '').replace(/\D/g, '');
  return digitsOnly ? `tel:+${digitsOnly}` : 'tel:';
}

/**
 * Builds a safe WhatsApp wa.me URI with optional prefilled message.
 */
export function buildWhatsAppHref(raw: string, message?: string): string {
  const normalized = normalizeFacultyPhone(raw);
  const target = normalized.length === 10 ? `91${normalized}` : String(raw || '').replace(/\D/g, '');
  const base = `https://wa.me/${target}`;
  if (message && message.trim()) {
    return `${base}?text=${encodeURIComponent(message.trim())}`;
  }
  return base;
}

/**
 * Validates photoUrl strictly:
 * - null / empty string -> allowed (stored as null)
 * - trusted local static asset path (e.g., BRAND_LOGO_URL under /assets/) -> allowed
 * - base64 PNG/JPEG/WebP data URL under 2.5MB -> allowed
 * Blocks javascript:, svg+xml, http(s) unverified external URLs, or malformed inputs.
 */
export function sanitizeFacultyPhotoUrl(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid photograph format.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };

  if (trimmed === BRAND_LOGO_URL || (/^\/assets\/[A-Za-z0-9/_\-.]+$/.test(trimmed) && !trimmed.includes('..'))) {
    return { ok: true, value: trimmed };
  }

  if (SAFE_DATA_IMAGE_REGEX.test(trimmed) && trimmed.length <= MAX_PHOTO_DATA_URL_LENGTH) {
    return { ok: true, value: trimmed };
  }

  return {
    ok: false,
    error: 'Photograph must be a valid PNG, JPG, or WebP image under 1.5 MB.',
  };
}

export function validateDirectorInput(input: FacultyInput): ValidationResult<SanitizedDirectorPayload> {
  const fullName = String(input.fullName ?? '').trim();
  const designation = String(input.designation ?? 'Founder & Director').trim() || 'Founder & Director';
  const mobileNumber = normalizeFacultyPhone(input.mobileNumber);
  const shortIntro = String(input.shortIntro ?? '').trim();
  const isActive = input.isActive === undefined ? true : Boolean(input.isActive);

  if (fullName.length < 2 || fullName.length > 100) {
    return { ok: false, error: 'Director full name must be between 2 and 100 characters.' };
  }
  if (designation.length < 2 || designation.length > 100) {
    return { ok: false, error: 'Designation must be between 2 and 100 characters.' };
  }
  if (!isValidFacultyMobile(mobileNumber)) {
    return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' };
  }
  if (shortIntro.length > 600) {
    return { ok: false, error: 'Short introduction must be 600 characters or fewer.' };
  }

  const photo = sanitizeFacultyPhotoUrl(input.photoUrl);
  if (!photo.ok) {
    return { ok: false, error: photo.error };
  }

  return {
    ok: true,
    data: {
      fullName,
      designation,
      mobileNumber,
      shortIntro,
      photoUrl: photo.value,
      isActive,
    },
  };
}

export function validateTeacherInput(input: FacultyInput): ValidationResult<SanitizedTeacherPayload> {
  const fullName = String(input.fullName ?? '').trim();
  const designation = String(input.designation ?? '').trim();
  const subject = String(input.subject ?? '').trim();
  const mobileNumber = normalizeFacultyPhone(input.mobileNumber);
  const isActive = input.isActive === undefined ? true : Boolean(input.isActive);

  const rawOrder = input.displayOrder === undefined || input.displayOrder === '' ? 0 : Number(input.displayOrder);
  const displayOrder = Number.isFinite(rawOrder) ? Math.max(0, Math.min(9999, Math.trunc(rawOrder))) : 0;

  if (fullName.length < 2 || fullName.length > 100) {
    return { ok: false, error: 'Teacher full name must be between 2 and 100 characters.' };
  }
  if (designation.length < 2 || designation.length > 100) {
    return { ok: false, error: 'Designation must be between 2 and 100 characters.' };
  }
  if (subject.length < 2 || subject.length > 100) {
    return { ok: false, error: 'Subject must be between 2 and 100 characters.' };
  }
  if (!isValidFacultyMobile(mobileNumber)) {
    return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' };
  }

  const photo = sanitizeFacultyPhotoUrl(input.photoUrl);
  if (!photo.ok) {
    return { ok: false, error: photo.error };
  }

  return {
    ok: true,
    data: {
      fullName,
      designation,
      subject,
      mobileNumber,
      photoUrl: photo.value,
      isActive,
      displayOrder,
    },
  };
}

export function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function filterActiveTeachers<T extends { isActive: boolean; displayOrder: number; id: number }>(
  teachers: T[]
): T[] {
  return teachers
    .filter((item) => item.isActive)
    .sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
}
