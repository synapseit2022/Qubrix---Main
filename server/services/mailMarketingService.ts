import crypto from 'node:crypto';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  emailCampaigns,
  emailTemplates,
  mailDesignSettings,
  marketingContacts,
  marketingSequences,
  users,
} from '../../src/db/schema.ts';
import type {
  EmailDesignConfigDto,
  EmailHeaderStyle,
  EmailTemplateCategory,
  EmailTemplateDto,
  EmailThemePreset,
  MailMarketingStatsDto,
  MarketingContactDto,
  MarketingSequenceDto,
  MarketingSequenceStepDto,
} from '../../src/types/mail.ts';
import {
  BUILTIN_EMAIL_TEMPLATES,
  DEFAULT_EMAIL_DESIGN_CONFIG,
  sanitizeHexColor,
} from './mailTemplates.ts';

const PRIMARY_KEY = 'primary';

// Ephemeral fallback secret per process when SITE_SESSION_SECRET is unset (never hardcoded in source)
const EPHEMERAL_MAIL_SECRET = crypto.randomBytes(32).toString('hex');

function getUnsubscribeSecret(): string {
  return (
    process.env.MAIL_UNSUBSCRIBE_SECRET?.trim() ||
    process.env.SITE_SESSION_SECRET?.trim() ||
    EPHEMERAL_MAIL_SECRET
  );
}

export function generateUnsubscribeSignature(email: string): string {
  const clean = email.trim().toLowerCase();
  return crypto.createHmac('sha256', getUnsubscribeSecret()).update(`unsub:${clean}`).digest('hex').slice(0, 32);
}

export function verifyUnsubscribeSignature(email: string, sig: string): boolean {
  const clean = email.trim().toLowerCase();
  const provided = String(sig || '').trim().toLowerCase();
  if (!clean || !provided || !/^[a-f0-9]{32}$/.test(provided)) return false;
  const expected = generateUnsubscribeSignature(clean);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildUnsubscribeUrl(appOrigin: string, email: string): string {
  const cleanOrigin = (appOrigin || 'https://qubrix.app').replace(/\/+$/, '');
  const cleanEmail = email.trim().toLowerCase();
  const sig = generateUnsubscribeSignature(cleanEmail);
  return `${cleanOrigin}/api/mail/unsubscribe?email=${encodeURIComponent(cleanEmail)}&sig=${sig}`;
}

function stripCrlfLocal(v: string): string {
  return String(v || '').replace(/[\r\n\0]+/g, ' ').trim();
}

function isValidEmailLocal(email: string): boolean {
  const clean = stripCrlfLocal(email);
  if (!clean || clean.length > 254) return false;
  return /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/.test(clean);
}

function isSafeHttpUrl(url: string): string {
  const clean = stripCrlfLocal(url);
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean.slice(0, 300);
  return '';
}

function slugifyTemplate(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

const VALID_THEMES: EmailThemePreset[] = ['obsidian', 'executive', 'emerald', 'royal'];
const VALID_HEADERS: EmailHeaderStyle[] = ['band', 'minimal', 'hero'];
const VALID_CATEGORIES: EmailTemplateCategory[] = [
  'invitation',
  'brochure',
  'marketing',
  'retention',
  'product',
  'partnership',
  'official',
];

let initPromise: Promise<void> | null = null;
let cachedDesign: { value: EmailDesignConfigDto; expiresAt: number } | null = null;

export function invalidateDesignCache() {
  cachedDesign = null;
}

export async function ensureMailMarketingTables(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      // Tables are provisioned via Drizzle schema (cloudsql-update-schema).
      // Seed default mail design row idempotently.
      await db
        .insert(mailDesignSettings)
        .values({
          key: PRIMARY_KEY,
          ...DEFAULT_EMAIL_DESIGN_CONFIG,
        })
        .onConflictDoNothing({ target: mailDesignSettings.key });

      // Seed starter drip sequence if none exist
      const existingSeq = await db.select({ id: marketingSequences.id }).from(marketingSequences).limit(1);
      if (existingSeq.length === 0) {
        await db.insert(marketingSequences).values([
          {
            name: 'New Lead → Paid Subscriber Funnel',
            description:
              'Introduces Qubrix with the Platform Overview PDF, follows up with a Subscription Invitation, and closes with a Limited-Time Launch Offer.',
            targetTag: 'prospect',
            isActive: true,
            stepsJson: [
              {
                stepOrder: 1,
                delayDays: 0,
                templateSlug: 'what_is_qubrix_pdf',
                subjectOverride: 'What Is Qubrix? — Platform Overview PDF Inside',
              },
              {
                stepOrder: 2,
                delayDays: 3,
                templateSlug: 'invite_subscription',
                subjectOverride: "You're Invited: Unlock Automated Qubrix Signals",
              },
              {
                stepOrder: 3,
                delayDays: 7,
                templateSlug: 'promo_limited_offer',
                subjectOverride: 'Final Call: Save {{discount_pct}} with {{coupon_code}}',
              },
            ],
          },
          {
            name: 'Partner & Agency Outreach Track',
            description:
              'Reaches community owners and agencies with the Qubrix brochure PDF and partnership terms.',
            targetTag: 'partner',
            isActive: true,
            stepsJson: [
              { stepOrder: 1, delayDays: 0, templateSlug: 'partner_agency_outreach' },
              { stepOrder: 2, delayDays: 5, templateSlug: 'vip_institutional_invite' },
            ],
          },
        ]);
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function getMailDesignConfig(forceRefresh = false): Promise<EmailDesignConfigDto> {
  await ensureMailMarketingTables();
  if (!forceRefresh && cachedDesign && cachedDesign.expiresAt > Date.now()) {
    return cachedDesign.value;
  }
  const [row] = await db
    .select()
    .from(mailDesignSettings)
    .where(eq(mailDesignSettings.key, PRIMARY_KEY))
    .limit(1);

  const dto: EmailDesignConfigDto = row
    ? {
        themePreset: VALID_THEMES.includes(row.themePreset as EmailThemePreset)
          ? (row.themePreset as EmailThemePreset)
          : 'obsidian',
        brandName: row.brandName || DEFAULT_EMAIL_DESIGN_CONFIG.brandName,
        brandTagline: row.brandTagline || DEFAULT_EMAIL_DESIGN_CONFIG.brandTagline,
        logoText: (row.logoText || 'Q').slice(0, 4),
        accentColor: sanitizeHexColor(row.accentColor, '#0EA5E9'),
        headerStyle: VALID_HEADERS.includes(row.headerStyle as EmailHeaderStyle)
          ? (row.headerStyle as EmailHeaderStyle)
          : 'band',
        defaultCtaLabel: row.defaultCtaLabel || DEFAULT_EMAIL_DESIGN_CONFIG.defaultCtaLabel,
        footerText: row.footerText || DEFAULT_EMAIL_DESIGN_CONFIG.footerText,
        companyAddress: row.companyAddress || DEFAULT_EMAIL_DESIGN_CONFIG.companyAddress,
        supportEmail: row.supportEmail || '',
        websiteUrl: row.websiteUrl || '',
        telegramUrl: row.telegramUrl || '',
        includeRiskDisclaimer: Boolean(row.includeRiskDisclaimer),
        includeUnsubscribe: Boolean(row.includeUnsubscribe),
        updatedAt: row.updatedAt.toISOString(),
      }
    : { ...DEFAULT_EMAIL_DESIGN_CONFIG, updatedAt: new Date().toISOString() };

  cachedDesign = { value: dto, expiresAt: Date.now() + 30_000 };
  return dto;
}

export async function updateMailDesignConfig(
  patch: Partial<Omit<EmailDesignConfigDto, 'updatedAt'>>
): Promise<{ ok: true; config: EmailDesignConfigDto } | { ok: false; statusCode: number; error: string }> {
  await ensureMailMarketingTables();
  const current = await getMailDesignConfig(true);

  const nextSupport = typeof patch.supportEmail === 'string' ? stripCrlfLocal(patch.supportEmail) : current.supportEmail;
  if (nextSupport && !isValidEmailLocal(nextSupport)) {
    return { ok: false, statusCode: 400, error: 'Support email must be a valid email address.' };
  }

  const nextWebsite = typeof patch.websiteUrl === 'string' ? (patch.websiteUrl.trim() ? isSafeHttpUrl(patch.websiteUrl) : '') : current.websiteUrl;
  if (typeof patch.websiteUrl === 'string' && patch.websiteUrl.trim() && !nextWebsite) {
    return { ok: false, statusCode: 400, error: 'Website URL must start with http:// or https://.' };
  }

  const nextTelegram = typeof patch.telegramUrl === 'string' ? (patch.telegramUrl.trim() ? isSafeHttpUrl(patch.telegramUrl) : '') : current.telegramUrl;
  if (typeof patch.telegramUrl === 'string' && patch.telegramUrl.trim() && !nextTelegram) {
    return { ok: false, statusCode: 400, error: 'Telegram URL must start with http:// or https://.' };
  }

  const nextTheme: EmailThemePreset =
    patch.themePreset && VALID_THEMES.includes(patch.themePreset) ? patch.themePreset : current.themePreset;
  const nextHeader: EmailHeaderStyle =
    patch.headerStyle && VALID_HEADERS.includes(patch.headerStyle) ? patch.headerStyle : current.headerStyle;

  await db
    .update(mailDesignSettings)
    .set({
      themePreset: nextTheme,
      brandName:
        typeof patch.brandName === 'string'
          ? stripCrlfLocal(patch.brandName).slice(0, 80) || DEFAULT_EMAIL_DESIGN_CONFIG.brandName
          : current.brandName,
      brandTagline:
        typeof patch.brandTagline === 'string'
          ? stripCrlfLocal(patch.brandTagline).slice(0, 120)
          : current.brandTagline,
      logoText:
        typeof patch.logoText === 'string'
          ? stripCrlfLocal(patch.logoText).slice(0, 3).toUpperCase() || 'Q'
          : current.logoText,
      accentColor:
        typeof patch.accentColor === 'string'
          ? sanitizeHexColor(patch.accentColor, current.accentColor)
          : current.accentColor,
      headerStyle: nextHeader,
      defaultCtaLabel:
        typeof patch.defaultCtaLabel === 'string'
          ? stripCrlfLocal(patch.defaultCtaLabel).slice(0, 60) || 'Open Qubrix Terminal'
          : current.defaultCtaLabel,
      footerText:
        typeof patch.footerText === 'string'
          ? stripCrlfLocal(patch.footerText).slice(0, 240)
          : current.footerText,
      companyAddress:
        typeof patch.companyAddress === 'string'
          ? stripCrlfLocal(patch.companyAddress).slice(0, 180)
          : current.companyAddress,
      supportEmail: nextSupport.slice(0, 200),
      websiteUrl: nextWebsite,
      telegramUrl: nextTelegram,
      includeRiskDisclaimer:
        typeof patch.includeRiskDisclaimer === 'boolean'
          ? patch.includeRiskDisclaimer
          : current.includeRiskDisclaimer,
      includeUnsubscribe:
        typeof patch.includeUnsubscribe === 'boolean'
          ? patch.includeUnsubscribe
          : current.includeUnsubscribe,
      updatedAt: new Date(),
    })
    .where(eq(mailDesignSettings.key, PRIMARY_KEY));

  invalidateDesignCache();
  return { ok: true, config: await getMailDesignConfig(true) };
}

function mapCustomTemplateRow(row: typeof emailTemplates.$inferSelect): EmailTemplateDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: VALID_CATEGORIES.includes(row.category as EmailTemplateCategory)
      ? (row.category as EmailTemplateCategory)
      : 'marketing',
    description: row.description || '',
    subject: row.subject,
    preheader: row.preheader || '',
    bodyText: row.bodyText,
    highlights: Array.isArray(row.highlightsJson) ? row.highlightsJson.map(String).filter(Boolean) : [],
    ctaLabel: row.ctaLabel || 'Explore Qubrix',
    ctaPath: row.ctaPath || '/',
    themeOverride:
      row.themeOverride && VALID_THEMES.includes(row.themeOverride as EmailThemePreset)
        ? (row.themeOverride as EmailThemePreset)
        : null,
    attachQubrixPdf: Boolean(row.attachQubrixPdf),
    isBuiltin: false,
    isActive: Boolean(row.isActive),
    usageCount: Number(row.usageCount || 0),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listEmailTemplates(): Promise<EmailTemplateDto[]> {
  await ensureMailMarketingTables();
  const customRows = await db.select().from(emailTemplates).orderBy(desc(emailTemplates.updatedAt));
  const customMap = new Map(customRows.map((r) => [r.slug, r]));

  const builtins: EmailTemplateDto[] = BUILTIN_EMAIL_TEMPLATES.map((tpl) => {
    const override = customMap.get(tpl.slug);
    if (override) {
      return {
        ...mapCustomTemplateRow(override),
        isBuiltin: true,
      };
    }
    return {
      ...tpl,
      id: `builtin:${tpl.slug}`,
      usageCount: 0,
      updatedAt: new Date(0).toISOString(),
    };
  });

  const builtinSlugs = new Set(BUILTIN_EMAIL_TEMPLATES.map((t) => t.slug));
  const purelyCustom = customRows
    .filter((r) => !builtinSlugs.has(r.slug))
    .map(mapCustomTemplateRow);

  return [...builtins, ...purelyCustom];
}

export async function findEmailTemplateBySlug(slug: string): Promise<EmailTemplateDto | null> {
  const all = await listEmailTemplates();
  return all.find((t) => t.slug === slug) || null;
}

export async function upsertCustomEmailTemplate(payload: {
  slug?: string;
  name: string;
  category?: EmailTemplateCategory;
  description?: string;
  subject: string;
  preheader?: string;
  bodyText: string;
  highlights?: string[];
  ctaLabel?: string;
  ctaPath?: string;
  themeOverride?: EmailThemePreset | null;
  attachQubrixPdf?: boolean;
  isActive?: boolean;
}): Promise<{ ok: true; template: EmailTemplateDto } | { ok: false; statusCode: number; error: string }> {
  await ensureMailMarketingTables();
  const cleanName = stripCrlfLocal(payload.name).slice(0, 100);
  const cleanSubject = stripCrlfLocal(payload.subject).slice(0, 200);
  const cleanBody = String(payload.bodyText || '').replace(/\0/g, '').trim().slice(0, 12_000);
  if (!cleanName || !cleanSubject || !cleanBody) {
    return { ok: false, statusCode: 400, error: 'Template name, subject, and body are required.' };
  }

  const slug = slugifyTemplate(payload.slug || cleanName) || `custom_${Date.now()}`;
  const category: EmailTemplateCategory =
    payload.category && VALID_CATEGORIES.includes(payload.category) ? payload.category : 'marketing';
  const highlights = Array.isArray(payload.highlights)
    ? payload.highlights.map((h) => stripCrlfLocal(h).slice(0, 180)).filter(Boolean).slice(0, 8)
    : [];
  const rawCtaPath = stripCrlfLocal(payload.ctaPath || '/');
  const ctaPath = /^https?:\/\//i.test(rawCtaPath) || rawCtaPath.startsWith('/') ? rawCtaPath.slice(0, 260) : '/';
  const themeOverride =
    payload.themeOverride && VALID_THEMES.includes(payload.themeOverride) ? payload.themeOverride : null;

  const [saved] = await db
    .insert(emailTemplates)
    .values({
      slug,
      name: cleanName,
      category,
      description: stripCrlfLocal(payload.description || '').slice(0, 240),
      subject: cleanSubject,
      preheader: stripCrlfLocal(payload.preheader || '').slice(0, 180),
      bodyText: cleanBody,
      highlightsJson: highlights,
      ctaLabel: stripCrlfLocal(payload.ctaLabel || 'Explore Qubrix').slice(0, 64),
      ctaPath,
      themeOverride,
      attachQubrixPdf: Boolean(payload.attachQubrixPdf),
      isActive: payload.isActive !== false,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: emailTemplates.slug,
      set: {
        name: cleanName,
        category,
        description: stripCrlfLocal(payload.description || '').slice(0, 240),
        subject: cleanSubject,
        preheader: stripCrlfLocal(payload.preheader || '').slice(0, 180),
        bodyText: cleanBody,
        highlightsJson: highlights,
        ctaLabel: stripCrlfLocal(payload.ctaLabel || 'Explore Qubrix').slice(0, 64),
        ctaPath,
        themeOverride,
        attachQubrixPdf: Boolean(payload.attachQubrixPdf),
        isActive: payload.isActive !== false,
        updatedAt: new Date(),
      },
    })
    .returning();

  const isBuiltin = BUILTIN_EMAIL_TEMPLATES.some((t) => t.slug === saved.slug);
  return {
    ok: true,
    template: {
      ...mapCustomTemplateRow(saved),
      isBuiltin,
    },
  };
}

export async function deleteEmailTemplate(
  slug: string
): Promise<{ ok: true; deletedSlug: string; resetBuiltin: boolean } | { ok: false; statusCode: number; error: string }> {
  await ensureMailMarketingTables();
  const cleanSlug = String(slug || '').trim();
  const isBuiltin = BUILTIN_EMAIL_TEMPLATES.some((t) => t.slug === cleanSlug);
  const deleted = await db
    .delete(emailTemplates)
    .where(eq(emailTemplates.slug, cleanSlug))
    .returning({ slug: emailTemplates.slug });

  if (deleted.length === 0) {
    return {
      ok: false,
      statusCode: 404,
      error: isBuiltin
        ? 'Built-in template is already using default copy.'
        : 'Custom email template not found.',
    };
  }
  return { ok: true, deletedSlug: cleanSlug, resetBuiltin: isBuiltin };
}

export async function incrementTemplateUsage(slug?: string): Promise<void> {
  if (!slug) return;
  try {
    await ensureMailMarketingTables();
    await db
      .update(emailTemplates)
      .set({ usageCount: sql`${emailTemplates.usageCount} + 1` })
      .where(eq(emailTemplates.slug, slug));
  } catch {
    // non-fatal metric increment
  }
}

function normalizeTags(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[,;|]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const clean = stripCrlfLocal(String(item || ''))
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.slice(0, 12);
}

function mapContactRow(row: typeof marketingContacts.$inferSelect): MarketingContactDto {
  return {
    id: row.id,
    email: row.email,
    name: row.name || '',
    company: row.company || '',
    source: row.source || 'manual',
    tags: Array.isArray(row.tagsJson) ? row.tagsJson.map(String) : [],
    status: row.status === 'unsubscribed' ? 'unsubscribed' : 'subscribed',
    notes: row.notes || '',
    lastEmailedAt: row.lastEmailedAt ? row.lastEmailedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listMarketingContacts(filters?: {
  tag?: string;
  status?: 'all' | 'subscribed' | 'unsubscribed';
  q?: string;
}): Promise<MarketingContactDto[]> {
  await ensureMailMarketingTables();
  const rows = await db
    .select()
    .from(marketingContacts)
    .orderBy(desc(marketingContacts.updatedAt))
    .limit(2000);

  const q = String(filters?.q || '').trim().toLowerCase();
  const tag = String(filters?.tag || '').trim().toLowerCase();
  const status = filters?.status || 'all';

  return rows
    .map(mapContactRow)
    .filter((c) => {
      if (status !== 'all' && c.status !== status) return false;
      if (tag && tag !== 'all' && !c.tags.includes(tag)) return false;
      if (!q) return true;
      return (
        c.email.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.tags.some((t) => t.includes(q))
      );
    });
}

export async function upsertMarketingContact(payload: {
  email: string;
  name?: string;
  company?: string;
  source?: string;
  tags?: string[] | string;
  notes?: string;
  status?: 'subscribed' | 'unsubscribed';
}): Promise<{ ok: true; contact: MarketingContactDto } | { ok: false; statusCode: number; error: string }> {
  await ensureMailMarketingTables();
  const cleanEmail = stripCrlfLocal(payload.email).toLowerCase();
  if (!isValidEmailLocal(cleanEmail)) {
    return { ok: false, statusCode: 400, error: 'Enter a valid email address.' };
  }
  const tags = normalizeTags(payload.tags);
  const nextStatus = payload.status === 'unsubscribed' ? 'unsubscribed' : 'subscribed';

  const [saved] = await db
    .insert(marketingContacts)
    .values({
      email: cleanEmail,
      name: stripCrlfLocal(payload.name || '').slice(0, 120),
      company: stripCrlfLocal(payload.company || '').slice(0, 120),
      source: stripCrlfLocal(payload.source || 'manual').slice(0, 48),
      tagsJson: tags.length > 0 ? tags : ['prospect'],
      status: nextStatus,
      notes: String(payload.notes || '').replace(/\0/g, '').trim().slice(0, 500),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: marketingContacts.email,
      set: {
        ...(payload.name !== undefined ? { name: stripCrlfLocal(payload.name).slice(0, 120) } : {}),
        ...(payload.company !== undefined ? { company: stripCrlfLocal(payload.company).slice(0, 120) } : {}),
        ...(payload.tags !== undefined && tags.length > 0 ? { tagsJson: tags } : {}),
        ...(payload.notes !== undefined
          ? { notes: String(payload.notes).replace(/\0/g, '').trim().slice(0, 500) }
          : {}),
        ...(payload.status !== undefined ? { status: nextStatus } : {}),
        updatedAt: new Date(),
      },
    })
    .returning();

  return { ok: true, contact: mapContactRow(saved) };
}

export async function bulkImportMarketingContacts(payload: {
  rawText: string;
  defaultTags?: string[] | string;
  source?: string;
}): Promise<{ ok: true; added: number; skipped: number; invalid: number }> {
  await ensureMailMarketingTables();
  const lines = String(payload.rawText || '')
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 500);

  const defaultTags = normalizeTags(payload.defaultTags);
  const effectiveDefaultTags = defaultTags.length > 0 ? defaultTags : ['prospect'];
  const source = stripCrlfLocal(payload.source || 'bulk_import').slice(0, 48);

  let added = 0;
  let skipped = 0;
  let invalid = 0;

  for (const line of lines) {
    // Supports "email", "email, Name", "Name <email>", or "email, Name, Company"
    let email = '';
    let name = '';
    let company = '';

    const angleMatch = line.match(/^(.+?)\s*<([^>]+)>$/);
    if (angleMatch) {
      name = angleMatch[1].replace(/["']/g, '').trim();
      email = angleMatch[2].trim();
    } else if (line.includes(',') || line.includes('\t')) {
      const cols = line.split(/[,\t]+/).map((c) => c.trim().replace(/^["']|["']$/g, ''));
      const emailIdx = cols.findIndex((c) => isValidEmailLocal(c));
      if (emailIdx >= 0) {
        email = cols[emailIdx];
        const rest = cols.filter((_, idx) => idx !== emailIdx);
        name = rest[0] || '';
        company = rest[1] || '';
      }
    } else {
      email = line;
    }

    const cleanEmail = stripCrlfLocal(email).toLowerCase();
    if (!isValidEmailLocal(cleanEmail)) {
      invalid += 1;
      continue;
    }

    const inserted = await db
      .insert(marketingContacts)
      .values({
        email: cleanEmail,
        name: stripCrlfLocal(name).slice(0, 120),
        company: stripCrlfLocal(company).slice(0, 120),
        source,
        tagsJson: effectiveDefaultTags,
        status: 'subscribed',
        notes: '',
        updatedAt: new Date(),
      })
      .onConflictDoNothing({ target: marketingContacts.email })
      .returning({ id: marketingContacts.id });

    if (inserted.length > 0) added += 1;
    else skipped += 1;
  }

  return { ok: true, added, skipped, invalid };
}

export async function importMembersIntoMarketingContacts(tierFilter?: string): Promise<{
  added: number;
  skipped: number;
}> {
  await ensureMailMarketingTables();
  const memberRows = await db.select().from(users);
  let added = 0;
  let skipped = 0;

  for (const u of memberRows) {
    if (u.isSuspended || !u.emailNotificationsEnabled || !isValidEmailLocal(u.email)) {
      skipped += 1;
      continue;
    }
    if (tierFilter && tierFilter !== 'all' && u.packageSlug !== tierFilter) {
      continue;
    }
    const cleanEmail = u.email.trim().toLowerCase();
    const tags = normalizeTags(['member', u.packageSlug || 'free']);
    const inserted = await db
      .insert(marketingContacts)
      .values({
        email: cleanEmail,
        name: stripCrlfLocal(u.displayName || cleanEmail.split('@')[0]).slice(0, 120),
        company: '',
        source: 'member_sync',
        tagsJson: tags,
        status: 'subscribed',
        notes: '',
        updatedAt: new Date(),
      })
      .onConflictDoNothing({ target: marketingContacts.email })
      .returning({ id: marketingContacts.id });

    if (inserted.length > 0) added += 1;
    else skipped += 1;
  }

  return { added, skipped };
}

export async function setMarketingContactStatus(
  id: number,
  status: 'subscribed' | 'unsubscribed'
): Promise<MarketingContactDto | null> {
  await ensureMailMarketingTables();
  const [updated] = await db
    .update(marketingContacts)
    .set({ status, updatedAt: new Date() })
    .where(eq(marketingContacts.id, id))
    .returning();
  return updated ? mapContactRow(updated) : null;
}

export async function deleteMarketingContact(id: number): Promise<boolean> {
  await ensureMailMarketingTables();
  const res = await db
    .delete(marketingContacts)
    .where(eq(marketingContacts.id, id))
    .returning({ id: marketingContacts.id });
  return res.length > 0;
}

export async function markContactsEmailed(emails: string[]): Promise<void> {
  if (emails.length === 0) return;
  try {
    await ensureMailMarketingTables();
    const clean = emails.map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (clean.length === 0) return;
    await db
      .update(marketingContacts)
      .set({ lastEmailedAt: new Date(), updatedAt: new Date() })
      .where(inArray(marketingContacts.email, clean));
  } catch {
    // non-fatal
  }
}

export async function processUnsubscribeRequest(
  email: string,
  sig: string
): Promise<{ ok: boolean; email: string; message: string }> {
  const cleanEmail = stripCrlfLocal(email).toLowerCase();
  if (!isValidEmailLocal(cleanEmail) || !verifyUnsubscribeSignature(cleanEmail, sig)) {
    return { ok: false, email: cleanEmail, message: 'Invalid or expired unsubscribe link.' };
  }

  await ensureMailMarketingTables();
  await db
    .update(marketingContacts)
    .set({ status: 'unsubscribed', updatedAt: new Date() })
    .where(eq(marketingContacts.email, cleanEmail));

  await db
    .update(users)
    .set({ emailNotificationsEnabled: false })
    .where(eq(users.email, cleanEmail));

  return {
    ok: true,
    email: cleanEmail,
    message: 'You have been unsubscribed from Qubrix marketing emails.',
  };
}

function mapSequenceRow(row: typeof marketingSequences.$inferSelect): MarketingSequenceDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    targetTag: row.targetTag || 'prospect',
    isActive: Boolean(row.isActive),
    steps: Array.isArray(row.stepsJson) ? row.stepsJson : [],
    enrolledCount: Number(row.enrolledCount || 0),
    sentCount: Number(row.sentCount || 0),
    lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listMarketingSequences(): Promise<MarketingSequenceDto[]> {
  await ensureMailMarketingTables();
  const rows = await db
    .select()
    .from(marketingSequences)
    .orderBy(desc(marketingSequences.updatedAt));
  return rows.map(mapSequenceRow);
}

export async function upsertMarketingSequence(payload: {
  id?: number;
  name: string;
  description?: string;
  targetTag?: string;
  isActive?: boolean;
  steps: MarketingSequenceStepDto[];
}): Promise<{ ok: true; sequence: MarketingSequenceDto } | { ok: false; statusCode: number; error: string }> {
  await ensureMailMarketingTables();
  const cleanName = stripCrlfLocal(payload.name).slice(0, 100);
  if (!cleanName) return { ok: false, statusCode: 400, error: 'Sequence name is required.' };
  const steps: MarketingSequenceStepDto[] = (Array.isArray(payload.steps) ? payload.steps : [])
    .slice(0, 10)
    .map((s, idx) => ({
      stepOrder: idx + 1,
      delayDays: Math.max(0, Math.min(365, Math.round(Number(s.delayDays) || 0))),
      templateSlug: slugifyTemplate(s.templateSlug) || 'invite_subscription',
      ...(s.subjectOverride ? { subjectOverride: stripCrlfLocal(s.subjectOverride).slice(0, 200) } : {}),
    }));
  if (steps.length === 0) {
    return { ok: false, statusCode: 400, error: 'Add at least one step to the sequence.' };
  }

  const targetTag = normalizeTags(payload.targetTag || 'prospect')[0] || 'prospect';
  if (payload.id) {
    const [updated] = await db
      .update(marketingSequences)
      .set({
        name: cleanName,
        description: stripCrlfLocal(payload.description || '').slice(0, 240),
        targetTag,
        isActive: payload.isActive !== false,
        stepsJson: steps,
        updatedAt: new Date(),
      })
      .where(eq(marketingSequences.id, payload.id))
      .returning();
    if (!updated) return { ok: false, statusCode: 404, error: 'Sequence not found.' };
    return { ok: true, sequence: mapSequenceRow(updated) };
  }

  const [created] = await db
    .insert(marketingSequences)
    .values({
      name: cleanName,
      description: stripCrlfLocal(payload.description || '').slice(0, 240),
      targetTag,
      isActive: payload.isActive !== false,
      stepsJson: steps,
      updatedAt: new Date(),
    })
    .returning();
  return { ok: true, sequence: mapSequenceRow(created) };
}

export async function recordSequenceRun(id: number, sentDelta: number): Promise<void> {
  await ensureMailMarketingTables();
  await db
    .update(marketingSequences)
    .set({
      sentCount: sql`${marketingSequences.sentCount} + ${Math.max(0, Math.round(sentDelta))}`,
      enrolledCount: sql`GREATEST(${marketingSequences.enrolledCount}, ${Math.max(0, Math.round(sentDelta))})`,
      lastRunAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(marketingSequences.id, id));
}

export async function deleteMarketingSequence(id: number): Promise<boolean> {
  await ensureMailMarketingTables();
  const res = await db
    .delete(marketingSequences)
    .where(eq(marketingSequences.id, id))
    .returning({ id: marketingSequences.id });
  return res.length > 0;
}

export async function getMailMarketingStats(): Promise<MailMarketingStatsDto> {
  await ensureMailMarketingTables();
  const [contacts, memberRows, campaigns, customTplRows, seqRows] = await Promise.all([
    db.select().from(marketingContacts),
    db
      .select({
        isSuspended: users.isSuspended,
        emailNotificationsEnabled: users.emailNotificationsEnabled,
      })
      .from(users),
    db
      .select({
        sentCount: emailCampaigns.sentCount,
        failedCount: emailCampaigns.failedCount,
      })
      .from(emailCampaigns),
    db.select({ id: emailTemplates.id }).from(emailTemplates),
    db.select({ isActive: marketingSequences.isActive }).from(marketingSequences),
  ]);

  const tagCounts = new Map<string, number>();
  let subscribedContacts = 0;
  let unsubscribedContacts = 0;
  for (const c of contacts) {
    if (c.status === 'unsubscribed') unsubscribedContacts += 1;
    else {
      subscribedContacts += 1;
      for (const t of Array.isArray(c.tagsJson) ? c.tagsJson : []) {
        const clean = String(t || '').trim().toLowerCase();
        if (clean) tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
  }

  const totalMembersOptIn = memberRows.filter((u) => !u.isSuspended && u.emailNotificationsEnabled).length;
  const totalEmailsSent = campaigns.reduce((sum, c) => sum + Number(c.sentCount || 0), 0);
  const totalEmailsFailed = campaigns.reduce((sum, c) => sum + Number(c.failedCount || 0), 0);
  const totalAttempts = totalEmailsSent + totalEmailsFailed;
  const deliveryRatePct = totalAttempts > 0 ? Math.round((totalEmailsSent / totalAttempts) * 1000) / 10 : 100;

  return {
    totalContacts: contacts.length,
    subscribedContacts,
    unsubscribedContacts,
    totalMembersOptIn,
    totalCampaigns: campaigns.length,
    totalEmailsSent,
    totalEmailsFailed,
    deliveryRatePct,
    savedTemplatesCount: customTplRows.length,
    activeSequencesCount: seqRows.filter((s) => s.isActive).length,
    availableTags: Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count),
  };
}
