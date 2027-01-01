import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import {
  createAdminRouteGuard,
  createRateLimiter,
  resetRateLimitBuckets,
  validateBody,
} from '../server/middleware/security.ts';
import {
  createAlertSchema,
  jobApplicationSchema,
  riskConfigUpdateSchema,
  sendSetupSchema,
} from '../server/validation/schemas.ts';
import {
  buildChartSnapshotFilename,
  getChartSnapshotLabels,
} from '../src/utils/quantChartExport.ts';

interface MockRes {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  status: (code: number) => MockRes;
  json: (payload: unknown) => MockRes;
  setHeader: (k: string, v: string) => void;
}

function makeMockRes(): MockRes {
  const res: MockRes = {
    statusCode: 200,
    headers: {},
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
    setHeader(k: string, v: string) {
      this.headers[k.toLowerCase()] = String(v);
    },
  };
  return res;
}

function makeMockReq(overrides: Partial<Request> = {}): Request {
  return {
    ip: '127.0.0.1',
    method: 'GET',
    path: '/',
    baseUrl: '',
    body: {},
    params: {},
    query: {},
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  } as unknown as Request;
}

test('rate limiter enforces per-IP limits with Retry-After and isolates scopes', () => {
  resetRateLimitBuckets();
  const loginLimiter = createRateLimiter(2, { scope: 'test:login' });
  const listLimiter = createRateLimiter(2, { scope: 'test:list' });

  const run = (mw: ReturnType<typeof createRateLimiter>, ip: string) => {
    const req = makeMockReq({ ip });
    const res = makeMockRes();
    let passed = false;
    mw(req, res as unknown as Response, (() => {
      passed = true;
    }) as NextFunction);
    return { passed, res };
  };

  assert.equal(run(loginLimiter, '10.0.0.1').passed, true);
  assert.equal(run(loginLimiter, '10.0.0.1').passed, true);
  const blocked = run(loginLimiter, '10.0.0.1');
  assert.equal(blocked.passed, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.ok(Number(blocked.res.headers['retry-after']) >= 1);

  // Separate scope on same IP is unaffected.
  assert.equal(run(listLimiter, '10.0.0.1').passed, true);
  // Separate IP on same scope is unaffected.
  assert.equal(run(loginLimiter, '10.0.0.2').passed, true);
});

test('admin route guard enforces auth, admin role, and read-only support allowance', () => {
  const guard = createAdminRouteGuard({
    requireAuth: (req, res, next) => {
      if (!(req as unknown as { userRole?: string }).userRole) {
        return res.status(401).json({ error: 'auth required' });
      }
      return next();
    },
    requireAdmin: (req, res, next) => {
      if ((req as unknown as { userRole?: string }).userRole !== 'admin') {
        return res.status(403).json({ error: 'admin required' });
      }
      return next();
    },
    requireSupportOrAdmin: (req, res, next) => {
      const role = (req as unknown as { userRole?: string }).userRole;
      if (role !== 'admin' && role !== 'support') {
        return res.status(403).json({ error: 'support or admin required' });
      }
      return next();
    },
    supportReadablePaths: ['/team-performance'],
  });

  const invoke = (method: string, reqPath: string, userRole?: string) => {
    const req = makeMockReq({ method, path: reqPath });
    (req as unknown as { userRole?: string }).userRole = userRole;
    const res = makeMockRes();
    let passed = false;
    guard(req, res as unknown as Response, (() => {
      passed = true;
    }) as NextFunction);
    return { passed, status: res.statusCode };
  };

  assert.equal(invoke('GET', '/overview').status, 401);
  assert.equal(invoke('GET', '/overview', 'member').status, 403);
  assert.equal(invoke('GET', '/overview', 'support').status, 403);
  assert.equal(invoke('GET', '/team-performance', 'support').passed, true);
  assert.equal(invoke('POST', '/team-performance', 'support').status, 403);
  assert.equal(invoke('DELETE', '/jobs/1', 'support').status, 403);
  assert.equal(invoke('DELETE', '/jobs/1', 'admin').passed, true);
});

test('careers application validation enforces required contact phone and WhatsApp availability', () => {
  const missingPhone = jobApplicationSchema.safeParse({
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
    whatsappAvailable: 'yes',
  });
  assert.equal(missingPhone.success, false);

  const shortPhone = jobApplicationSchema.safeParse({
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: '12-3',
    whatsappAvailable: 'yes',
  });
  assert.equal(shortPhone.success, false);

  const missingWhatsapp = jobApplicationSchema.safeParse({
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: '+1 555 010 9999',
  });
  assert.equal(missingWhatsapp.success, false);

  const validNo = jobApplicationSchema.safeParse({
    fullName: 'Ada Lovelace',
    email: 'ada@example.com',
    phone: '+1 555 010 9999',
    whatsappAvailable: 'no',
  });
  assert.equal(validNo.success, true);
});

test('send-setup, alerts, and risk-config schemas accept valid inputs across crypto, alpha, and stock', () => {
  for (const assetClass of ['crypto', 'alpha', 'stock'] as const) {
    const parsed = sendSetupSchema.safeParse({ symbol: 'SOL', assetClass, trackTargets: true });
    assert.equal(parsed.success, true);
  }
  assert.equal(sendSetupSchema.safeParse({ symbol: '', assetClass: 'crypto' }).success, false);
  assert.equal(sendSetupSchema.safeParse({ symbol: 'BTC', assetClass: 'forex' }).success, false);

  assert.equal(
    createAlertSchema.safeParse({ symbol: 'BTC', conditionType: 'price_above', threshold: 95000 }).success,
    true
  );
  assert.equal(
    createAlertSchema.safeParse({ symbol: 'BTC', conditionType: 'price_above', threshold: Number.NaN }).success,
    false
  );

  assert.equal(riskConfigUpdateSchema.safeParse({ slMultiplier: 1.5, alphaMaxSlPct: 12 }).success, true);
  assert.equal(riskConfigUpdateSchema.safeParse({ slMultiplier: -2 }).success, false);

  const mw = validateBody(sendSetupSchema);
  const badReq = makeMockReq({ body: { symbol: '   ', assetClass: 'crypto' } });
  const badRes = makeMockRes();
  let nextCalled = false;
  mw(badReq, badRes as unknown as Response, (() => {
    nextCalled = true;
  }) as NextFunction);
  assert.equal(nextCalled, false);
  assert.equal(badRes.statusCode, 400);
});

test('chart snapshot helpers produce clean unbranded filenames and header labels', () => {
  assert.equal(buildChartSnapshotFilename('crypto', 'BTC', '1h'), 'crypto-btc-1h-chart.png');
  assert.equal(buildChartSnapshotFilename('alpha', 'PIEVERSE', '4h'), 'alpha-pieverse-4h-chart.png');
  assert.equal(buildChartSnapshotFilename('stock', 'NVDA', '1d'), 'stock-nvda-1d-chart.png');

  const labels = getChartSnapshotLabels({
    assetClass: 'alpha',
    symbol: 'pieverse',
    timeframe: '1h',
    liveSpotPrice: 3.7484,
    formatPrice: (p) => `$${p.toFixed(4)}`,
  });
  assert.equal(labels.titleText, 'PIEVERSE/ALPHA  ·  1H');
  assert.equal(labels.subText, 'ALPHA ZONE  ·  SPOT $3.7484');
  assert.equal(/qubrix|open api|probabilistic/i.test(labels.titleText + labels.subText), false);
});

test('static route audit verifies /api/admin guard and middleware protection on every admin endpoint', () => {
  const root = process.cwd();
  const serverSource = fs.readFileSync(path.join(root, 'server.ts'), 'utf8');
  assert.ok(
    /app\.use\(\s*'\/api\/admin'\s*,\s*createAdminRouteGuard\(/.test(serverSource),
    'server.ts must mount createAdminRouteGuard on /api/admin'
  );

  const filesToAudit = [
    path.join(root, 'server.ts'),
    path.join(root, 'server', 'routes', 'jobs.ts'),
    path.join(root, 'server', 'routes', 'alerts.ts'),
  ];

  const routeRegex = /app\.(get|post|put|patch|delete)\(\s*'(\/api\/admin[^']*)'([\s\S]{0,240}?)(?:async\s*\(|\(\s*_?req)/g;
  const unprotected: string[] = [];

  for (const file of filesToAudit) {
    const content = fs.readFileSync(file, 'utf8');
    let match: RegExpExecArray | null;
    while ((match = routeRegex.exec(content)) !== null) {
      const routePath = match[2];
      const argsChunk = match[3] || '';
      const hasAdminGuard = argsChunk.includes('requireAdmin');
      const isTeamPerfSupport =
        routePath === '/api/admin/team-performance' && argsChunk.includes('requireSupportOrAdmin');
      if (!hasAdminGuard && !isTeamPerfSupport) {
        unprotected.push(`${path.basename(file)}: ${match[1].toUpperCase()} ${routePath}`);
      }
    }
  }

  assert.deepEqual(unprotected, [], `Unprotected /api/admin routes found: ${unprotected.join(', ')}`);
});
