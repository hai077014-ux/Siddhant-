import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkLockoutActive,
  computeNextFailureLockout,
  getPasswordStrength,
  LOCKOUT_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  normalizeUsername,
  validateNewManagedAccount,
  validatePasswordPolicy,
  validateUsername,
} from './accountCredentials.ts';

describe('accountCredentials pure validation & security helpers', () => {
  it('validates and normalizes usernames consistently', () => {
    const valid = validateUsername('  Rahul_Class10  ');
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.username, 'Rahul_Class10');
      assert.equal(valid.normalized, 'rahul_class10');
    }

    assert.equal(normalizeUsername('  SiddhantMath73 '), 'siddhantmath73');

    const tooShort = validateUsername('ab');
    assert.equal(tooShort.ok, false);

    const hasSpaces = validateUsername('rahul kumar');
    assert.equal(hasSpaces.ok, false);

    const hasBadChars = validateUsername('rahul;drop');
    assert.equal(hasBadChars.ok, false);
  });

  it('enforces password policy and confirmation matching', () => {
    assert.equal(validatePasswordPolicy('12345').ok, false);
    assert.equal(validatePasswordPolicy('Secret123', 'Mismatch').ok, false);
    assert.equal(validatePasswordPolicy('Secret123', 'Secret123').ok, true);
    assert.equal(validatePasswordPolicy('a'.repeat(129)).ok, false);
  });

  it('scores password strength cleanly', () => {
    assert.equal(getPasswordStrength('').score, 0);
    assert.equal(getPasswordStrength('abc').label, 'Weak');
    assert.equal(getPasswordStrength('abcdef').score, 1);
    assert.equal(getPasswordStrength('Abcdef12!').label, 'Strong');
  });

  it('validates new managed parent/student account creation payload', () => {
    const okRes = validateNewManagedAccount({
      username: 'Pawan_Family',
      password: 'Math@2026',
      confirmPassword: 'Math@2026',
      parentMobile: '+91 9835685837',
      displayName: 'Pawan Kumar Parent',
      role: 'parent',
    });
    assert.equal(okRes.ok, true);
    if (okRes.ok) {
      assert.equal(okRes.data.usernameNormalized, 'pawan_family');
      assert.equal(okRes.data.parentMobile, '9835685837');
      assert.equal(okRes.data.role, 'parent');
    }

    const badMobile = validateNewManagedAccount({
      username: 'valid_user',
      password: 'Password1',
      parentMobile: '12345',
    });
    assert.equal(badMobile.ok, false);
  });

  it('tracks login lockout accurately after max failed attempts', () => {
    const now = 1_700_000_000_000;
    const fourth = computeNextFailureLockout(MAX_FAILED_LOGIN_ATTEMPTS - 2, now);
    assert.equal(fourth.lockedNow, false);
    assert.equal(fourth.lockedUntil, null);

    const fifth = computeNextFailureLockout(MAX_FAILED_LOGIN_ATTEMPTS - 1, now);
    assert.equal(fifth.lockedNow, true);
    assert.equal(fifth.lockedUntil?.getTime(), now + LOCKOUT_DURATION_MS);

    const active = checkLockoutActive(fifth.lockedUntil, now + 60_000);
    assert.equal(active.isLocked, true);
    assert.equal(active.remainingSeconds, 14 * 60);

    const expired = checkLockoutActive(fifth.lockedUntil, now + LOCKOUT_DURATION_MS + 1000);
    assert.equal(expired.isLocked, false);
  });
});
