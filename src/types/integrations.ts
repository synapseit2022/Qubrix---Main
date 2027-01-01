export type ExternalApiCategory =
  | 'market_data'
  | 'payments'
  | 'messaging'
  | 'analytics'
  | 'crm'
  | 'webhooks'
  | 'exchange'
  | 'custom';

export type ExternalApiAuthType =
  | 'none'
  | 'api_key_header'
  | 'api_key_query'
  | 'bearer_token'
  | 'basic_auth'
  | 'hmac_webhook';

export interface ExternalApiEndpointSpec {
  id: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  description?: string;
  samplePayload?: string;
}

export interface ExternalApiIntegrationDto {
  id: number;
  slug: string;
  companyName: string;
  displayName: string;
  category: ExternalApiCategory;
  description: string;
  baseUrl: string;
  authType: ExternalApiAuthType;
  authHeaderName: string;
  authQueryParam: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  hasApiSecret: boolean;
  apiSecretMasked: string;
  secretHeaderKeys: string[];
  defaultHeaders: Record<string, string>;
  endpoints: ExternalApiEndpointSpec[];
  testPath: string;
  testMethod: 'GET' | 'POST';
  testExpectedStatus: number;
  timeoutMs: number;
  rateLimitPerMin: number;
  environment: 'production' | 'sandbox';
  enabled: boolean;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestHttpStatus: number | null;
  lastTestLatencyMs: number | null;
  lastTestError: string;
  lastTestedAt: string | null;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExternalApiRequestLogDto {
  id: number;
  integrationId: number;
  companyName: string;
  action: 'health_test' | 'manual_request' | 'webhook_dispatch';
  method: string;
  targetPath: string;
  httpStatus: number | null;
  latencyMs: number;
  success: boolean;
  responsePreview: string;
  errorMessage: string;
  triggeredByEmail: string;
  createdAt: string;
}

export interface ExternalApiExecuteResultDto {
  ok: boolean;
  httpStatus: number | null;
  latencyMs: number;
  targetUrl: string;
  responseHeaders: Record<string, string>;
  responseBody: string;
  error?: string;
  logId?: number;
}

export interface ExternalApiCompanyPreset {
  id: string;
  companyName: string;
  displayName: string;
  category: ExternalApiCategory;
  description: string;
  baseUrl: string;
  authType: ExternalApiAuthType;
  authHeaderName: string;
  authQueryParam: string;
  testPath: string;
  testMethod: 'GET' | 'POST';
  rateLimitPerMin: number;
  defaultHeaders: Record<string, string>;
  endpoints: ExternalApiEndpointSpec[];
  apiKeyPlaceholder: string;
  apiSecretRequired?: boolean;
}

export const EXTERNAL_API_CATALOG_PRESETS: ExternalApiCompanyPreset[] = [
  {
    id: 'coingecko_pro',
    companyName: 'CoinGecko',
    displayName: 'CoinGecko Market & On-Chain API',
    category: 'market_data',
    description: 'Spot prices, market cap dominance, category flows, and historical OHLCV data.',
    baseUrl: 'https://api.coingecko.com/api/v3',
    authType: 'api_key_header',
    authHeaderName: 'x-cg-demo-api-key',
    authQueryParam: '',
    testPath: '/ping',
    testMethod: 'GET',
    rateLimitPerMin: 30,
    defaultHeaders: { Accept: 'application/json' },
    endpoints: [
      { id: 'ping', name: 'Health Ping', method: 'GET', path: '/ping', description: 'Verify API availability' },
      { id: 'global', name: 'Global Market Cap', method: 'GET', path: '/global', description: 'BTC dominance and total crypto cap' },
      { id: 'trending', name: 'Trending Search Coins', method: 'GET', path: '/search/trending', description: 'Top trending coins & categories' },
    ],
    apiKeyPlaceholder: 'CG-xxxxxxxxxxxxxxxx',
  },
  {
    id: 'polygon_io',
    companyName: 'Polygon.io',
    displayName: 'Polygon.io US Equities & Macro Feed',
    category: 'market_data',
    description: 'Real-time US stock aggregates, market status, dividends, and ticker news.',
    baseUrl: 'https://api.polygon.io',
    authType: 'bearer_token',
    authHeaderName: 'Authorization',
    authQueryParam: '',
    testPath: '/v1/marketstatus/now',
    testMethod: 'GET',
    rateLimitPerMin: 60,
    defaultHeaders: { Accept: 'application/json' },
    endpoints: [
      { id: 'status', name: 'Market Status Now', method: 'GET', path: '/v1/marketstatus/now', description: 'NYSE / NASDAQ open or closed state' },
      { id: 'nvda_prev', name: 'NVDA Previous Close', method: 'GET', path: '/v2/aggs/ticker/NVDA/prev', description: 'Prior trading day OHLCV bar' },
    ],
    apiKeyPlaceholder: 'poly_live_xxxxxxxxxxxx',
  },
  {
    id: 'defillama',
    companyName: 'DeFiLlama',
    displayName: 'DeFiLlama TVL & Stablecoin Liquidity',
    category: 'analytics',
    description: 'Protocol TVL rankings, chain netflows, and stablecoin supply growth metrics.',
    baseUrl: 'https://api.llama.fi',
    authType: 'none',
    authHeaderName: '',
    authQueryParam: '',
    testPath: '/v2/chains',
    testMethod: 'GET',
    rateLimitPerMin: 120,
    defaultHeaders: { Accept: 'application/json' },
    endpoints: [
      { id: 'chains', name: 'All Chains TVL', method: 'GET', path: '/v2/chains', description: 'Chain TVL breakdown' },
      { id: 'protocols', name: 'Top Protocols', method: 'GET', path: '/protocols', description: 'Protocol TVL & 24h delta' },
    ],
    apiKeyPlaceholder: 'No key required for public tier',
  },
  {
    id: 'stripe',
    companyName: 'Stripe',
    displayName: 'Stripe Billing & Checkout API',
    category: 'payments',
    description: 'Verify payment intents, subscription customers, and invoice statuses.',
    baseUrl: 'https://api.stripe.com',
    authType: 'bearer_token',
    authHeaderName: 'Authorization',
    authQueryParam: '',
    testPath: '/v1/balance',
    testMethod: 'GET',
    rateLimitPerMin: 100,
    defaultHeaders: { Accept: 'application/json' },
    endpoints: [
      { id: 'balance', name: 'Account Balance', method: 'GET', path: '/v1/balance', description: 'Verify live or test balance' },
      { id: 'customers', name: 'Recent Customers', method: 'GET', path: '/v1/customers?limit=5', description: 'List latest billing customers' },
    ],
    apiKeyPlaceholder: 'sk_live_... or rk_live_...',
  },
  {
    id: 'slack_api',
    companyName: 'Slack',
    displayName: 'Slack Operations & Alert Bot',
    category: 'messaging',
    description: 'Post institutional breakout alerts, incident notices, and billing updates to Slack.',
    baseUrl: 'https://slack.com/api',
    authType: 'bearer_token',
    authHeaderName: 'Authorization',
    authQueryParam: '',
    testPath: '/auth.test',
    testMethod: 'POST',
    rateLimitPerMin: 50,
    defaultHeaders: { 'Content-Type': 'application/json' },
    endpoints: [
      { id: 'auth_test', name: 'Verify Bot Token', method: 'POST', path: '/auth.test', description: 'Validate Slack workspace identity' },
      { id: 'post_msg', name: 'Post Channel Message', method: 'POST', path: '/chat.postMessage', description: 'Dispatch alert message', samplePayload: '{"channel":"#trading-alerts","text":"Qubrix integration test message"}' },
    ],
    apiKeyPlaceholder: 'xoxb-xxxxxxxxxxxx-xxxxxxxxxxxx',
  },
  {
    id: 'hubspot',
    companyName: 'HubSpot',
    displayName: 'HubSpot CRM & Lead Sync',
    category: 'crm',
    description: 'Synchronize Pro/VIP upgrades, member lifecycle tags, and affiliate leads.',
    baseUrl: 'https://api.hubapi.com',
    authType: 'bearer_token',
    authHeaderName: 'Authorization',
    authQueryParam: '',
    testPath: '/crm/v3/objects/contacts?limit=1',
    testMethod: 'GET',
    rateLimitPerMin: 90,
    defaultHeaders: { Accept: 'application/json' },
    endpoints: [
      { id: 'contacts', name: 'List Contacts', method: 'GET', path: '/crm/v3/objects/contacts?limit=5', description: 'Fetch synced CRM contacts' },
    ],
    apiKeyPlaceholder: 'pat-na1-xxxxxxxx-xxxx-xxxx',
  },
  {
    id: 'custom_rest',
    companyName: 'Custom Company',
    displayName: 'Custom External REST / Webhook API',
    category: 'custom',
    description: 'Connect any external partner REST API with API Key, Bearer, Basic Auth, or HMAC signatures.',
    baseUrl: 'https://api.example.com',
    authType: 'api_key_header',
    authHeaderName: 'X-API-Key',
    authQueryParam: 'api_key',
    testPath: '/health',
    testMethod: 'GET',
    rateLimitPerMin: 60,
    defaultHeaders: { Accept: 'application/json' },
    endpoints: [
      { id: 'health', name: 'Health Check', method: 'GET', path: '/health', description: 'Verify endpoint connectivity' },
    ],
    apiKeyPlaceholder: 'Enter partner API key or token',
    apiSecretRequired: false,
  },
];
