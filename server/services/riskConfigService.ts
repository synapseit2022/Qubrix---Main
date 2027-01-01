import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { cmsDocuments } from '../../src/db/schema.ts';
import {
  DEFAULT_GLOBAL_RISK_CONFIG,
  GlobalRiskConfig,
  sanitizeGlobalRiskConfig,
  setActiveGlobalRiskConfig,
} from '../quant/riskConfig.ts';

const SLUG = 'global_risk_config';
const CACHE_TTL_MS = 30_000;

let cached: { value: GlobalRiskConfig; expiresAt: number } | null = null;

export async function getGlobalRiskConfig(forceRefresh = false): Promise<GlobalRiskConfig> {
  const now = Date.now();
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.value;
  }
  try {
    const [row] = await db
      .select({
        content: cmsDocuments.content,
        updatedByEmail: cmsDocuments.updatedByEmail,
        updatedAt: cmsDocuments.updatedAt,
      })
      .from(cmsDocuments)
      .where(eq(cmsDocuments.slug, SLUG))
      .limit(1);

    if (!row) {
      const def = { ...DEFAULT_GLOBAL_RISK_CONFIG };
      setActiveGlobalRiskConfig(def);
      cached = { value: def, expiresAt: now + CACHE_TTL_MS };
      return def;
    }

    let parsed: Partial<GlobalRiskConfig> = {};
    try {
      parsed = JSON.parse(row.content) as Partial<GlobalRiskConfig>;
    } catch {
      parsed = {};
    }

    const dto = sanitizeGlobalRiskConfig(
      {
        ...parsed,
        updatedAt: row.updatedAt ? row.updatedAt.toISOString() : new Date().toISOString(),
        updatedByEmail: row.updatedByEmail || parsed.updatedByEmail || '',
      },
      DEFAULT_GLOBAL_RISK_CONFIG
    );
    setActiveGlobalRiskConfig(dto);
    cached = { value: dto, expiresAt: now + CACHE_TTL_MS };
    return dto;
  } catch (err) {
    console.warn('Unable to load global_risk_config, using defaults:', err);
    return { ...DEFAULT_GLOBAL_RISK_CONFIG };
  }
}

export async function updateGlobalRiskConfig(
  patch: Partial<GlobalRiskConfig>,
  actorEmail: string
): Promise<GlobalRiskConfig> {
  const current = await getGlobalRiskConfig(true);
  const nowIso = new Date().toISOString();
  const next = sanitizeGlobalRiskConfig(
    {
      ...current,
      ...patch,
      updatedAt: nowIso,
      updatedByEmail: actorEmail,
    },
    current
  );

  const payload = JSON.stringify({
    slMultiplier: next.slMultiplier,
    cryptoMaxSlPct: next.cryptoMaxSlPct,
    stockMaxSlPct: next.stockMaxSlPct,
    alphaMaxSlPct: next.alphaMaxSlPct,
    defaultRiskPerTradePct: next.defaultRiskPerTradePct,
    defaultMaxPortfolioHeatPct: next.defaultMaxPortfolioHeatPct,
    defaultLeverage: next.defaultLeverage,
    maxAllowedRiskPerTradePct: next.maxAllowedRiskPerTradePct,
  });

  await db
    .insert(cmsDocuments)
    .values({
      slug: SLUG,
      title: 'Global Risk & Stop-Loss Controls',
      content: payload,
      version: '1.0',
      requireReaccept: false,
      updatedByEmail: actorEmail,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: cmsDocuments.slug,
      set: {
        content: payload,
        updatedByEmail: actorEmail,
        updatedAt: new Date(),
      },
    });

  setActiveGlobalRiskConfig(next);
  cached = { value: next, expiresAt: Date.now() + CACHE_TTL_MS };
  return next;
}
