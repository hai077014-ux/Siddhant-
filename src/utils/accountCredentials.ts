export type ManagedAccountRole = 'parent' | 'student';
export type ManagedAccountStatus = 'active' | 'disabled';

export const USERNAME_PATTERN = /^[A-Za-z0-9._@-]{3,50}$/;
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export function normalizeUsername(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function validateUsername(
  raw: string
): { ok: true; username: string; normalized: string } | { ok: false; error: string } {
  const username = String(raw || '').trim();
  if (username.length < 3 || username.length > 50) {
    return { ok: false, error: 'Username must be between 3 and 50 characters.' };
  }
  if (!USERNAME_PATTERN.test(username)) {
    return {
      ok: false,
      error: 'Username can only contain letters, numbers, dots (.), underscores (_), hyphens (-), or @ (no spaces).',
    };
  }
  return { ok: true, username, normalized: username.toLowerCase() };
}

export function validatePasswordPolicy(
  password: string,
  confirmPassword?: string
): { ok: true } | { ok: false; error: string } {
  const pwd = String(password || '');
  if (pwd.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }
  if (pwd.length > 128) {
    return { ok: false, error: 'Password must be 128 characters or fewer.' };
  }
  if (confirmPassword !== undefined && pwd !== confirmPassword) {
    return { ok: false, error: 'Password and confirm password do not match.' };
  }
  return { ok: true };
}

export function getPasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Empty' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  hint: string;
} {
  const pwd = String(password || '');
  if (!pwd) {
    return { score: 0, label: 'Empty', hint: 'Use at least 6 characters.' };
  }
  if (pwd.length < 6) {
    return { score: 1, label: 'Weak', hint: 'Too short — enter at least 6 characters.' };
  }
  let points = 1;
  if (pwd.length >= 8) points += 1;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) points += 1;
  if (/\d/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)) points += 1;
  else if (/\d/.test(pwd) || /[^A-Za-z0-9]/.test(pwd)) {
    if (pwd.length >= 10) points += 1;
  }

  const clamped = Math.min(4, Math.max(1, points)) as 1 | 2 | 3 | 4;
  if (clamped === 1) return { score: 1, label: 'Weak', hint: 'Add numbers or mix letters for stronger security.' };
  if (clamped === 2) return { score: 2, label: 'Fair', hint: 'Good start — adding uppercase and numbers strengthens it.' };
  if (clamped === 3) return { score: 3, label: 'Good', hint: 'Solid password.' };
  return { score: 4, label: 'Strong', hint: 'Strong password.' };
}

export function normalizeIndianMobile(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function validateNewManagedAccount(input: {
  username: string;
  password: string;
  confirmPassword?: string;
  parentMobile: string;
  displayName?: string;
  role?: string;
}):
  | {
      ok: true;
      data: {
        username: string;
        usernameNormalized: string;
        password: string;
        parentMobile: string;
        displayName: string;
        role: ManagedAccountRole;
      };
    }
  | { ok: false; error: string } {
  const u = validateUsername(input.username);
  if (!u.ok) return u;

  const p = validatePasswordPolicy(input.password, input.confirmPassword);
  if (!p.ok) return p;

  const mobile = normalizeIndianMobile(input.parentMobile);
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    return { ok: false, error: 'Please select or enter a valid 10-digit registered parent mobile number.' };
  }

  const role: ManagedAccountRole = input.role === 'student' ? 'student' : 'parent';
  const displayName = String(input.displayName || '').trim() || u.username;
  if (displayName.length > 80) {
    return { ok: false, error: 'Display name must be 80 characters or fewer.' };
  }

  return {
    ok: true,
    data: {
      username: u.username,
      usernameNormalized: u.normalized,
      password: input.password,
      parentMobile: mobile,
      displayName,
      role,
    },
  };
}

export function checkLockoutActive(lockedUntil: Date | string | null | undefined, nowMs = Date.now()): {
  isLocked: boolean;
  remainingSeconds: number;
} {
  if (!lockedUntil) return { isLocked: false, remainingSeconds: 0 };
  const untilMs = lockedUntil instanceof Date ? lockedUntil.getTime() : new Date(lockedUntil).getTime();
  if (!Number.isFinite(untilMs) || untilMs <= nowMs) {
    return { isLocked: false, remainingSeconds: 0 };
  }
  return {
    isLocked: true,
    remainingSeconds: Math.max(1, Math.ceil((untilMs - nowMs) / 1000)),
  };
}

export function computeNextFailureLockout(currentAttempts: number, nowMs = Date.now()): {
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  lockedNow: boolean;
} {
  const nextAttempts = Math.max(0, currentAttempts) + 1;
  if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
    return {
      failedLoginAttempts: nextAttempts,
      lockedUntil: new Date(nowMs + LOCKOUT_DURATION_MS),
      lockedNow: true,
    };
  }
  return {
    failedLoginAttempts: nextAttempts,
    lockedUntil: null,
    lockedNow: false,
  };
}
