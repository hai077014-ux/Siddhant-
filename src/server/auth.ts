import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { userAccounts, users } from '../db/schema.ts';

// Ephemeral in-memory fallback signing key if SESSION_SECRET env var is unset
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Track in-memory owner credential rotation timestamp so prior sessions are invalidated immediately
let ownerCredentialsRotatedAt = 0;

export function markOwnerCredentialsRotated(): number {
  ownerCredentialsRotatedAt = Math.max(Date.now() + 1, ownerCredentialsRotatedAt + 1);
  return ownerCredentialsRotatedAt;
}

export interface SessionPayload {
  role: 'owner' | 'parent';
  sub: string; // owner username/email OR parent 10-digit mobile
  accountId?: number; // present when logged in via user_accounts username+password
  pwdVer?: number; // passwordVersion snapshot to revoke old tokens on reset
  iat?: number; // issuance timestamp in ms
  exp: number;
}

export interface AuthedRequest extends Request {
  session?: SessionPayload;
}

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp' | 'iat'>, ttlSeconds = 60 * 60 * 12): string {
  const nowMs = Math.max(Date.now(), ownerCredentialsRotatedAt);
  const full: SessionPayload = {
    ...payload,
    iat: nowMs,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (parsed.role !== 'owner' && parsed.role !== 'parent') return null;
    if (typeof parsed.sub !== 'string' || !parsed.sub) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getOrCreateFirebaseUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email, role: 'owner' })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to sync Firebase user:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function verifyFirebaseOwnerToken(idToken: string): Promise<{ uid: string; email: string } | null> {
  if (!adminAuth) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email) return null;
    return { uid: decoded.uid, email: decoded.email };
  } catch (err) {
    console.error('Firebase token verification failed:', err);
    return null;
  }
}

export function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export async function requireOwner(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Owner login required' });
  }

  const session = verifySessionToken(token);
  if (session && session.role === 'owner') {
    if (ownerCredentialsRotatedAt > 0 && (session.iat ?? 0) < ownerCredentialsRotatedAt) {
      return res.status(401).json({
        error: 'Unauthorized: Owner login credentials were updated. Please sign in with your new credentials.',
      });
    }
    req.session = session;
    return next();
  }

  return res.status(401).json({ error: 'Unauthorized: Invalid or expired owner session' });
}

export async function requireParent(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Parent login required' });
  }

  const session = verifySessionToken(token);
  if (!session || session.role !== 'parent') {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired parent session' });
  }

  if (typeof session.accountId === 'number') {
    try {
      const [acct] = await db
        .select({
          id: userAccounts.id,
          status: userAccounts.status,
          passwordVersion: userAccounts.passwordVersion,
        })
        .from(userAccounts)
        .where(eq(userAccounts.id, session.accountId))
        .limit(1);

      if (!acct) {
        return res.status(401).json({ error: 'Unauthorized: Account no longer exists. Please sign in again.' });
      }
      if (acct.status !== 'active') {
        return res.status(401).json({ error: 'Unauthorized: This account has been disabled by the institute.' });
      }
      if (typeof session.pwdVer === 'number' && acct.passwordVersion !== session.pwdVer) {
        return res.status(401).json({
          error: 'Unauthorized: Your password was recently reset. Please sign in with your new password.',
        });
      }
    } catch (err) {
      console.error('requireParent account validation error:', err);
      return res.status(500).json({ error: 'Session verification failed.' });
    }
  }

  req.session = session;
  return next();
}
