import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { externalApiIntegrations, externalApiRequestLogs } from '../../src/db/schema.ts';
import {
  EXTERNAL_API_CATALOG_PRESETS,
  ExternalApiAuthType,
  ExternalApiCategory,
  ExternalApiEndpointSpec,
  ExternalApiExecuteResultDto,
  ExternalApiIntegrationDto,
  ExternalApiRequestLogDto,
} from '../../src/types/integrations.ts';
import { decryptSecretValue, encryptSecretValue } from './credentialsVault.ts';

const VALID_CATEGORIES = new Set<ExternalApiCategory>([
  'market_data',
  'payments',
  'messaging',
  'analytics',
  'crm',
  'webhooks',
  'exchange',
  'custom',
]);

const VALID_AUTH_TYPES = new Set<ExternalApiAuthType>([
  'none',
  'api_key_header',
  'api_key_query',
  'bearer_token',
  'basic_auth',
  'hmac_webhook',
]);

const VALID_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (net.isIPv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast & reserved
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('ff')) {
      return true;
    }
    if (clean.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(clean.slice(7));
    }
    return false;
  }
  return false;
}

export function validateExternalApiBaseUrl(rawUrl: string): {
  ok: boolean;
  normalized: string;
  hostname?: string;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, normalized: '', error: 'Base URL is required.' };
  }
  if (trimmed.length > 500) {
    return { ok: false, normalized: '', error: 'Base URL exceeds maximum length.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, normalized: '', error: 'Invalid Base URL format. Example: https://api.example.com/v1' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, normalized: '', error: 'External company APIs must use HTTPS for transport security.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, normalized: '', error: 'Do not embed credentials directly inside the URL; use Auth fields.' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, normalized: '', error: 'Only standard HTTPS port 443 is allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    isPrivateOrReservedIp(host)
  ) {
    return {
      ok: false,
      normalized: '',
      error: 'Localhost, internal hostnames, and private/metadata IP addresses are blocked.',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const normalized = `https://${host}${cleanPath}${parsed.search || ''}`;
  return { ok: true, normalized, hostname: host };
}

export function normalizeExternalApiPath(rawPath: string): {
  ok: boolean;
  path: string;
  error?: string;
} {
  const trimmed = String(rawPath || '').trim() || '/';
  if (trimmed.length > 500) {
    return { ok: false, path: '', error: 'Endpoint path is too long.' };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    return {
      ok: false,
      path: '',
      error: 'Endpoint path must be relative to the Base URL (starting with /).',
    };
  }
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalized.includes('..') || /[\r\n]/.test(normalized)) {
    return { ok: false, path: '', error: 'Endpoint path contains invalid characters.' };
  }
  return { ok: true, path: normalized };
}

async function verifyPublicHostDns(hostname: string): Promise<void> {
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Target host resolves to a restricted private or loopback IP address.');
    }
    return;
  }
  const results = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!results || results.length === 0) {
    throw new Error(`Could not resolve DNS for ${hostname}.`);
  }
  for (const entry of results) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error(`Blocked outbound connection because ${hostname} resolved to a non-public IP.`);
    }
  }
}

function maskLast4(plain: string): string {
  const clean = plain.trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

function sanitizeHeaderName(name: string): string {
  return name.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}

function sanitizeHeaderMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = sanitizeHeaderName(String(k));
    if (!cleanKey) continue;
    const cleanVal = String(v ?? '').replace(/[\r\n]/g, '').trim().slice(0, 512);
    if (cleanVal) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

function sanitizeEndpointsList(raw: unknown): ExternalApiEndpointSpec[] {
  if (!Array.isArray(raw)) return [];
  const out: ExternalApiEndpointSpec[] = [];
  for (let i = 0; i < Math.min(raw.length, 30); i++) {
    const item = raw[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const method = String(item.method || 'GET').toUpperCase();
    const pathCheck = normalizeExternalApiPath(String(item.path || '/'));
    if (!pathCheck.ok) continue;
    out.push({
      id: String(item.id || `ep_${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48),
      name: String(item.name || pathCheck.path).trim().slice(0, 80) || pathCheck.path,
      method: (VALID_METHODS.has(method) ? method : 'GET') as ExternalApiEndpointSpec['method'],
      path: pathCheck.path,
      description: String(item.description || '').trim().slice(0, 200),
      samplePayload: String(item.samplePayload || '').slice(0, 4000),
    });
  }
  return out;
}

function slugifyCompanyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);
  return base || 'external_api';
}

function redactResponseText(text: string, secrets: string[]): string {
  let clean = text;
  for (const s of secrets) {
    if (s && s.length >= 6) {
      clean = clean.split(s).join('[REDACTED]');
    }
  }
  return clean.slice(0, 8000);
}

function mapIntegrationRow(row: typeof externalApiIntegrations.$inferSelect): ExternalApiIntegrationDto {
  return {
    id: row.id,
    slug: row.slug,
    companyName: row.companyName,
    displayName: row.displayName,
    category: (VALID_CATEGORIES.has(row.category as ExternalApiCategory)
      ? row.category
      : 'custom') as ExternalApiCategory,
    description: row.description,
    baseUrl: row.baseUrl,
    authType: (VALID_AUTH_TYPES.has(row.authType as ExternalApiAuthType)
      ? row.authType
      : 'api_key_header') as ExternalApiAuthType,
    authHeaderName: row.authHeaderName,
    authQueryParam: row.authQueryParam,
    hasApiKey: Boolean(row.encryptedApiKey),
    apiKeyMasked: row.apiKeyLast4 ? `••••${row.apiKeyLast4}` : row.encryptedApiKey ? '••••' : '',
    hasApiSecret: Boolean(row.encryptedApiSecret),
    apiSecretMasked: row.apiSecretLast4
      ? `••••${row.apiSecretLast4}`
      : row.encryptedApiSecret
      ? '••••'
      : '',
    secretHeaderKeys: Array.isArray(row.secretHeaderKeysJson) ? row.secretHeaderKeysJson : [],
    defaultHeaders: row.defaultHeadersJson && typeof row.defaultHeadersJson === 'object' ? row.defaultHeadersJson : {},
    endpoints: Array.isArray(row.endpointsJson) ? row.endpointsJson : [],
    testPath: row.testPath,
    testMethod: row.testMethod === 'POST' ? 'POST' : 'GET',
    testExpectedStatus: row.testExpectedStatus,
    timeoutMs: row.timeoutMs,
    rateLimitPerMin: row.rateLimitPerMin,
    environment: row.environment === 'sandbox' ? 'sandbox' : 'production',
    enabled: row.enabled,
    lastTestStatus:
      row.lastTestStatus === 'ok' || row.lastTestStatus === 'error' ? row.lastTestStatus : 'untested',
    lastTestHttpStatus: row.lastTestHttpStatus ?? null,
    lastTestLatencyMs: row.lastTestLatencyMs ?? null,
    lastTestError: row.lastTestError || '',
    lastTestedAt: row.lastTestedAt ? row.lastTestedAt.toISOString() : null,
    createdByEmail: row.createdByEmail,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapLogRow(row: typeof externalApiRequestLogs.$inferSelect): ExternalApiRequestLogDto {
  return {
    id: row.id,
    integrationId: row.integrationId,
    companyName: row.companyName,
    action: (row.action === 'manual_request' || row.action === 'webhook_dispatch'
      ? row.action
      : 'health_test') as ExternalApiRequestLogDto['action'],
    method: row.method,
    targetPath: row.targetPath,
    httpStatus: row.httpStatus ?? null,
    latencyMs: row.latencyMs,
    success: row.success,
    responsePreview: row.responsePreview,
    errorMessage: row.errorMessage,
    triggeredByEmail: row.triggeredByEmail,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getExternalApiOverview() {
  const [rows, logs] = await Promise.all([
    db.select().from(externalApiIntegrations).orderBy(desc(externalApiIntegrations.updatedAt)),
    db
      .select()
      .from(externalApiRequestLogs)
      .orderBy(desc(externalApiRequestLogs.createdAt))
      .limit(50),
  ]);

  return {
    integrations: rows.map(mapIntegrationRow),
    logs: logs.map(mapLogRow),
    catalogPresets: EXTERNAL_API_CATALOG_PRESETS,
  };
}

export interface UpsertExternalApiInput {
  companyName?: string;
  displayName?: string;
  slug?: string;
  category?: ExternalApiCategory;
  description?: string;
  baseUrl?: string;
  authType?: ExternalApiAuthType;
  authHeaderName?: string;
  authQueryParam?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  apiSecret?: string;
  clearApiSecret?: boolean;
  secretHeaders?: Record<string, string>;
  clearSecretHeaders?: boolean;
  defaultHeaders?: Record<string, string>;
  endpoints?: ExternalApiEndpointSpec[];
  testPath?: string;
  testMethod?: 'GET' | 'POST';
  testExpectedStatus?: number;
  timeoutMs?: number;
  rateLimitPerMin?: number;
  environment?: 'production' | 'sandbox';
  enabled?: boolean;
}

export async function createExternalApiIntegration(
  input: UpsertExternalApiInput,
  actorEmail: string
): Promise<ExternalApiIntegrationDto> {
  const companyName = String(input.companyName || '').trim().slice(0, 80);
  if (!companyName) {
    throw new Error('Company name is required.');
  }
  const displayName = String(input.displayName || `${companyName} API`).trim().slice(0, 120);
  const urlCheck = validateExternalApiBaseUrl(String(input.baseUrl || ''));
  if (!urlCheck.ok) {
    throw new Error(urlCheck.error || 'Invalid Base URL.');
  }

  const testPathCheck = normalizeExternalApiPath(input.testPath || '/');
  if (!testPathCheck.ok) {
    throw new Error(testPathCheck.error || 'Invalid test path.');
  }

  const category = VALID_CATEGORIES.has(input.category as ExternalApiCategory)
    ? (input.category as ExternalApiCategory)
    : 'custom';
  const authType = VALID_AUTH_TYPES.has(input.authType as ExternalApiAuthType)
    ? (input.authType as ExternalApiAuthType)
    : 'api_key_header';

  const apiKeyPlain = String(input.apiKey || '').trim();
  const apiSecretPlain = String(input.apiSecret || '').trim();
  const secretHeadersObj = sanitizeHeaderMap(input.secretHeaders);
  const secretHeaderKeys = Object.keys(secretHeadersObj);
  const encryptedHeadersJson =
    secretHeaderKeys.length > 0 ? encryptSecretValue(JSON.stringify(secretHeadersObj)) : '';

  const baseSlug = slugifyCompanyName(input.slug || companyName);
  const uniqueSlug = `${baseSlug}_${crypto.randomBytes(3).toString('hex')}`;

  const [inserted] = await db
    .insert(externalApiIntegrations)
    .values({
      slug: uniqueSlug,
      companyName,
      displayName,
      category,
      description: String(input.description || '').trim().slice(0, 500),
      baseUrl: urlCheck.normalized,
      authType,
      authHeaderName: sanitizeHeaderName(input.authHeaderName || 'X-API-Key') || 'X-API-Key',
      authQueryParam: String(input.authQueryParam || 'api_key').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48) || 'api_key',
      encryptedApiKey: apiKeyPlain ? encryptSecretValue(apiKeyPlain) : '',
      apiKeyLast4: apiKeyPlain ? maskLast4(apiKeyPlain).replace(/•/g, '') : '',
      encryptedApiSecret: apiSecretPlain ? encryptSecretValue(apiSecretPlain) : '',
      apiSecretLast4: apiSecretPlain ? maskLast4(apiSecretPlain).replace(/•/g, '') : '',
      encryptedHeadersJson,
      secretHeaderKeysJson: secretHeaderKeys,
      defaultHeadersJson: sanitizeHeaderMap(input.defaultHeaders),
      endpointsJson: sanitizeEndpointsList(input.endpoints),
      testPath: testPathCheck.path,
      testMethod: input.testMethod === 'POST' ? 'POST' : 'GET',
      testExpectedStatus: Math.max(100, Math.min(599, Number(input.testExpectedStatus) || 200)),
      timeoutMs: Math.max(1000, Math.min(30000, Number(input.timeoutMs) || 10000)),
      rateLimitPerMin: Math.max(1, Math.min(10000, Number(input.rateLimitPerMin) || 60)),
      environment: input.environment === 'sandbox' ? 'sandbox' : 'production',
      enabled: input.enabled ?? true,
      createdByEmail: actorEmail,
    })
    .returning();

  return mapIntegrationRow(inserted);
}

export async function updateExternalApiIntegration(
  id: number,
  input: UpsertExternalApiInput
): Promise<ExternalApiIntegrationDto> {
  const [existing] = await db
    .select()
    .from(externalApiIntegrations)
    .where(eq(externalApiIntegrations.id, id))
    .limit(1);

  if (!existing) {
    throw new Error('External API integration not found.');
  }

  let nextBaseUrl = existing.baseUrl;
  if (input.baseUrl !== undefined) {
    const check = validateExternalApiBaseUrl(input.baseUrl);
    if (!check.ok) throw new Error(check.error || 'Invalid Base URL.');
    nextBaseUrl = check.normalized;
  }

  let nextTestPath = existing.testPath;
  if (input.testPath !== undefined) {
    const check = normalizeExternalApiPath(input.testPath);
    if (!check.ok) throw new Error(check.error || 'Invalid test endpoint path.');
    nextTestPath = check.path;
  }

  let nextEncKey = existing.encryptedApiKey;
  let nextKeyLast4 = existing.apiKeyLast4;
  if (input.clearApiKey) {
    nextEncKey = '';
    nextKeyLast4 = '';
  } else if (input.apiKey && input.apiKey.trim()) {
    const plain = input.apiKey.trim();
    nextEncKey = encryptSecretValue(plain);
    nextKeyLast4 = plain.slice(-4);
  }

  let nextEncSecret = existing.encryptedApiSecret;
  let nextSecretLast4 = existing.apiSecretLast4;
  if (input.clearApiSecret) {
    nextEncSecret = '';
    nextSecretLast4 = '';
  } else if (input.apiSecret && input.apiSecret.trim()) {
    const plain = input.apiSecret.trim();
    nextEncSecret = encryptSecretValue(plain);
    nextSecretLast4 = plain.slice(-4);
  }

  let nextEncHeaders = existing.encryptedHeadersJson;
  let nextSecretHeaderKeys = existing.secretHeaderKeysJson;
  if (input.clearSecretHeaders) {
    nextEncHeaders = '';
    nextSecretHeaderKeys = [];
  } else if (input.secretHeaders && typeof input.secretHeaders === 'object') {
    const sanitized = sanitizeHeaderMap(input.secretHeaders);
    const keys = Object.keys(sanitized);
    if (keys.length > 0) {
      // Merge with existing secret headers so omitted keys remain intact unless cleared
      let merged: Record<string, string> = {};
      if (existing.encryptedHeadersJson) {
        try {
          merged = JSON.parse(decryptSecretValue(existing.encryptedHeadersJson) || '{}');
        } catch {
          merged = {};
        }
      }
      merged = { ...merged, ...sanitized };
      nextEncHeaders = encryptSecretValue(JSON.stringify(merged));
      nextSecretHeaderKeys = Object.keys(merged);
    }
  }

  const [updated] = await db
    .update(externalApiIntegrations)
    .set({
      companyName: input.companyName !== undefined ? String(input.companyName).trim().slice(0, 80) || existing.companyName : existing.companyName,
      displayName: input.displayName !== undefined ? String(input.displayName).trim().slice(0, 120) || existing.displayName : existing.displayName,
      category:
        input.category && VALID_CATEGORIES.has(input.category) ? input.category : existing.category,
      description: input.description !== undefined ? String(input.description).trim().slice(0, 500) : existing.description,
      baseUrl: nextBaseUrl,
      authType:
        input.authType && VALID_AUTH_TYPES.has(input.authType) ? input.authType : existing.authType,
      authHeaderName:
        input.authHeaderName !== undefined
          ? sanitizeHeaderName(input.authHeaderName) || 'X-API-Key'
          : existing.authHeaderName,
      authQueryParam:
        input.authQueryParam !== undefined
          ? input.authQueryParam.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48) || 'api_key'
          : existing.authQueryParam,
      encryptedApiKey: nextEncKey,
      apiKeyLast4: nextKeyLast4,
      encryptedApiSecret: nextEncSecret,
      apiSecretLast4: nextSecretLast4,
      encryptedHeadersJson: nextEncHeaders,
      secretHeaderKeysJson: nextSecretHeaderKeys,
      defaultHeadersJson:
        input.defaultHeaders !== undefined
          ? sanitizeHeaderMap(input.defaultHeaders)
          : existing.defaultHeadersJson,
      endpointsJson:
        input.endpoints !== undefined ? sanitizeEndpointsList(input.endpoints) : existing.endpointsJson,
      testPath: nextTestPath,
      testMethod: input.testMethod ? (input.testMethod === 'POST' ? 'POST' : 'GET') : existing.testMethod,
      testExpectedStatus:
        input.testExpectedStatus !== undefined
          ? Math.max(100, Math.min(599, Number(input.testExpectedStatus) || 200))
          : existing.testExpectedStatus,
      timeoutMs:
        input.timeoutMs !== undefined
          ? Math.max(1000, Math.min(30000, Number(input.timeoutMs) || 10000))
          : existing.timeoutMs,
      rateLimitPerMin:
        input.rateLimitPerMin !== undefined
          ? Math.max(1, Math.min(10000, Number(input.rateLimitPerMin) || 60))
          : existing.rateLimitPerMin,
      environment: input.environment ? (input.environment === 'sandbox' ? 'sandbox' : 'production') : existing.environment,
      enabled: typeof input.enabled === 'boolean' ? input.enabled : existing.enabled,
      updatedAt: new Date(),
    })
    .where(eq(externalApiIntegrations.id, id))
    .returning();

  return mapIntegrationRow(updated);
}

export async function deleteExternalApiIntegration(id: number): Promise<void> {
  const [deleted] = await db
    .delete(externalApiIntegrations)
    .where(eq(externalApiIntegrations.id, id))
    .returning();
  if (!deleted) {
    throw new Error('External API integration not found.');
  }
}

export async function executeExternalApiRequest(params: {
  integrationId: number;
  method?: string;
  path?: string;
  bodyText?: string;
  action?: 'health_test' | 'manual_request' | 'webhook_dispatch';
  triggeredByEmail: string;
}): Promise<{ integration: ExternalApiIntegrationDto; result: ExternalApiExecuteResultDto }> {
  const [row] = await db
    .select()
    .from(externalApiIntegrations)
    .where(eq(externalApiIntegrations.id, params.integrationId))
    .limit(1);

  if (!row) {
    throw new Error('External API integration not found.');
  }

  const baseCheck = validateExternalApiBaseUrl(row.baseUrl);
  if (!baseCheck.ok || !baseCheck.hostname) {
    throw new Error(baseCheck.error || 'Configured Base URL failed safety verification.');
  }

  const methodUpper = String(params.method || row.testMethod || 'GET').toUpperCase();
  if (!VALID_METHODS.has(methodUpper)) {
    throw new Error(`Unsupported HTTP method: ${methodUpper}`);
  }

  const pathCheck = normalizeExternalApiPath(params.path || row.testPath || '/');
  if (!pathCheck.ok) {
    throw new Error(pathCheck.error || 'Invalid endpoint path.');
  }

  const fullUrl = new URL(`${baseCheck.normalized}${pathCheck.path}`);
  await verifyPublicHostDns(fullUrl.hostname);

  const apiKey = row.encryptedApiKey ? decryptSecretValue(row.encryptedApiKey) : '';
  const apiSecret = row.encryptedApiSecret ? decryptSecretValue(row.encryptedApiSecret) : '';
  let secretHeaders: Record<string, string> = {};
  if (row.encryptedHeadersJson) {
    try {
      secretHeaders = JSON.parse(decryptSecretValue(row.encryptedHeadersJson) || '{}');
    } catch {
      secretHeaders = {};
    }
  }

  const headers: Record<string, string> = {
    'User-Agent': 'Qubrix-Integration-Client/1.0',
    ...(row.defaultHeadersJson && typeof row.defaultHeadersJson === 'object' ? row.defaultHeadersJson : {}),
    ...secretHeaders,
  };

  const bodyAllowed = methodUpper !== 'GET' && methodUpper !== 'DELETE';
  const rawBody = bodyAllowed && params.bodyText ? String(params.bodyText) : '';
  if (bodyAllowed && rawBody && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json';
  }

  // Apply configured authentication method strictly on the server
  const authType = row.authType as ExternalApiAuthType;
  if (authType === 'bearer_token' && apiKey) {
    const headerName = row.authHeaderName || 'Authorization';
    headers[headerName] = apiKey.startsWith('Bearer ') ? apiKey : `Bearer ${apiKey}`;
  } else if (authType === 'api_key_header' && apiKey) {
    const headerName = row.authHeaderName || 'X-API-Key';
    headers[headerName] = apiKey;
  } else if (authType === 'api_key_query' && apiKey) {
    const paramName = row.authQueryParam || 'api_key';
    fullUrl.searchParams.set(paramName, apiKey);
  } else if (authType === 'basic_auth' && (apiKey || apiSecret)) {
    const encoded = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
    headers['Authorization'] = `Basic ${encoded}`;
  } else if (authType === 'hmac_webhook') {
    const signingKey = apiSecret || apiKey;
    if (signingKey) {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const payloadToSign = `${timestamp}.${rawBody || pathCheck.path}`;
      const sig = crypto.createHmac('sha256', signingKey).update(payloadToSign).digest('hex');
      headers[row.authHeaderName || 'X-Signature-256'] = `sha256=${sig}`;
      headers['X-Qubrix-Timestamp'] = timestamp;
    }
  }

  const secretsToScrub = [apiKey, apiSecret, ...Object.values(secretHeaders)];
  const startedAt = Date.now();
  let httpStatus: number | null = null;
  let responseBody = '';
  const responseHeaders: Record<string, string> = {};
  let success = false;
  let errorMessage = '';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(1000, Math.min(30000, row.timeoutMs || 10000)));

  try {
    const resp = await fetch(fullUrl.toString(), {
      method: methodUpper,
      headers,
      body: bodyAllowed && rawBody ? rawBody : undefined,
      redirect: 'manual',
      signal: controller.signal,
    });
    httpStatus = resp.status;
    resp.headers.forEach((v, k) => {
      if (k.toLowerCase() !== 'set-cookie') {
        responseHeaders[k] = v;
      }
    });
    const rawText = await resp.text();
    responseBody = redactResponseText(rawText, secretsToScrub);

    const isRedirect = resp.status >= 300 && resp.status < 400;
    if (isRedirect) {
      success = false;
      errorMessage = `Endpoint returned HTTP ${resp.status} redirect (redirects blocked for security).`;
    } else if (params.action === 'health_test') {
      success = resp.status >= 200 && resp.status < 300;
      if (!success) {
        errorMessage = `HTTP ${resp.status} ${resp.statusText || 'Error'}`.trim();
      }
    } else {
      success = resp.status >= 200 && resp.status < 400;
      if (!success) {
        errorMessage = `HTTP ${resp.status} ${resp.statusText || 'Error'}`.trim();
      }
    }
  } catch (err) {
    success = false;
    errorMessage =
      err instanceof Error
        ? err.name === 'AbortError'
          ? `Request timed out after ${row.timeoutMs}ms`
          : err.message
        : 'Network connection failed.';
  } finally {
    clearTimeout(timeout);
  }

  const latencyMs = Date.now() - startedAt;
  const safeTargetDisplay = `${baseCheck.normalized}${pathCheck.path}`;

  const [updatedRow] = await db
    .update(externalApiIntegrations)
    .set({
      lastTestStatus: success ? 'ok' : 'error',
      lastTestHttpStatus: httpStatus,
      lastTestLatencyMs: latencyMs,
      lastTestError: success ? '' : errorMessage,
      lastTestedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(externalApiIntegrations.id, row.id))
    .returning();

  const [logRow] = await db
    .insert(externalApiRequestLogs)
    .values({
      integrationId: row.id,
      companyName: row.companyName,
      action: params.action || 'manual_request',
      method: methodUpper,
      targetPath: pathCheck.path,
      httpStatus,
      latencyMs,
      success,
      responsePreview: responseBody.slice(0, 2000),
      errorMessage,
      triggeredByEmail: params.triggeredByEmail,
    })
    .returning();

  return {
    integration: mapIntegrationRow(updatedRow || row),
    result: {
      ok: success,
      httpStatus,
      latencyMs,
      targetUrl: safeTargetDisplay,
      responseHeaders,
      responseBody,
      error: errorMessage || undefined,
      logId: logRow?.id,
    },
  };
}
