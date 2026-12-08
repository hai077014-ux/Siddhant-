export interface OwnerCredentialUpdateInput {
  currentUsername: string;
  currentPassword: string;
  newUsername?: string;
  newPassword?: string;
  confirmNewPassword?: string;
  newRecoveryCode?: string;
}

export interface ValidatedOwnerCredentialUpdate {
  nextUsername: string;
  usernameChanged: boolean;
  passwordChanged: boolean;
  recoveryCodeChanged: boolean;
  newPassword: string;
  newRecoveryCode: string;
}

export type OwnerCredentialValidationResult =
  | { ok: true; data: ValidatedOwnerCredentialUpdate }
  | { ok: false; error: string };

const MIN_USERNAME_LEN = 3;
const MAX_USERNAME_LEN = 50;
const MIN_PASSWORD_LEN = 6;
const MAX_PASSWORD_LEN = 128;
const MIN_RECOVERY_LEN = 4;
const MAX_RECOVERY_LEN = 64;

export function validateOwnerCredentialUpdate(
  input: OwnerCredentialUpdateInput
): OwnerCredentialValidationResult {
  const currentUsername = String(input.currentUsername || '').trim();
  const currentPassword = String(input.currentPassword || '');
  const rawNewUsername = input.newUsername !== undefined ? String(input.newUsername).trim() : currentUsername;
  const nextUsername = rawNewUsername || currentUsername;
  const newPassword = String(input.newPassword || '');
  const confirmNewPassword =
    input.confirmNewPassword !== undefined ? String(input.confirmNewPassword) : undefined;
  const newRecoveryCode = String(input.newRecoveryCode || '').trim();

  if (!currentPassword) {
    return { ok: false, error: 'Current password is required to update login credentials.' };
  }

  if (nextUsername.length < MIN_USERNAME_LEN || nextUsername.length > MAX_USERNAME_LEN) {
    return {
      ok: false,
      error: `Username must be between ${MIN_USERNAME_LEN} and ${MAX_USERNAME_LEN} characters.`,
    };
  }

  if (/\s/.test(nextUsername)) {
    return { ok: false, error: 'Username cannot contain spaces.' };
  }

  const usernameChanged = nextUsername !== currentUsername;
  const passwordChanged = newPassword.length > 0;
  const recoveryCodeChanged = newRecoveryCode.length > 0;

  if (!usernameChanged && !passwordChanged && !recoveryCodeChanged) {
    return {
      ok: false,
      error: 'Enter a new username, new password, or new recovery PIN to save changes.',
    };
  }

  if (passwordChanged) {
    if (newPassword.length < MIN_PASSWORD_LEN || newPassword.length > MAX_PASSWORD_LEN) {
      return {
        ok: false,
        error: `New password must be between ${MIN_PASSWORD_LEN} and ${MAX_PASSWORD_LEN} characters.`,
      };
    }
    if (confirmNewPassword !== undefined && newPassword !== confirmNewPassword) {
      return { ok: false, error: 'New password and confirmation password do not match.' };
    }
    if (newPassword === currentPassword) {
      return { ok: false, error: 'New password must be different from your current password.' };
    }
  } else if (confirmNewPassword && confirmNewPassword.length > 0) {
    return { ok: false, error: 'Please enter a new password before confirming it.' };
  }

  if (recoveryCodeChanged) {
    if (newRecoveryCode.length < MIN_RECOVERY_LEN || newRecoveryCode.length > MAX_RECOVERY_LEN) {
      return {
        ok: false,
        error: `Recovery PIN/code must be between ${MIN_RECOVERY_LEN} and ${MAX_RECOVERY_LEN} characters.`,
      };
    }
  }

  return {
    ok: true,
    data: {
      nextUsername,
      usernameChanged,
      passwordChanged,
      recoveryCodeChanged,
      newPassword,
      newRecoveryCode,
    },
  };
}
