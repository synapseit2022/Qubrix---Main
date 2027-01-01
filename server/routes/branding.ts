import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, RequestHandler } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { siteBrandingConfig, userLanguagePrefs } from '../../src/db/schema.ts';
import type { AuthRequest } from '../../src/middleware/auth.ts';
import { invalidatePerfCache, withPerfCache } from '../utils/perfCache.ts';

export interface BrandingAssetItem {
  filename: string;
  url: string;
  label: string;
  slot: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface SiteBrandingConfig {
  brandName: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  goldAccentColor: string;
  lightBgColor: string;
  darkBgColor: string;
  displayFont: string;
  bodyFont: string;
  darkLogoUrl: string;
  lightLogoUrl: string;
  alternateLogoUrl: string;
  transparentMarkUrl: string;
  faviconUrl: string;
  loginBannerUrl: string;
  gallery: BrandingAssetItem[];
  updatedAt: string;
}

export const DEFAULT_BRANDING: SiteBrandingConfig = {
  brandName: 'Qubrix',
  tagline: 'by Zorted Labs',
  primaryColor: '#2563eb',
  secondaryColor: '#0ea5e9',
  goldAccentColor: '#e5b96e',
  lightBgColor: '#f4f6f9',
  darkBgColor: '#070a11',
  displayFont: 'Plus Jakarta Sans',
  bodyFont: 'DM Sans',
  darkLogoUrl: '',
  lightLogoUrl: '',
  alternateLogoUrl: '',
  transparentMarkUrl: '',
  faviconUrl: '',
  loginBannerUrl: '',
  gallery: [],
  updatedAt: new Date(0).toISOString(),
};

const ALLOWED_FONTS = new Set([
  'Plus Jakarta Sans',
  'DM Sans',
  'Outfit',
  'Manrope',
  'Bricolage Grotesque',
  'Public Sans',
  'Playfair Display',
  'Fraunces',
  'Lora',
  'Urbanist',
]);

const BRANDING_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'branding');
const MAX_BRAND_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const BRANDING_CACHE_KEY = 'branding:primary';
const ALLOWED_LANGUAGES = new Set(['en', 'bn', 'es', 'ar', 'hi', 'fr']);

const ALLOWED_IMAGE_EXT_MIME = new Map<string, string>([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
]);

const DANGEROUS_EXTENSIONS = new Set([
  'php', 'phtml', 'php3', 'php4', 'php5', 'phar',
  'html', 'htm', 'xhtml', 'svg', 'svgz', 'xml',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx',
  'exe', 'dll', 'sh', 'bat', 'cmd', 'ps1', 'py', 'rb', 'pl',
]);

function hasDoubleDangerousExtension(rawName: string): boolean {
  const base = path.basename(rawName).toLowerCase();
  const parts = base.split('.').filter(Boolean);
  if (parts.length < 2) return false;
  // Check every extension segment after the base filename stem
  for (let i = 1; i < parts.length; i += 1) {
    if (DANGEROUS_EXTENSIONS.has(parts[i])) return true;
  }
  return false;
}

function verifyImageMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 12) return false;
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/gif') {
    const hdr = buf.subarray(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (mime === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'image/x-icon') {
    return buf[0] === 0x00 && buf[1] === 0x00 && (buf[2] === 0x01 || buf[2] === 0x02) && buf[3] === 0x00;
  }
  return false;
}

function isSafeHex(val: unknown, fallback: string): string {
  const s = String(val ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

function isSafeAssetUrl(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (s.startsWith('/api/branding/assets/')) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') return s.slice(0, 500);
  } catch {
    // reject non-URLs (javascript:, data:, etc.)
  }
  return '';
}

function mergeBranding(raw: Partial<SiteBrandingConfig> | null | undefined): SiteBrandingConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    brandName: String(src.brandName || DEFAULT_BRANDING.brandName).trim().slice(0, 48) || DEFAULT_BRANDING.brandName,
    tagline: String(src.tagline ?? DEFAULT_BRANDING.tagline).trim().slice(0, 64),
    primaryColor: isSafeHex(src.primaryColor, DEFAULT_BRANDING.primaryColor),
    secondaryColor: isSafeHex(src.secondaryColor, DEFAULT_BRANDING.secondaryColor),
    goldAccentColor: isSafeHex(src.goldAccentColor, DEFAULT_BRANDING.goldAccentColor),
    lightBgColor: isSafeHex(src.lightBgColor, DEFAULT_BRANDING.lightBgColor),
    darkBgColor: isSafeHex(src.darkBgColor, DEFAULT_BRANDING.darkBgColor),
    displayFont: ALLOWED_FONTS.has(String(src.displayFont)) ? String(src.displayFont) : DEFAULT_BRANDING.displayFont,
    bodyFont: ALLOWED_FONTS.has(String(src.bodyFont)) ? String(src.bodyFont) : DEFAULT_BRANDING.bodyFont,
    darkLogoUrl: isSafeAssetUrl(src.darkLogoUrl),
    lightLogoUrl: isSafeAssetUrl(src.lightLogoUrl),
    alternateLogoUrl: isSafeAssetUrl(src.alternateLogoUrl),
    transparentMarkUrl: isSafeAssetUrl(src.transparentMarkUrl),
    faviconUrl: isSafeAssetUrl(src.faviconUrl),
    loginBannerUrl: isSafeAssetUrl(src.loginBannerUrl),
    gallery: Array.isArray(src.gallery)
      ? src.gallery
          .filter((item): item is BrandingAssetItem => Boolean(item && typeof item.filename === 'string' && typeof item.url === 'string'))
          .slice(0, 60)
      : [],
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : DEFAULT_BRANDING.updatedAt,
  };
}

async function readBrandingFromDb(): Promise<SiteBrandingConfig> {
  return withPerfCache(BRANDING_CACHE_KEY, 60_000, async () => {
    const rows = await db
      .select({
        configJson: siteBrandingConfig.configJson,
        updatedAt: siteBrandingConfig.updatedAt,
      })
      .from(siteBrandingConfig)
      .where(eq(siteBrandingConfig.configKey, 'primary'))
      .limit(1);
    if (!rows.length) return { ...DEFAULT_BRANDING };
    const row = rows[0];
    const parsed = (row.configJson || {}) as Partial<SiteBrandingConfig>;
    return mergeBranding({
      ...parsed,
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString(),
    });
  });
}

async function saveBrandingToDb(cfg: SiteBrandingConfig): Promise<SiteBrandingConfig> {
  const now = new Date();
  const merged = mergeBranding({ ...cfg, updatedAt: now.toISOString() });
  await db
    .insert(siteBrandingConfig)
    .values({
      configKey: 'primary',
      configJson: merged as unknown as Record<string, unknown>,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: siteBrandingConfig.configKey,
      set: {
        configJson: merged as unknown as Record<string, unknown>,
        updatedAt: now,
      },
    });
  invalidatePerfCache(BRANDING_CACHE_KEY);
  return merged;
}

export interface BrandingRouteDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  rateLimit: (maxPerMin: number, scope?: string) => RequestHandler;
}

export function registerBrandingRoutes(app: Express, deps: BrandingRouteDeps): void {
  const { requireAuth, requireAdmin, rateLimit } = deps;

  // Public branding read (cached in memory + HTTP cache header for instant startup)
  app.get('/api/branding', rateLimit(180, 'public:branding'), async (_req, res) => {
    try {
      const branding = await readBrandingFromDb();
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
      res.json({ branding });
    } catch (err) {
      console.error('Error loading branding config:', err);
      res.json({ branding: DEFAULT_BRANDING });
    }
  });

  // Safe static asset serving from uploads/branding/
  app.get('/api/branding/assets/:filename', rateLimit(240, 'public:branding:asset'), (req, res) => {
    const filename = String(req.params.filename || '').trim();
    if (!/^[a-zA-Z0-9_-]{8,80}\.(png|jpg|jpeg|webp|gif|ico)$/.test(filename)) {
      return res.status(400).json({ error: 'Invalid asset filename.' });
    }
    const resolved = path.resolve(BRANDING_UPLOAD_DIR, filename);
    if (!resolved.startsWith(BRANDING_UPLOAD_DIR + path.sep)) {
      return res.status(400).json({ error: 'Invalid asset path.' });
    }
    if (!fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Asset not found.' });
    }
    const ext = path.extname(filename).toLowerCase();
    const mime = ALLOWED_IMAGE_EXT_MIME.get(ext) || 'application/octet-stream';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  // Admin: update brand identity, colors, fonts, and slot URLs
  app.put(
    '/api/admin/branding',
    requireAuth,
    requireAdmin,
    rateLimit(40, 'admin:branding:save'),
    async (req: AuthRequest, res) => {
      try {
        const current = await readBrandingFromDb();
        const body = (req.body || {}) as Partial<SiteBrandingConfig>;
        const next = await saveBrandingToDb({
          ...current,
          ...body,
          gallery: Array.isArray(body.gallery) ? body.gallery : current.gallery,
        });
        res.json({ branding: next });
      } catch (err) {
        console.error('Error saving branding config:', err);
        res.status(500).json({ error: 'Failed to save branding configuration.' });
      }
    }
  );

  // Admin: securely upload brand image / logo (PNG/JPG/WebP/GIF/ICO) with magic-byte check
  app.post(
    '/api/admin/branding/upload',
    requireAuth,
    requireAdmin,
    rateLimit(30, 'admin:branding:upload'),
    async (req: AuthRequest, res) => {
      try {
        const body = (req.body || {}) as Record<string, unknown>;
        const rawFilename = String(body.filename || 'logo.png').replace(/[\r\n\0]+/g, '');
        const rawMime = String(body.mimeType || '').split(';')[0].trim().toLowerCase();
        const slot = String(body.slot || 'gallery').trim().slice(0, 40);
        const label = String(body.label || path.basename(rawFilename)).trim().slice(0, 80);
        const rawData = String(body.base64 || '').replace(/^data:[^;]+;base64,/, '').trim();

        if (!rawData) {
          return res.status(400).json({ error: 'Image file data is required.' });
        }
        if (hasDoubleDangerousExtension(rawFilename)) {
          return res.status(400).json({ error: 'Unsafe double file extension blocked for security.' });
        }

        const ext = path.extname(rawFilename).toLowerCase();
        const normalizedExt = ext === '.jpeg' ? '.jpg' : ext;
        const allowedMime = ALLOWED_IMAGE_EXT_MIME.get(ext);
        if (!allowedMime) {
          return res.status(400).json({ error: 'Only JPG, PNG, WebP, GIF, and ICO brand images are allowed.' });
        }
        if (rawMime && rawMime !== 'application/octet-stream' && rawMime !== allowedMime && !(rawMime === 'image/jpg' && allowedMime === 'image/jpeg')) {
          return res.status(400).json({ error: 'File MIME type does not match the image extension.' });
        }

        const buffer = Buffer.from(rawData, 'base64');
        if (buffer.length === 0 || buffer.length > MAX_BRAND_IMAGE_BYTES) {
          return res.status(400).json({ error: 'Image must be between 1 byte and 5 MB.' });
        }
        if (!verifyImageMagicBytes(buffer, allowedMime)) {
          return res.status(400).json({ error: 'File contents do not match a valid image header.' });
        }

        fs.mkdirSync(BRANDING_UPLOAD_DIR, { recursive: true });
        const safeName = `brand-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${normalizedExt}`;
        const destPath = path.resolve(BRANDING_UPLOAD_DIR, safeName);
        if (!destPath.startsWith(BRANDING_UPLOAD_DIR + path.sep)) {
          return res.status(400).json({ error: 'Invalid upload destination.' });
        }
        fs.writeFileSync(destPath, buffer);

        const url = `/api/branding/assets/${safeName}`;
        const asset: BrandingAssetItem = {
          filename: safeName,
          url,
          label,
          slot,
          mimeType: allowedMime,
          sizeBytes: buffer.length,
          uploadedAt: new Date().toISOString(),
        };

        const current = await readBrandingFromDb();
        const nextGallery = [asset, ...current.gallery.filter((g) => g.filename !== safeName)].slice(0, 60);
        const slotPatch: Partial<SiteBrandingConfig> = {};
        if (slot === 'darkLogo') slotPatch.darkLogoUrl = url;
        else if (slot === 'lightLogo') slotPatch.lightLogoUrl = url;
        else if (slot === 'alternateLogo') slotPatch.alternateLogoUrl = url;
        else if (slot === 'transparentMark') slotPatch.transparentMarkUrl = url;
        else if (slot === 'favicon') slotPatch.faviconUrl = url;
        else if (slot === 'loginBanner') slotPatch.loginBannerUrl = url;

        const updated = await saveBrandingToDb({
          ...current,
          ...slotPatch,
          gallery: nextGallery,
        });

        res.json({ asset, branding: updated });
      } catch (err) {
        console.error('Error uploading brand asset:', err);
        res.status(500).json({ error: 'Failed to upload branding asset.' });
      }
    }
  );

  // Admin: delete uploaded brand asset
  app.delete(
    '/api/admin/branding/assets/:filename',
    requireAuth,
    requireAdmin,
    rateLimit(30, 'admin:branding:delete'),
    async (req: AuthRequest, res) => {
      try {
        const filename = String(req.params.filename || '').trim();
        if (!/^[a-zA-Z0-9_-]{8,80}\.(png|jpg|jpeg|webp|gif|ico)$/.test(filename)) {
          return res.status(400).json({ error: 'Invalid asset filename.' });
        }
        const resolved = path.resolve(BRANDING_UPLOAD_DIR, filename);
        if (resolved.startsWith(BRANDING_UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
        }
        const targetUrl = `/api/branding/assets/${filename}`;
        const current = await readBrandingFromDb();
        const updated = await saveBrandingToDb({
          ...current,
          darkLogoUrl: current.darkLogoUrl === targetUrl ? '' : current.darkLogoUrl,
          lightLogoUrl: current.lightLogoUrl === targetUrl ? '' : current.lightLogoUrl,
          alternateLogoUrl: current.alternateLogoUrl === targetUrl ? '' : current.alternateLogoUrl,
          transparentMarkUrl: current.transparentMarkUrl === targetUrl ? '' : current.transparentMarkUrl,
          faviconUrl: current.faviconUrl === targetUrl ? '' : current.faviconUrl,
          loginBannerUrl: current.loginBannerUrl === targetUrl ? '' : current.loginBannerUrl,
          gallery: current.gallery.filter((g) => g.filename !== filename),
        });
        res.json({ ok: true, branding: updated });
      } catch (err) {
        console.error('Error deleting brand asset:', err);
        res.status(500).json({ error: 'Failed to delete asset.' });
      }
    }
  );

  // Multi-language user preference persistence
  app.get('/api/account/language', requireAuth, rateLimit(90, 'account:lang:get'), async (req: AuthRequest, res) => {
    try {
      const userId = req.dbUser?.id;
      if (!userId) return res.json({ lang: 'en' });
      const rows = await db
        .select({ lang: userLanguagePrefs.lang })
        .from(userLanguagePrefs)
        .where(eq(userLanguagePrefs.userId, userId))
        .limit(1);
      const lang = rows[0]?.lang && ALLOWED_LANGUAGES.has(rows[0].lang) ? rows[0].lang : 'en';
      res.json({ lang });
    } catch {
      res.json({ lang: 'en' });
    }
  });

  app.patch('/api/account/language', requireAuth, rateLimit(60, 'account:lang:set'), async (req: AuthRequest, res) => {
    try {
      const userId = req.dbUser?.id;
      const lang = String(req.body?.lang || 'en').trim().toLowerCase();
      if (!ALLOWED_LANGUAGES.has(lang)) {
        return res.status(400).json({ error: 'Unsupported language code.' });
      }
      if (!userId) return res.json({ ok: true, lang });
      const now = new Date();
      await db
        .insert(userLanguagePrefs)
        .values({ userId, lang, updatedAt: now })
        .onConflictDoUpdate({
          target: userLanguagePrefs.userId,
          set: { lang, updatedAt: now },
        });
      res.json({ ok: true, lang });
    } catch (err) {
      console.error('Error saving language preference:', err);
      res.status(500).json({ error: 'Failed to save language preference.' });
    }
  });
}
