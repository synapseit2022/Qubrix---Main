import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  HardDriveDownload,
  Laptop,
  Monitor,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, os, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [swReady, setSwReady] = useState(false);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => setSwReady(false));
    }
  }, []);

  const handlePrimaryInstall = async () => {
    if (isInstallable) {
      setInstalling(true);
      try {
        const accepted = await install();
        if (!accepted) {
          setShowGuideModal(true);
        }
      } finally {
        setInstalling(false);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const osLabel =
    os === 'windows'
      ? 'Windows PC'
      : os === 'macos'
      ? 'macOS'
      : os === 'linux'
      ? 'Linux Desktop'
      : os === 'ios'
      ? 'iPhone / iPad'
      : os === 'android'
      ? 'Android'
      : 'Desktop PC';

  const modal =
    showGuideModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-modal-title"
          >
            <div className="w-full max-w-lg rounded-2xl border border-white/[0.12] bg-[#0B1019] shadow-2xl shadow-black/80 overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.08] bg-[#080C14] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
                    <Monitor className="w-4 h-4 text-sky-300" />
                  </div>
                  <div>
                    <h3
                      id="pwa-install-modal-title"
                      className="text-sm font-semibold text-slate-50"
                    >
                      Install Qubrix on {osLabel}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Standalone Desktop Web Software (App Window, Shortcut & Offline Shell)
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowGuideModal(false)}
                  aria-label="Close installation guide"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                {isInstallable && (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-emerald-200">
                        1-Click PC Software Installer Ready
                      </div>
                      <div className="text-[11px] text-emerald-300/80 mt-0.5">
                        Your browser supports direct desktop installation right now.
                      </div>
                    </div>
                    <button
                      onClick={handlePrimaryInstall}
                      disabled={installing}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 transition-colors shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {installing ? 'Installing...' : 'Install Now'}
                    </button>
                  </div>
                )}

                {isInIframe && (
                  <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-400/25 space-y-2.5">
                    <div className="font-semibold text-sky-200 flex items-center gap-1.5">
                      <ExternalLink className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                      Step 1: Open Qubrix in its Dedicated Browser Tab
                    </div>
                    <p className="text-slate-300 leading-relaxed">
                      Embedded preview frames block browser install dialogs. Open the app URL directly in Chrome or Microsoft Edge so the <strong>Install Qubrix</strong> PC software installer activates automatically:
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <a
                        href={appUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-semibold hover:from-sky-400 hover:to-indigo-500 transition-all"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Standalone App Tab
                      </a>
                      <button
                        type="button"
                        onClick={handleCopyUrl}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] transition-colors"
                      >
                        {copiedUrl ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-300">URL Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy App URL</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {isIOS ? (
                  <div className="p-4 rounded-xl bg-[#070B12] border border-white/[0.08] space-y-2">
                    <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-sky-400" />
                      Install on iPhone / iPad (Safari)
                    </div>
                    <ol className="list-decimal list-inside space-y-1.5 text-slate-300 leading-relaxed">
                      <li>
                        Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                      </li>
                      <li>
                        Scroll down and choose <strong>Add to Home Screen</strong>.
                      </li>
                      <li>
                        Confirm <strong>Qubrix</strong> to launch full-screen without browser tabs.
                      </li>
                    </ol>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#070B12] border border-white/[0.08] space-y-2.5">
                    <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                      <Laptop className="w-4 h-4 text-sky-400" />
                      Install on Windows / macOS / Linux (Chrome or Edge)
                    </div>
                    <ol className="list-decimal list-inside space-y-1.5 text-slate-300 leading-relaxed">
                      <li>
                        Click the <strong>Install Qubrix</strong> monitor icon on the right side of the browser address bar, or open menu <strong>⋮ / ⋯</strong>.
                      </li>
                      <li>
                        Select <strong>Cast, save, and share → Install Qubrix</strong> (Chrome) or <strong>Apps → Install this site as an app</strong> (Edge).
                      </li>
                      <li>
                        Launch <strong>Qubrix</strong> directly from your <strong>Desktop Shortcut, Windows Start Menu, or macOS Dock</strong> as dedicated standalone software.
                      </li>
                    </ol>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-1 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Service Worker: {swReady ? 'Active & Cached' : 'Registering...'}
                  </span>
                  <button
                    onClick={() => setShowGuideModal(false)}
                    className="px-4 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] font-medium transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  // HEADER VARIANT
  if (variant === 'header') {
    // Auto-hide header install trigger when already running as an installed standalone PWA
    if (isInstalled) {
      return null;
    }

    if (isInstallable) {
      return (
        <>
          <button
            onClick={handlePrimaryInstall}
            disabled={installing}
            title="Download and install Qubrix on your PC as standalone desktop software"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-emerald-300" />
            <span className="hidden sm:inline">
              {installing ? 'Installing...' : 'Install PC App'}
            </span>
          </button>
          {modal}
        </>
      );
    }

    if (isIOS) {
      return (
        <>
          <button
            onClick={() => setShowGuideModal(true)}
            title="Install Qubrix on iPhone / iPad"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-400/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Install App</span>
          </button>
          {modal}
        </>
      );
    }

    return (
      <>
        <button
          onClick={() => setShowGuideModal(true)}
          title="Download and run Qubrix on your PC as standalone desktop web software"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-400/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0"
        >
          <HardDriveDownload className="w-3.5 h-3.5 text-sky-300" />
          <span className="hidden sm:inline">PC App</span>
        </button>
        {modal}
      </>
    );
  }

  // SETTINGS CARD VARIANT
  return (
    <>
      <section className="rounded-xl qb-panel-elevated overflow-hidden border border-white/[0.09]">
        <div className="px-5 py-4 border-b border-white/[0.07] bg-[#080C14] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDriveDownload className="w-4 h-4 text-sky-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-50">
                Desktop Web Software System — PC Download &amp; Offline Engine
              </h3>
              <p className="text-xs text-slate-400">
                Install Qubrix directly on Windows, macOS, Linux, or Mobile as a standalone window app with desktop shortcuts and offline shell caching
              </p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-md border text-xs font-mono font-semibold ${
              isInstalled
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                : isInstallable
                ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                : 'border-white/[0.12] bg-white/[0.04] text-slate-300'
            }`}
          >
            {isInstalled
              ? 'INSTALLED · STANDALONE APP'
              : isInstallable
              ? '1-CLICK PC INSTALL READY'
              : `DESKTOP PWA READY (${osLabel.toUpperCase()})`}
          </span>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 space-y-3">
            {isInstalled ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-400/30 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-emerald-200">
                    Running as Installed Standalone Web Software
                  </div>
                  <p className="text-xs text-emerald-100/80 leading-relaxed">
                    Qubrix is currently running in dedicated desktop/standalone mode outside browser tabs with automatic background updates enabled.
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[#070B12] border border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <div className="text-sm font-semibold text-slate-100">
                    {isInstallable
                      ? 'Install Qubrix on Your PC (1-Click)'
                      : 'Download & Install Qubrix as PC Software'}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Creates a native desktop window (no URL bar), adds a Start Menu / Applications / Desktop icon, enables offline app shell caching, and syncs Binance &amp; Bybit streams live.
                  </p>
                </div>

                <button
                  onClick={handlePrimaryInstall}
                  disabled={installing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 text-white hover:from-sky-400 hover:to-indigo-500 shadow-sm shadow-sky-500/20 disabled:opacity-50 transition-all shrink-0"
                >
                  <Download className="w-4 h-4" />
                  {installing
                    ? 'Opening Installer...'
                    : isInstallable
                    ? 'Install on PC Now'
                    : 'Open PC Install Guide'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {!isInstalled && appUrl && (
                <>
                  <a
                    href={appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 font-medium transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Dedicated Browser Tab
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:bg-white/[0.07] transition-colors"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">Copied URL</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy App URL</span>
                      </>
                    )}
                  </button>
                </>
              )}
              <span className="text-[11px] text-slate-500 ml-auto">
                Supports Windows 10/11 · macOS · Linux · Android · iOS
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-px bg-white/[0.06] rounded-lg overflow-hidden border border-white/[0.07] text-xs">
            <div className="p-3.5 bg-[#080C14]">
              <div className="text-slate-400">Runtime Mode</div>
              <div className="mt-1 font-mono font-bold text-sm text-slate-100">
                {isInstalled ? 'Standalone App' : isInIframe ? 'Embedded Frame' : 'Browser Tab'}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {isInstalled ? 'No browser chrome' : 'Ready for install'}
              </div>
            </div>
            <div className="p-3.5 bg-[#080C14]">
              <div className="text-slate-400">Offline Shell &amp; SW</div>
              <div className="mt-1 font-mono font-bold text-sm flex items-center gap-1.5">
                {isOnline ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">{swReady ? 'Online · Cached' : 'Online'}</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-amber-300">Offline Mode</span>
                  </>
                )}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {swReady ? 'Service Worker Active' : 'Manifest + Assets Ready'}
              </div>
            </div>
            <div className="col-span-2 px-3.5 py-2.5 bg-[#070B12] flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Platform Profile:</span>
              <span className="font-mono text-sky-300">
                {osLabel} · Auto-Updating PWA v2.7.0
              </span>
            </div>
          </div>
        </div>
      </section>
      {modal}
    </>
  );
};
