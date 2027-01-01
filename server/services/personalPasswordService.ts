import crypto from 'node:crypto';
import { Request } from 'express';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { userSessions, users } from '../../src/db/schema.ts';

import firebaseConfig from '../../firebase-applet-config.json';

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const EPHEMERAL_SECRET = crypto.randomBytes(32);

function getSigningSecret(): Buffer | string {
  const configured =
    process.env.SITE_SESSION_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  const serverAnchor = [
    process.env.SQL_PASSWORD || '',
    process.env.GEMINI_API_KEY || '',
    firebaseConfig.projectId || '',
    firebaseConfig.apiKey || '',
  ]
    .filter(Boolean)
    .join('|');
  if (serverAnchor.length >= 16) {
    return crypto
      .createHmac('sha256', serverAnchor)
      .update('qubrix:personal-security-signing-v1')
      .digest();
  }
  return EPHEMERAL_SECRET;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hashPersonalPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPersonalPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex || expectedHex.length !== 128) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function computePersonalPasswordFingerprint(
  passwordHash: string | null | undefined
): string {
  if (!passwordHash) return 'unconfigured';
  return sha256Hex(`pw:${passwordHash}`).slice(0, 16);
}

export function issuePersonalSecurityToken(params: {
  userId: number;
  uid: string;
  passwordHash: string;
}): string {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({
      userId: params.userId,
      uid: params.uid,
      v: computePersonalPasswordFingerprint(params.passwordHash),
      iat: now,
      exp: now + TOKEN_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

export function verifyPersonalSecurityToken(
  rawToken: string | null | undefined,
  expected: {
    userId: number;
    uid: string;
    passwordHash: string | null | undefined;
  }
): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  if (!expected.passwordHash) return false;

  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0 || dotIdx === rawToken.length - 1) return false;

  const payloadB64 = rawToken.slice(0, dotIdx);
  const sigB64 = rawToken.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64 || sigB64.includes('.')) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      userId?: number;
      uid?: string;
      v?: string;
      exp?: number;
    };
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return false;
    }
    if (parsed.userId !== expected.userId || parsed.uid !== expected.uid) {
      return false;
    }
    if (parsed.v !== computePersonalPasswordFingerprint(expected.passwordHash)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractPersonalSecurityTokenFromRequest(req: Request): string | null {
  const header = req.headers['x-personal-security-token'];
  if (typeof header === 'string' && header.trim()) {
    const val = header.trim();
    return val.startsWith('Bearer ') ? val.slice(7).trim() : val;
  }
  return null;
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string') return 'Password is required.';
  const trimmed = password.trim();
  if (trimmed.length < 8) {
    return 'Personal security password must be at least 8 characters long.';
  }
  if (trimmed.length > 128) {
    return 'Personal security password must be at most 128 characters long.';
  }
  return null;
}

export async function setupPersonalPasswordForUser(params: {
  userId: number;
  uid: string;
  password: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  token?: string;
}> {
  const cleanPw = params.password.trim();
  const validationErr = validatePasswordStrength(cleanPw);
  if (validationErr) {
    return { ok: false, statusCode: 400, error: validationErr };
  }

  const passwordHash = hashPersonalPasswordScrypt(cleanPw);
  const now = new Date();

  const updated = await db
    .update(users)
    .set({
      personalPasswordHash: passwordHash,
      personalPasswordUpdatedAt: now,
      personalPasswordFailedAttempts: 0,
      personalPasswordLockedUntil: null,
    })
    .where(and(eq(users.id, params.userId), isNull(users.personalPasswordHash)))
    .returning();

  if (updated.length === 0) {
    return {
      ok: false,
      statusCode: 409,
      error:
        'A personal security password is already configured for this account. Verify it to enter or rotate it inside Settings.',
    };
  }

  return {
    ok: true,
    token: issuePersonalSecurityToken({
      userId: updated[0].id,
      uid: updated[0].uid,
      passwordHash,
    }),
  };
}

export async function verifyPersonalPasswordForUser(params: {
  userId: number;
  password: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  code?: string;
  error?: string;
  token?: string;
  lockedUntil?: string | null;
}> {
  const cleanPw = typeof params.password === 'string' ? params.password.trim() : '';
  if (!cleanPw || cleanPw.length > 128) {
    return { ok: false, statusCode: 400, error: 'Personal security password is required.' };
  }

  const [row] = await db.select().from(users).where(eq(users.id, params.userId)).limit(1);
  if (!row) {
    return { ok: false, statusCode: 404, error: 'Account record not found.' };
  }

  if (!row.personalPasswordHash) {
    return {
      ok: false,
      statusCode: 400,
      code: 'PERSONAL_PASSWORD_SETUP_REQUIRED',
      error: 'Please create your personal security password before unlocking.',
    };
  }

  const now = Date.now();
  if (row.personalPasswordLockedUntil && row.personalPasswordLockedUntil.getTime() > now) {
    const remainingSec = Math.max(
      1,
      Math.ceil((row.personalPasswordLockedUntil.getTime() - now) / 1000)
    );
    return {
      ok: false,
      statusCode: 423,
      code: 'PERSONAL_PASSWORD_LOCKED',
      lockedUntil: row.personalPasswordLockedUntil.toISOString(),
      error: `Too many failed attempts. Try again in ${remainingSec}s or ask an administrator to clear the lockout.`,
    };
  }

  const matched = verifyPersonalPasswordScrypt(cleanPw, row.personalPasswordHash);
  if (!matched) {
    const nextAttempts = Number(row.personalPasswordFailedAttempts || 0) + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
    const nextLockedUntil = shouldLock ? new Date(now + LOCKOUT_DURATION_MS) : null;

    await db
      .update(users)
      .set({
        personalPasswordFailedAttempts: nextAttempts,
        personalPasswordLockedUntil: nextLockedUntil,
      })
      .where(eq(users.id, row.id));

    if (shouldLock && nextLockedUntil) {
      return {
        ok: false,
        statusCode: 423,
        code: 'PERSONAL_PASSWORD_LOCKED',
        lockedUntil: nextLockedUntil.toISOString(),
        error:
          'Incorrect personal security password. Security lockout activated for 5 minutes after 5 failed attempts.',
      };
    }

    const remainingAttempts = MAX_FAILED_ATTEMPTS - nextAttempts;
    return {
      ok: false,
      statusCode: 401,
      code: 'PERSONAL_PASSWORD_INVALID',
      error: `Incorrect personal security password. ${remainingAttempts} attempt${
        remainingAttempts === 1 ? '' : 's'
      } remaining before temporary lockout.`,
    };
  }

  await db
    .update(users)
    .set({
      personalPasswordFailedAttempts: 0,
      personalPasswordLockedUntil: null,
    })
    .where(eq(users.id, row.id));

  return {
    ok: true,
    token: issuePersonalSecurityToken({
      userId: row.id,
      uid: row.uid,
      passwordHash: row.personalPasswordHash,
    }),
  };
}

export async function changePersonalPasswordForUser(params: {
  userId: number;
  currentPassword: string;
  newPassword: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  code?: string;
  error?: string;
  token?: string;
}> {
  const cleanCurrent = typeof params.currentPassword === 'string' ? params.currentPassword.trim() : '';
  const cleanNew = typeof params.newPassword === 'string' ? params.newPassword.trim() : '';

  const validationErr = validatePasswordStrength(cleanNew);
  if (validationErr) {
    return { ok: false, statusCode: 400, error: validationErr };
  }
  if (!cleanCurrent) {
    return { ok: false, statusCode: 400, error: 'Current personal security password is required.' };
  }
  if (cleanCurrent === cleanNew) {
    return {
      ok: false,
      statusCode: 400,
      error: 'New personal security password must be different from your current password.',
    };
  }

  const verifyResult = await verifyPersonalPasswordForUser({
    userId: params.userId,
    password: cleanCurrent,
  });
  if (!verifyResult.ok) {
    return {
      ok: false,
      statusCode: verifyResult.statusCode || 403,
      code: verifyResult.code,
      error: verifyResult.error || 'Current personal security password is incorrect.',
    };
  }

  const nextHash = hashPersonalPasswordScrypt(cleanNew);
  const [updated] = await db
    .update(users)
    .set({
      personalPasswordHash: nextHash,
      personalPasswordUpdatedAt: new Date(),
      personalPasswordFailedAttempts: 0,
      personalPasswordLockedUntil: null,
    })
    .where(eq(users.id, params.userId))
    .returning();

  return {
    ok: true,
    token: issuePersonalSecurityToken({
      userId: updated.id,
      uid: updated.uid,
      passwordHash: nextHash,
    }),
  };
}

export async function adminResetUserPersonalPassword(
  targetUserId: number
): Promise<{ ok: boolean; email?: string; error?: string }> {
  const [updated] = await db
    .update(users)
    .set({
      personalPasswordHash: null,
      personalPasswordUpdatedAt: null,
      personalPasswordFailedAttempts: 0,
      personalPasswordLockedUntil: null,
    })
    .where(eq(users.id, targetUserId))
    .returning({ id: users.id, email: users.email });

  if (!updated) {
    return { ok: false, error: 'Member not found.' };
  }

  // Revoke active sessions so any open workspace must re-authenticate and set a fresh password
  await db
    .update(userSessions)
    .set({ isRevoked: true })
    .where(eq(userSessions.userId, targetUserId))
    .catch(() => {});

  return { ok: true, email: updated.email };
}

export async function adminUnlockUserPersonalPassword(
  targetUserId: number
): Promise<{ ok: boolean; email?: string; error?: string }> {
  const [updated] = await db
    .update(users)
    .set({
      personalPasswordFailedAttempts: 0,
      personalPasswordLockedUntil: null,
    })
    .where(eq(users.id, targetUserId))
    .returning({ id: users.id, email: users.email });

  if (!updated) {
    return { ok: false, error: 'Member not found.' };
  }

  return { ok: true, email: updated.email };
}

export async function adminSetUserPersonalPassword(params: {
  targetUserId: number;
  newPassword: string;
  actorUserId: number;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  email?: string;
  personalPasswordUpdatedAt?: string;
  tokenIfSelf?: string;
  error?: string;
}> {
  const cleanPw = typeof params.newPassword === 'string' ? params.newPassword.trim() : '';
  const validationErr = validatePasswordStrength(cleanPw);
  if (validationErr) {
    return { ok: false, statusCode: 400, error: validationErr };
  }

  const nextHash = hashPersonalPasswordScrypt(cleanPw);
  const now = new Date();
  const [updated] = await db
    .update(users)
    .set({
      personalPasswordHash: nextHash,
      personalPasswordUpdatedAt: now,
      personalPasswordFailedAttempts: 0,
      personalPasswordLockedUntil: null,
    })
    .where(eq(users.id, params.targetUserId))
    .returning();

  if (!updated) {
    return { ok: false, statusCode: 404, error: 'Member not found.' };
  }

  if (updated.id !== params.actorUserId) {
    await db
      .update(userSessions)
      .set({ isRevoked: true })
      .where(eq(userSessions.userId, updated.id))
      .catch(() => {});
  }

  return {
    ok: true,
    email: updated.email,
    personalPasswordUpdatedAt: now.toISOString(),
    tokenIfSelf:
      updated.id === params.actorUserId
        ? issuePersonalSecurityToken({
            userId: updated.id,
            uid: updated.uid,
            passwordHash: nextHash,
          })
        : undefined,
  };
}

export async function adminBulkFixUsersPersonalPasswords(params: {
  scope: 'pending' | 'all_non_admin' | 'all_users' | 'selected';
  userIds?: number[];
  newPassword: string;
  actorUserId: number;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  updatedCount?: number;
  updatedEmails?: string[];
  tokenIfSelf?: string;
  error?: string;
}> {
  const cleanPw = typeof params.newPassword === 'string' ? params.newPassword.trim() : '';
  const validationErr = validatePasswordStrength(cleanPw);
  if (validationErr) {
    return { ok: false, statusCode: 400, error: validationErr };
  }

  const allRows = await db.select().from(users);
  const selectedSet = new Set(
    (params.userIds || []).map(Number).filter((n) => Number.isFinite(n) && n > 0)
  );

  const targets = allRows.filter((u) => {
    if (params.scope === 'pending') {
      return !u.personalPasswordHash;
    }
    if (params.scope === 'all_non_admin') {
      return u.role !== 'admin';
    }
    if (params.scope === 'all_users') {
      return true;
    }
    if (params.scope === 'selected') {
      return selectedSet.has(u.id);
    }
    return false;
  });

  if (targets.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error:
        params.scope === 'pending'
          ? 'All member accounts already have personal security passwords configured.'
          : 'No matching accounts were found for this security update.',
    };
  }

  const now = new Date();
  const updatedEmails: string[] = [];
  let tokenIfSelf: string | undefined;

  for (const target of targets) {
    // Unique random 16-byte salt per user
    const perUserHash = hashPersonalPasswordScrypt(cleanPw);
    await db
      .update(users)
      .set({
        personalPasswordHash: perUserHash,
        personalPasswordUpdatedAt: now,
        personalPasswordFailedAttempts: 0,
        personalPasswordLockedUntil: null,
      })
      .where(eq(users.id, target.id));

    if (target.id === params.actorUserId) {
      tokenIfSelf = issuePersonalSecurityToken({
        userId: target.id,
        uid: target.uid,
        passwordHash: perUserHash,
      });
    } else {
      await db
        .update(userSessions)
        .set({ isRevoked: true })
        .where(eq(userSessions.userId, target.id))
        .catch(() => {});
    }
    updatedEmails.push(target.email);
  }

  return {
    ok: true,
    updatedCount: updatedEmails.length,
    updatedEmails,
    tokenIfSelf,
  };
}

export async function adminUnlockAllLockedPersonalPasswords(): Promise<{
  ok: boolean;
  unlockedCount: number;
}> {
  const allRows = await db.select().from(users);
  const locked = allRows.filter(
    (u) =>
      Number(u.personalPasswordFailedAttempts || 0) > 0 ||
      Boolean(u.personalPasswordLockedUntil)
  );
  for (const u of locked) {
    await db
      .update(users)
      .set({
        personalPasswordFailedAttempts: 0,
        personalPasswordLockedUntil: null,
      })
      .where(eq(users.id, u.id));
  }
  return { ok: true, unlockedCount: locked.length };
}

