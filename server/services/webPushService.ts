import { createRequire } from 'node:module';
import { and, eq } from 'drizzle-orm';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof import('web-push');
import { db } from '../../src/db/index.ts';
import { mlCalibrationState, pushSubscriptions } from '../../src/db/schema.ts';
import { DEFAULT_SIGNAL_WEIGHTS } from '../../src/types/quant.ts';
import { decryptSecretValue, encryptSecretValue } from './credentialsVault.ts';

const VAPID_STATE_KEY = 'vapid_keys_v1';
let cachedVapidKeys: { publicKey: string; privateKey: string } | null = null;
let vapidInitPromise: Promise<{ publicKey: string; privateKey: string }> | null = null;

async function ensureVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPub && envPriv) {
    cachedVapidKeys = { publicKey: envPub, privateKey: envPriv };
    const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:alerts@qubrix.app';
    webpush.setVapidDetails(subject, envPub, envPriv);
    return cachedVapidKeys;
  }

  if (cachedVapidKeys) return cachedVapidKeys;
  if (vapidInitPromise) return vapidInitPromise;

  vapidInitPromise = (async () => {
    try {
      const [row] = await db
        .select()
        .from(mlCalibrationState)
        .where(eq(mlCalibrationState.key, VAPID_STATE_KEY))
        .limit(1);

      if (row?.calibrationNotes) {
        const parsed = JSON.parse(row.calibrationNotes) as {
          publicKey?: string;
          privateKeyEnc?: string;
        };
        const priv = parsed.privateKeyEnc ? decryptSecretValue(parsed.privateKeyEnc) : '';
        if (parsed.publicKey && priv) {
          cachedVapidKeys = { publicKey: parsed.publicKey, privateKey: priv };
          const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:alerts@qubrix.app';
          webpush.setVapidDetails(subject, parsed.publicKey, priv);
          return cachedVapidKeys;
        }
      }

      const generated = webpush.generateVAPIDKeys();
      const serialized = JSON.stringify({
        publicKey: generated.publicKey,
        privateKeyEnc: encryptSecretValue(generated.privateKey),
      });

      await db
        .insert(mlCalibrationState)
        .values({
          key: VAPID_STATE_KEY,
          engineVersion: 'vapid',
          adaptiveWeights: DEFAULT_SIGNAL_WEIGHTS,
          horizonWinPriors: {},
          calibrationNotes: serialized,
        })
        .onConflictDoUpdate({
          target: mlCalibrationState.key,
          set: { calibrationNotes: serialized, updatedAt: new Date() },
        });

      cachedVapidKeys = generated;
      const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:alerts@qubrix.app';
      webpush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
      return cachedVapidKeys;
    } catch {
      const generated = webpush.generateVAPIDKeys();
      cachedVapidKeys = generated;
      const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:alerts@qubrix.app';
      webpush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
      return cachedVapidKeys;
    } finally {
      vapidInitPromise = null;
    }
  })();

  return vapidInitPromise;
}

export async function getPublicVapidKey(): Promise<string> {
  const keys = await ensureVapidKeys();
  return keys.publicKey;
}

export async function saveUserPushSubscription(params: {
  userId: number;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const endpoint = params.endpoint.trim();
  const p256dh = params.keys?.p256dh?.trim() || '';
  const auth = params.keys?.auth?.trim() || '';
  if (!endpoint.startsWith('https://') || !p256dh || !auth) {
    return { ok: false, error: 'Invalid Web Push subscription payload.' };
  }

  await db
    .insert(pushSubscriptions)
    .values({
      userId: params.userId,
      endpoint,
      p256dh,
      auth,
      userAgent: String(params.userAgent || '').slice(0, 200),
    })
    .onConflictDoUpdate({
      target: [pushSubscriptions.userId, pushSubscriptions.endpoint],
      set: { p256dh, auth, userAgent: String(params.userAgent || '').slice(0, 200) },
    });

  return { ok: true };
}

export async function removeUserPushSubscription(userId: number, endpoint: string): Promise<void> {
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function sendWebPushToUser(
  userId: number,
  payload: { title: string; body: string; symbol?: string; url?: string }
): Promise<{ sent: number; failed: number }> {
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));

  if (subs.length === 0) return { sent: 0, failed: 0 };

  await ensureVapidKeys();
  const message = JSON.stringify({
    title: payload.title,
    body: payload.body,
    symbol: payload.symbol || '',
    url: payload.url || '/',
  });

  let sent = 0;
  let failed = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        message,
        { TTL: 3600 }
      );
      sent += 1;
    } catch (err: unknown) {
      failed += 1;
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await removeUserPushSubscription(userId, sub.endpoint).catch(() => {});
      }
    }
  }
  return { sent, failed };
}
