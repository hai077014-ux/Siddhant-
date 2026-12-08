import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateOwnerCredentialUpdate } from './ownerCredentials.ts';

describe('validateOwnerCredentialUpdate', () => {
  it('requires current password', () => {
    const res = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: '',
      newPassword: 'new-strong-password',
      confirmNewPassword: 'new-strong-password',
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.match(res.error, /Current password is required/i);
    }
  });

  it('allows updating password only while keeping current username', () => {
    const res = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'old-password-1',
      newUsername: 'Siddhantmathematicsclass73',
      newPassword: 'fresh-password-2',
      confirmNewPassword: 'fresh-password-2',
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.data.nextUsername, 'Siddhantmathematicsclass73');
      assert.equal(res.data.usernameChanged, false);
      assert.equal(res.data.passwordChanged, true);
      assert.equal(res.data.recoveryCodeChanged, false);
    }
  });

  it('allows updating username only without requiring a new password', () => {
    const res = validateOwnerCredentialUpdate({
      currentUsername: 'old_owner',
      currentPassword: 'current-secret-password',
      newUsername: 'Siddhantmathematicsclass73',
      newPassword: '',
      confirmNewPassword: '',
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.data.nextUsername, 'Siddhantmathematicsclass73');
      assert.equal(res.data.usernameChanged, true);
      assert.equal(res.data.passwordChanged, false);
    }
  });

  it('rejects username containing spaces or invalid length', () => {
    const withSpaces = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'old-password-1',
      newUsername: 'Siddhant class 73',
    });
    assert.equal(withSpaces.ok, false);

    const tooShort = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'old-password-1',
      newUsername: 'ab',
    });
    assert.equal(tooShort.ok, false);
  });

  it('rejects mismatched password confirmation and too-short new passwords', () => {
    const mismatch = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'old-password-1',
      newPassword: 'new-password-123',
      confirmNewPassword: 'different-password-123',
    });
    assert.equal(mismatch.ok, false);
    if (!mismatch.ok) {
      assert.match(mismatch.error, /do not match/i);
    }

    const tooShort = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'old-password-1',
      newPassword: '12345',
      confirmNewPassword: '12345',
    });
    assert.equal(tooShort.ok, false);
  });

  it('rejects reusing the same password as current password', () => {
    const res = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'same-password-123',
      newPassword: 'same-password-123',
      confirmNewPassword: 'same-password-123',
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.match(res.error, /different from your current password/i);
      assert.equal(res.error.includes('same-password-123'), false);
    }
  });

  it('rejects no-op updates where nothing changed', () => {
    const res = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'old-password-1',
      newUsername: 'Siddhantmathematicsclass73',
      newPassword: '',
      confirmNewPassword: '',
      newRecoveryCode: '',
    });
    assert.equal(res.ok, false);
  });

  it('validates optional recovery PIN rotation', () => {
    const tooShortPin = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'old-password-1',
      newRecoveryCode: '123',
    });
    assert.equal(tooShortPin.ok, false);

    const validPin = validateOwnerCredentialUpdate({
      currentUsername: 'Siddhantmathematicsclass73',
      currentPassword: 'old-password-1',
      newRecoveryCode: '987654',
    });
    assert.equal(validPin.ok, true);
    if (validPin.ok) {
      assert.equal(validPin.data.recoveryCodeChanged, true);
    }
  });
});
