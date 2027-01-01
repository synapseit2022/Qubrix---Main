import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  Palette,
  RefreshCw,
  RotateCcw,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { siteFetch } from '../../context/SiteAccessContext.tsx';
import {
  DEFAULT_BRANDING_CONFIG,
  useBranding,
  type BrandingAssetItem,
  type SiteBrandingConfig,
} from '../../context/BrandingContext.tsx';
import { QubrixLogo } from '../QubrixLogo.tsx';
import {
  buildBrandLogoKit,
  downloadSvgAsPng,
  downloadSvgFile,
  downloadUrlFile,
  svgToDataUrl,
  type BrandKitAssetSpec,
} from '../../utils/brandLogoKit.ts';

const BUILTIN_APP_ICONS: Array<{
  title: string;
  desc: string;
  url: string;
  filename: string;
  meta: string;
  previewBg: 'dark' | 'checker';
}> = [
  {
    title: 'Master Vector Icon',
    desc: 'Original app icon SVG shipped in public assets.',
    url: '/icon.svg',
    filename: 'qubrix-icon.svg',
    meta: 'SVG · Scalable',
    previewBg: 'checker',
  },
  {
    title: 'App Icon 512×512',
    desc: 'High-resolution PNG for app stores and desktops.',
    url: '/pwa-512x512.png',
    filename: 'qubrix-pwa-512x512.png',
    meta: 'PNG · 512×512',
    previewBg: 'dark',
  },
  {
    title: 'App Icon 192×192',
    desc: 'Standard home screen & launcher icon.',
    url: '/pwa-192x192.png',
    filename: 'qubrix-pwa-192x192.png',
    meta: 'PNG · 192×192',
    previewBg: 'dark',
  },
  {
    title: 'Apple Touch Icon',
    desc: 'Optimized icon for iOS Safari home screens.',
    url: '/apple-touch-icon.png',
    filename: 'qubrix-apple-touch-icon.png',
    meta: 'PNG · 180×180',
    previewBg: 'dark',
  },
  {
    title: 'Maskable Icon 512×512',
    desc: 'Safe-zone padded icon for Android adaptive shapes.',
    url: '/pwa-maskable-512x512.png',
    filename: 'qubrix-pwa-maskable-512x512.png',
    meta: 'PNG · 512×512',
    previewBg: 'dark',
  },
];

const CHECKER_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.18) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.18) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

const FONT_OPTIONS = [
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
];

const COLOR_PRESETS: Array<{ label: string; primary: string; secondary: string; gold: string }> = [
  { label: 'Qubrix Royal', primary: '#2563eb', secondary: '#0ea5e9', gold: '#e5b96e' },
  { label: 'Emerald Quant', primary: '#059669', secondary: '#14b8a6', gold: '#d97706' },
  { label: 'Obsidian Gold', primary: '#b45309', secondary: '#d97706', gold: '#e5b96e' },
  { label: 'Indigo Slate', primary: '#4f46e5', secondary: '#6366f1', gold: '#f59e0b' },
  { label: 'Crimson Signal', primary: '#dc2626', secondary: '#f97316', gold: '#fbbf24' },
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const BrandingManagementView: React.FC = () => {
  const { branding, setBranding, refreshBranding } = useBranding();
  const [draft, setDraft] = useState<SiteBrandingConfig>(branding);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(branding);
  }, [branding]);

  const logoKit = useMemo(() => buildBrandLogoKit(draft), [draft]);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await siteFetch('/api/admin/branding', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const json = (await res.json()) as { branding?: SiteBrandingConfig; error?: string };
      if (!res.ok || !json.branding) throw new Error(json.error || 'Failed to save branding.');
      setBranding(json.branding);
      setFeedback({ type: 'ok', text: 'Branding saved and applied live across the platform.' });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setDraft(DEFAULT_BRANDING_CONFIG);
    setSaving(true);
    setFeedback(null);
    try {
      const res = await siteFetch('/api/admin/branding', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...DEFAULT_BRANDING_CONFIG, gallery: draft.gallery }),
      });
      const json = (await res.json()) as { branding?: SiteBrandingConfig; error?: string };
      if (!res.ok || !json.branding) throw new Error(json.error || 'Failed to reset.');
      setBranding(json.branding);
      setFeedback({ type: 'ok', text: 'Restored default brand identity, colors, and fonts.' });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Reset failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFile = async (file: File, slot: string) => {
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: 'err', text: 'Image must be 5 MB or smaller.' });
      return;
    }
    setUploadingSlot(slot);
    setFeedback(null);
    try {
      const base64 = await fileToBase64(file);
      const res = await siteFetch('/api/admin/branding/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          slot,
          label: file.name,
          base64,
        }),
      });
      const json = (await res.json()) as { branding?: SiteBrandingConfig; error?: string };
      if (!res.ok || !json.branding) throw new Error(json.error || 'Upload failed.');
      setBranding(json.branding);
      setDraft(json.branding);
      setFeedback({ type: 'ok', text: `Uploaded "${file.name}" and saved to ${slot}.` });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Upload failed.' });
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleDeleteAsset = async (asset: BrandingAssetItem) => {
    setUploadingSlot(asset.filename);
    setFeedback(null);
    try {
      const res = await siteFetch(`/api/admin/branding/assets/${encodeURIComponent(asset.filename)}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { branding?: SiteBrandingConfig; error?: string };
      if (!res.ok || !json.branding) throw new Error(json.error || 'Delete failed.');
      setBranding(json.branding);
      setDraft(json.branding);
      setFeedback({ type: 'ok', text: `Removed "${asset.label}".` });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Delete failed.' });
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleDownloadKitPng = async (item: BrandKitAssetSpec) => {
    setDownloadingKey(`${item.id}-png`);
    setFeedback(null);
    try {
      await downloadSvgAsPng(item.filenameBase, item.svg, item.width, item.height);
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'PNG download failed.' });
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadKitSvg = (item: BrandKitAssetSpec) => {
    downloadSvgFile(item.filenameBase, item.svg);
  };

  const handleDownloadAllPngs = async () => {
    setDownloadingKey('all');
    setFeedback(null);
    try {
      for (const item of logoKit) {
        await downloadSvgAsPng(item.filenameBase, item.svg, item.width, item.height);
        await new Promise((r) => window.setTimeout(r, 140));
      }
      setFeedback({
        type: 'ok',
        text: `Downloaded all ${logoKit.length} brand logo PNGs using your current colors and title.`,
      });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Bulk download failed.' });
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadStatic = async (url: string, filename: string, key: string) => {
    setDownloadingKey(key);
    setFeedback(null);
    try {
      await downloadUrlFile(url, filename);
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'File download failed.' });
    } finally {
      setDownloadingKey(null);
    }
  };

  const copyAssetUrl = (url: string) => {
    const full = `${window.location.origin}${url}`;
    navigator.clipboard?.writeText(full).catch(() => {});
    setCopiedUrl(url);
    window.setTimeout(() => setCopiedUrl(null), 1500);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Palette className="w-5 h-5 text-sky-500" />
            Branding Management
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Preview and download every official code-designed Qubrix by Zorted Labs logo (stacked dark, horizontal dark/light, transparent mark, pill, round badge, rounded-square icon, favicon, hero banner), plus customize brand colors and fonts live.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshBranding(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-white/[0.12] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg qb-btn-primary text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save & Apply Live'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Live Preview Strip (Light vs Dark) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <div className="text-[11px] font-medium text-slate-500">White / Light Page Preview</div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <QubrixLogo variant="full" surface="light" />
            <span
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: draft.primaryColor }}
            >
              Primary Button
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.1] bg-[#070B13] p-5 space-y-2">
          <div className="text-[11px] font-medium text-slate-400">Dark Page Preview</div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <QubrixLogo variant="full" surface="dark" />
            <span
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: draft.primaryColor }}
            >
              Primary Button
            </span>
          </div>
        </div>
      </div>

      {/* Brand Identity, Colors & Fonts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 rounded-xl qb-panel p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Type className="w-4 h-4 text-sky-500" />
            Identity &amp; Typography
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-600 dark:text-slate-400 font-medium">Brand Name</span>
              <input
                value={draft.brandName}
                onChange={(e) => setDraft({ ...draft, brandName: e.target.value })}
                placeholder="Qubrix"
                className="w-full px-3 py-2 rounded-lg qb-subpanel text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 dark:text-slate-400 font-medium">Tagline / Subtitle</span>
              <input
                value={draft.tagline}
                onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                placeholder="by Zorted Labs"
                className="w-full px-3 py-2 rounded-lg qb-subpanel text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 dark:text-slate-400 font-medium">Display / Heading Font</span>
              <select
                value={draft.displayFont}
                onChange={(e) => setDraft({ ...draft, displayFont: e.target.value })}
                className="w-full px-3 py-2 rounded-lg qb-subpanel text-slate-900 dark:text-slate-100"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 dark:text-slate-400 font-medium">Body Text Font</span>
              <select
                value={draft.bodyFont}
                onChange={(e) => setDraft({ ...draft, bodyFont: e.target.value })}
                className="w-full px-3 py-2 rounded-lg qb-subpanel text-slate-900 dark:text-slate-100"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="rounded-lg qb-subpanel p-3 text-xs space-y-1">
            <div className="text-base font-bold text-slate-900 dark:text-slate-100" style={{ fontFamily: `"${draft.displayFont}", system-ui, sans-serif` }}>
              {draft.brandName || 'Your Brand'} — Heading Preview
            </div>
            <div className="text-slate-600 dark:text-slate-400" style={{ fontFamily: `"${draft.bodyFont}", system-ui, sans-serif` }}>
              Clean body typography preview for dashboards, menus, and customer pages.
            </div>
          </div>
        </div>

        <div className="xl:col-span-6 rounded-xl qb-panel p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Palette className="w-4 h-4 text-sky-500" />
            Brand Colors
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {(
              [
                { key: 'primaryColor', label: 'Primary Accent' },
                { key: 'secondaryColor', label: 'Secondary Accent' },
                { key: 'goldAccentColor', label: 'Highlight / Gold' },
              ] as const
            ).map((c) => (
              <label key={c.key} className="space-y-1.5">
                <span className="text-slate-600 dark:text-slate-400 font-medium">{c.label}</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft[c.key]}
                    onChange={(e) => setDraft({ ...draft, [c.key]: e.target.value })}
                    className="w-10 h-9 rounded-md border border-slate-300 dark:border-white/[0.14] bg-transparent cursor-pointer shrink-0"
                  />
                  <input
                    value={draft[c.key]}
                    onChange={(e) => setDraft({ ...draft, [c.key]: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg qb-subpanel font-mono text-[11px] text-slate-900 dark:text-slate-100"
                  />
                </div>
              </label>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Quick Color Palettes</div>
            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      primaryColor: p.primary,
                      secondaryColor: p.secondary,
                      goldAccentColor: p.gold,
                    })
                  }
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] hover:border-sky-400/50 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                >
                  <span className="inline-flex items-center -space-x-1">
                    <span className="w-3 h-3 rounded-full border border-white/40" style={{ backgroundColor: p.primary }} />
                    <span className="w-3 h-3 rounded-full border border-white/40" style={{ backgroundColor: p.secondary }} />
                    <span className="w-3 h-3 rounded-full border border-white/40" style={{ backgroundColor: p.gold }} />
                  </span>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Logos & Page Visuals — Pre-loaded Downloadable Kit */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Logos &amp; Page Visuals ({logoKit.length} Ready-to-Download Assets)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All official logos are generated directly from pure vector code and ready to download as crisp high-res PNG or scalable SVG — including stacked, horizontal, transparent mark, pill, round badge, square icon, and widescreen banner.
            </p>
          </div>
          <button
            type="button"
            disabled={downloadingKey === 'all'}
            onClick={() => void handleDownloadAllPngs()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg qb-btn-primary text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {downloadingKey === 'all' ? 'Exporting Kit...' : `Download All ${logoKit.length} PNGs`}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {logoKit.map((item) => {
            const previewSrc = svgToDataUrl(item.svg);
            const isBusyPng = downloadingKey === `${item.id}-png`;

            return (
              <div key={item.id} className="rounded-xl qb-panel p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{item.desc}</div>
                  </div>
                  <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {item.width}×{item.height}
                  </span>
                </div>

                <div
                  className={`h-32 rounded-lg border flex items-center justify-center overflow-hidden p-3 ${
                    item.previewBg === 'dark'
                      ? 'bg-[#070B13] border-white/[0.1]'
                      : item.previewBg === 'light'
                      ? 'bg-white border-slate-200'
                      : 'border-slate-300 dark:border-white/[0.14]'
                  }`}
                  style={item.previewBg === 'checker' ? CHECKER_STYLE : undefined}
                >
                  <img
                    src={previewSrc}
                    alt={item.title}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-auto">
                  <button
                    type="button"
                    disabled={isBusyPng}
                    onClick={() => void handleDownloadKitPng(item)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg qb-btn-primary text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isBusyPng ? 'Exporting...' : 'Download PNG'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadKitSvg(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg qb-subpanel hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    SVG
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Built-In App Icon Files (from /public) */}
      <div className="rounded-xl qb-panel p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Built-In App Icon Files ({BUILTIN_APP_ICONS.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Production icons currently bundled for web, mobile home screens, and installed app launchers.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {BUILTIN_APP_ICONS.map((icon) => {
            const busy = downloadingKey === icon.url;
            return (
              <div key={icon.url} className="rounded-lg qb-subpanel overflow-hidden flex flex-col">
                <div
                  className={`h-24 flex items-center justify-center p-3 ${
                    icon.previewBg === 'dark' ? 'bg-[#070B13]' : ''
                  }`}
                  style={icon.previewBg === 'checker' ? CHECKER_STYLE : undefined}
                >
                  <img
                    src={`${icon.url}?v=2`}
                    alt={icon.title}
                    className="max-h-full max-w-full object-contain"
                    loading="lazy"
                  />
                </div>
                <div className="p-2.5 flex flex-col gap-1.5 text-[11px] flex-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{icon.title}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">{icon.meta}</div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownloadStatic(icon.url, icon.filename, icon.url)}
                    className="mt-auto inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-white/[0.12] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[11px] font-medium text-slate-800 dark:text-slate-100"
                  >
                    <Download className="w-3 h-3" />
                    {busy ? 'Downloading...' : 'Download'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Extra Brand Media Library */}
      <div className="rounded-xl qb-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Brand Asset Library ({draft.gallery.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload extra JPGs, PNGs, banners, or alternate logos and reuse them anywhere by URL.
            </p>
          </div>
          <div>
            <input
              ref={galleryInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.gif,.ico,image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadFile(f, 'gallery');
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploadingSlot === 'gallery'}
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg qb-btn-primary text-xs font-semibold whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadingSlot === 'gallery' ? 'Uploading...' : 'Upload Media Asset'}
            </button>
          </div>
        </div>

        {draft.gallery.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/[0.12] p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No uploaded brand assets yet. Upload JPG, PNG, WebP, or transparent logos above.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {draft.gallery.map((asset) => (
              <div key={asset.filename} className="rounded-lg qb-subpanel overflow-hidden flex flex-col">
                <div className="h-24 bg-[#070B13] flex items-center justify-center p-2">
                  <img
                    src={asset.url}
                    alt={asset.label}
                    className="max-h-full max-w-full object-contain"
                    loading="lazy"
                  />
                </div>
                <div className="p-2.5 space-y-2 text-[11px]">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{asset.label}</div>
                  <div className="text-slate-500 font-mono tabular-nums">
                    {formatBytes(asset.sizeBytes)} · {asset.slot}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => copyAssetUrl(asset.url)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-white/[0.12] text-[10px] font-medium hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedUrl === asset.url ? 'Copied!' : 'Copy URL'}
                    </button>
                    <button
                      type="button"
                      disabled={uploadingSlot === asset.filename}
                      onClick={() => void handleDeleteAsset(asset)}
                      className="px-2 py-1 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      title="Delete asset"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
