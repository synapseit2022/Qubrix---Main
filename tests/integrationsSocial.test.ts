import 'dotenv/config';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createExternalApiIntegration,
  deleteExternalApiIntegration,
  getExternalApiOverview,
  isPrivateOrReservedIp,
  normalizeExternalApiPath,
  updateExternalApiIntegration,
  validateExternalApiBaseUrl,
} from '../server/services/externalApiService.ts';
import { DEFAULT_SOCIAL_DESIGN } from '../src/types/socialImage.ts';
import { exportSocialGraphicSvg } from '../src/utils/socialImageRenderer.ts';

test('External API URL and SSRF validators block unsafe hosts and allow valid HTTPS partner endpoints', () => {
  const blockedUrls = [
    '',
    'http://api.example.com',
    'https://localhost/v1',
    'https://127.0.0.1/admin',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5/internal',
    'https://192.168.1.10/api',
    'https://metadata.google.internal/computeMetadata/v1',
    'https://user:pass@api.example.com',
    'https://api.example.com:8443/v1',
  ];

  for (const url of blockedUrls) {
    const res = validateExternalApiBaseUrl(url);
    assert.equal(res.ok, false, `Expected URL "${url}" to be blocked`);
  }

  const valid = validateExternalApiBaseUrl('https://api.coingecko.com/api/v3/');
  assert.equal(valid.ok, true);
  assert.equal(valid.normalized, 'https://api.coingecko.com/api/v3');

  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('172.16.4.12'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  assert.equal(normalizeExternalApiPath('//evil.com/steal').ok, false);
  assert.equal(normalizeExternalApiPath('https://other.com/x').ok, false);
  assert.equal(normalizeExternalApiPath('/../etc/passwd').ok, false);
  const cleanPath = normalizeExternalApiPath('v1/markets?vs_currency=usd');
  assert.equal(cleanPath.ok, true);
  assert.equal(cleanPath.path, '/v1/markets?vs_currency=usd');
});

test('External API CRUD encrypts credentials at rest and never leaks raw secrets in DTOs', async () => {
  const secretKey = 'sk_test_super_secret_key_998877';
  const secretHeader = 'hdr_secret_token_4455';

  const created = await createExternalApiIntegration(
    {
      companyName: 'TestPartner Labs',
      displayName: 'TestPartner Data Feed',
      category: 'market_data',
      baseUrl: 'https://api.coingecko.com/api/v3',
      authType: 'api_key_header',
      authHeaderName: 'X-Partner-Key',
      apiKey: secretKey,
      secretHeaders: { 'X-Org-Secret': secretHeader },
      endpoints: [
        { id: 'ping', name: 'Ping', method: 'GET', path: '/ping' },
      ],
      testPath: '/ping',
    },
    'test-admin@qubrix.local'
  );

  try {
    assert.ok(created.id > 0);
    assert.equal(created.hasApiKey, true);
    assert.equal(created.apiKeyMasked, '••••8877');
    assert.deepEqual(created.secretHeaderKeys, ['X-Org-Secret']);

    const serialized = JSON.stringify(created);
    assert.equal(serialized.includes(secretKey), false, 'Raw API key must never appear in DTO');
    assert.equal(serialized.includes(secretHeader), false, 'Raw secret header must never appear in DTO');

    const updated = await updateExternalApiIntegration(created.id, {
      enabled: false,
      environment: 'sandbox',
      apiKey: 'sk_rotated_new_key_1234',
    });
    assert.equal(updated.enabled, false);
    assert.equal(updated.environment, 'sandbox');
    assert.equal(updated.apiKeyMasked, '••••1234');

    const overview = await getExternalApiOverview();
    assert.ok(overview.integrations.some((i) => i.id === created.id));
  } finally {
    await deleteExternalApiIntegration(created.id);
  }
});

test('Programmatic social image SVG renderer produces clean scaled graphics and escapes special characters', () => {
  const svg = exportSocialGraphicSvg({
    ...DEFAULT_SOCIAL_DESIGN,
    formatId: 'ig_square',
    headline: 'BTC <Breakout> & "Momentum" Check',
    handleText: '@Qubrix<Test>',
  });

  assert.ok(svg.includes('viewBox="0 0 1080 1080"'));
  assert.ok(svg.includes('BTC &lt;Breakout&gt; &amp; &quot;Momentum&quot; Check'));
  assert.ok(svg.includes('@Qubrix&lt;Test&gt;'));
  assert.equal(svg.includes('<script>'), false);
});

test('Social image SVG renderer supports all 6 templates, formats, and edge-to-edge patterns without empty frames', () => {
  const cases = [
    { templateId: 'trade_signal', formatId: 'ig_portrait', pattern: 'grid', expectedBox: '0 0 1080 1350' },
    { templateId: 'market_pulse', formatId: 'story_vertical', pattern: 'dots', expectedBox: '0 0 1080 1920' },
    { templateId: 'accuracy_proof', formatId: 'x_landscape', pattern: 'diagonal', expectedBox: '0 0 1600 900' },
    { templateId: 'alpha_thesis', formatId: 'og_banner', pattern: 'radial', expectedBox: '0 0 1200 630' },
    { templateId: 'feature_launch', formatId: 'ig_square', pattern: 'grid', expectedBox: '0 0 1080 1080' },
    { templateId: 'vs_comparison', formatId: 'ig_portrait', pattern: 'diagonal', expectedBox: '0 0 1080 1350' },
  ] as const;

  for (const c of cases) {
    const svg = exportSocialGraphicSvg({
      ...DEFAULT_SOCIAL_DESIGN,
      templateId: c.templateId,
      formatId: c.formatId,
      bgPattern: c.pattern,
      showTargetGuides: true,
      compareLeftLabel: 'Retail Lag',
      compareRightLabel: 'Qubrix Ensemble',
      metrics: [
        { label: 'ENTRY ZONE', value: '$94,200', sub: 'VPVR Shelf' },
        { label: 'TP1 GOAL', value: '$99,450', tone: 'positive', sub: '+5.57%' },
        { label: 'CONFIDENCE', value: '82%', tone: 'accent', sub: 'Isotonic PAVA' },
      ],
    });
    assert.ok(svg.includes(`viewBox="${c.expectedBox}"`), `Missing viewBox for ${c.templateId}`);
    assert.ok(svg.includes('<svg xmlns="http://www.w3.org/2000/svg"'), `Invalid SVG output for ${c.templateId}`);
    assert.ok(svg.includes('</svg>'), `Unclosed SVG tag for ${c.templateId}`);
    assert.equal(svg.includes('NaN'), false, `Unexpected NaN coordinates in ${c.templateId}`);
  }
});
