export interface GlobalRiskConfig {
  /** Multiplier applied to automated Stop-Loss distance (1.0 = default, 1.5 = 50% wider SL). Range: 0.5–3.0 */
  slMultiplier: number;
  /** Maximum automated SL % cap for Crypto Spot / Perps setups. Range: 2–50 */
  cryptoMaxSlPct: number;
  /** Maximum automated SL % cap for US Equities setups. Range: 2–35 */
  stockMaxSlPct: number;
  /** Maximum automated SL % cap for Alpha Zone setups. Range: 2–40 */
  alphaMaxSlPct: number;
  /** Default Risk per Trade (%) pre-filled for everyone in the Position Risk Calculator. Range: 0.1–25 */
  defaultRiskPerTradePct: number;
  /** Default Portfolio Heat Guard Cap (%) across active trades. Range: 1–50 */
  defaultMaxPortfolioHeatPct: number;
  /** Default Leverage pre-filled in the Position Risk Calculator. Range: 1–50 */
  defaultLeverage: number;
  /** High-risk warning threshold (%) in the Position Risk Calculator. Range: 1–50 */
  maxAllowedRiskPerTradePct: number;
  updatedAt: string;
  updatedByEmail: string;
}

export const DEFAULT_GLOBAL_RISK_CONFIG: GlobalRiskConfig = {
  slMultiplier: 1.0,
  cryptoMaxSlPct: 20,
  stockMaxSlPct: 12,
  alphaMaxSlPct: 8.5,
  defaultRiskPerTradePct: 1,
  defaultMaxPortfolioHeatPct: 6,
  defaultLeverage: 5,
  maxAllowedRiskPerTradePct: 20,
  updatedAt: new Date(0).toISOString(),
  updatedByEmail: '',
};

function clampNum(raw: unknown, min: number, max: number, fallback: number, decimals = 2): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(min, Math.min(max, n));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

export function sanitizeGlobalRiskConfig(
  input: Partial<GlobalRiskConfig> | null | undefined,
  base: GlobalRiskConfig = DEFAULT_GLOBAL_RISK_CONFIG
): GlobalRiskConfig {
  const src = input ?? {};
  const defaultRisk = clampNum(src.defaultRiskPerTradePct, 0.1, 25, base.defaultRiskPerTradePct, 2);
  const maxAllowedRisk = Math.max(
    defaultRisk,
    clampNum(src.maxAllowedRiskPerTradePct, 1, 50, base.maxAllowedRiskPerTradePct, 1)
  );
  return {
    slMultiplier: clampNum(src.slMultiplier, 0.5, 3.0, base.slMultiplier, 2),
    cryptoMaxSlPct: clampNum(src.cryptoMaxSlPct, 2, 50, base.cryptoMaxSlPct, 1),
    stockMaxSlPct: clampNum(src.stockMaxSlPct, 2, 35, base.stockMaxSlPct, 1),
    alphaMaxSlPct: clampNum(src.alphaMaxSlPct, 2, 40, base.alphaMaxSlPct, 1),
    defaultRiskPerTradePct: defaultRisk,
    defaultMaxPortfolioHeatPct: clampNum(
      src.defaultMaxPortfolioHeatPct,
      1,
      50,
      base.defaultMaxPortfolioHeatPct,
      1
    ),
    defaultLeverage: Math.round(clampNum(src.defaultLeverage, 1, 50, base.defaultLeverage, 0)),
    maxAllowedRiskPerTradePct: maxAllowedRisk,
    updatedAt: typeof src.updatedAt === 'string' && src.updatedAt ? src.updatedAt : base.updatedAt,
    updatedByEmail:
      typeof src.updatedByEmail === 'string' ? src.updatedByEmail.slice(0, 160) : base.updatedByEmail,
  };
}

let activeGlobalRiskConfig: GlobalRiskConfig = { ...DEFAULT_GLOBAL_RISK_CONFIG };

export function getActiveGlobalRiskConfig(): GlobalRiskConfig {
  return activeGlobalRiskConfig;
}

export function setActiveGlobalRiskConfig(next: GlobalRiskConfig): void {
  activeGlobalRiskConfig = sanitizeGlobalRiskConfig(next, DEFAULT_GLOBAL_RISK_CONFIG);
}
