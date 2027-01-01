import crypto from 'node:crypto';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  adminAuditLogs,
  couponCodes,
  preloginCheckoutOrders,
  subscriptionPackages,
  subscriptionPayments,
  upgradeRequests,
  users,
} from '../../src/db/schema.ts';
import type {
  ConfiguredPaymentGatewayDto,
  ConfiguredPaymentLinkDto,
  GatewaySwitchesDto,
  PackageSlug,
  StoredPaymentGatewaysConfig,
} from '../../src/types/access.ts';
import type {
  PaymentRailOptionDto,
  PaymentRailsCatalogDto,
  PreloginCheckoutOrderDto,
} from '../../src/types/management.ts';
import {
  isValidEmail,
  sendAutoPaymentLoginDetailsEmail,
  sendManualPaymentConfirmationEmail,
  sendSubscriptionInvoiceEmail,
  stripCrlf,
} from './mailService.ts';

const ERC20_TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

// Official USDC (6-decimal) contracts across Base, Arbitrum One, Ethereum Mainnet, Optimism, Polygon
const KNOWN_USDC_CONTRACTS = new Set([
  '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', // Base USDC
  '0xaf88d065e77c8cc2239327c5edb3a432268e5831', // Arbitrum USDC
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', // Ethereum Mainnet USDC
  '0x0b2c639c533813f4aa9d7837caf62653d097ff85', // Optimism USDC
  '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', // Polygon USDC
]);

export function sanitizePaymentLinkUrl(raw: unknown): {
  ok: boolean;
  url: string;
  error?: string;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 1000) {
    return { ok: false, url: '', error: 'Payment link URL must be 1–1000 characters.' };
  }
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    const isLocalDev = host === 'localhost' || host === '127.0.0.1';
    if (protocol !== 'https:' && !(protocol === 'http:' && isLocalDev)) {
      return {
        ok: false,
        url: '',
        error: 'Only HTTPS payment link URLs (or localhost in development) are allowed.',
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, url: '', error: 'Invalid payment link URL format.' };
  }
}

export function sanitizeConfiguredPaymentLinks(
  rawList: unknown,
  forcedMode: 'manual' | 'automatic'
): ConfiguredPaymentLinkDto[] {
  if (!Array.isArray(rawList)) return [];
  const out: ConfiguredPaymentLinkDto[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < Math.min(12, rawList.length); i += 1) {
    const item = rawList[i] as Partial<ConfiguredPaymentLinkDto> | null;
    if (!item || typeof item !== 'object') continue;
    const urlCheck = sanitizePaymentLinkUrl(item.url);
    if (!urlCheck.ok) continue;
    const label = stripCrlf(String(item.label || '')).slice(0, 80);
    if (!label) continue;
    let id = String(item.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .slice(0, 48);
    if (!id) id = `${forcedMode}-${i + 1}`;
    if (seenIds.has(id)) id = `${id}-${i + 1}`;
    seenIds.add(id);

    out.push({
      id,
      label,
      url: urlCheck.url,
      provider: stripCrlf(String(item.provider || (forcedMode === 'automatic' ? 'Auto Gateway' : 'Manual Link'))).slice(0, 60),
      instructions: stripCrlf(String(item.instructions || '')).slice(0, 320),
      mode: forcedMode,
      enabled: item.enabled !== false,
      autoEmailLoginDetails: forcedMode === 'automatic' ? item.autoEmailLoginDetails !== false : false,
    });
  }
  return out;
}

export function getEnvPaymentLinksFallback(): {
  manualLinks: ConfiguredPaymentLinkDto[];
  automaticLinks: ConfiguredPaymentLinkDto[];
} {
  const parseEnvJson = (raw: string | undefined, mode: 'manual' | 'automatic') => {
    if (!raw?.trim()) return [];
    try {
      return sanitizeConfiguredPaymentLinks(JSON.parse(raw), mode);
    } catch {
      return [];
    }
  };

  const manualLinks = parseEnvJson(process.env.MANUAL_PAYMENT_LINKS_JSON, 'manual');
  const automaticLinks = parseEnvJson(process.env.AUTOMATIC_PAYMENT_LINKS_JSON, 'automatic');

  if (process.env.MANUAL_PAYMENT_LINK_URL?.trim()) {
    const single = sanitizeConfiguredPaymentLinks(
      [
        {
          id: 'env-manual-link',
          label: process.env.MANUAL_PAYMENT_LINK_LABEL?.trim() || 'Direct Manual Checkout Link',
          url: process.env.MANUAL_PAYMENT_LINK_URL.trim(),
          provider: 'Configured Manual Link',
          instructions: 'Complete transfer via the link, then submit your transaction ID / reference below.',
          enabled: true,
        },
      ],
      'manual'
    );
    manualLinks.push(...single);
  }

  if (process.env.AUTO_PAYMENT_LINK_URL?.trim()) {
    const single = sanitizeConfiguredPaymentLinks(
      [
        {
          id: 'env-auto-link',
          label: process.env.AUTO_PAYMENT_LINK_LABEL?.trim() || 'Instant Automatic Payment Link',
          url: process.env.AUTO_PAYMENT_LINK_URL.trim(),
          provider: 'Configured Auto Gateway',
          instructions: 'Complete instant payment; your tier activates automatically and login details are emailed.',
          enabled: true,
          autoEmailLoginDetails: true,
        },
      ],
      'automatic'
    );
    automaticLinks.push(...single);
  }

  return { manualLinks, automaticLinks };
}

export function mergePaymentLinksCatalog(
  dbLinks: ConfiguredPaymentLinkDto[] | undefined,
  envLinks: ConfiguredPaymentLinkDto[],
  mode: 'manual' | 'automatic'
): ConfiguredPaymentLinkDto[] {
  const cleanDb = sanitizeConfiguredPaymentLinks(dbLinks || [], mode);
  const seenUrls = new Set(cleanDb.map((l) => l.url.toLowerCase()));
  const merged = [...cleanDb];
  for (const envLink of envLinks) {
    if (!seenUrls.has(envLink.url.toLowerCase())) {
      seenUrls.add(envLink.url.toLowerCase());
      merged.push(envLink);
    }
  }
  return merged;
}

export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string,
  webhookSecret: string,
  toleranceSec = 300
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = signatureHeader.split(',').map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const signatures = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!timestampPart || signatures.length === 0) return false;

  const ts = Number(timestampPart.slice(2));
  if (!Number.isFinite(ts)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > toleranceSec) return false;

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const signedPayload = `${ts}.${bodyStr}`;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload, 'utf8')
    .digest('hex');

  const expBuf = Buffer.from(expected, 'hex');
  return signatures.some((sig) => {
    try {
      const sigBuf = Buffer.from(sig, 'hex');
      return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
    } catch {
      return false;
    }
  });
}

export function verifyAutoPaymentLinkCallbackSignature(params: {
  orderRef?: string;
  buyerEmail?: string;
  txOrSessionRef?: string;
  headerSecret?: string;
  headerSignature?: string;
  rawBody?: string | Buffer;
  webhookSecret: string;
}): boolean {
  const secret = String(params.webhookSecret || '').trim();
  if (!secret) return false;

  const providedSecret = String(params.headerSecret || '').trim();
  if (providedSecret) {
    const a = Buffer.from(providedSecret, 'utf8');
    const b = Buffer.from(secret, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  const providedSig = String(params.headerSignature || '')
    .trim()
    .replace(/^sha256=/i, '');
  if (!providedSig) return false;

  const candidates: string[] = [];
  if (params.rawBody !== undefined) {
    candidates.push(Buffer.isBuffer(params.rawBody) ? params.rawBody.toString('utf8') : String(params.rawBody));
  }
  if (params.orderRef || params.buyerEmail || params.txOrSessionRef) {
    candidates.push(
      `${String(params.orderRef || '').trim()}|${String(params.buyerEmail || '').trim().toLowerCase()}|${String(params.txOrSessionRef || '').trim()}`
    );
  }

  return candidates.some((payload) => {
    try {
      const expectedHex = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
      const expBuf = Buffer.from(expectedHex, 'hex');
      const sigBuf = Buffer.from(providedSig, 'hex');
      return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
    } catch {
      return false;
    }
  });
}

export interface BillingValidationResult {
  ok: boolean;
  normalizedRef: string;
  error?: string;
}

export const DEFAULT_GATEWAY_SWITCHES: GatewaySwitchesDto = {
  cryptoEnabled: true,
  automaticLinksEnabled: true,
  manualEnabled: true,
  stripeEnabled: true,
  hideSamplePlaceholders: false,
};

const DEMO_SAMPLE_ADDRESSES = new Set([
  '0x742d35cc6634c0532925a3b844bc454e4438f44e',
  'tnpeeaaFB7k9cmo4uqpcu32zgk8g1nyqel'.toLowerCase(),
  '7ecdhsyGxxysCszyep35khn8vvw3svaulktzxwcfltv'.toLowerCase(),
  'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
  '8812-4090-2219',
  'payments@qubrix.io',
  'billing@qubrix.io',
]);

export function isSamplePlaceholderDestination(dest: string | undefined): boolean {
  const clean = String(dest || '').trim().toLowerCase();
  if (!clean) return true;
  if (DEMO_SAMPLE_ADDRESSES.has(clean)) return true;
  if (clean.includes('request local merchant wallet')) return true;
  return false;
}

export function sanitizePaymentGatewaysConfig(raw: unknown): StoredPaymentGatewaysConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<StoredPaymentGatewaysConfig>) : {};
  const rawSwitches: Partial<GatewaySwitchesDto> =
    obj.switches && typeof obj.switches === 'object' ? obj.switches : {};
  const switches: GatewaySwitchesDto = {
    cryptoEnabled: rawSwitches.cryptoEnabled !== false,
    automaticLinksEnabled: rawSwitches.automaticLinksEnabled !== false,
    manualEnabled: rawSwitches.manualEnabled !== false,
    stripeEnabled: rawSwitches.stripeEnabled !== false,
    hideSamplePlaceholders: Boolean(rawSwitches.hideSamplePlaceholders),
  };

  const rails: ConfiguredPaymentGatewayDto[] = [];
  const seenIds = new Set<string>();
  const rawRails = Array.isArray(obj.rails) ? obj.rails : [];

  for (let i = 0; i < Math.min(40, rawRails.length); i += 1) {
    const item = rawRails[i] as Partial<ConfiguredPaymentGatewayDto> | null;
    if (!item || typeof item !== 'object') continue;
    const category: 'crypto' | 'manual' = item.category === 'manual' ? 'manual' : 'crypto';
    let id = String(item.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .slice(0, 48);
    if (!id) id = `custom_${category}_${i + 1}`;
    if (seenIds.has(id)) id = `${id}_${i + 1}`;
    seenIds.add(id);

    const label = stripCrlf(String(item.label || '')).slice(0, 90);
    const assetOrMethod = stripCrlf(String(item.assetOrMethod || '')).slice(0, 60);
    const network = stripCrlf(String(item.network || '')).slice(0, 60);
    const destination = stripCrlf(String(item.destination || '')).slice(0, 200);
    if (!label && !item.isCustom) {
      // Built-in rail override only needs minimal fields if overridden, fallback gracefully
    } else if (!label || !destination) {
      if (item.isCustom && (!label || !destination)) continue;
    }

    rails.push({
      id,
      category,
      label: label || id.toUpperCase(),
      assetOrMethod: assetOrMethod || (category === 'crypto' ? 'CRYPTO' : 'Transfer'),
      network: network || (category === 'crypto' ? 'Custom Network' : 'Manual Settlement'),
      destination,
      accountName: item.accountName ? stripCrlf(String(item.accountName)).slice(0, 100) : undefined,
      routingOrSwift: item.routingOrSwift ? stripCrlf(String(item.routingOrSwift)).slice(0, 100) : undefined,
      referenceLabel:
        stripCrlf(String(item.referenceLabel || '')).slice(0, 80) ||
        (category === 'crypto' ? 'Transaction Hash / Pay ID' : 'Transfer Reference / UTR'),
      referenceHint:
        stripCrlf(String(item.referenceHint || '')).slice(0, 100) || 'Paste transaction ID or confirmation code',
      instructions: stripCrlf(String(item.instructions || '')).slice(0, 360),
      autoVerifySupported: Boolean(item.autoVerifySupported),
      enabled: item.enabled !== false,
      isCustom: Boolean(item.isCustom),
      sortOrder: typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder) ? item.sortOrder : i,
    });
  }

  return { switches, rails };
}

export function getConfiguredPaymentRails(opts?: {
  manualLinks?: ConfiguredPaymentLinkDto[];
  automaticLinks?: ConfiguredPaymentLinkDto[];
  paymentGateways?: StoredPaymentGatewaysConfig;
  includeDisabled?: boolean;
}): PaymentRailsCatalogDto {
  const includeDisabled = Boolean(opts?.includeDisabled);
  const envLinks = getEnvPaymentLinksFallback();
  const switches: GatewaySwitchesDto = {
    ...DEFAULT_GATEWAY_SWITCHES,
    ...(opts?.paymentGateways?.switches || {}),
  };

  const mergedManualLinks = mergePaymentLinksCatalog(opts?.manualLinks, envLinks.manualLinks, 'manual');
  const mergedAutomaticLinks = mergePaymentLinksCatalog(
    opts?.automaticLinks,
    envLinks.automaticLinks,
    'automatic'
  );

  const manualLinks = includeDisabled
    ? mergedManualLinks
    : switches.manualEnabled
      ? mergedManualLinks.filter((l) => l.enabled)
      : [];
  const automaticLinks = includeDisabled
    ? mergedAutomaticLinks
    : switches.automaticLinksEnabled
      ? mergedAutomaticLinks.filter((l) => l.enabled)
      : [];

  const envEvm =
    process.env.CRYPTO_TREASURY_EVM_ADDRESS?.trim() ||
    process.env.USDC_TREASURY_ADDRESS?.trim() ||
    '';
  const envTron = process.env.CRYPTO_TREASURY_TRON_ADDRESS?.trim() || '';
  const envSol = process.env.CRYPTO_TREASURY_SOL_ADDRESS?.trim() || '';
  const envBtc = process.env.CRYPTO_TREASURY_BTC_ADDRESS?.trim() || '';

  const evmAddr = envEvm || '0x742d35Cc6634C0532925a3b844Bc454e4438f44e';
  const tronAddr = envTron || 'TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL';
  const solAddr = envSol || '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV';
  const btcAddr = envBtc || 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh';

  const envBankName = process.env.MANUAL_PAYMENT_BANK_NAME?.trim() || '';
  const envAcctName = process.env.MANUAL_PAYMENT_ACCOUNT_NAME?.trim() || '';
  const envAcctNum = process.env.MANUAL_PAYMENT_ACCOUNT_NUMBER?.trim() || '';
  const envSwift = process.env.MANUAL_PAYMENT_ROUTING_OR_SWIFT?.trim() || '';
  const envWise = process.env.MANUAL_PAYMENT_WISE_HANDLE?.trim() || '';
  const envZelle = process.env.MANUAL_PAYMENT_ZELLE_HANDLE?.trim() || '';
  const envMobile = process.env.MANUAL_PAYMENT_MOBILE_MONEY?.trim() || '';

  const bankName = envBankName || 'Mercury Business Checking (ACH / Wire)';
  const accountName = envAcctName || 'Qubrix Quant Technologies LLC';
  const accountNumber = envAcctNum || '8812-4090-2219';
  const routingOrSwift = envSwift || 'ABA 021000021 · SWIFT CHASUS33';
  const wiseHandle = envWise || 'payments@qubrix.io';
  const zelleHandle = envZelle || 'billing@qubrix.io';

  const baseCryptoRails: PaymentRailOptionDto[] = [
    {
      id: 'usdc_evm',
      category: 'crypto',
      label: 'USDC (Base / Arbitrum / ERC-20)',
      assetOrMethod: 'USDC',
      network: 'Base / Arbitrum / Ethereum',
      destination: evmAddr,
      referenceLabel: 'Transaction Hash (0x...)',
      referenceHint: '0x followed by 64 hex characters',
      autoVerifySupported: true,
      instructions:
        'Send exact USDC amount on Base, Arbitrum One, or Ethereum Mainnet. Submitting your 0x hash attempts instant on-chain verification before admin review.',
      configured: Boolean(evmAddr),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envEvm && isSamplePlaceholderDestination(evmAddr),
      source: envEvm ? 'env' : 'sample',
    },
    {
      id: 'usdt_trc20',
      category: 'crypto',
      label: 'USDT (TRC-20 TRON)',
      assetOrMethod: 'USDT',
      network: 'TRON (TRC-20)',
      destination: tronAddr,
      referenceLabel: 'TRON TxID (64 hex chars)',
      referenceHint: '64 hex characters without 0x prefix',
      autoVerifySupported: false,
      instructions:
        'Transfer exact USDT on TRC-20 and paste the 64-char TxID below. Status enters Pending until Admin confirms treasury receipt.',
      configured: Boolean(tronAddr),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envTron && isSamplePlaceholderDestination(tronAddr),
      source: envTron ? 'env' : 'sample',
    },
    {
      id: 'usdt_evm',
      category: 'crypto',
      label: 'USDT (ERC-20 / BEP-20)',
      assetOrMethod: 'USDT',
      network: 'Ethereum / BNB Smart Chain',
      destination: evmAddr,
      referenceLabel: 'EVM Tx Hash (0x...)',
      referenceHint: '0x followed by 64 hex characters',
      autoVerifySupported: false,
      instructions:
        'Send exact USDT on ERC-20 or BSC (BEP-20) to our EVM treasury address and enter the transaction hash for Admin verification.',
      configured: Boolean(evmAddr),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envEvm && isSamplePlaceholderDestination(evmAddr),
      source: envEvm ? 'env' : 'sample',
    },
    {
      id: 'sol_spl',
      category: 'crypto',
      label: 'SOL / USDC (Solana)',
      assetOrMethod: 'SOL / USDC',
      network: 'Solana',
      destination: solAddr,
      referenceLabel: 'Solana Signature (Base58)',
      referenceHint: '64–96 Base58 characters',
      autoVerifySupported: false,
      instructions:
        'Send equivalent USD in SOL or USDC-SPL to our Solana treasury address and submit the Base58 transaction signature.',
      configured: Boolean(solAddr),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envSol && isSamplePlaceholderDestination(solAddr),
      source: envSol ? 'env' : 'sample',
    },
    {
      id: 'btc_mainnet',
      category: 'crypto',
      label: 'Bitcoin (BTC Native SegWit)',
      assetOrMethod: 'BTC',
      network: 'Bitcoin Mainnet',
      destination: btcAddr,
      referenceLabel: 'Bitcoin TxID (64 hex chars)',
      referenceHint: '64 hex transaction ID',
      autoVerifySupported: false,
      instructions:
        'Send the USD-equivalent BTC amount to the SegWit address and enter the 64-character TxID for Admin confirmation.',
      configured: Boolean(btcAddr),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envBtc && isSamplePlaceholderDestination(btcAddr),
      source: envBtc ? 'env' : 'sample',
    },
    {
      id: 'eth_mainnet',
      category: 'crypto',
      label: 'Ethereum (ETH Native)',
      assetOrMethod: 'ETH',
      network: 'Ethereum / Base / Arbitrum',
      destination: evmAddr,
      referenceLabel: 'EVM Tx Hash (0x...)',
      referenceHint: '0x followed by 64 hex characters',
      autoVerifySupported: false,
      instructions:
        'Send USD-equivalent ETH to the EVM treasury address and submit your 0x transaction hash for Admin verification.',
      configured: Boolean(evmAddr),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envEvm && isSamplePlaceholderDestination(evmAddr),
      source: envEvm ? 'env' : 'sample',
    },
  ];

  const baseManualRails: PaymentRailOptionDto[] = [
    {
      id: 'bank_wire',
      category: 'manual',
      label: 'Bank Wire / ACH Transfer',
      assetOrMethod: bankName,
      network: 'USD Domestic Wire / ACH / SWIFT',
      destination: accountNumber,
      accountName,
      routingOrSwift,
      referenceLabel: 'Wire / UTR / Reference Code',
      referenceHint: 'e.g. WIRE-2026-9941 or UTR code',
      autoVerifySupported: false,
      instructions:
        'Include your registered account email in the bank memo. Submit your transfer reference code and sender name so Admin can activate your plan.',
      configured: Boolean(accountNumber),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envAcctNum && isSamplePlaceholderDestination(accountNumber),
      source: envAcctNum ? 'env' : 'sample',
    },
    {
      id: 'wise_transfer',
      category: 'manual',
      label: 'Wise Transfer (Global Multi-Currency)',
      assetOrMethod: 'Wise Business',
      network: 'Wise Instant',
      destination: wiseHandle,
      accountName,
      referenceLabel: 'Wise Transfer Reference #',
      referenceHint: 'e.g. WISE-8841209',
      autoVerifySupported: false,
      instructions:
        'Send USD/EUR equivalent via Wise to our recipient handle above, then provide your Wise transfer number and payer name.',
      configured: Boolean(wiseHandle),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envWise && isSamplePlaceholderDestination(wiseHandle),
      source: envWise ? 'env' : 'sample',
    },
    {
      id: 'zelle_transfer',
      category: 'manual',
      label: 'Zelle Direct USD',
      assetOrMethod: 'Zelle',
      network: 'US Banking Network',
      destination: zelleHandle,
      accountName,
      referenceLabel: 'Zelle Confirmation ID',
      referenceHint: '4–40 character confirmation number',
      autoVerifySupported: false,
      instructions:
        'Send USD via Zelle using the recipient email above and submit your Zelle confirmation code + sender full name.',
      configured: Boolean(zelleHandle),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envZelle && isSamplePlaceholderDestination(zelleHandle),
      source: envZelle ? 'env' : 'sample',
    },
    {
      id: 'local_wallet',
      category: 'manual',
      label: 'Mobile Wallet / Local Transfer',
      assetOrMethod: 'bKash / Nagad / PayNow / Local Bank',
      network: 'Manual Verification Desk',
      destination: envMobile || 'Request local merchant wallet via transfer note',
      accountName,
      referenceLabel: 'Transaction / Receipt ID',
      referenceHint: 'Receipt or mobile transaction ID',
      autoVerifySupported: false,
      instructions:
        'Send payment to the configured mobile wallet/local transfer desk and include your phone/account name in the note.',
      configured: Boolean(envMobile),
      enabled: true,
      isCustom: false,
      isPlaceholderSample: !envMobile,
      source: envMobile ? 'env' : 'sample',
    },
  ];

  const storedOverrides = new Map<string, ConfiguredPaymentGatewayDto>();
  for (const r of opts?.paymentGateways?.rails || []) {
    storedOverrides.set(r.id, r);
  }

  const mergeRailList = (
    builtIns: PaymentRailOptionDto[],
    category: 'crypto' | 'manual'
  ): PaymentRailOptionDto[] => {
    const merged: PaymentRailOptionDto[] = builtIns.map((base) => {
      const ov = storedOverrides.get(base.id);
      if (!ov) return base;
      const nextDest = ov.destination?.trim() ? ov.destination.trim() : base.destination;
      const destCustomized = Boolean(ov.destination?.trim() && ov.destination.trim() !== base.destination);
      const isPlaceholder =
        destCustomized
          ? isSamplePlaceholderDestination(nextDest)
          : base.isPlaceholderSample && !ov.destination?.trim();
      const source: 'admin' | 'env' | 'sample' =
        destCustomized || (ov.destination?.trim() && !isSamplePlaceholderDestination(ov.destination))
          ? 'admin'
          : base.source || 'sample';

      return {
        ...base,
        label: ov.label?.trim() || base.label,
        assetOrMethod: ov.assetOrMethod?.trim() || base.assetOrMethod,
        network: ov.network?.trim() || base.network,
        destination: nextDest,
        accountName: ov.accountName !== undefined ? ov.accountName : base.accountName,
        routingOrSwift: ov.routingOrSwift !== undefined ? ov.routingOrSwift : base.routingOrSwift,
        referenceLabel: ov.referenceLabel?.trim() || base.referenceLabel,
        referenceHint: ov.referenceHint?.trim() || base.referenceHint,
        instructions: ov.instructions?.trim() || base.instructions,
        autoVerifySupported: ov.autoVerifySupported,
        enabled: ov.enabled,
        configured: Boolean(nextDest),
        isPlaceholderSample: isPlaceholder,
        source,
      };
    });

    // Append admin-created custom rails for this category
    const builtInIds = new Set(builtIns.map((b) => b.id));
    for (const r of opts?.paymentGateways?.rails || []) {
      if (r.category !== category || builtInIds.has(r.id)) continue;
      merged.push({
        id: r.id,
        category: r.category,
        label: r.label,
        assetOrMethod: r.assetOrMethod,
        network: r.network,
        destination: r.destination,
        accountName: r.accountName,
        routingOrSwift: r.routingOrSwift,
        referenceLabel: r.referenceLabel,
        referenceHint: r.referenceHint,
        autoVerifySupported: r.autoVerifySupported,
        instructions: r.instructions,
        configured: Boolean(r.destination),
        enabled: r.enabled,
        isCustom: true,
        isPlaceholderSample: isSamplePlaceholderDestination(r.destination),
        source: 'admin',
      });
    }

    if (includeDisabled) return merged;
    const categoryActive = category === 'crypto' ? switches.cryptoEnabled : switches.manualEnabled;
    if (!categoryActive) return [];
    return merged.filter((rail) => {
      if (rail.enabled === false) return false;
      if (switches.hideSamplePlaceholders && rail.isPlaceholderSample) return false;
      return true;
    });
  };

  const cryptoRails = mergeRailList(baseCryptoRails, 'crypto');
  const manualRails = mergeRailList(baseManualRails, 'manual');

  return {
    cryptoRails,
    manualRails,
    manualLinks,
    automaticLinks,
    stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY?.trim()) && switches.stripeEnabled,
    switches,
  };
}

export function validateCryptoTxSubmission(input: {
  railId: string;
  txHash: string;
}): BillingValidationResult {
  const hash = String(input.txHash || '').trim();
  const rail = String(input.railId || '').trim().toLowerCase();

  if (rail === 'usdc_evm' || rail === 'usdt_evm' || rail === 'eth_mainnet') {
    if (!/^0x[a-fA-F0-9]{64}$/.test(hash)) {
      return {
        ok: false,
        normalizedRef: hash,
        error: 'Invalid EVM transaction hash format (expected 0x followed by 64 hex characters).',
      };
    }
    return { ok: true, normalizedRef: hash };
  }

  if (rail === 'usdt_trc20' || rail === 'btc_mainnet') {
    const cleanHex = hash.replace(/^0x/i, '');
    if (!/^[a-fA-F0-9]{64}$/.test(cleanHex)) {
      return {
        ok: false,
        normalizedRef: cleanHex,
        error: `Invalid ${rail === 'btc_mainnet' ? 'Bitcoin' : 'TRON TRC-20'} TxID (expected 64 hexadecimal characters).`,
      };
    }
    return { ok: true, normalizedRef: cleanHex };
  }

  if (rail === 'sol_spl') {
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,96}$/.test(hash)) {
      return {
        ok: false,
        normalizedRef: hash,
        error: 'Invalid Solana transaction signature (expected 64–96 Base58 characters).',
      };
    }
    return { ok: true, normalizedRef: hash };
  }

  // Custom crypto gateways (Binance Pay ID, Bybit Pay Order ID, TON, XRP memo, etc.)
  if (hash.length < 6 || hash.length > 128) {
    return {
      ok: false,
      normalizedRef: hash,
      error: 'Enter a valid transaction hash or exchange Pay/Order ID (6–128 characters).',
    };
  }
  return { ok: true, normalizedRef: hash };
}

export function validateManualPaymentSubmission(input: {
  referenceCode: string;
  senderName: string;
}): BillingValidationResult {
  const ref = String(input.referenceCode || '').trim();
  const sender = String(input.senderName || '').trim();
  if (sender.length < 2 || sender.length > 100) {
    return {
      ok: false,
      normalizedRef: ref,
      error: 'Enter the payer / account holder name (2–100 characters) for verification.',
    };
  }
  if (!/^[A-Za-z0-9._:/-]{4,80}$/.test(ref)) {
    return {
      ok: false,
      normalizedRef: ref,
      error: 'Enter a valid transfer receipt / reference code (4–80 alphanumeric characters).',
    };
  }
  return { ok: true, normalizedRef: ref };
}

export async function activateUserSubscriptionPeriod(params: {
  userId: number;
  packageSlug: PackageSlug;
  durationDays: number;
  paymentMethod: 'stripe' | 'usdc' | 'crypto_manual' | 'manual_transfer';
  txOrSessionRef: string;
  amountUsd: number;
}): Promise<{ grantedUntil: Date; alreadyCompleted: boolean }> {
  // Check idempotency if a completed payment record already exists for this reference
  if (params.txOrSessionRef) {
    const [existingDone] = await db
      .select()
      .from(subscriptionPayments)
      .where(
        and(
          eq(subscriptionPayments.txOrSessionRef, params.txOrSessionRef),
          eq(subscriptionPayments.status, 'completed')
        )
      )
      .limit(1);
    if (existingDone) {
      return {
        grantedUntil: existingDone.grantedUntil || new Date(Date.now() + params.durationDays * 86_400_000),
        alreadyCompleted: true,
      };
    }
  }

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);

  const nowMs = Date.now();
  const baseMs =
    userRow?.subscriptionExpiresAt && userRow.subscriptionExpiresAt.getTime() > nowMs
      ? userRow.subscriptionExpiresAt.getTime()
      : nowMs;
  const grantedUntil = new Date(baseMs + params.durationDays * 86_400_000);

  await db
    .update(users)
    .set({
      packageSlug: params.packageSlug,
      subscriptionExpiresAt: grantedUntil,
    })
    .where(eq(users.id, params.userId));

  if (params.txOrSessionRef) {
    const [pendingRow] = await db
      .select()
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.txOrSessionRef, params.txOrSessionRef))
      .limit(1);

    if (pendingRow) {
      await db
        .update(subscriptionPayments)
        .set({
          status: 'completed',
          grantedUntil,
        })
        .where(eq(subscriptionPayments.id, pendingRow.id));
    } else {
      await db.insert(subscriptionPayments).values({
        userId: params.userId,
        packageSlug: params.packageSlug,
        billingCycle: params.durationDays >= 300 ? 'annual' : 'monthly',
        paymentMethod: params.paymentMethod,
        amountUsd: params.amountUsd,
        txOrSessionRef: params.txOrSessionRef,
        status: 'completed',
        grantedUntil,
      });
    }
  }

  await db.insert(adminAuditLogs).values({
    actorUserId: params.userId,
    actorEmail: userRow?.email || `user#${params.userId}`,
    action: params.paymentMethod === 'stripe' ? 'STRIPE_PAYMENT_ACTIVATED' : 'USDC_ONCHAIN_VERIFIED',
    target: userRow?.email || `user#${params.userId}`,
    details: `Auto-activated ${params.packageSlug.toUpperCase()} for ${params.durationDays}d ($${params.amountUsd}) · Ref: ${params.txOrSessionRef.slice(0, 24)}`,
  });

  // Non-blocking subscriber affiliate commission hook (idempotent)
  if (params.amountUsd > 0 && params.txOrSessionRef) {
    try {
      const { recordSubscriberReferralCommission } = await import('./subscriberAffiliateService.ts');
      await recordSubscriberReferralCommission({
        buyerUserId: params.userId,
        amountUsd: params.amountUsd,
        packageSlug: params.packageSlug,
        billingCycle: params.durationDays >= 300 ? 'annual' : 'monthly',
        txOrSessionRef: params.txOrSessionRef,
      });
    } catch (affErr) {
      console.warn('Non-blocking affiliate commission accrual failed:', affErr);
    }
  }

  return { grantedUntil, alreadyCompleted: false };
}

export function extractUsdcTransferMatchFromReceipt(
  receipt: {
    status?: string;
    logs?: Array<{ address?: string; topics?: string[]; data?: string }>;
  } | null,
  treasuryAddress: string,
  expectedAmountUsd: number
): { verified: boolean; paidUsd: number; contract?: string } {
  if (!receipt || receipt.status !== '0x1' || !Array.isArray(receipt.logs)) {
    return { verified: false, paidUsd: 0 };
  }
  const normalizedTreasury = treasuryAddress.trim().toLowerCase().replace(/^0x/, '');
  if (normalizedTreasury.length !== 40) {
    return { verified: false, paidUsd: 0 };
  }

  for (const log of receipt.logs) {
    const addr = String(log.address || '').toLowerCase();
    const topics = Array.isArray(log.topics) ? log.topics : [];
    if (topics.length < 3 || topics[0]?.toLowerCase() !== ERC20_TRANSFER_TOPIC) continue;
    if (!KNOWN_USDC_CONTRACTS.has(addr)) continue;

    const toTopic = String(topics[2] || '').toLowerCase().replace(/^0x/, '').padStart(64, '0');
    const toAddress = toTopic.slice(-40);
    if (toAddress !== normalizedTreasury) continue;

    try {
      const rawAmount = BigInt(log.data || '0x0');
      const paidUsd = Number(rawAmount) / 1_000_000;
      if (paidUsd >= expectedAmountUsd * 0.99) {
        return { verified: true, paidUsd: Number(paidUsd.toFixed(2)), contract: addr };
      }
    } catch {
      continue;
    }
  }
  return { verified: false, paidUsd: 0 };
}

export async function tryVerifyOnChainUsdcTransaction(params: {
  txHash: string;
  treasuryAddress: string;
  expectedAmountUsd: number;
}): Promise<{ verified: boolean; chain?: string; paidUsd?: number }> {
  const rpcs: Array<{ chain: string; url: string }> = [];
  if (process.env.USDC_RPC_URL?.trim()) {
    rpcs.push({ chain: 'Configured EVM RPC', url: process.env.USDC_RPC_URL.trim() });
  } else {
    rpcs.push(
      { chain: 'Base', url: 'https://mainnet.base.org' },
      { chain: 'Arbitrum', url: 'https://arb1.arbitrum.io/rpc' },
      { chain: 'Ethereum', url: 'https://eth.llamarpc.com' }
    );
  }

  for (const rpc of rpcs) {
    try {
      const resp = await fetch(rpc.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_getTransactionReceipt',
          params: [params.txHash],
        }),
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        result?: {
          status?: string;
          logs?: Array<{ address?: string; topics?: string[]; data?: string }>;
        } | null;
      };
      const match = extractUsdcTransferMatchFromReceipt(
        json.result ?? null,
        params.treasuryAddress,
        params.expectedAmountUsd
      );
      if (match.verified) {
        return { verified: true, chain: rpc.chain, paidUsd: match.paidUsd };
      }
    } catch {
      continue;
    }
  }
  return { verified: false };
}

export async function markPendingUsdcUpgradeReviewed(userId: number, txHash: string) {
  await db
    .update(upgradeRequests)
    .set({ status: 'approved', reviewedAt: new Date() })
    .where(and(eq(upgradeRequests.userId, userId), eq(upgradeRequests.status, 'pending')));
  await db
    .update(subscriptionPayments)
    .set({ status: 'completed' })
    .where(eq(subscriptionPayments.txOrSessionRef, txHash));
}

export function serializePreloginOrder(
  row: typeof preloginCheckoutOrders.$inferSelect
): PreloginCheckoutOrderDto {
  return {
    id: row.id,
    orderRef: row.orderRef,
    buyerEmail: row.buyerEmail,
    buyerName: row.buyerName,
    packageSlug: row.packageSlug === 'vip' ? 'vip' : 'pro',
    billingCycle: row.billingCycle === 'annual' ? 'annual' : 'monthly',
    paymentMode: row.paymentMode as PreloginCheckoutOrderDto['paymentMode'],
    paymentRailId: row.paymentRailId,
    paymentChannel: row.paymentChannel,
    paymentLinkUrl: row.paymentLinkUrl,
    txOrSessionRef: row.txOrSessionRef,
    senderWalletOrPayer: row.senderWalletOrPayer,
    proofNote: row.proofNote,
    amountUsd: Number(row.amountUsd || 0),
    couponCode: row.couponCode || '',
    discountPct: Number(row.discountPct || 0),
    originalAmountUsd: Number(row.originalAmountUsd || row.amountUsd || 0),
    discountAmountUsd: Number(row.discountAmountUsd || 0),
    status: (['pending', 'completed', 'rejected', 'refunded'].includes(row.status)
      ? row.status
      : 'pending') as PreloginCheckoutOrderDto['status'],
    issuedCouponCode: row.issuedCouponCode,
    claimedByUserId: row.claimedByUserId ?? null,
    claimedAt: row.claimedAt ? row.claimedAt.toISOString() : null,
    emailDispatchStatus: row.emailDispatchStatus,
    emailDispatchNote: row.emailDispatchNote,
    grantedUntil: row.grantedUntil ? row.grantedUntil.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function generateOrderRef(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `QB-ORD-${ts}-${rand}`;
}

function generateSingleUseActivationCode(): string {
  const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `QB-ACT-${raw}`;
}

function tierRank(slug: string): number {
  if (slug === 'vip') return 3;
  if (slug === 'pro') return 2;
  return 1;
}

async function resolvePackagePricing(
  packageSlug: 'pro' | 'vip',
  billingCycle: 'monthly' | 'annual'
): Promise<{ amountUsd: number; durationDays: number; packageName: string }> {
  const [pkgRow] = await db
    .select()
    .from(subscriptionPackages)
    .where(eq(subscriptionPackages.slug, packageSlug))
    .limit(1);
  const numericMonthly =
    Number(String(pkgRow?.priceLabel || '').replace(/[^0-9.]/g, '')) ||
    (packageSlug === 'vip' ? 149 : 49);
  const parsedAnnual = Number(String(pkgRow?.annualPriceLabel || '').replace(/[^0-9.]/g, ''));
  const hasCustomAnnual = Number.isFinite(parsedAnnual) && parsedAnnual > 0;
  const durationDays = billingCycle === 'annual' ? 365 : 30;
  const amountUsd =
    billingCycle === 'annual'
      ? Number((hasCustomAnnual ? parsedAnnual : numericMonthly * 10).toFixed(2))
      : Number(numericMonthly.toFixed(2));
  return {
    amountUsd,
    durationDays,
    packageName: pkgRow?.name || (packageSlug === 'vip' ? 'VIP Institutional' : 'Pro Trader'),
  };
}

async function claimCheckoutDiscountCoupon(params: {
  rawCouponCode?: string;
  packageSlug: 'pro' | 'vip';
  baseAmountUsd: number;
}): Promise<
  | {
      ok: true;
      couponId: number | null;
      couponCode: string;
      discountPct: number;
      originalAmountUsd: number;
      discountAmountUsd: number;
      finalAmountUsd: number;
    }
  | { ok: false; statusCode: number; error: string }
> {
  const normalized = String(params.rawCouponCode || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-');

  if (!normalized) {
    return {
      ok: true,
      couponId: null,
      couponCode: '',
      discountPct: 0,
      originalAmountUsd: params.baseAmountUsd,
      discountAmountUsd: 0,
      finalAmountUsd: params.baseAmountUsd,
    };
  }

  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(normalized)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Promo code must be 3–32 letters, numbers, or dashes.',
    };
  }

  const [coupon] = await db
    .select()
    .from(couponCodes)
    .where(eq(couponCodes.code, normalized))
    .limit(1);

  if (!coupon) {
    return { ok: false, statusCode: 400, error: `Promo code "${normalized}" was not found.` };
  }
  if (!coupon.isActive) {
    return { ok: false, statusCode: 400, error: `Promo code "${normalized}" is currently paused.` };
  }
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
    return { ok: false, statusCode: 400, error: `Promo code "${normalized}" has expired.` };
  }
  if (coupon.usedCount >= coupon.maxUses) {
    return {
      ok: false,
      statusCode: 400,
      error: `Promo code "${normalized}" has reached its redemption limit.`,
    };
  }
  if (coupon.couponType !== 'discount') {
    return {
      ok: false,
      statusCode: 400,
      error: `"${normalized}" is a free tier access pass. Redeem it inside Sign In / Account instead of checkout.`,
    };
  }
  const appliesTo = coupon.appliesToPackage === 'pro' || coupon.appliesToPackage === 'vip'
    ? coupon.appliesToPackage
    : 'all';
  if (appliesTo !== 'all' && appliesTo !== params.packageSlug) {
    return {
      ok: false,
      statusCode: 400,
      error: `Promo code "${normalized}" applies only to the ${appliesTo.toUpperCase()} plan.`,
    };
  }
  const pct = Math.max(0, Math.min(100, Math.round(coupon.discountPct || 0)));
  if (pct <= 0) {
    return {
      ok: false,
      statusCode: 400,
      error: `Promo code "${normalized}" does not have a valid discount percentage.`,
    };
  }

  const claimed = await db
    .update(couponCodes)
    .set({ usedCount: sql`${couponCodes.usedCount} + 1` })
    .where(
      and(eq(couponCodes.id, coupon.id), sql`${couponCodes.usedCount} < ${couponCodes.maxUses}`)
    )
    .returning({ id: couponCodes.id });

  if (claimed.length === 0) {
    return {
      ok: false,
      statusCode: 409,
      error: `Promo code "${normalized}" has reached its redemption limit.`,
    };
  }

  const discountAmountUsd = Number(((params.baseAmountUsd * pct) / 100).toFixed(2));
  const finalAmountUsd = Number(Math.max(0, params.baseAmountUsd - discountAmountUsd).toFixed(2));

  return {
    ok: true,
    couponId: coupon.id,
    couponCode: coupon.code,
    discountPct: pct,
    originalAmountUsd: params.baseAmountUsd,
    discountAmountUsd,
    finalAmountUsd,
  };
}

async function releaseClaimedDiscountCoupon(couponId: number | null): Promise<void> {
  if (!couponId) return;
  await db
    .update(couponCodes)
    .set({ usedCount: sql`GREATEST(0, ${couponCodes.usedCount} - 1)` })
    .where(eq(couponCodes.id, couponId))
    .catch(() => {});
}

async function findDuplicatePaymentReference(ref: string, excludeOrderRef?: string): Promise<boolean> {
  if (!ref) return false;
  const [existingSub] = await db
    .select({ id: subscriptionPayments.id })
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.txOrSessionRef, ref))
    .limit(1);
  if (existingSub) return true;

  const [existingOrder] = await db
    .select({ id: preloginCheckoutOrders.id })
    .from(preloginCheckoutOrders)
    .where(
      excludeOrderRef
        ? and(
            eq(preloginCheckoutOrders.txOrSessionRef, ref),
            ne(preloginCheckoutOrders.orderRef, excludeOrderRef)
          )
        : eq(preloginCheckoutOrders.txOrSessionRef, ref)
    )
    .limit(1);
  return Boolean(existingOrder);
}

export async function completePreloginOrder(params: {
  orderRef: string;
  txOrSessionRef?: string;
  paymentChannel?: string;
  appOrigin: string;
  actorUserId?: number;
  actorEmail?: string;
}): Promise<{ order: PreloginCheckoutOrderDto; alreadyCompleted: boolean } | null> {
  const cleanRef = String(params.orderRef || '').trim();
  if (!cleanRef) return null;

  const [order] = await db
    .select()
    .from(preloginCheckoutOrders)
    .where(eq(preloginCheckoutOrders.orderRef, cleanRef))
    .limit(1);
  if (!order) return null;

  if (order.status === 'completed') {
    return { order: serializePreloginOrder(order), alreadyCompleted: true };
  }

  const pkgSlug = String(order.packageSlug || 'pro').trim().toLowerCase();
  const billingCycle: 'monthly' | 'annual' = order.billingCycle === 'annual' ? 'annual' : 'monthly';
  const durationDays = billingCycle === 'annual' ? 365 : 30;
  const now = new Date();
  const nextTxRef = String(params.txOrSessionRef || order.txOrSessionRef || order.orderRef).trim();
  const nextChannel = String(params.paymentChannel || order.paymentChannel || 'Automatic Gateway').trim();

  // Check if buyer already has a Qubrix account matching email
  const [matchedUser] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = lower(${order.buyerEmail})`)
    .limit(1);

  let grantedUntil = new Date(Date.now() + durationDays * 86_400_000);
  let claimedByUserId: number | null = order.claimedByUserId ?? null;
  let claimedAt: Date | null = order.claimedAt ?? null;
  let activationCode = order.issuedCouponCode || '';

  if (matchedUser) {
    const baseMs =
      matchedUser.subscriptionExpiresAt && matchedUser.subscriptionExpiresAt.getTime() > Date.now()
        ? matchedUser.subscriptionExpiresAt.getTime()
        : Date.now();
    grantedUntil = new Date(baseMs + durationDays * 86_400_000);
    const nextPkg =
      tierRank(pkgSlug) >= tierRank(matchedUser.packageSlug) ? pkgSlug : matchedUser.packageSlug;

    await db
      .update(users)
      .set({
        packageSlug: nextPkg,
        subscriptionExpiresAt: grantedUntil,
      })
      .where(eq(users.id, matchedUser.id));

    const existingPay = await db
      .select({ id: subscriptionPayments.id })
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.txOrSessionRef, nextTxRef))
      .limit(1);
    if (existingPay.length === 0) {
      await db.insert(subscriptionPayments).values({
        userId: matchedUser.id,
        packageSlug: pkgSlug,
        billingCycle,
        paymentMethod: order.paymentMode === 'stripe' ? 'stripe' : order.paymentMode === 'crypto_auto' ? 'usdc' : 'manual_transfer',
        paymentChannel: nextChannel,
        senderWalletOrPayer: order.senderWalletOrPayer,
        proofNote: order.proofNote || `Pre-login order ${order.orderRef}`,
        amountUsd: order.amountUsd,
        txOrSessionRef: nextTxRef,
        status: 'completed',
        grantedUntil,
      });
    }
    claimedByUserId = matchedUser.id;
    claimedAt = now;
  } else if (!activationCode) {
    activationCode = generateSingleUseActivationCode();
    await db
      .insert(couponCodes)
      .values({
        code: activationCode,
        label: `Pre-login Pass · ${order.orderRef} (${order.buyerEmail})`,
        targetPackageSlug: pkgSlug,
        maxUses: 1,
        usedCount: 0,
        expiresAt: new Date(Date.now() + 90 * 86_400_000),
        isActive: true,
        createdByUserId: params.actorUserId ?? null,
      })
      .onConflictDoNothing({ target: couponCodes.code });
  }

  const mailRes = await sendAutoPaymentLoginDetailsEmail({
    buyerEmail: order.buyerEmail,
    buyerName: order.buyerName,
    orderRef: order.orderRef,
    packageSlug: pkgSlug,
    billingCycle,
    amountUsd: order.amountUsd,
    paymentChannel: nextChannel,
    txOrSessionRef: nextTxRef,
    activationCode: activationCode || undefined,
    grantedUntil,
    appOrigin: params.appOrigin,
  });

  // Resolve real package display name and send SMTP invoice receipt for ALL packages (non-blocking)
  try {
    const [pkgMeta] = await db
      .select({ name: subscriptionPackages.name })
      .from(subscriptionPackages)
      .where(eq(subscriptionPackages.slug, pkgSlug))
      .limit(1);
    await sendSubscriptionInvoiceEmail({
      buyerEmail: order.buyerEmail,
      buyerName: order.buyerName,
      orderRef: order.orderRef,
      packageSlug: pkgSlug,
      packageDisplayName: pkgMeta?.name,
      billingCycle,
      originalAmountUsd: order.originalAmountUsd ?? order.amountUsd,
      discountAmountUsd: order.discountAmountUsd ?? 0,
      couponCode: order.couponCode || undefined,
      amountUsd: order.amountUsd,
      paymentChannel: nextChannel,
      txOrSessionRef: nextTxRef,
      grantedUntil,
      appOrigin: params.appOrigin,
    });
  } catch (invErr) {
    console.warn('Non-blocking subscription invoice email failed:', invErr);
  }

  const [updated] = await db
    .update(preloginCheckoutOrders)
    .set({
      status: 'completed',
      paymentChannel: nextChannel,
      txOrSessionRef: nextTxRef,
      issuedCouponCode: activationCode,
      claimedByUserId,
      claimedAt,
      grantedUntil,
      emailDispatchStatus: mailRes.status,
      emailDispatchNote: mailRes.note.slice(0, 400),
      updatedAt: now,
    })
    .where(eq(preloginCheckoutOrders.orderRef, cleanRef))
    .returning();

  await db.insert(adminAuditLogs).values({
    actorUserId: params.actorUserId ?? matchedUser?.id ?? null,
    actorEmail: params.actorEmail || order.buyerEmail,
    action: 'PRELOGIN_ORDER_COMPLETED',
    target: order.orderRef,
    details: `${pkgSlug.toUpperCase()} (${billingCycle}) $${order.amountUsd.toFixed(2)} via ${nextChannel} · Email: ${mailRes.status}`,
  });

  // Non-blocking subscriber affiliate commission hook when matched to a referred user
  if (matchedUser && Number(order.amountUsd || 0) > 0) {
    try {
      const { recordSubscriberReferralCommission } = await import('./subscriberAffiliateService.ts');
      await recordSubscriberReferralCommission({
        buyerUserId: matchedUser.id,
        amountUsd: Number(order.amountUsd || 0),
        packageSlug: pkgSlug,
        billingCycle,
        txOrSessionRef: nextTxRef,
      });
    } catch (affErr) {
      console.warn('Non-blocking prelogin affiliate commission failed:', affErr);
    }
  }

  return { order: serializePreloginOrder(updated), alreadyCompleted: false };
}

export async function createAndProcessPreloginCheckout(params: {
  buyerEmail: string;
  buyerName?: string;
  packageSlug: 'pro' | 'vip';
  billingCycle: 'monthly' | 'annual';
  mode: 'crypto' | 'stripe' | 'auto_link' | 'manual_link' | 'manual_transfer';
  couponCode?: string;
  railId?: string;
  linkId?: string;
  txHash?: string;
  referenceCode?: string;
  senderNameOrWallet?: string;
  proofNote?: string;
  completionSignature?: string;
  origin: string;
  manualLinks?: ConfiguredPaymentLinkDto[];
  automaticLinks?: ConfiguredPaymentLinkDto[];
  paymentGateways?: StoredPaymentGatewaysConfig;
  webhookSecret?: string;
}): Promise<{
  ok: boolean;
  mode?: 'stripe_redirect' | 'auto_link_redirect' | 'auto_completed' | 'pending_review';
  checkoutUrl?: string;
  order?: PreloginCheckoutOrderDto;
  amountUsd?: number;
  originalAmountUsd?: number;
  discountAmountUsd?: number;
  discountPct?: number;
  couponCode?: string;
  message?: string;
  error?: string;
  statusCode?: number;
}> {
  const buyerEmail = stripCrlf(String(params.buyerEmail || '')).toLowerCase();
  const buyerName = stripCrlf(String(params.buyerName || '')).slice(0, 100);
  if (!isValidEmail(buyerEmail)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Enter a valid email address so we can send your confirmation and login details.',
    };
  }
  if (params.packageSlug !== 'pro' && params.packageSlug !== 'vip') {
    return { ok: false, statusCode: 400, error: 'Select Pro or VIP package.' };
  }

  const billingCycle: 'monthly' | 'annual' = params.billingCycle === 'annual' ? 'annual' : 'monthly';
  const pricing = await resolvePackagePricing(params.packageSlug, billingCycle);
  const catalog = getConfiguredPaymentRails({
    manualLinks: params.manualLinks,
    automaticLinks: params.automaticLinks,
    paymentGateways: params.paymentGateways,
  });
  const orderRef = generateOrderRef();

  const applyDiscountNow = async () =>
    claimCheckoutDiscountCoupon({
      rawCouponCode: params.couponCode,
      packageSlug: params.packageSlug,
      baseAmountUsd: pricing.amountUsd,
    });

  // 0. 100% Discount Coupon (Free Checkout) — Bypass external payment rails & activate immediately
  if (params.couponCode && String(params.couponCode).trim()) {
    const freeCheck = await applyDiscountNow();
    if (!freeCheck.ok) {
      return { ok: false, statusCode: freeCheck.statusCode, error: freeCheck.error };
    }
    if (freeCheck.finalAmountUsd <= 0) {
      const freeChannel = `100% Discount Coupon (${freeCheck.couponCode})`;
      const freeRef = `COUPON-${freeCheck.couponCode}-${orderRef}`;
      await db.insert(preloginCheckoutOrders).values({
        orderRef,
        buyerEmail,
        buyerName,
        packageSlug: params.packageSlug,
        billingCycle,
        paymentMode: 'auto_link',
        paymentRailId: 'coupon_100',
        paymentChannel: freeChannel,
        paymentLinkUrl: '',
        txOrSessionRef: freeRef,
        senderWalletOrPayer: buyerName || buyerEmail,
        proofNote: `100% off via promo code ${freeCheck.couponCode}`,
        amountUsd: 0,
        couponCode: freeCheck.couponCode,
        discountPct: freeCheck.discountPct,
        originalAmountUsd: freeCheck.originalAmountUsd,
        discountAmountUsd: freeCheck.discountAmountUsd,
        status: 'pending',
        emailDispatchStatus: 'none',
      });
      const completed = await completePreloginOrder({
        orderRef,
        txOrSessionRef: freeRef,
        paymentChannel: freeChannel,
        appOrigin: params.origin,
      });
      if (!completed) {
        await releaseClaimedDiscountCoupon(freeCheck.couponId);
        return {
          ok: false,
          statusCode: 500,
          error: 'Unable to activate 100%-discount order. Please try again.',
        };
      }
      return {
        ok: true,
        mode: 'auto_completed',
        amountUsd: 0,
        originalAmountUsd: freeCheck.originalAmountUsd,
        discountAmountUsd: freeCheck.discountAmountUsd,
        discountPct: freeCheck.discountPct,
        couponCode: freeCheck.couponCode,
        order: completed.order,
        message: `${freeCheck.couponCode} applied (100% off — $0.00 due). Your ${params.packageSlug.toUpperCase()} package is active and login details have been emailed to ${buyerEmail}.`,
      };
    }
    // Not a 100% free order; release the temporary claim so the chosen payment rail claims it only after rail validation succeeds
    await releaseClaimedDiscountCoupon(freeCheck.couponId);
  }

  // 1. Stripe Hosted Checkout (Pre-Login)
  if (params.mode === 'stripe') {
    if (!catalog.stripeEnabled) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Card billing via Stripe is turned off or unconfigured. Choose an active payment gateway.',
      };
    }
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim() || '';
    if (!stripeKey) {
      return {
        ok: false,
        statusCode: 503,
        error: 'Card billing via Stripe is not configured. Choose an Automatic Link, Crypto, or Manual payment option.',
      };
    }

    const discount = await applyDiscountNow();
    if (!discount.ok) {
      return { ok: false, statusCode: discount.statusCode, error: discount.error };
    }

    const productTitle = discount.couponCode
      ? `Qubrix ${pricing.packageName} (${billingCycle}) — ${discount.discountPct}% Off (${discount.couponCode})`
      : `Qubrix ${pricing.packageName} (${billingCycle})`;

    const body = new URLSearchParams({
      mode: 'payment',
      success_url: `${params.origin}/?auth=1&email=${encodeURIComponent(buyerEmail)}&plan=${params.packageSlug}&orderRef=${encodeURIComponent(orderRef)}&checkout=success`,
      cancel_url: `${params.origin}/?auth=1&checkout=cancelled`,
      customer_email: buyerEmail,
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(Math.round(discount.finalAmountUsd * 100)),
      'line_items[0][price_data][product_data][name]': productTitle,
      'line_items[0][quantity]': '1',
      'metadata[preloginOrderRef]': orderRef,
      'metadata[buyerEmail]': buyerEmail,
      'metadata[packageSlug]': params.packageSlug,
      'metadata[durationDays]': String(pricing.durationDays),
      ...(discount.couponCode
        ? {
            'metadata[couponCode]': discount.couponCode,
            'metadata[discountPct]': String(discount.discountPct),
          }
        : {}),
    });

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    const sessionJson = (await resp.json().catch(() => null)) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    } | null;
    if (!resp.ok || !sessionJson?.url) {
      await releaseClaimedDiscountCoupon(discount.couponId);
      return {
        ok: false,
        statusCode: 502,
        error: sessionJson?.error?.message || 'Unable to initialize Stripe Checkout session.',
      };
    }

    const [created] = await db
      .insert(preloginCheckoutOrders)
      .values({
        orderRef,
        buyerEmail,
        buyerName,
        packageSlug: params.packageSlug,
        billingCycle,
        paymentMode: 'stripe',
        paymentRailId: 'stripe',
        paymentChannel: 'Stripe Card / Apple Pay',
        paymentLinkUrl: sessionJson.url,
        txOrSessionRef: sessionJson.id || orderRef,
        amountUsd: discount.finalAmountUsd,
        couponCode: discount.couponCode,
        discountPct: discount.discountPct,
        originalAmountUsd: discount.originalAmountUsd,
        discountAmountUsd: discount.discountAmountUsd,
        status: 'pending',
        emailDispatchStatus: 'none',
      })
      .returning();

    return {
      ok: true,
      mode: 'stripe_redirect',
      checkoutUrl: sessionJson.url,
      amountUsd: discount.finalAmountUsd,
      originalAmountUsd: discount.originalAmountUsd,
      discountAmountUsd: discount.discountAmountUsd,
      discountPct: discount.discountPct,
      couponCode: discount.couponCode,
      order: serializePreloginOrder(created),
      message: 'Stripe session ready. Complete checkout to receive instant login details via email.',
    };
  }

  // 2. Admin-Configured Automatic Payment Link
  if (params.mode === 'auto_link') {
    const autoLinks = catalog.automaticLinks || [];
    const chosen =
      autoLinks.find((l) => l.id === params.linkId) || autoLinks[0];
    if (!chosen) {
      return {
        ok: false,
        statusCode: 400,
        error: 'No automatic payment link is configured yet. Ask Admin to add one or choose Crypto / Manual payment.',
      };
    }
    const urlCheck = sanitizePaymentLinkUrl(chosen.url);
    if (!urlCheck.ok) {
      return { ok: false, statusCode: 400, error: urlCheck.error };
    }

    const enrichedUrl = new URL(urlCheck.url);
    if (!enrichedUrl.searchParams.has('orderRef')) {
      enrichedUrl.searchParams.set('orderRef', orderRef);
    }
    if (!enrichedUrl.searchParams.has('email') && !enrichedUrl.searchParams.has('prefilled_email')) {
      enrichedUrl.searchParams.set('email', buyerEmail);
    }

    const discount = await applyDiscountNow();
    if (!discount.ok) {
      return { ok: false, statusCode: discount.statusCode, error: discount.error };
    }

    const [created] = await db
      .insert(preloginCheckoutOrders)
      .values({
        orderRef,
        buyerEmail,
        buyerName,
        packageSlug: params.packageSlug,
        billingCycle,
        paymentMode: 'auto_link',
        paymentRailId: chosen.id,
        paymentChannel: `${chosen.label} (${chosen.provider})`,
        paymentLinkUrl: chosen.url,
        txOrSessionRef: '',
        amountUsd: discount.finalAmountUsd,
        couponCode: discount.couponCode,
        discountPct: discount.discountPct,
        originalAmountUsd: discount.originalAmountUsd,
        discountAmountUsd: discount.discountAmountUsd,
        status: 'pending',
        emailDispatchStatus: 'none',
      })
      .returning();

    // If an optional signed reference was supplied inline, verify & complete immediately
    const cleanRefInput = String(params.referenceCode || params.txHash || '').trim();
    if (cleanRefInput && params.completionSignature && params.webhookSecret) {
      const signedOk = verifyAutoPaymentLinkCallbackSignature({
        orderRef,
        buyerEmail,
        txOrSessionRef: cleanRefInput,
        headerSignature: params.completionSignature,
        webhookSecret: params.webhookSecret,
      });
      if (signedOk) {
        const completed = await completePreloginOrder({
          orderRef,
          txOrSessionRef: cleanRefInput,
          paymentChannel: chosen.label,
          appOrigin: params.origin,
        });
        if (completed) {
          return {
            ok: true,
            mode: 'auto_completed',
            checkoutUrl: enrichedUrl.toString(),
            amountUsd: discount.finalAmountUsd,
            originalAmountUsd: discount.originalAmountUsd,
            discountAmountUsd: discount.discountAmountUsd,
            discountPct: discount.discountPct,
            couponCode: discount.couponCode,
            order: completed.order,
            message: `Automatic payment verified! Login details and ${params.packageSlug.toUpperCase()} activation have been emailed to ${buyerEmail}.`,
          };
        }
      }
    }

    return {
      ok: true,
      mode: 'auto_link_redirect',
      checkoutUrl: enrichedUrl.toString(),
      amountUsd: discount.finalAmountUsd,
      originalAmountUsd: discount.originalAmountUsd,
      discountAmountUsd: discount.discountAmountUsd,
      discountPct: discount.discountPct,
      couponCode: discount.couponCode,
      order: serializePreloginOrder(created),
      message: `Order ${orderRef} created. Complete payment via ${chosen.label}; once confirmed by webhook or receipt ID, your login details email is dispatched automatically.`,
    };
  }

  // 3. Manual Payment Link OR Direct Manual Transfer (Bank Wire / Wise / Zelle / Local Wallet)
  if (params.mode === 'manual_link' || params.mode === 'manual_transfer') {
    const manualLinks = catalog.manualLinks || [];
    const chosenLink =
      params.mode === 'manual_link'
        ? manualLinks.find((l) => l.id === params.linkId) || manualLinks[0]
        : undefined;

    if (params.mode === 'manual_link' && !chosenLink) {
      return {
        ok: false,
        statusCode: 400,
        error: 'No manual payment link is configured. Select Bank / Wise / Zelle or Crypto instead.',
      };
    }

    const rail =
      params.mode === 'manual_transfer'
        ? catalog.manualRails.find((r) => r.id === params.railId) || catalog.manualRails[0]
        : undefined;
    if (params.mode === 'manual_transfer' && !rail) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Manual transfer gateways are currently disabled or unavailable.',
      };
    }
    const cleanRefInput = String(params.referenceCode || params.txHash || '').trim();
    const cleanSender = String(params.senderNameOrWallet || buyerName || '').trim();
    const cleanProofNote = String(params.proofNote || '').trim().slice(0, 400);

    const validation = validateManualPaymentSubmission({
      referenceCode: cleanRefInput,
      senderName: cleanSender,
    });
    if (!validation.ok) {
      return { ok: false, statusCode: 400, error: validation.error };
    }

    const channelLabel = chosenLink
      ? `${chosenLink.label} (${chosenLink.provider})`
      : rail!.label;
    const channelUrl = chosenLink ? chosenLink.url : '';
    const resolvedRailId = chosenLink ? chosenLink.id : rail!.id;

    if (await findDuplicatePaymentReference(validation.normalizedRef)) {
      return {
        ok: false,
        statusCode: 409,
        error: 'This payment reference code has already been submitted.',
      };
    }

    const discount = await applyDiscountNow();
    if (!discount.ok) {
      return { ok: false, statusCode: discount.statusCode, error: discount.error };
    }

    const [created] = await db
      .insert(preloginCheckoutOrders)
      .values({
        orderRef,
        buyerEmail,
        buyerName: buyerName || cleanSender,
        packageSlug: params.packageSlug,
        billingCycle,
        paymentMode: params.mode === 'manual_link' ? 'manual_link' : 'manual_transfer',
        paymentRailId: resolvedRailId,
        paymentChannel: channelLabel,
        paymentLinkUrl: channelUrl,
        txOrSessionRef: validation.normalizedRef,
        senderWalletOrPayer: cleanSender.slice(0, 140),
        proofNote: cleanProofNote,
        amountUsd: discount.finalAmountUsd,
        couponCode: discount.couponCode,
        discountPct: discount.discountPct,
        originalAmountUsd: discount.originalAmountUsd,
        discountAmountUsd: discount.discountAmountUsd,
        status: 'pending',
        emailDispatchStatus: 'none',
      })
      .returning();

    const mailRes = await sendManualPaymentConfirmationEmail({
      buyerEmail,
      buyerName: buyerName || cleanSender,
      orderRef,
      packageSlug: params.packageSlug,
      billingCycle,
      amountUsd: discount.finalAmountUsd,
      paymentChannel: channelLabel,
      txOrSessionRef: validation.normalizedRef,
      appOrigin: params.origin,
    });

    const [updated] = await db
      .update(preloginCheckoutOrders)
      .set({
        emailDispatchStatus: mailRes.status,
        emailDispatchNote: mailRes.note.slice(0, 400),
        updatedAt: new Date(),
      })
      .where(eq(preloginCheckoutOrders.id, created.id))
      .returning();

    return {
      ok: true,
      mode: 'pending_review',
      amountUsd: discount.finalAmountUsd,
      originalAmountUsd: discount.originalAmountUsd,
      discountAmountUsd: discount.discountAmountUsd,
      discountPct: discount.discountPct,
      couponCode: discount.couponCode,
      order: serializePreloginOrder(updated),
      message: `${channelLabel} payment (${validation.normalizedRef}) submitted. ${mailRes.note}`,
    };
  }

  // 4. Crypto Gateway (USDC EVM auto-verify OR USDT/BTC/ETH/SOL/Custom manual review)
  if (!catalog.switches?.cryptoEnabled || catalog.cryptoRails.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Crypto Gateway is currently turned off by Admin. Please choose another payment method.',
    };
  }
  const selectedRail =
    catalog.cryptoRails.find((r) => r.id === params.railId) || catalog.cryptoRails[0];
  const treasuryAddress =
    selectedRail.destination ||
    process.env.USDC_TREASURY_ADDRESS?.trim() ||
    '0x742d35Cc6634C0532925a3b844Bc454e4438f44e';
  const cleanHashRaw = String(params.txHash || params.referenceCode || '').trim();
  const cleanSenderWallet = String(params.senderNameOrWallet || '').trim().slice(0, 140);
  const cleanProofNote = String(params.proofNote || '').trim().slice(0, 400);

  const txCheck = validateCryptoTxSubmission({
    railId: selectedRail.id,
    txHash: cleanHashRaw,
  });
  if (!txCheck.ok) {
    return { ok: false, statusCode: 400, error: txCheck.error };
  }
  const cleanHash = txCheck.normalizedRef;

  if (await findDuplicatePaymentReference(cleanHash)) {
    return { ok: false, statusCode: 409, error: 'This transaction hash has already been submitted.' };
  }

  const discount = await applyDiscountNow();
  if (!discount.ok) {
    return { ok: false, statusCode: discount.statusCode, error: discount.error };
  }

  let onChainVerified = false;
  let verifiedChain = selectedRail.network;
  if (selectedRail.id === 'usdc_evm' && selectedRail.autoVerifySupported) {
    const onChain = await tryVerifyOnChainUsdcTransaction({
      txHash: cleanHash,
      treasuryAddress,
      expectedAmountUsd: discount.finalAmountUsd,
    });
    if (onChain.verified) {
      onChainVerified = true;
      verifiedChain = onChain.chain || selectedRail.network;
    }
  }

  const [created] = await db
    .insert(preloginCheckoutOrders)
    .values({
      orderRef,
      buyerEmail,
      buyerName,
      packageSlug: params.packageSlug,
      billingCycle,
      paymentMode: onChainVerified ? 'crypto_auto' : 'crypto_manual',
      paymentRailId: selectedRail.id,
      paymentChannel: `${selectedRail.label} (${verifiedChain})`,
      paymentLinkUrl: '',
      txOrSessionRef: cleanHash,
      senderWalletOrPayer: cleanSenderWallet,
      proofNote: cleanProofNote,
      amountUsd: discount.finalAmountUsd,
      couponCode: discount.couponCode,
      discountPct: discount.discountPct,
      originalAmountUsd: discount.originalAmountUsd,
      discountAmountUsd: discount.discountAmountUsd,
      status: 'pending',
      emailDispatchStatus: 'none',
    })
    .returning();

  if (onChainVerified) {
    const completed = await completePreloginOrder({
      orderRef,
      txOrSessionRef: cleanHash,
      paymentChannel: `${selectedRail.label} (${verifiedChain})`,
      appOrigin: params.origin,
    });
    if (completed) {
      return {
        ok: true,
        mode: 'auto_completed',
        amountUsd: discount.finalAmountUsd,
        originalAmountUsd: discount.originalAmountUsd,
        discountAmountUsd: discount.discountAmountUsd,
        discountPct: discount.discountPct,
        couponCode: discount.couponCode,
        order: completed.order,
        message: `On-chain USDC verified on ${verifiedChain}! Login details and ${params.packageSlug.toUpperCase()} access have been sent to ${buyerEmail}.`,
      };
    }
  }

  const mailRes = await sendManualPaymentConfirmationEmail({
    buyerEmail,
    buyerName,
    orderRef,
    packageSlug: params.packageSlug,
    billingCycle,
    amountUsd: discount.finalAmountUsd,
    paymentChannel: selectedRail.label,
    txOrSessionRef: cleanHash,
    appOrigin: params.origin,
  });

  const [updated] = await db
    .update(preloginCheckoutOrders)
    .set({
      emailDispatchStatus: mailRes.status,
      emailDispatchNote: mailRes.note.slice(0, 400),
      updatedAt: new Date(),
    })
    .where(eq(preloginCheckoutOrders.id, created.id))
    .returning();

  return {
    ok: true,
    mode: 'pending_review',
    amountUsd: discount.finalAmountUsd,
    originalAmountUsd: discount.originalAmountUsd,
    discountAmountUsd: discount.discountAmountUsd,
    discountPct: discount.discountPct,
    couponCode: discount.couponCode,
    order: serializePreloginOrder(updated),
    message: `${selectedRail.label} transaction (${cleanHash.slice(0, 14)}...) logged for treasury confirmation. ${mailRes.note}`,
  };
}

export async function submitPreloginAutoLinkReference(params: {
  orderRef: string;
  buyerEmail: string;
  referenceCode: string;
  payerName?: string;
  completionSignature?: string;
  webhookSecret: string;
  origin: string;
}): Promise<{
  ok: boolean;
  mode?: 'auto_completed' | 'pending_review';
  order?: PreloginCheckoutOrderDto;
  message?: string;
  error?: string;
  statusCode?: number;
}> {
  const orderRef = stripCrlf(String(params.orderRef || ''));
  const buyerEmail = stripCrlf(String(params.buyerEmail || '')).toLowerCase();
  const refCode = stripCrlf(String(params.referenceCode || ''));
  const payerName = stripCrlf(String(params.payerName || '')).slice(0, 100);

  if (!orderRef || !isValidEmail(buyerEmail) || refCode.length < 4 || refCode.length > 120) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Provide your Order Reference, Buyer Email, and valid Payment Receipt / Reference ID.',
    };
  }

  const [order] = await db
    .select()
    .from(preloginCheckoutOrders)
    .where(
      and(
        eq(preloginCheckoutOrders.orderRef, orderRef),
        sql`lower(${preloginCheckoutOrders.buyerEmail}) = lower(${buyerEmail})`
      )
    )
    .limit(1);

  if (!order) {
    return { ok: false, statusCode: 404, error: 'Matching checkout order not found.' };
  }
  if (order.status === 'completed') {
    return {
      ok: true,
      mode: 'auto_completed',
      order: serializePreloginOrder(order),
      message: 'This order is already completed and active.',
    };
  }

  if (await findDuplicatePaymentReference(refCode, order.orderRef)) {
    return { ok: false, statusCode: 409, error: 'This payment receipt ID has already been used.' };
  }

  if (
    params.completionSignature &&
    params.webhookSecret &&
    verifyAutoPaymentLinkCallbackSignature({
      orderRef: order.orderRef,
      buyerEmail: order.buyerEmail,
      txOrSessionRef: refCode,
      headerSignature: params.completionSignature,
      webhookSecret: params.webhookSecret,
    })
  ) {
    const completed = await completePreloginOrder({
      orderRef: order.orderRef,
      txOrSessionRef: refCode,
      appOrigin: params.origin,
    });
    if (completed) {
      return {
        ok: true,
        mode: 'auto_completed',
        order: completed.order,
        message: `Automatic payment verified! Your login details email has been dispatched to ${order.buyerEmail}.`,
      };
    }
  }

  const mailRes = await sendManualPaymentConfirmationEmail({
    buyerEmail: order.buyerEmail,
    buyerName: order.buyerName || payerName,
    orderRef: order.orderRef,
    packageSlug: String(order.packageSlug || 'pro').trim().toLowerCase(),
    billingCycle: order.billingCycle === 'annual' ? 'annual' : 'monthly',
    amountUsd: order.amountUsd,
    paymentChannel: order.paymentChannel || 'Automatic Link Receipt',
    txOrSessionRef: refCode,
    appOrigin: params.origin,
  });

  const [updated] = await db
    .update(preloginCheckoutOrders)
    .set({
      txOrSessionRef: refCode,
      senderWalletOrPayer: payerName || order.senderWalletOrPayer,
      emailDispatchStatus: mailRes.status,
      emailDispatchNote: mailRes.note.slice(0, 400),
      updatedAt: new Date(),
    })
    .where(eq(preloginCheckoutOrders.id, order.id))
    .returning();

  return {
    ok: true,
    mode: 'pending_review',
    order: serializePreloginOrder(updated),
    message: `Receipt ${refCode} recorded for ${order.orderRef}. ${mailRes.note}`,
  };
}

export async function claimCompletedPreloginOrdersForUser<
  T extends {
    id: number;
    email: string;
    packageSlug: string;
    subscriptionExpiresAt?: Date | null;
  }
>(userRow: T): Promise<{ updatedUser: T; claimedCount: number }> {
  if (!userRow.email) return { updatedUser: userRow, claimedCount: 0 };

  const unclaimed = await db
    .select()
    .from(preloginCheckoutOrders)
    .where(
      and(
        sql`lower(${preloginCheckoutOrders.buyerEmail}) = lower(${userRow.email})`,
        eq(preloginCheckoutOrders.status, 'completed'),
        isNull(preloginCheckoutOrders.claimedByUserId)
      )
    );

  if (unclaimed.length === 0) {
    return { updatedUser: userRow, claimedCount: 0 };
  }

  let currentPkg = userRow.packageSlug;
  let currentExpMs =
    userRow.subscriptionExpiresAt && new Date(userRow.subscriptionExpiresAt).getTime() > Date.now()
      ? new Date(userRow.subscriptionExpiresAt).getTime()
      : Date.now();
  const now = new Date();

  for (const ord of unclaimed) {
    const durationDays = ord.billingCycle === 'annual' ? 365 : 30;
    if (tierRank(ord.packageSlug) >= tierRank(currentPkg)) {
      currentPkg = ord.packageSlug;
    }
    currentExpMs = Math.max(currentExpMs, Date.now()) + durationDays * 86_400_000;

    await db
      .update(preloginCheckoutOrders)
      .set({
        claimedByUserId: userRow.id,
        claimedAt: now,
        updatedAt: now,
      })
      .where(eq(preloginCheckoutOrders.id, ord.id));

    if (ord.issuedCouponCode) {
      await db
        .update(couponCodes)
        .set({ usedCount: 1, isActive: false })
        .where(eq(couponCodes.code, ord.issuedCouponCode));
    }

    const txRef = ord.txOrSessionRef || ord.orderRef;
    const existingPay = await db
      .select({ id: subscriptionPayments.id })
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.txOrSessionRef, txRef))
      .limit(1);
    if (existingPay.length === 0) {
      await db.insert(subscriptionPayments).values({
        userId: userRow.id,
        packageSlug: ord.packageSlug,
        billingCycle: ord.billingCycle,
        paymentMethod:
          ord.paymentMode === 'stripe'
            ? 'stripe'
            : ord.paymentMode === 'crypto_auto'
            ? 'usdc'
            : 'manual_transfer',
        paymentChannel: ord.paymentChannel,
        senderWalletOrPayer: ord.senderWalletOrPayer,
        proofNote: ord.proofNote || `Claimed pre-login order ${ord.orderRef}`,
        amountUsd: ord.amountUsd,
        txOrSessionRef: txRef,
        status: 'completed',
        grantedUntil: new Date(currentExpMs),
      });
    }
  }

  const nextExpiry = new Date(currentExpMs);
  const [fresh] = await db
    .update(users)
    .set({
      packageSlug: currentPkg,
      subscriptionExpiresAt: nextExpiry,
    })
    .where(eq(users.id, userRow.id))
    .returning();

  return {
    updatedUser: (fresh || { ...userRow, packageSlug: currentPkg, subscriptionExpiresAt: nextExpiry }) as T,
    claimedCount: unclaimed.length,
  };
}

export async function listPreloginCheckoutOrders(statusFilter?: string): Promise<PreloginCheckoutOrderDto[]> {
  const rows =
    statusFilter && statusFilter !== 'all'
      ? await db
          .select()
          .from(preloginCheckoutOrders)
          .where(eq(preloginCheckoutOrders.status, statusFilter))
          .orderBy(desc(preloginCheckoutOrders.createdAt))
          .limit(150)
      : await db
          .select()
          .from(preloginCheckoutOrders)
          .orderBy(desc(preloginCheckoutOrders.createdAt))
          .limit(150);
  return rows.map(serializePreloginOrder);
}

export async function reviewPreloginCheckoutOrder(params: {
  orderId: number;
  action: 'approve' | 'reject';
  reason?: string;
  actorUserId?: number;
  actorEmail: string;
  appOrigin: string;
}): Promise<PreloginCheckoutOrderDto | null> {
  const [existing] = await db
    .select()
    .from(preloginCheckoutOrders)
    .where(eq(preloginCheckoutOrders.id, params.orderId))
    .limit(1);
  if (!existing) return null;

  if (params.action === 'approve') {
    const res = await completePreloginOrder({
      orderRef: existing.orderRef,
      appOrigin: params.appOrigin,
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
    });
    return res ? res.order : null;
  }

  const cleanReason = stripCrlf(params.reason || 'Payment proof could not be verified').slice(0, 240);
  const [rejected] = await db
    .update(preloginCheckoutOrders)
    .set({
      status: 'rejected',
      proofNote: existing.proofNote ? `${existing.proofNote} · Rejected: ${cleanReason}` : `Rejected: ${cleanReason}`,
      updatedAt: new Date(),
    })
    .where(eq(preloginCheckoutOrders.id, params.orderId))
    .returning();

  await db.insert(adminAuditLogs).values({
    actorUserId: params.actorUserId ?? null,
    actorEmail: params.actorEmail,
    action: 'PRELOGIN_ORDER_REJECTED',
    target: existing.orderRef,
    details: cleanReason,
  });

  return serializePreloginOrder(rejected);
}

export async function getPublicPreloginOrderStatus(params: {
  orderRef: string;
  email: string;
}): Promise<PreloginCheckoutOrderDto | null> {
  const cleanRef = stripCrlf(String(params.orderRef || ''));
  const cleanEmail = stripCrlf(String(params.email || '')).toLowerCase();
  if (!cleanRef || !isValidEmail(cleanEmail)) return null;

  const [row] = await db
    .select()
    .from(preloginCheckoutOrders)
    .where(
      and(
        eq(preloginCheckoutOrders.orderRef, cleanRef),
        sql`lower(${preloginCheckoutOrders.buyerEmail}) = lower(${cleanEmail})`
      )
    )
    .limit(1);

  return row ? serializePreloginOrder(row) : null;
}

export async function verifyAndCompleteAutoLinkCallback(params: {
  orderRef: string;
  buyerEmail?: string;
  txOrSessionRef?: string;
  paymentChannel?: string;
  headerSecret?: string;
  headerSignature?: string;
  rawBody?: string | Buffer;
  webhookSecret: string;
  appOrigin: string;
}): Promise<{ ok: boolean; statusCode: number; order?: PreloginCheckoutOrderDto; error?: string }> {
  if (
    !verifyAutoPaymentLinkCallbackSignature({
      orderRef: params.orderRef,
      buyerEmail: params.buyerEmail,
      txOrSessionRef: params.txOrSessionRef,
      headerSecret: params.headerSecret,
      headerSignature: params.headerSignature,
      rawBody: params.rawBody,
      webhookSecret: params.webhookSecret,
    })
  ) {
    return { ok: false, statusCode: 401, error: 'Invalid automatic payment webhook signature.' };
  }

  const cleanRef = stripCrlf(String(params.orderRef || ''));
  if (!cleanRef) {
    return { ok: false, statusCode: 400, error: 'orderRef is required.' };
  }

  const [existing] = await db
    .select()
    .from(preloginCheckoutOrders)
    .where(eq(preloginCheckoutOrders.orderRef, cleanRef))
    .limit(1);
  if (!existing) {
    return { ok: false, statusCode: 404, error: 'Pre-login checkout order not found.' };
  }
  if (params.buyerEmail && existing.buyerEmail.toLowerCase() !== params.buyerEmail.trim().toLowerCase()) {
    return { ok: false, statusCode: 400, error: 'Buyer email mismatch for order reference.' };
  }

  const res = await completePreloginOrder({
    orderRef: existing.orderRef,
    txOrSessionRef: params.txOrSessionRef,
    paymentChannel: params.paymentChannel || existing.paymentChannel,
    appOrigin: params.appOrigin,
  });
  if (!res) {
    return { ok: false, statusCode: 404, error: 'Unable to complete order.' };
  }
  return { ok: true, statusCode: 200, order: res.order };
}

