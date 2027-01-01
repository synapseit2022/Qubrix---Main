import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Layers,
  Mail,
  Monitor,
  Palette,
  Paperclip,
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import type {
  AdminUserRecord,
  EmailCampaignDto,
  MailAudienceFilter,
  SmtpSettingsDto,
  SubscriptionPackageDto,
} from '../../types/access.ts';
import type {
  EmailDesignConfigDto,
  EmailHeaderStyle,
  EmailTemplateCategory,
  EmailTemplateDto,
  EmailThemePreset,
  MailMarketingStatsDto,
  MarketingContactDto,
  MarketingSequenceDto,
} from '../../types/mail.ts';

type HubSection = 'composer' | 'templates' | 'design' | 'contacts' | 'pdf' | 'campaigns' | 'smtp';

interface MailMarketingHubProps {
  packages: SubscriptionPackageDto[];
  users: AdminUserRecord[];
  campaigns: EmailCampaignDto[];
  smtpDraft: SmtpSettingsDto | null;
  smtpBusy: string | null;
  onRefreshCampaigns: () => Promise<void>;
  onSendDigest: () => Promise<void>;
  onFeedback: (msg: { type: 'ok' | 'err'; text: string } | null) => void;
  smtpPanelSlot: React.ReactNode;
  initialCustomUserIds?: number[];
}

const THEME_OPTIONS: Array<{
  id: EmailThemePreset;
  name: string;
  desc: string;
  swatchBg: string;
  swatchCard: string;
  swatchAccent: string;
}> = [
  {
    id: 'obsidian',
    name: 'Obsidian Quant',
    desc: 'Deep slate terminal aesthetic with electric sky accents.',
    swatchBg: '#06090F',
    swatchCard: '#0B1019',
    swatchAccent: '#0EA5E9',
  },
  {
    id: 'executive',
    name: 'Executive Light',
    desc: 'Crisp white memo with navy header — ideal for PDF brochures & B2B.',
    swatchBg: '#E2E8F0',
    swatchCard: '#FFFFFF',
    swatchAccent: '#0284C7',
  },
  {
    id: 'emerald',
    name: 'Emerald Signal',
    desc: 'High-contrast dark emerald built for promos & upgrade offers.',
    swatchBg: '#050B08',
    swatchCard: '#0A130F',
    swatchAccent: '#10B981',
  },
  {
    id: 'royal',
    name: 'Royal VIP',
    desc: 'Midnight indigo & gold accents for institutional invitations.',
    swatchBg: '#070612',
    swatchCard: '#0F0D1F',
    swatchAccent: '#F59E0B',
  },
];

const ACCENT_SWATCHES = ['#0EA5E9', '#10B981', '#F59E0B', '#6366F1', '#EC4899', '#14B8A6'];

const CATEGORY_LABELS: Record<EmailTemplateCategory | 'all', string> = {
  all: 'All',
  invitation: 'Invitation',
  brochure: 'PDF Brochure',
  marketing: 'Marketing',
  retention: 'Retention',
  product: 'Product',
  partnership: 'Partnership',
  official: 'Official',
};

const SIMPLE_EMAIL_REGEX = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const MailMarketingHub: React.FC<MailMarketingHubProps> = ({
  packages,
  users,
  campaigns,
  smtpDraft,
  smtpBusy,
  onRefreshCampaigns,
  onSendDigest,
  onFeedback,
  smtpPanelSlot,
  initialCustomUserIds,
}) => {
  const { getToken, user: currentUser } = useAuth();
  const [section, setSection] = useState<HubSection>('composer');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const [design, setDesign] = useState<EmailDesignConfigDto | null>(null);
  const [templates, setTemplates] = useState<EmailTemplateDto[]>([]);
  const [stats, setStats] = useState<MailMarketingStatsDto | null>(null);
  const [sequences, setSequences] = useState<MarketingSequenceDto[]>([]);
  const [contacts, setContacts] = useState<MarketingContactDto[]>([]);
  const [pdfMeta, setPdfMeta] = useState<{
    generatedAt: string;
    packageCount: number;
    featureCount: number;
    byteSize: number;
    filename: string;
  } | null>(null);
  const [publicPdfUrl, setPublicPdfUrl] = useState<string>('');

  // Composer state
  const [composerMode, setComposerMode] = useState<'direct' | 'leads' | 'members'>('direct');
  const [directEmails, setDirectEmails] = useState('');
  const [directName, setDirectName] = useState('');
  const [directReplyTo, setDirectReplyTo] = useState('');
  const [leadAudience, setLeadAudience] = useState<string>('leads_all');
  const [memberAudience, setMemberAudience] = useState<MailAudienceFilter>('all');
  const [customMemberIds, setCustomMemberIds] = useState<number[]>(initialCustomUserIds || []);
  const [respectOptOut, setRespectOptOut] = useState(true);

  const [activeTemplateSlug, setActiveTemplateSlug] = useState<string>('');
  const [subject, setSubject] = useState('');
  const [preheader, setPreheader] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Explore Qubrix Terminal');
  const [ctaPath, setCtaPath] = useState('/?tab=packages');
  const [couponCode, setCouponCode] = useState('QUBRIX25');
  const [discountPct, setDiscountPct] = useState('25%');
  const [themeOverride, setThemeOverride] = useState<EmailThemePreset | ''>('');
  const [attachQubrixPdf, setAttachQubrixPdf] = useState(false);

  const [testSendEmail, setTestSendEmail] = useState('');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewHtml, setPreviewHtml] = useState('');
  const [designPreviewHtml, setDesignPreviewHtml] = useState('');
  const [expandedCampaignId, setExpandedCampaignId] = useState<number | null>(null);

  // Template studio state
  const [templateFilter, setTemplateFilter] = useState<EmailTemplateCategory | 'all'>('all');
  const [editingTpl, setEditingTpl] = useState<{
    slug?: string;
    name: string;
    category: EmailTemplateCategory;
    description: string;
    subject: string;
    preheader: string;
    bodyText: string;
    highlightsText: string;
    ctaLabel: string;
    ctaPath: string;
    themeOverride: EmailThemePreset | '';
    attachQubrixPdf: boolean;
    isBuiltin: boolean;
  } | null>(null);
  const [confirmDeleteTplSlug, setConfirmDeleteTplSlug] = useState<string | null>(null);

  // Contacts state
  const [contactSearch, setContactSearch] = useState('');
  const [contactTagFilter, setContactTagFilter] = useState('all');
  const [contactStatusFilter, setContactStatusFilter] = useState<'all' | 'subscribed' | 'unsubscribed'>('all');
  const [newContact, setNewContact] = useState({ email: '', name: '', company: '', tags: 'prospect' });
  const [bulkRaw, setBulkRaw] = useState('');
  const [bulkTags, setBulkTags] = useState('prospect, launch');
  const [showBulkBox, setShowBulkBox] = useState(false);

  // Sequence state
  const [showSeqForm, setShowSeqForm] = useState(false);
  const [seqDraft, setSeqDraft] = useState({
    name: '',
    description: '',
    targetTag: 'prospect',
    steps: [
      { stepOrder: 1, delayDays: 0, templateSlug: 'what_is_qubrix_pdf' },
      { stepOrder: 2, delayDays: 3, templateSlug: 'invite_subscription' },
    ],
  });
  const [copiedPdfUrl, setCopiedPdfUrl] = useState(false);

  const authedJson = useCallback(
    async (url: string, method = 'GET', body?: unknown) => {
      const token = await getToken();
      if (!token) throw new Error('Admin session missing.');
      const res = await siteFetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as { error?: string }).error || `Request failed (${res.status})`);
      return json;
    },
    [getToken]
  );

  const loadHubOverview = useCallback(async () => {
    setLoading(true);
    try {
      const json = (await authedJson('/api/admin/mail/overview')) as {
        design: EmailDesignConfigDto;
        templates: EmailTemplateDto[];
        stats: MailMarketingStatsDto;
        sequences: MarketingSequenceDto[];
        pdfMeta: typeof pdfMeta;
        publicPdfUrl: string;
      };
      setDesign(json.design);
      setTemplates(json.templates || []);
      setStats(json.stats);
      setSequences(json.sequences || []);
      setPdfMeta(json.pdfMeta || null);
      setPublicPdfUrl(json.publicPdfUrl || `${window.location.origin}/api/public/qubrix-brochure.pdf`);
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load Mail Hub.' });
    } finally {
      setLoading(false);
    }
  }, [authedJson, onFeedback]);

  const loadContacts = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (contactTagFilter !== 'all') params.set('tag', contactTagFilter);
      if (contactStatusFilter !== 'all') params.set('status', contactStatusFilter);
      if (contactSearch.trim()) params.set('q', contactSearch.trim());
      const json = (await authedJson(`/api/admin/mail/contacts?${params.toString()}`)) as {
        contacts: MarketingContactDto[];
        stats: MailMarketingStatsDto;
      };
      setContacts(json.contacts || []);
      if (json.stats) setStats(json.stats);
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load contacts.' });
    }
  }, [authedJson, contactTagFilter, contactStatusFilter, contactSearch, onFeedback]);

  useEffect(() => {
    loadHubOverview();
    loadContacts();
  }, []);

  useEffect(() => {
    if (currentUser?.email && !testSendEmail) setTestSendEmail(currentUser.email);
  }, [currentUser?.email, testSendEmail]);

  useEffect(() => {
    if (initialCustomUserIds && initialCustomUserIds.length > 0) {
      setCustomMemberIds(initialCustomUserIds);
      setComposerMode('members');
      setMemberAudience('custom');
    }
  }, [initialCustomUserIds]);

  // Seed initial composer with the Subscription Invitation template once loaded
  useEffect(() => {
    if (!subject && !bodyText && templates.length > 0) {
      const starter =
        templates.find((t) => t.slug === 'invite_subscription') || templates[0];
      if (starter) applyTemplateToComposer(starter, false);
    }
  }, [templates]);

  useEffect(() => {
    if (section === 'contacts') loadContacts();
  }, [section, contactTagFilter, contactStatusFilter]);

  const applyTemplateToComposer = (tpl: EmailTemplateDto, switchTab = true) => {
    setActiveTemplateSlug(tpl.slug);
    setSubject(tpl.subject);
    setPreheader(tpl.preheader || '');
    setBodyText(tpl.bodyText);
    setHighlightsText((tpl.highlights || []).join('\n'));
    setCtaLabel(tpl.ctaLabel || 'Open Qubrix Terminal');
    setCtaPath(tpl.ctaPath || '/?tab=packages');
    setThemeOverride(tpl.themeOverride || '');
    setAttachQubrixPdf(Boolean(tpl.attachQubrixPdf));
    if (switchTab) setSection('composer');
  };

  const highlightsList = useMemo(
    () => highlightsText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
    [highlightsText]
  );

  // Debounced live HTML preview for Composer
  useEffect(() => {
    if (section !== 'composer') return;
    const timer = window.setTimeout(async () => {
      try {
        const res = (await authedJson('/api/admin/mail/preview', 'POST', {
          subject,
          preheader,
          bodyText,
          highlights: highlightsList,
          ctaLabel,
          ctaPath,
          couponCode,
          discountPct,
          themeOverride: themeOverride || null,
          attachQubrixPdf,
          recipientName: directName || 'Alex Morgan',
          recipientEmail:
            composerMode === 'direct'
              ? directEmails.split(/[\s,;]+/).find((e) => e.includes('@')) || 'partner@company.com'
              : 'member@qubrix.app',
          packageSlug: composerMode === 'members' ? 'pro' : 'external',
          isExternalRecipient: composerMode !== 'members',
        })) as { html?: string };
        if (res.html) setPreviewHtml(res.html);
      } catch {
        // non-fatal preview refresh
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [
    section,
    subject,
    preheader,
    bodyText,
    highlightsList,
    ctaLabel,
    ctaPath,
    couponCode,
    discountPct,
    themeOverride,
    attachQubrixPdf,
    directName,
    directEmails,
    composerMode,
    design,
  ]);

  // Live preview for Brand Design tab
  useEffect(() => {
    if (section !== 'design' || !design) return;
    const timer = window.setTimeout(async () => {
      try {
        const sample = templates.find((t) => t.slug === 'what_is_qubrix_pdf') || templates[0];
        const res = (await authedJson('/api/admin/mail/preview', 'POST', {
          subject: sample?.subject || 'What Is Qubrix? — Platform Overview',
          preheader: sample?.preheader || 'Your complete overview of Qubrix by Zorted Labs.',
          bodyText:
            sample?.bodyText ||
            'Hello {{name}},\n\nPreview your global SMTP brand theme, header style, accent color, and footer links in real time.',
          highlights: sample?.highlights || [
            'Multi-Timeframe Consensus Engine',
            'Automated 24/7 Telegram Signal Broadcasts',
            'Custom Subscription Tiers & PDF Brochure',
          ],
          ctaLabel: design.defaultCtaLabel || 'Open Qubrix Terminal',
          ctaPath: '/?tab=packages',
          attachQubrixPdf: true,
          designOverride: design,
        })) as { html?: string };
        if (res.html) setDesignPreviewHtml(res.html);
      } catch {
        // ignore preview errors
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [section, design, templates]);

  const parsedDirect = useMemo(() => {
    const tokens = directEmails.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
    const valid: string[] = [];
    const invalid: string[] = [];
    const seen = new Set<string>();
    for (const t of tokens) {
      if (!SIMPLE_EMAIL_REGEX.test(t)) invalid.push(t);
      else if (!seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase());
        valid.push(t.toLowerCase());
      }
    }
    return { valid, invalid };
  }, [directEmails]);

  const eligibleMemberCount = useMemo(() => {
    return users.filter((u) => {
      if (memberAudience === 'custom') return customMemberIds.includes(u.id);
      if (respectOptOut && !u.emailNotificationsEnabled) return false;
      if (memberAudience === 'all' || memberAudience === 'active') return !u.isSuspended;
      if (memberAudience === 'apptesters') return !u.isSuspended && u.role === 'apptester';
      if (memberAudience === 'admins') return u.role === 'admin';
      const slug = memberAudience.startsWith('package:')
        ? memberAudience.slice('package:'.length)
        : memberAudience;
      return !u.isSuspended && u.packageSlug === slug;
    }).length;
  }, [users, memberAudience, customMemberIds, respectOptOut]);

  const eligibleLeadCount = useMemo(() => {
    if (!stats) return 0;
    if (leadAudience === 'leads_all') return stats.subscribedContacts;
    const tag = leadAudience.startsWith('leads_tag:') ? leadAudience.slice('leads_tag:'.length) : '';
    return stats.availableTags.find((t) => t.tag === tag)?.count || 0;
  }, [stats, leadAudience]);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !bodyText.trim()) {
      onFeedback({ type: 'err', text: 'Enter both an email subject and message body.' });
      return;
    }
    setBusy('dispatch');
    onFeedback(null);
    try {
      const commonPayload = {
        subject: subject.trim(),
        preheader: preheader.trim(),
        bodyText: bodyText.trim(),
        highlights: highlightsList,
        ctaLabel: ctaLabel.trim(),
        ctaPath: ctaPath.trim(),
        couponCode: couponCode.trim(),
        discountPct: discountPct.trim(),
        themeOverride: themeOverride || null,
        attachQubrixPdf,
        templateSlug: activeTemplateSlug || undefined,
      };
      let res: { ok?: boolean; campaign?: EmailCampaignDto; error?: string };
      if (composerMode === 'direct') {
        if (parsedDirect.valid.length === 0) throw new Error('Enter at least one valid email address.');
        res = (await authedJson('/api/admin/mail/send-direct', 'POST', {
          ...commonPayload,
          toEmails: directEmails.trim(),
          recipientName: directName.trim() || undefined,
          replyTo: directReplyTo.trim() || undefined,
        })) as typeof res;
      } else {
        const audienceFilter = composerMode === 'leads' ? leadAudience : memberAudience;
        res = (await authedJson('/api/admin/mail/send', 'POST', {
          ...commonPayload,
          audienceFilter,
          customUserIds: composerMode === 'members' && memberAudience === 'custom' ? customMemberIds : undefined,
          respectOptOut,
        })) as typeof res;
      }

      await Promise.all([onRefreshCampaigns(), loadHubOverview(), loadContacts()]);
      if (res.campaign) {
        setExpandedCampaignId(res.campaign.id);
        onFeedback({
          type: res.campaign.status === 'failed' ? 'err' : 'ok',
          text:
            res.campaign.status === 'failed'
              ? res.error || 'Email delivery failed.'
              : `Campaign dispatched: ${res.campaign.sentCount}/${res.campaign.recipientCount} delivered${attachQubrixPdf ? ' with Qubrix PDF attached' : ''}.`,
        });
      }
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to send email.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSendTestTemplate = async () => {
    if (!testSendEmail.trim()) {
      onFeedback({ type: 'err', text: 'Enter a recipient address for the test email.' });
      return;
    }
    setBusy('test_tpl');
    try {
      const res = (await authedJson('/api/admin/mail/send-test-template', 'POST', {
        toEmail: testSendEmail.trim(),
        subject,
        preheader,
        bodyText,
        highlights: highlightsList,
        ctaLabel,
        ctaPath,
        couponCode,
        discountPct,
        themeOverride: themeOverride || null,
        attachQubrixPdf,
      })) as { message?: string };
      onFeedback({ type: 'ok', text: res.message || `Test email sent to ${testSendEmail}.` });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Test send failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveDesign = async () => {
    if (!design) return;
    setBusy('save_design');
    try {
      const updated = (await authedJson('/api/admin/mail/design', 'PUT', design)) as EmailDesignConfigDto;
      setDesign(updated);
      onFeedback({ type: 'ok', text: 'SMTP email brand design saved for all outbound templates.' });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save design.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTpl) return;
    setBusy('save_tpl');
    try {
      const res = (await authedJson('/api/admin/mail/templates', 'POST', {
        slug: editingTpl.slug,
        name: editingTpl.name,
        category: editingTpl.category,
        description: editingTpl.description,
        subject: editingTpl.subject,
        preheader: editingTpl.preheader,
        bodyText: editingTpl.bodyText,
        highlights: editingTpl.highlightsText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
        ctaLabel: editingTpl.ctaLabel,
        ctaPath: editingTpl.ctaPath,
        themeOverride: editingTpl.themeOverride || null,
        attachQubrixPdf: editingTpl.attachQubrixPdf,
      })) as { templates: EmailTemplateDto[] };
      setTemplates(res.templates || []);
      setEditingTpl(null);
      await loadHubOverview();
      onFeedback({ type: 'ok', text: 'Email template saved.' });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save template.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteTemplate = async (slug: string) => {
    setBusy(`del_tpl_${slug}`);
    try {
      const res = (await authedJson(`/api/admin/mail/templates/${encodeURIComponent(slug)}`, 'DELETE')) as {
        templates: EmailTemplateDto[];
        resetBuiltin?: boolean;
      };
      setTemplates(res.templates || []);
      setConfirmDeleteTplSlug(null);
      onFeedback({
        type: 'ok',
        text: res.resetBuiltin ? 'Built-in template reset to default.' : 'Custom template deleted.',
      });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('add_contact');
    try {
      const res = (await authedJson('/api/admin/mail/contacts', 'POST', {
        email: newContact.email,
        name: newContact.name,
        company: newContact.company,
        tags: newContact.tags,
      })) as { stats: MailMarketingStatsDto };
      setNewContact({ email: '', name: '', company: '', tags: 'prospect' });
      if (res.stats) setStats(res.stats);
      await loadContacts();
      onFeedback({ type: 'ok', text: 'Marketing contact saved.' });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not add contact.' });
    } finally {
      setBusy(null);
    }
  };

  const handleBulkImport = async () => {
    if (!bulkRaw.trim()) return;
    setBusy('bulk_import');
    try {
      const res = (await authedJson('/api/admin/mail/contacts/bulk', 'POST', {
        rawText: bulkRaw,
        defaultTags: bulkTags,
      })) as { added: number; skipped: number; invalid: number; stats: MailMarketingStatsDto };
      if (res.stats) setStats(res.stats);
      setBulkRaw('');
      setShowBulkBox(false);
      await loadContacts();
      onFeedback({
        type: 'ok',
        text: `Imported ${res.added} new contacts (${res.skipped} skipped, ${res.invalid} invalid).`,
      });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Bulk import failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSyncMembers = async () => {
    setBusy('sync_members');
    try {
      const res = (await authedJson('/api/admin/mail/contacts/import-members', 'POST', {
        tierFilter: 'all',
      })) as { added: number; skipped: number; stats: MailMarketingStatsDto };
      if (res.stats) setStats(res.stats);
      await loadContacts();
      onFeedback({
        type: 'ok',
        text: `Synced opted-in members: ${res.added} added, ${res.skipped} already listed or opted out.`,
      });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Member sync failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleToggleContact = async (c: MarketingContactDto) => {
    try {
      const next = c.status === 'subscribed' ? 'unsubscribed' : 'subscribed';
      const res = (await authedJson(`/api/admin/mail/contacts/${c.id}`, 'PATCH', { status: next })) as {
        stats: MailMarketingStatsDto;
      };
      if (res.stats) setStats(res.stats);
      await loadContacts();
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Status update failed.' });
    }
  };

  const handleDeleteContact = async (id: number) => {
    try {
      const res = (await authedJson(`/api/admin/mail/contacts/${id}`, 'DELETE')) as {
        stats: MailMarketingStatsDto;
      };
      if (res.stats) setStats(res.stats);
      await loadContacts();
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
    }
  };

  const handleSaveSequence = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('save_seq');
    try {
      const res = (await authedJson('/api/admin/mail/sequences', 'POST', seqDraft)) as {
        sequences: MarketingSequenceDto[];
      };
      setSequences(res.sequences || []);
      setShowSeqForm(false);
      onFeedback({ type: 'ok', text: 'Marketing sequence saved.' });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save sequence.' });
    } finally {
      setBusy(null);
    }
  };

  const handleRunSequenceStep = async (seqId: number, stepOrder: number) => {
    setBusy(`run_seq_${seqId}_${stepOrder}`);
    try {
      const res = (await authedJson(`/api/admin/mail/sequences/${seqId}/run-step`, 'POST', {
        stepOrder,
        couponCode,
        discountPct,
      })) as { campaign?: EmailCampaignDto; sequences?: MarketingSequenceDto[]; error?: string };
      if (res.sequences) setSequences(res.sequences);
      await Promise.all([onRefreshCampaigns(), loadHubOverview()]);
      onFeedback({
        type: res.campaign?.status === 'failed' ? 'err' : 'ok',
        text: res.campaign
          ? `Sequence step ${stepOrder} sent: ${res.campaign.sentCount}/${res.campaign.recipientCount} delivered.`
          : res.error || 'Sequence step executed.',
      });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to run sequence step.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteSequence = async (seqId: number) => {
    try {
      const res = (await authedJson(`/api/admin/mail/sequences/${seqId}`, 'DELETE')) as {
        sequences: MarketingSequenceDto[];
      };
      setSequences(res.sequences || []);
      onFeedback({ type: 'ok', text: 'Sequence removed.' });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete sequence.' });
    }
  };

  const handleDownloadPdf = async (refresh = false) => {
    setBusy('pdf_dl');
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/admin/mail/qubrix-pdf?download=1${refresh ? '&refresh=1' : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to download PDF brochure.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = pdfMeta?.filename || 'Qubrix-Platform-Overview.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      if (refresh) await loadHubOverview();
      onFeedback({ type: 'ok', text: 'Downloaded latest "What Is Qubrix?" Platform Overview PDF.' });
    } catch (err) {
      onFeedback({ type: 'err', text: err instanceof Error ? err.message : 'PDF download failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleCopyPdfUrl = async () => {
    try {
      await navigator.clipboard.writeText(publicPdfUrl);
      setCopiedPdfUrl(true);
      window.setTimeout(() => setCopiedPdfUrl(false), 2000);
    } catch {
      onFeedback({ type: 'err', text: 'Could not copy link automatically.' });
    }
  };

  const filteredTemplates = useMemo(() => {
    if (templateFilter === 'all') return templates;
    return templates.filter((t) => t.category === templateFilter);
  }, [templates, templateFilter]);

  const navTabs: Array<{ id: HubSection; label: string; icon: React.ReactNode; badge?: string }> = [
    { id: 'composer', label: 'Campaign Composer', icon: <Send className="w-3.5 h-3.5" /> },
    {
      id: 'templates',
      label: 'Templates',
      icon: <Layers className="w-3.5 h-3.5" />,
      badge: String(templates.length || 11),
    },
    { id: 'design', label: 'SMTP Design', icon: <Palette className="w-3.5 h-3.5" /> },
    {
      id: 'contacts',
      label: 'Leads & Funnels',
      icon: <Users className="w-3.5 h-3.5" />,
      badge: stats ? String(stats.subscribedContacts) : undefined,
    },
    { id: 'pdf', label: 'Qubrix PDF', icon: <FileText className="w-3.5 h-3.5" /> },
    {
      id: 'campaigns',
      label: 'Logs',
      icon: <Mail className="w-3.5 h-3.5" />,
      badge: String(campaigns.length),
    },
    {
      id: 'smtp',
      label: 'SMTP Server',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
      badge: smtpDraft?.enabled ? 'ON' : 'OFF',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Marketing KPI Ribbon */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
        {[
          { label: 'Marketing Leads', value: stats?.subscribedContacts ?? 0, sub: `${stats?.totalContacts ?? 0} total`, color: 'text-sky-300' },
          { label: 'Opted-In Members', value: stats?.totalMembersOptIn ?? 0, sub: 'active accounts', color: 'text-emerald-300' },
          { label: 'Emails Delivered', value: stats?.totalEmailsSent ?? 0, sub: `${stats?.deliveryRatePct ?? 100}% rate`, color: 'text-indigo-300' },
          { label: 'Email Templates', value: templates.length, sub: `${stats?.savedTemplatesCount ?? 0} custom`, color: 'text-amber-300' },
          { label: 'Drip Sequences', value: stats?.activeSequencesCount ?? 0, sub: `${sequences.length} total`, color: 'text-cyan-300' },
          {
            label: 'SMTP Status',
            value: smtpDraft?.enabled ? (smtpDraft.lastTestStatus === 'ok' ? 'VERIFIED' : 'ENABLED') : 'OFF',
            sub: smtpDraft?.host || 'not configured',
            color: smtpDraft?.enabled ? 'text-emerald-300' : 'text-rose-300',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="p-3.5 rounded-xl qb-panel space-y-1">
            <div className="text-[11px] text-slate-400 font-medium truncate">{kpi.label}</div>
            <div className={`text-lg font-mono font-bold tabular-nums ${kpi.color}`}>{kpi.value}</div>
            <div className="text-[10px] font-mono text-slate-500 truncate">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-1.5 rounded-xl bg-[#080C14] border border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-1">
          {navTabs.map((t) => {
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/20 border border-sky-400/40 text-sky-200'
                    : 'border border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                }`}
              >
                {t.icon}
                {t.label}
                {t.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      active ? 'bg-sky-400/20 text-sky-100' : 'bg-white/[0.06] text-slate-400'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={Boolean(smtpBusy)}
            onClick={onSendDigest}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3" />
            {smtpBusy === 'send_digest' ? 'Sending...' : 'Send Digest'}
          </button>
          <button
            type="button"
            onClick={() => {
              loadHubOverview();
              loadContacts();
              onRefreshCampaigns();
            }}
            className="p-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-white"
            title="Refresh Mail Studio"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* SECTION 1: CAMPAIGN COMPOSER + LIVE HTML PREVIEW */}
      {section === 'composer' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Composer Form */}
          <form onSubmit={handleDispatch} className="xl:col-span-6 p-5 rounded-xl qb-panel space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-sky-400" />
                  Marketing &amp; SMTP Campaign Composer
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Send designed HTML invitations, promos, or Qubrix PDF brochures to leads, members, or any email.
                </p>
              </div>
              {activeTemplateSlug && (
                <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 font-mono text-[10px] text-sky-200">
                  {activeTemplateSlug}
                </span>
              )}
            </div>

            {/* Audience Mode Switcher */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#080C14] border border-white/[0.08]">
              {[
                { id: 'direct', label: `Direct (${parsedDirect.valid.length})` },
                { id: 'leads', label: `Leads (${eligibleLeadCount})` },
                { id: 'members', label: `Members (${eligibleMemberCount})` },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setComposerMode(m.id as 'direct' | 'leads' | 'members')}
                  className={`px-2 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    composerMode === m.id
                      ? 'bg-sky-500/20 border border-sky-400/40 text-sky-200'
                      : 'border border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Audience Specific Inputs */}
            {composerMode === 'direct' && (
              <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-2.5">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    Recipient Email(s) <span className="text-slate-500 font-mono text-[10px]">(comma-separated, max 25)</span>
                  </label>
                  <input
                    type="text"
                    value={directEmails}
                    onChange={(e) => setDirectEmails(e.target.value)}
                    placeholder="prospect@company.com, partner@desk.io"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/70"
                  />
                  {parsedDirect.invalid.length > 0 && (
                    <div className="mt-1 text-[10px] font-mono text-rose-300">
                      Invalid: {parsedDirect.invalid.slice(0, 3).join(', ')}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={directName}
                    onChange={(e) => setDirectName(e.target.value)}
                    placeholder="Recipient Name (for {{name}})"
                    className="px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 placeholder:text-slate-600"
                  />
                  <input
                    type="email"
                    value={directReplyTo}
                    onChange={(e) => setDirectReplyTo(e.target.value)}
                    placeholder="Reply-To override (optional)"
                    className="px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100 placeholder:text-slate-600"
                  />
                </div>
              </div>
            )}

            {composerMode === 'leads' && (
              <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-300 font-medium">Select Lead List / Tag</span>
                  <button
                    type="button"
                    onClick={() => setSection('contacts')}
                    className="text-[11px] text-sky-400 hover:text-sky-300"
                  >
                    + Manage Leads
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLeadAudience('leads_all')}
                    className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                      leadAudience === 'leads_all'
                        ? 'border-sky-400/45 bg-sky-500/20 text-sky-200'
                        : 'border-white/[0.1] bg-[#06090F] text-slate-300'
                    }`}
                  >
                    All Subscribed ({stats?.subscribedContacts ?? 0})
                  </button>
                  {(stats?.availableTags || []).map((t) => {
                    const key = `leads_tag:${t.tag}`;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setLeadAudience(key)}
                        className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                          leadAudience === key
                            ? 'border-sky-400/45 bg-sky-500/20 text-sky-200'
                            : 'border-white/[0.1] bg-[#06090F] text-slate-300'
                        }`}
                      >
                        #{t.tag} ({t.count})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {composerMode === 'members' && (
              <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-300 font-medium">Target Member Segment</span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={respectOptOut}
                      onChange={(e) => setRespectOptOut(e.target.checked)}
                      className="accent-sky-500"
                    />
                    Respect opt-outs
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all', label: 'All Active' },
                    ...packages.map((p) => ({ id: `package:${p.slug}`, label: p.name })),
                    { id: 'apptesters', label: 'AppTesters' },
                    { id: 'admins', label: 'Admins' },
                    { id: 'custom', label: `Custom (${customMemberIds.length})` },
                  ].map((aud) => (
                    <button
                      key={aud.id}
                      type="button"
                      onClick={() => setMemberAudience(aud.id)}
                      className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                        memberAudience === aud.id
                          ? 'border-sky-400/45 bg-sky-500/20 text-sky-200'
                          : 'border-white/[0.1] bg-[#06090F] text-slate-300'
                      }`}
                    >
                      {aud.label}
                    </button>
                  ))}
                </div>
                {memberAudience === 'custom' && (
                  <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
                    {users.map((u) => {
                      const checked = customMemberIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`px-2 py-1 rounded border text-[11px] flex items-center gap-2 cursor-pointer ${
                            checked
                              ? 'border-sky-400/35 bg-sky-500/10 text-slate-100'
                              : 'border-white/[0.06] bg-[#06090F] text-slate-400'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setCustomMemberIds((prev) =>
                                e.target.checked ? Array.from(new Set([...prev, u.id])) : prev.filter((id) => id !== u.id)
                              )
                            }
                            className="accent-sky-500"
                          />
                          <span className="truncate font-mono">{u.email}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Quick Template Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-medium">Load Template</span>
                <button
                  type="button"
                  onClick={() => setSection('templates')}
                  className="text-[11px] text-sky-400 hover:text-sky-300"
                >
                  Browse All ({templates.length}) →
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'invite_subscription',
                  'what_is_qubrix_pdf',
                  'promo_limited_offer',
                  'vip_institutional_invite',
                  'telegram_signals_promo',
                  'partner_agency_outreach',
                ]
                  .map((slug) => templates.find((t) => t.slug === slug))
                  .filter((t): t is EmailTemplateDto => Boolean(t))
                  .map((tpl) => (
                    <button
                      key={tpl.slug}
                      type="button"
                      onClick={() => applyTemplateToComposer(tpl, false)}
                      className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors ${
                        activeTemplateSlug === tpl.slug
                          ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                          : 'border-white/[0.1] bg-[#080C14] text-slate-300 hover:text-white'
                      }`}
                    >
                      {tpl.attachQubrixPdf ? '📎 ' : ''}
                      {tpl.name.replace(' (+ Platform PDF)', ' + PDF')}
                    </button>
                  ))}
              </div>
            </div>

            {/* Subject & Preheader */}
            <div className="space-y-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Email Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={200}
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 focus:outline-none focus:border-sky-400/70"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Inbox Preview Text (Preheader)</label>
                <input
                  type="text"
                  value={preheader}
                  onChange={(e) => setPreheader(e.target.value)}
                  placeholder="Short line shown next to the subject in Gmail/Apple Mail..."
                  maxLength={180}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-200 placeholder:text-slate-600"
                />
              </div>
            </div>

            {/* Body + Variable chips */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label className="text-slate-400">Message Body</label>
                <div className="flex flex-wrap gap-1">
                  {['{{name}}', '{{package}}', '{{coupon_code}}', '{{discount_pct}}', '{{pdf_url}}', '{{app_url}}'].map(
                    (tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => setBodyText((p) => `${p}${p && !p.endsWith(' ') && !p.endsWith('\n') ? ' ' : ''}${tok}`)}
                        className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.1] font-mono text-[10px] text-sky-300 hover:bg-sky-500/15"
                      >
                        {tok}
                      </button>
                    )
                  )}
                </div>
              </div>
              <textarea
                rows={7}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 leading-relaxed focus:outline-none focus:border-sky-400/70"
              />
            </div>

            {/* Highlights Checklist */}
            <div>
              <label className="block text-slate-400 mb-1">
                Key Highlights Box <span className="text-slate-500 text-[10px]">(one bullet per line, optional)</span>
              </label>
              <textarea
                rows={3}
                value={highlightsText}
                onChange={(e) => setHighlightsText(e.target.value)}
                placeholder={'Multi-Timeframe Consensus Engine\nAutomated 24/7 Telegram Signals\nEntry, TP1, TP2 & SL on every setup'}
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100 placeholder:text-slate-600 leading-relaxed"
              />
            </div>

            {/* CTA, Theme, Promo Tokens */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Button Label (CTA)</label>
                <input
                  type="text"
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Button URL or App Path</label>
                <input
                  type="text"
                  value={ctaPath}
                  onChange={(e) => setCtaPath(e.target.value)}
                  placeholder="/?tab=packages"
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Coupon Code (&#123;&#123;coupon_code&#125;&#125;)</label>
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Discount Label (&#123;&#123;discount_pct&#125;&#125;)</label>
                <input
                  type="text"
                  value={discountPct}
                  onChange={(e) => setDiscountPct(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                />
              </div>
            </div>

            {/* Theme override & PDF Attachment toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
              <div>
                <label className="block text-slate-400 mb-1">Email Theme Override</label>
                <select
                  value={themeOverride}
                  onChange={(e) => setThemeOverride(e.target.value as EmailThemePreset | '')}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                >
                  <option value="">Use Brand Default ({design?.themePreset || 'obsidian'})</option>
                  {THEME_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="mt-4 flex items-center gap-2.5 p-2.5 rounded-lg bg-[#080C14] border border-sky-400/25 cursor-pointer hover:border-sky-400/50">
                <input
                  type="checkbox"
                  checked={attachQubrixPdf}
                  onChange={(e) => setAttachQubrixPdf(e.target.checked)}
                  className="accent-sky-500"
                />
                <div className="min-w-0">
                  <div className="font-semibold text-sky-200 flex items-center gap-1">
                    <Paperclip className="w-3 h-3" /> Attach Qubrix PDF Brochure
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    Auto-attaches "What Is Qubrix?" multi-page PDF
                  </div>
                </div>
              </label>
            </div>

            {/* Send Test Row */}
            <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.08] flex flex-wrap items-center gap-2">
              <input
                type="email"
                value={testSendEmail}
                onChange={(e) => setTestSendEmail(e.target.value)}
                placeholder="test@yourdomain.com"
                className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
              />
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={handleSendTestTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 font-semibold whitespace-nowrap disabled:opacity-50"
              >
                <Eye className="w-3.5 h-3.5" />
                {busy === 'test_tpl' ? 'Sending...' : 'Send Test Copy'}
              </button>
            </div>

            {/* Main Dispatch Button */}
            <button
              type="submit"
              disabled={
                Boolean(busy) ||
                (composerMode === 'direct' && (parsedDirect.valid.length === 0 || parsedDirect.invalid.length > 0)) ||
                (composerMode === 'leads' && eligibleLeadCount === 0) ||
                (composerMode === 'members' && eligibleMemberCount === 0)
              }
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {busy === 'dispatch'
                ? 'Dispatching Campaign...'
                : composerMode === 'direct'
                ? `Send Direct Email (${parsedDirect.valid.length})${attachQubrixPdf ? ' + PDF' : ''}`
                : composerMode === 'leads'
                ? `Launch Campaign to ${eligibleLeadCount} Lead${eligibleLeadCount === 1 ? '' : 's'}${attachQubrixPdf ? ' + PDF' : ''}`
                : `Broadcast to ${eligibleMemberCount} Member${eligibleMemberCount === 1 ? '' : 's'}${attachQubrixPdf ? ' + PDF' : ''}`}
            </button>
          </form>

          {/* Right Live Sandboxed HTML Preview */}
          <div className="xl:col-span-6 p-4 rounded-xl qb-panel space-y-3 xl:sticky xl:top-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
              <div>
                <h4 className="text-xs font-semibold text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                  Live Rendered SMTP HTML Preview
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[360px]">
                  Subject: <span className="text-slate-200">{subject || '(Empty)'}</span>
                </p>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#080C14] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={`p-1.5 rounded ${previewViewport === 'desktop' ? 'bg-sky-500/20 text-sky-200' : 'text-slate-400'}`}
                  title="Desktop View"
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={`p-1.5 rounded ${previewViewport === 'mobile' ? 'bg-sky-500/20 text-sky-200' : 'text-slate-400'}`}
                  title="Mobile View"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex justify-center rounded-lg bg-[#04060A] border border-white/[0.06] p-2">
              <iframe
                title="Live SMTP Email Preview"
                sandbox=""
                srcDoc={previewHtml}
                style={{ width: previewViewport === 'mobile' ? '375px' : '100%', height: '650px' }}
                className="rounded-lg border border-white/[0.08] bg-[#06090F] transition-all"
              />
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: TEMPLATE STUDIO (11 BUILT-IN + CUSTOM CRUD) */}
      {section === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CATEGORY_LABELS) as Array<EmailTemplateCategory | 'all'>).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTemplateFilter(cat)}
                  className={`px-3 py-1 rounded-lg border text-xs font-medium ${
                    templateFilter === cat
                      ? 'border-sky-400/45 bg-sky-500/20 text-sky-200'
                      : 'border-white/[0.1] bg-[#080C14] text-slate-300 hover:text-white'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setEditingTpl({
                  name: '',
                  category: 'marketing',
                  description: '',
                  subject: '',
                  preheader: '',
                  bodyText: 'Hello {{name}},\n\nWrite your message here...\n\nExplore plans: {{app_url}}',
                  highlightsText: '',
                  ctaLabel: 'Open Qubrix Terminal',
                  ctaPath: '/?tab=packages',
                  themeOverride: '',
                  attachQubrixPdf: false,
                  isBuiltin: false,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white text-xs font-semibold hover:from-sky-400 hover:to-indigo-500"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Custom Template
            </button>
          </div>

          {editingTpl && (
            <form onSubmit={handleSaveTemplate} className="p-5 rounded-xl qb-panel border border-sky-400/35 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
                <h4 className="text-sm font-semibold text-slate-100">
                  {editingTpl.slug ? `Edit Template: ${editingTpl.name}` : 'New Custom Email Template'}
                </h4>
                <button type="button" onClick={() => setEditingTpl(null)} className="text-slate-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Template Name</label>
                  <input
                    required
                    value={editingTpl.name}
                    onChange={(e) => setEditingTpl((p) => (p ? { ...p, name: e.target.value } : p))}
                    placeholder="Spring Promo Invitation"
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Category</label>
                  <select
                    value={editingTpl.category}
                    onChange={(e) =>
                      setEditingTpl((p) => (p ? { ...p, category: e.target.value as EmailTemplateCategory } : p))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  >
                    {(Object.keys(CATEGORY_LABELS).filter((k) => k !== 'all') as EmailTemplateCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Theme Override</label>
                  <select
                    value={editingTpl.themeOverride}
                    onChange={(e) =>
                      setEditingTpl((p) => (p ? { ...p, themeOverride: e.target.value as EmailThemePreset | '' } : p))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  >
                    <option value="">Default Brand Theme</option>
                    {THEME_OPTIONS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Subject</label>
                  <input
                    required
                    value={editingTpl.subject}
                    onChange={(e) => setEditingTpl((p) => (p ? { ...p, subject: e.target.value } : p))}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Preheader</label>
                  <input
                    value={editingTpl.preheader}
                    onChange={(e) => setEditingTpl((p) => (p ? { ...p, preheader: e.target.value } : p))}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Body Copy</label>
                <textarea
                  required
                  rows={6}
                  value={editingTpl.bodyText}
                  onChange={(e) => setEditingTpl((p) => (p ? { ...p, bodyText: e.target.value } : p))}
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Highlights (one per line)</label>
                <textarea
                  rows={3}
                  value={editingTpl.highlightsText}
                  onChange={(e) => setEditingTpl((p) => (p ? { ...p, highlightsText: e.target.value } : p))}
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-slate-400 mb-1">CTA Label</label>
                  <input
                    value={editingTpl.ctaLabel}
                    onChange={(e) => setEditingTpl((p) => (p ? { ...p, ctaLabel: e.target.value } : p))}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">CTA Link/Path</label>
                  <input
                    value={editingTpl.ctaPath}
                    onChange={(e) => setEditingTpl((p) => (p ? { ...p, ctaPath: e.target.value } : p))}
                    className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                  />
                </div>
                <label className="flex items-center gap-2 p-2 rounded-lg bg-[#080C14] border border-white/[0.1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingTpl.attachQubrixPdf}
                    onChange={(e) => setEditingTpl((p) => (p ? { ...p, attachQubrixPdf: e.target.checked } : p))}
                    className="accent-sky-500"
                  />
                  <span className="text-sky-200 font-medium">Auto-Attach Qubrix PDF</span>
                </label>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTpl(null)}
                  className="px-3 py-1.5 rounded-lg border border-white/[0.12] text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busy)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-semibold"
                >
                  <Save className="w-3.5 h-3.5" /> Save Template
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredTemplates.map((tpl) => {
              const isCustom = !tpl.isBuiltin;
              return (
                <div key={tpl.slug} className="p-4 rounded-xl qb-panel flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-slate-100 leading-snug">{tpl.name}</h4>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 text-[10px] font-mono text-sky-200 uppercase">
                            {CATEGORY_LABELS[tpl.category]}
                          </span>
                          {tpl.attachQubrixPdf && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-mono text-emerald-200">
                              + PDF
                            </span>
                          )}
                          {tpl.themeOverride && (
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.1] text-[10px] font-mono text-slate-300 uppercase">
                              {tpl.themeOverride}
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-[10px] font-mono text-slate-400">
                            {isCustom ? 'Custom' : 'Built-in'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-2">{tpl.description || tpl.subject}</p>
                    <div className="p-2.5 rounded-lg bg-[#070B12] border border-white/[0.06] text-[11px] font-mono text-slate-300 truncate">
                      {tpl.subject}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => applyTemplateToComposer(tpl, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-xs font-semibold text-sky-200 hover:bg-sky-500/30"
                    >
                      <Send className="w-3 h-3" /> Use in Composer
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingTpl({
                            slug: tpl.slug,
                            name: tpl.name,
                            category: tpl.category,
                            description: tpl.description,
                            subject: tpl.subject,
                            preheader: tpl.preheader,
                            bodyText: tpl.bodyText,
                            highlightsText: (tpl.highlights || []).join('\n'),
                            ctaLabel: tpl.ctaLabel,
                            ctaPath: tpl.ctaPath,
                            themeOverride: tpl.themeOverride || '',
                            attachQubrixPdf: tpl.attachQubrixPdf,
                            isBuiltin: tpl.isBuiltin,
                          })
                        }
                        className="p-1.5 rounded border border-white/[0.1] text-slate-300 hover:text-white"
                        title="Edit template"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingTpl({
                            slug: undefined,
                            name: `${tpl.name} (Copy)`,
                            category: tpl.category,
                            description: tpl.description,
                            subject: tpl.subject,
                            preheader: tpl.preheader,
                            bodyText: tpl.bodyText,
                            highlightsText: (tpl.highlights || []).join('\n'),
                            ctaLabel: tpl.ctaLabel,
                            ctaPath: tpl.ctaPath,
                            themeOverride: tpl.themeOverride || '',
                            attachQubrixPdf: tpl.attachQubrixPdf,
                            isBuiltin: false,
                          })
                        }
                        className="p-1.5 rounded border border-white/[0.1] text-slate-300 hover:text-white"
                        title="Duplicate template"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {isCustom &&
                        (confirmDeleteTplSlug === tpl.slug ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(tpl.slug)}
                            className="px-2 py-1 rounded bg-rose-500/20 border border-rose-400/40 text-[10px] font-semibold text-rose-200"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTplSlug(tpl.slug)}
                            className="p-1.5 rounded border border-rose-400/25 text-rose-300 hover:bg-rose-500/15"
                            title="Delete custom template"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 3: SMTP BRAND DESIGN STUDIO */}
      {section === 'design' && design && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-5 p-5 rounded-xl qb-panel space-y-4 text-xs">
            <div className="border-b border-white/[0.07] pb-3">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Palette className="w-4 h-4 text-sky-400" />
                Global SMTP Email Design &amp; Branding
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Customize the look of all outgoing emails, newsletters, invitations, and transactional notices.
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-slate-300 font-medium">Theme Preset</div>
              <div className="grid grid-cols-2 gap-2">
                {THEME_OPTIONS.map((t) => {
                  const active = design.themePreset === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDesign((p) => (p ? { ...p, themePreset: t.id, accentColor: t.swatchAccent } : p))}
                      className={`p-3 rounded-lg border text-left space-y-1.5 transition-colors ${
                        active ? 'border-sky-400/60 bg-sky-500/10' : 'border-white/[0.1] bg-[#080C14] hover:border-white/[0.2]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="w-4 h-4 rounded-sm border border-white/20" style={{ background: t.swatchBg }} />
                        <span className="w-4 h-4 rounded-sm border border-white/20" style={{ background: t.swatchCard }} />
                        <span className="w-4 h-4 rounded-full" style={{ background: t.swatchAccent }} />
                      </div>
                      <div className="font-semibold text-slate-100">{t.name}</div>
                      <div className="text-[10px] text-slate-400 leading-snug">{t.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Header Layout</label>
                <select
                  value={design.headerStyle}
                  onChange={(e) => setDesign((p) => (p ? { ...p, headerStyle: e.target.value as EmailHeaderStyle } : p))}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                >
                  <option value="band">Executive Band + Logo</option>
                  <option value="hero">Centered Hero Banner</option>
                  <option value="minimal">Clean Minimal Line</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Accent Color</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={design.accentColor}
                    onChange={(e) => setDesign((p) => (p ? { ...p, accentColor: e.target.value } : p))}
                    className="w-24 px-2 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                  />
                  <div className="flex items-center gap-1">
                    {ACCENT_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setDesign((p) => (p ? { ...p, accentColor: c } : p))}
                        className="w-4 h-4 rounded-full border border-white/25"
                        style={{ backgroundColor: c }}
                        title={c}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3">
                <label className="block text-slate-400 mb-1">Monogram</label>
                <input
                  maxLength={3}
                  value={design.logoText}
                  onChange={(e) => setDesign((p) => (p ? { ...p, logoText: e.target.value.toUpperCase() } : p))}
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono font-bold text-center text-slate-100"
                />
              </div>
              <div className="sm:col-span-9">
                <label className="block text-slate-400 mb-1">Brand Display Name</label>
                <input
                  value={design.brandName}
                  onChange={(e) => setDesign((p) => (p ? { ...p, brandName: e.target.value } : p))}
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Header Eyebrow / Tagline</label>
              <input
                value={design.brandTagline}
                onChange={(e) => setDesign((p) => (p ? { ...p, brandTagline: e.target.value } : p))}
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Default Footer Text</label>
              <input
                value={design.footerText}
                onChange={(e) => setDesign((p) => (p ? { ...p, footerText: e.target.value } : p))}
                className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">Company / Desk Address</label>
                <input
                  value={design.companyAddress}
                  onChange={(e) => setDesign((p) => (p ? { ...p, companyAddress: e.target.value } : p))}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Support Email</label>
                <input
                  type="email"
                  value={design.supportEmail}
                  onChange={(e) => setDesign((p) => (p ? { ...p, supportEmail: e.target.value } : p))}
                  placeholder="support@qubrix.app"
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Website URL</label>
                <input
                  value={design.websiteUrl}
                  onChange={(e) => setDesign((p) => (p ? { ...p, websiteUrl: e.target.value } : p))}
                  placeholder="https://qubrix.app"
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Telegram Channel URL</label>
                <input
                  value={design.telegramUrl}
                  onChange={(e) => setDesign((p) => (p ? { ...p, telegramUrl: e.target.value } : p))}
                  placeholder="https://t.me/yourchannel"
                  className="w-full px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#080C14] border border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.includeRiskDisclaimer}
                  onChange={(e) => setDesign((p) => (p ? { ...p, includeRiskDisclaimer: e.target.checked } : p))}
                  className="accent-sky-500"
                />
                <span className="text-[11px] text-slate-200">Show Risk Disclaimer</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 rounded-lg bg-[#080C14] border border-white/[0.08] cursor-pointer">
                <input
                  type="checkbox"
                  checked={design.includeUnsubscribe}
                  onChange={(e) => setDesign((p) => (p ? { ...p, includeUnsubscribe: e.target.checked } : p))}
                  className="accent-sky-500"
                />
                <span className="text-[11px] text-slate-200">One-Click Unsubscribe Link</span>
              </label>
            </div>

            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={handleSaveDesign}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {busy === 'save_design' ? 'Saving Design...' : 'Save Global SMTP Email Design'}
            </button>
          </div>

          <div className="xl:col-span-7 p-4 rounded-xl qb-panel space-y-2.5">
            <div className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <Eye className="w-3.5 h-3.5 text-emerald-400" />
              Live Theme Preview (What Is Qubrix? PDF Email)
            </div>
            <iframe
              title="SMTP Design Preview"
              sandbox=""
              srcDoc={designPreviewHtml}
              style={{ width: '100%', height: '680px' }}
              className="rounded-lg border border-white/[0.08] bg-[#06090F]"
            />
          </div>
        </div>
      )}

      {/* SECTION 4: MARKETING LEADS & DRIP SEQUENCES */}
      {section === 'contacts' && (
        <div className="space-y-6">
          <div className="p-5 rounded-xl qb-panel space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-400" />
                  Marketing Contacts &amp; Lead Lists ({stats?.totalContacts ?? 0})
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Build segmented prospect, newsletter, VIP, and partner lists with automatic unsubscribe tracking.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulkBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]"
                >
                  <Upload className="w-3.5 h-3.5" /> Bulk Import CSV / Emails
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={handleSyncMembers}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Sync Opted-In Members
                </button>
              </div>
            </div>

            {/* Add Single Lead */}
            <form onSubmit={handleAddContact} className="grid grid-cols-1 md:grid-cols-12 gap-2">
              <input
                required
                type="email"
                value={newContact.email}
                onChange={(e) => setNewContact((p) => ({ ...p, email: e.target.value }))}
                placeholder="lead@domain.com"
                className="md:col-span-4 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
              />
              <input
                value={newContact.name}
                onChange={(e) => setNewContact((p) => ({ ...p, name: e.target.value }))}
                placeholder="Full Name"
                className="md:col-span-3 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
              />
              <input
                value={newContact.tags}
                onChange={(e) => setNewContact((p) => ({ ...p, tags: e.target.value }))}
                placeholder="Tags: prospect, vip"
                className="md:col-span-3 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
              />
              <button
                type="submit"
                disabled={Boolean(busy)}
                className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-semibold"
              >
                <UserPlus className="w-3.5 h-3.5" /> Add Lead
              </button>
            </form>

            {showBulkBox && (
              <div className="p-3.5 rounded-lg bg-[#080C14] border border-sky-400/30 space-y-2.5">
                <div className="text-[11px] text-slate-300">
                  Paste one contact per line: <span className="font-mono text-sky-300">email</span>,{' '}
                  <span className="font-mono text-sky-300">email, Name</span>, or{' '}
                  <span className="font-mono text-sky-300">Name &lt;email&gt;</span> (up to 500 per import).
                </div>
                <textarea
                  rows={5}
                  value={bulkRaw}
                  onChange={(e) => setBulkRaw(e.target.value)}
                  placeholder={'alex@fund.io, Alex Morgan, Alpha Desk\npartner@telegram.org, Sarah'}
                  className="w-full px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    value={bulkTags}
                    onChange={(e) => setBulkTags(e.target.value)}
                    placeholder="Default tags (e.g. prospect, webinar)"
                    className="px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={handleBulkImport}
                    className="px-4 py-1.5 rounded-lg bg-sky-500 text-white font-semibold hover:bg-sky-400"
                  >
                    Import Contacts
                  </button>
                </div>
              </div>
            )}

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadContacts()}
                placeholder="Search email, name, or tag..."
                className="px-3 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
              />
              <select
                value={contactTagFilter}
                onChange={(e) => setContactTagFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
              >
                <option value="all">All Tags</option>
                {(stats?.availableTags || []).map((t) => (
                  <option key={t.tag} value={t.tag}>
                    #{t.tag} ({t.count})
                  </option>
                ))}
              </select>
              <select
                value={contactStatusFilter}
                onChange={(e) => setContactStatusFilter(e.target.value as 'all' | 'subscribed' | 'unsubscribed')}
                className="px-2.5 py-1.5 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
              >
                <option value="all">All Statuses</option>
                <option value="subscribed">Subscribed</option>
                <option value="unsubscribed">Unsubscribed</option>
              </select>
              <button
                type="button"
                onClick={loadContacts}
                className="px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] text-slate-200"
              >
                Filter
              </button>
              <button
                type="button"
                onClick={() => {
                  setComposerMode('leads');
                  setLeadAudience(contactTagFilter === 'all' ? 'leads_all' : `leads_tag:${contactTagFilter}`);
                  setSection('composer');
                }}
                className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 font-semibold"
              >
                <Send className="w-3 h-3" /> Email This Segment
              </button>
            </div>

            {/* Contacts Table */}
            <div className="overflow-x-auto rounded-lg border border-white/[0.07] bg-[#06090F]">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-white/[0.07] text-slate-400 font-mono">
                    <th className="py-2.5 px-3">Email</th>
                    <th className="py-2.5 px-3">Name</th>
                    <th className="py-2.5 px-3">Tags</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Last Emailed</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {contacts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No marketing contacts yet. Add a lead above, paste a CSV list, or sync platform members.
                      </td>
                    </tr>
                  ) : (
                    contacts.slice(0, 100).map((c) => (
                      <tr key={c.id} className="hover:bg-white/[0.02]">
                        <td className="py-2 px-3 font-mono text-slate-100">{c.email}</td>
                        <td className="py-2 px-3 text-slate-300">{c.name || '—'}</td>
                        <td className="py-2 px-3">
                          <div className="flex flex-wrap gap-1">
                            {c.tags.map((t) => (
                              <span key={t} className="px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-300 font-mono text-[10px]">
                                #{t}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() => handleToggleContact(c)}
                            className={`px-2 py-0.5 rounded border font-mono text-[10px] ${
                              c.status === 'subscribed'
                                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                                : 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {c.status.toUpperCase()}
                          </button>
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-500">{formatDateTime(c.lastEmailedAt)}</td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteContact(c.id)}
                            className="p-1 text-slate-500 hover:text-rose-300"
                            title="Delete contact"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Marketing Drip Sequences */}
          <div className="p-5 rounded-xl qb-panel space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Marketing Sequences &amp; Follow-Up Funnels ({sequences.length})
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Run multi-step conversion sequences (PDF Intro → Subscription Invite → Discount Offer) by lead tag.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSeqForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-200 font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> New Sequence
              </button>
            </div>

            {showSeqForm && (
              <form onSubmit={handleSaveSequence} className="p-4 rounded-lg bg-[#080C14] border border-sky-400/30 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <input
                    required
                    value={seqDraft.name}
                    onChange={(e) => setSeqDraft((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Sequence Name"
                    className="px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                  <input
                    value={seqDraft.targetTag}
                    onChange={(e) => setSeqDraft((p) => ({ ...p, targetTag: e.target.value }))}
                    placeholder="Target Tag (e.g. prospect)"
                    className="px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                  />
                  <input
                    value={seqDraft.description}
                    onChange={(e) => setSeqDraft((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Short goal description"
                    className="px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] text-slate-100"
                  />
                </div>
                <div className="space-y-2">
                  {seqDraft.steps.map((st, idx) => (
                    <div key={idx} className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-sky-300 w-14">Step {idx + 1}</span>
                      <input
                        type="number"
                        min={0}
                        max={365}
                        value={st.delayDays}
                        onChange={(e) =>
                          setSeqDraft((p) => ({
                            ...p,
                            steps: p.steps.map((s, i) => (i === idx ? { ...s, delayDays: Number(e.target.value) } : s)),
                          }))
                        }
                        className="w-20 px-2 py-1.5 rounded bg-[#06090F] border border-white/[0.12] font-mono text-slate-100"
                      />
                      <span className="text-slate-400">days delay →</span>
                      <select
                        value={st.templateSlug}
                        onChange={(e) =>
                          setSeqDraft((p) => ({
                            ...p,
                            steps: p.steps.map((s, i) => (i === idx ? { ...s, templateSlug: e.target.value } : s)),
                          }))
                        }
                        className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded bg-[#06090F] border border-white/[0.12] text-slate-100"
                      >
                        {templates.map((t) => (
                          <option key={t.slug} value={t.slug}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setSeqDraft((p) => ({
                          ...p,
                          steps: [
                            ...p.steps,
                            { stepOrder: p.steps.length + 1, delayDays: 7, templateSlug: 'promo_limited_offer' },
                          ],
                        }))
                      }
                      className="text-sky-400 hover:text-sky-300 font-medium"
                    >
                      + Add Step
                    </button>
                    <button type="submit" className="px-4 py-1.5 rounded-lg bg-sky-500 text-white font-semibold">
                      Save Sequence
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {sequences.map((seq) => (
                <div key={seq.id} className="p-4 rounded-xl bg-[#080C14] border border-white/[0.08] space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-slate-100">{seq.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{seq.description}</div>
                      <div className="flex items-center gap-2 mt-1.5 font-mono text-[10px] text-slate-400">
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">#{seq.targetTag}</span>
                        <span>{seq.sentCount} sent</span>
                        <span>· Last run: {formatDateTime(seq.lastRunAt)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSequence(seq.id)}
                      className="p-1 text-slate-500 hover:text-rose-300"
                      title="Delete sequence"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {seq.steps.map((st) => {
                      const tpl = templates.find((t) => t.slug === st.templateSlug);
                      return (
                        <div
                          key={st.stepOrder}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.06]"
                        >
                          <div className="min-w-0">
                            <span className="font-mono text-sky-300 mr-2">Day {st.delayDays}:</span>
                            <span className="text-slate-200 truncate">{tpl?.name || st.templateSlug}</span>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => handleRunSequenceStep(seq.id, st.stepOrder)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-400/35 bg-emerald-500/10 text-emerald-200 text-[10px] font-semibold hover:bg-emerald-500/20 whitespace-nowrap"
                          >
                            <Play className="w-2.5 h-2.5" /> Run Now
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: "WHAT IS QUBRIX?" PDF BROCHURE STUDIO */}
      {section === 'pdf' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 p-5 rounded-xl qb-panel space-y-4 text-xs">
            <div className="border-b border-white/[0.07] pb-3">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-400" />
                "What Is Qubrix?" Platform Overview PDF
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Auto-generated 5-page executive PDF synced live with your platform modules and custom subscription packages.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 font-mono">
              <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.07]">
                <div className="text-[10px] text-slate-500">Live Packages</div>
                <div className="text-base font-bold text-sky-300">{pdfMeta?.packageCount ?? packages.length}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.07]">
                <div className="text-[10px] text-slate-500">Modules Listed</div>
                <div className="text-base font-bold text-emerald-300">{pdfMeta?.featureCount ?? 0}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.07]">
                <div className="text-[10px] text-slate-500">File Size</div>
                <div className="text-base font-bold text-slate-100">
                  {pdfMeta ? `${Math.max(1, Math.round(pdfMeta.byteSize / 1024))} KB` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#080C14] border border-white/[0.07]">
                <div className="text-[10px] text-slate-500">Pages</div>
                <div className="text-base font-bold text-amber-300">5 Pages</div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-slate-400 font-medium">Public Brochure Download Link (Shareable in Emails)</div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={publicPdfUrl}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#06090F] border border-white/[0.12] font-mono text-[11px] text-sky-200"
                />
                <button
                  type="button"
                  onClick={handleCopyPdfUrl}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedPdfUrl ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => handleDownloadPdf(false)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500"
              >
                <Download className="w-4 h-4" /> Download PDF
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => handleDownloadPdf(true)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-100 hover:bg-white/[0.08]"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Rebuild Fresh
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const tpl = templates.find((t) => t.slug === 'what_is_qubrix_pdf');
                if (tpl) applyTemplateToComposer(tpl, true);
                else {
                  setAttachQubrixPdf(true);
                  setSection('composer');
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 font-semibold hover:bg-emerald-500/25"
            >
              <Mail className="w-4 h-4" /> Email "What Is Qubrix?" + PDF Brochure Now
            </button>
          </div>

          <div className="lg:col-span-7 p-5 rounded-xl qb-panel space-y-4">
            <h4 className="text-sm font-semibold text-slate-100">Inside the 5-Page Generated PDF</h4>
            <div className="space-y-2.5 text-xs">
              {[
                { p: 'Page 1', t: 'Executive Cover Page', d: 'Dark Obsidian branding (Qubrix by Zorted Labs), key platform KPI badges, edition date, portal URL, and Table of Contents.' },
                { p: 'Page 2', t: 'What Is Qubrix? & Six Core Pillars', d: 'Problem vs. Advantage breakdown, Multi-Timeframe Consensus Engine, Bull/Bear Radar, Automated Telegram replies, On-Chain flows, Paper Desk, and Target Personas.' },
                { p: 'Page 3', t: 'Complete Platform Modules Directory', d: `Auto-populated table of all ${pdfMeta?.featureCount ?? 20}+ live feature-gated modules grouped with categories and clear descriptions.` },
                { p: 'Page 4', t: 'Live Subscription Plans & Feature Matrix', d: 'Pulled directly from your database — any custom packages you create appear immediately in the PDF pricing table and access matrix!' },
                { p: 'Page 5', t: 'Onboarding Steps & Risk Governance', d: '4-step launch walkthrough, branded call-to-action card pointing to your terminal URL, and informational risk disclaimer.' },
              ].map((row) => (
                <div key={row.p} className="p-3.5 rounded-lg bg-[#080C14] border border-white/[0.08] flex gap-3">
                  <span className="px-2 py-0.5 h-fit rounded bg-sky-500/15 border border-sky-400/30 font-mono text-[10px] font-bold text-sky-300 whitespace-nowrap">
                    {row.p}
                  </span>
                  <div>
                    <div className="font-semibold text-slate-100">{row.t}</div>
                    <div className="text-slate-400 mt-0.5 leading-relaxed">{row.d}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: CAMPAIGNS & DELIVERY LOGS */}
      {section === 'campaigns' && (
        <section className="p-5 sm:p-6 rounded-xl qb-panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-400" />
                Sent Campaigns &amp; Per-Recipient Delivery Ledger ({campaigns.length})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect broadcast delivery counts, audience segments, and individual SMTP message statuses.
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshCampaigns}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-xs text-slate-300 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Logs
            </button>
          </div>

          {campaigns.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No campaigns dispatched yet. Send your first designed email from the Campaign Composer.
            </div>
          ) : (
            <div className="space-y-2.5">
              {campaigns.map((camp) => {
                const isExpanded = expandedCampaignId === camp.id;
                return (
                  <div key={camp.id} className="rounded-lg bg-[#080C14] border border-white/[0.08] overflow-hidden text-xs">
                    <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-slate-100 truncate">{camp.subject}</div>
                        <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-2">
                          <span>Audience: {camp.audienceFilter.toUpperCase()}</span>
                          <span>·</span>
                          <span className="text-emerald-300 tabular-nums">
                            {camp.sentCount}/{camp.recipientCount} delivered
                          </span>
                          {camp.failedCount > 0 && (
                            <span className="text-rose-300 tabular-nums">· {camp.failedCount} failed</span>
                          )}
                          <span>·</span>
                          <span>{formatDateTime(camp.sentAt)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded border font-mono text-[10px] font-semibold ${
                            camp.status === 'sent'
                              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                              : camp.status === 'partial'
                              ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                              : 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {camp.status.toUpperCase()}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandedCampaignId((prev) => (prev === camp.id ? null : camp.id))}
                          className="px-2.5 py-1 rounded border border-white/[0.1] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] text-[11px]"
                        >
                          {isExpanded ? 'Hide Logs' : `Delivery Log (${camp.deliveries?.length || 0})`}
                        </button>
                      </div>
                    </div>

                    {isExpanded && camp.deliveries && (
                      <div className="border-t border-white/[0.07] bg-[#06090F] max-h-60 overflow-y-auto">
                        <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                          <thead>
                            <tr className="border-b border-white/[0.06] text-slate-500">
                              <th className="py-2 px-3">Recipient</th>
                              <th className="py-2 px-3">Segment/Tier</th>
                              <th className="py-2 px-3">Status</th>
                              <th className="py-2 px-3">Message ID / Error</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.04]">
                            {camp.deliveries.map((d) => (
                              <tr key={d.id}>
                                <td className="py-1.5 px-3 text-slate-200">{d.recipientEmail}</td>
                                <td className="py-1.5 px-3 text-slate-400">{d.packageSlug.toUpperCase()}</td>
                                <td className="py-1.5 px-3">
                                  <span className={d.status === 'sent' ? 'text-emerald-300' : 'text-rose-300'}>
                                    {d.status.toUpperCase()}
                                  </span>
                                </td>
                                <td className="py-1.5 px-3 text-slate-500 truncate max-w-[260px]">
                                  {d.error || d.messageId || 'accepted'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 7: SMTP SERVER SETTINGS (REUSED FROM ADMIN CONTROL) */}
      {section === 'smtp' && <div className="max-w-3xl">{smtpPanelSlot}</div>}
    </div>
  );
};
