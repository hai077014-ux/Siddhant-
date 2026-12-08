import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { db } from '../db/index.ts';
import { ownerSettings } from '../db/schema.ts';
import {
  hashSecret,
  markOwnerCredentialsRotated,
  requireOwner,
  signSessionToken,
  verifySecret,
  type AuthedRequest,
} from './auth.ts';

function createMockRes() {
  const state: { statusCode: number; body: any } = { statusCode: 200, body: null };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: any) {
      state.body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, state };
}

test('owner_settings stores Siddhantmathematicsclass73 with salted scrypt password hash', async () => {
  const [settings] = await db.select().from(ownerSettings).orderBy(ownerSettings.id).limit(1);
  assert.ok(settings, 'owner_settings row should exist');
  assert.equal(settings.username, 'Siddhantmathematicsclass73');
  assert.notEqual(settings.username, 'pawankumar9835685833@gmail.com');
  assert.notEqual(settings.username, 'pawankumar9835685837@gmail.co');
  assert.ok(settings.passwordHash, 'passwordHash must be populated');
  assert.match(
    settings.passwordHash,
    /^[0-9a-f]{32}:[0-9a-f]{128}$/,
    'passwordHash must be stored as random 16-byte hex salt + 64-byte scrypt hex hash'
  );
});

test('scrypt hashing uses unique salts and credential rotation invalidates old owner sessions immediately', async () => {
  const samplePassword = 'TempVerificationPassword#2026';
  const hashA = hashSecret(samplePassword);
  const hashB = hashSecret(samplePassword);

  assert.notEqual(hashA, samplePassword, 'Password must never be stored in plain text');
  assert.notEqual(hashA, hashB, 'Each password hash must use a unique random salt');
  assert.equal(verifySecret(samplePassword, hashA), true);
  assert.equal(verifySecret('WrongPassword#2026', hashA), false);

  const oldToken = signSessionToken({ role: 'owner', sub: 'pawankumar9835685833@gmail.com' });
  markOwnerCredentialsRotated();
  const rotatedToken = signSessionToken({ role: 'owner', sub: 'Siddhantmathematicsclass73' });

  // Old token issued before credential rotation must be rejected by requireOwner
  let oldNextCalled = false;
  const oldReq = { headers: { authorization: `Bearer ${oldToken}` } } as unknown as AuthedRequest;
  const oldMock = createMockRes();
  await requireOwner(oldReq, oldMock.res, () => {
    oldNextCalled = true;
  });
  assert.equal(oldNextCalled, false, 'Old token must not pass requireOwner after credential rotation');
  assert.equal(oldMock.state.statusCode, 401);

  // New token issued after credential rotation must be accepted by requireOwner
  let newNextCalled = false;
  const newReq = { headers: { authorization: `Bearer ${rotatedToken}` } } as unknown as AuthedRequest;
  const newMock = createMockRes();
  await requireOwner(newReq, newMock.res, () => {
    newNextCalled = true;
  });
  assert.equal(newNextCalled, true, 'New token must pass requireOwner');
  assert.equal(newReq.session?.sub, 'Siddhantmathematicsclass73');
});
