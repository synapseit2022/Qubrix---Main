import crypto from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const FIREBASE_AUTH_APP_NAME = 'qubrix-firebase-auth';
const FIREBASE_CERT_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const FIREBASE_JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const firebaseAuthApp =
  getApps().find((app) => app.name === FIREBASE_AUTH_APP_NAME) ??
  initializeApp(
    {
      projectId: firebaseConfig.projectId,
    },
    FIREBASE_AUTH_APP_NAME
  );

export const adminAuth = getAuth(firebaseAuthApp);

export type FirebaseVerifyErrorCode =
  | 'TOKEN_EXPIRED'
  | 'TOKEN_PROJECT_MISMATCH'
  | 'TOKEN_CERT_FETCH_FAILED'
  | 'TOKEN_INVALID';

export class FirebaseVerificationError extends Error {
  code: FirebaseVerifyErrorCode;

  constructor(code: FirebaseVerifyErrorCode, message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'FirebaseVerificationError';
    this.code = code;
  }
}

interface CachedCerts {
  keys: Record<string, string>;
  fetchedAtMs: number;
  expiresAtMs: number;
}

interface CachedJwks {
  keys: Array<JsonWebKey & { kid?: string }>;
  fetchedAtMs: number;
  expiresAtMs: number;
}

const MAX_STALE_CERT_AGE_MS = 24 * 60 * 60 * 1000;
const CERT_FETCH_TIMEOUT_MS = 12_000;
const CERT_FETCH_RETRIES = 3;

let cachedX509Certs: CachedCerts | null = null;
let cachedJwks: CachedJwks | null = null;
let inFlightX509Fetch: Promise<Record<string, string>> | null = null;
let inFlightJwksFetch: Promise<Array<JsonWebKey & { kid?: string }>> | null = null;

function parseMaxAgeMs(cacheControlHeader: string | null): number {
  if (!cacheControlHeader) return 15 * 60 * 1000;
  const match = cacheControlHeader.match(/max-age=(\d+)/i);
  if (!match) return 15 * 60 * 1000;
  const sec = Number(match[1]);
  if (!Number.isFinite(sec) || sec <= 0) return 5 * 60 * 1000;
  return Math.min(Math.max(sec * 1000, 60 * 1000), 6 * 60 * 60 * 1000);
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientNetworkError(err: unknown): boolean {
  const parts: string[] = [];
  if (err && typeof err === 'object') {
    const anyErr = err as { code?: unknown; name?: unknown; message?: unknown; cause?: unknown };
    parts.push(String(anyErr.code || ''), String(anyErr.name || ''), String(anyErr.message || ''));
    if (anyErr.cause && typeof anyErr.cause === 'object') {
      const c = anyErr.cause as { code?: unknown; name?: unknown; message?: unknown };
      parts.push(String(c.code || ''), String(c.name || ''), String(c.message || ''));
    }
  } else {
    parts.push(String(err || ''));
  }
  const text = parts.join(' ').toLowerCase();
  return (
    text.includes('err_proxy_tunnel') ||
    text.includes('proxy tunnel') ||
    text.includes('timeouterror') ||
    text.includes('timed out') ||
    text.includes('aborterror') ||
    text.includes('etimedout') ||
    text.includes('econnreset') ||
    text.includes('econnrefused') ||
    text.includes('eai_again') ||
    text.includes('socket hang up') ||
    text.includes('fetch failed') ||
    text.includes('http 429') ||
    text.includes('http 502') ||
    text.includes('http 503') ||
    text.includes('http 504')
  );
}

async function fetchJsonWithRetry<T>(url: string, label: string): Promise<{ data: T; maxAgeMs: number }> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= CERT_FETCH_RETRIES; attempt++) {
    try {
      const resp = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(CERT_FETCH_TIMEOUT_MS),
      });
      if (!resp.ok) {
        const err = new Error(`${label} returned HTTP ${resp.status}`);
        if (resp.status === 429 || resp.status >= 500) {
          throw err;
        }
        throw Object.assign(err, { nonRetryable: true });
      }
      const data = (await resp.json()) as T;
      return { data, maxAgeMs: parseMaxAgeMs(resp.headers.get('cache-control')) };
    } catch (err) {
      lastError = err;
      const nonRetryable = Boolean(err && typeof err === 'object' && 'nonRetryable' in err);
      if (nonRetryable || attempt >= CERT_FETCH_RETRIES || !isTransientNetworkError(err)) {
        break;
      }
      const backoffMs = Math.round(300 * Math.pow(2, attempt - 1) + Math.random() * 150);
      await sleepMs(backoffMs);
    }
  }
  throw lastError;
}

async function fetchGoogleX509Certs(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedX509Certs && cachedX509Certs.expiresAtMs > now) {
    return cachedX509Certs.keys;
  }
  if (inFlightX509Fetch) {
    return inFlightX509Fetch;
  }
  inFlightX509Fetch = (async () => {
    try {
      const { data, maxAgeMs } = await fetchJsonWithRetry<Record<string, string>>(
        FIREBASE_CERT_URL,
        'Google x509 cert endpoint'
      );
      if (!data || typeof data !== 'object' || Object.keys(data).length === 0) {
        throw new Error('Google x509 cert payload was empty');
      }
      const fetchedAtMs = Date.now();
      cachedX509Certs = {
        keys: data,
        fetchedAtMs,
        expiresAtMs: fetchedAtMs + maxAgeMs,
      };
      return data;
    } catch (err) {
      // If a transient proxy blip hits, continue verifying against recently fetched Google certs
      // (strictly bounded to 24h) rather than locking out authenticated users.
      if (cachedX509Certs && Date.now() - cachedX509Certs.fetchedAtMs <= MAX_STALE_CERT_AGE_MS) {
        return cachedX509Certs.keys;
      }
      throw err;
    } finally {
      inFlightX509Fetch = null;
    }
  })();
  return inFlightX509Fetch;
}

async function fetchGoogleJwks(
  forceRefresh = false
): Promise<Array<JsonWebKey & { kid?: string }>> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAtMs > now) {
    return cachedJwks.keys;
  }
  if (inFlightJwksFetch) {
    return inFlightJwksFetch;
  }
  inFlightJwksFetch = (async () => {
    try {
      const { data, maxAgeMs } = await fetchJsonWithRetry<{
        keys?: Array<JsonWebKey & { kid?: string }>;
      }>(FIREBASE_JWK_URL, 'Google JWK endpoint');
      const keys = Array.isArray(data?.keys) ? data.keys : [];
      if (keys.length === 0) {
        throw new Error('Google JWK payload contained no keys');
      }
      const fetchedAtMs = Date.now();
      cachedJwks = {
        keys,
        fetchedAtMs,
        expiresAtMs: fetchedAtMs + maxAgeMs,
      };
      return keys;
    } catch (err) {
      if (cachedJwks && Date.now() - cachedJwks.fetchedAtMs <= MAX_STALE_CERT_AGE_MS) {
        return cachedJwks.keys;
      }
      throw err;
    } finally {
      inFlightJwksFetch = null;
    }
  })();
  return inFlightJwksFetch;
}

// Pre-warm Google public cert cache in background so the first login avoids a cold proxy tunnel.
void fetchGoogleX509Certs(false).catch(() => {});
void fetchGoogleJwks(false).catch(() => {});

function decodeBase64UrlJson<T>(segment: string): T {
  const raw = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(raw) as T;
}

export async function verifyJwtWithPublicKeys(params: {
  token: string;
  projectId: string;
  nowSec?: number;
  resolvePublicKeyByKid: (kid: string) => Promise<crypto.KeyObject | string | null>;
}): Promise<DecodedIdToken> {
  const { token, projectId, resolvePublicKeyByKid } = params;
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);

  const parts = token.trim().split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      'Malformed Firebase authentication token.'
    );
  }

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(parts[0]);
    payload = decodeBase64UrlJson<Record<string, unknown>>(parts[1]);
  } catch (err) {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      'Unable to decode Firebase authentication token.',
      err
    );
  }

  if (header.alg !== 'RS256') {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      `Unexpected token signing algorithm (${String(header.alg || 'none')}).`
    );
  }
  if (!header.kid || typeof header.kid !== 'string') {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      'Firebase ID token is missing its signing key identifier.'
    );
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    throw new FirebaseVerificationError(
      'TOKEN_PROJECT_MISMATCH',
      `Token project mismatch (expected ${projectId}). Sign out and sign back in to refresh your project session.`
    );
  }

  const sub = payload.sub;
  if (typeof sub !== 'string' || sub.length === 0 || sub.length > 128) {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      'Firebase ID token is missing a valid subject identifier.'
    );
  }

  const exp = Number(payload.exp);
  if (!Number.isFinite(exp) || exp <= nowSec - 60) {
    throw new FirebaseVerificationError(
      'TOKEN_EXPIRED',
      'Your Firebase authentication token has expired. Click Retry Sync or sign in again.'
    );
  }

  const iat = Number(payload.iat);
  if (!Number.isFinite(iat) || iat > nowSec + 300) {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      'Firebase ID token issued-at timestamp is invalid for the current server clock.'
    );
  }

  const authTime = Number(payload.auth_time ?? iat);
  if (!Number.isFinite(authTime) || authTime > nowSec + 300) {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      'Firebase ID token authentication timestamp is invalid.'
    );
  }

  const publicKey = await resolvePublicKeyByKid(header.kid);
  if (!publicKey) {
    throw new FirebaseVerificationError(
      'TOKEN_CERT_FETCH_FAILED',
      'No matching Google signing certificate was found for this token.'
    );
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();

  const sigBuffer = Buffer.from(parts[2], 'base64url');
  const signatureOk = verifier.verify(publicKey, sigBuffer);
  if (!signatureOk) {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      'Firebase ID token signature verification failed.'
    );
  }

  const firebaseClaim =
    payload.firebase && typeof payload.firebase === 'object'
      ? (payload.firebase as DecodedIdToken['firebase'])
      : ({ identities: {}, sign_in_provider: 'custom' } as DecodedIdToken['firebase']);

  return {
    ...(payload as Record<string, unknown>),
    aud: projectId,
    iss: expectedIssuer,
    sub,
    uid: sub,
    exp,
    iat,
    auth_time: authTime,
    firebase: firebaseClaim,
  } as DecodedIdToken;
}

async function verifyWithGooglePublicKeys(token: string): Promise<DecodedIdToken> {
  const projectId = firebaseConfig.projectId;
  return verifyJwtWithPublicKeys({
    token,
    projectId,
    resolvePublicKeyByKid: async (kid) => {
      try {
        let certs = await fetchGoogleX509Certs(false);
        if (!certs[kid]) {
          certs = await fetchGoogleX509Certs(true);
        }
        if (certs[kid]) {
          return new crypto.X509Certificate(certs[kid]).publicKey;
        }
      } catch (x509Err) {
        console.warn('Google x509 cert lookup warning, trying JWK endpoint:', x509Err);
      }

      try {
        let jwks = await fetchGoogleJwks(false);
        let match = jwks.find((k) => k.kid === kid);
        if (!match) {
          jwks = await fetchGoogleJwks(true);
          match = jwks.find((k) => k.kid === kid);
        }
        if (match) {
          return crypto.createPublicKey({ key: match as crypto.JsonWebKey, format: 'jwk' });
        }
      } catch (jwkErr) {
        throw new FirebaseVerificationError(
          'TOKEN_CERT_FETCH_FAILED',
          'Unable to fetch Google authentication certificates right now. Retry synchronization shortly.',
          jwkErr
        );
      }

      return null;
    },
  });
}

export function classifyFirebaseVerificationError(error: unknown): {
  code: FirebaseVerifyErrorCode;
  message: string;
} {
  if (error instanceof FirebaseVerificationError) {
    return { code: error.code, message: error.message };
  }
  const sdkCode =
    error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code || '') : '';
  const rawMsg = error instanceof Error ? error.message : String(error || '');
  const lower = `${sdkCode} ${rawMsg}`.toLowerCase();

  if (sdkCode === 'auth/id-token-expired' || lower.includes('expired')) {
    return {
      code: 'TOKEN_EXPIRED',
      message: 'Your Firebase session token expired. Click Retry Sync or sign in again.',
    };
  }
  if (
    lower.includes('incorrect "aud"') ||
    lower.includes('incorrect "iss"') ||
    lower.includes('project')
  ) {
    return {
      code: 'TOKEN_PROJECT_MISMATCH',
      message: 'Firebase project mismatch on authentication token. Please sign out and sign back in.',
    };
  }
  if (
    lower.includes('fetching public keys') ||
    lower.includes('key-fetch') ||
    lower.includes('no-matching-kid') ||
    lower.includes('err_proxy_tunnel') ||
    lower.includes('proxy tunnel') ||
    lower.includes('timeouterror') ||
    lower.includes('timed out') ||
    lower.includes('aborterror') ||
    lower.includes('fetch failed') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset') ||
    lower.includes('econnrefused') ||
    lower.includes('eai_again') ||
    lower.includes('socket hang up')
  ) {
    return {
      code: 'TOKEN_CERT_FETCH_FAILED',
      message: 'Unable to reach Google certificate servers to validate login. Click Retry Sync.',
    };
  }
  return {
    code: 'TOKEN_INVALID',
    message: 'Invalid or expired authentication token.',
  };
}

export async function verifyFirebaseIdToken(token: string): Promise<DecodedIdToken> {
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken || cleanToken === 'null' || cleanToken === 'undefined') {
    throw new FirebaseVerificationError(
      'TOKEN_INVALID',
      'Authentication token is empty. Please sign in again.'
    );
  }

  try {
    // Primary path: strict RS256 verification against Google's official x509/JWK certs
    // using single-flight coalescing, retry with backoff, and bounded stale-cert resilience.
    // This avoids firebase-admin's uncoalesced 5000ms proxy-tunnel timeouts on concurrent requests.
    return await verifyWithGooglePublicKeys(cleanToken);
  } catch (primaryErr) {
    const classified = classifyFirebaseVerificationError(primaryErr);
    if (classified.code !== 'TOKEN_CERT_FETCH_FAILED') {
      throw new FirebaseVerificationError(classified.code, classified.message, primaryErr);
    }

    try {
      return await adminAuth.verifyIdToken(cleanToken);
    } catch (fallbackErr) {
      const fallbackClassified = classifyFirebaseVerificationError(fallbackErr);
      console.error('Firebase token verification failed:', {
        primaryCode: classified.code,
        primaryMessage: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
        fallbackCode: fallbackClassified.code,
        fallbackMessage:
          fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
      });
      throw new FirebaseVerificationError(
        fallbackClassified.code,
        fallbackClassified.message,
        fallbackErr
      );
    }
  }
}
