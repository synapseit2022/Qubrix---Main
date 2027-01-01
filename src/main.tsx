import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { BrandingProvider } from './context/BrandingContext.tsx';
import './index.css';

import { reloadOnceForChunkError } from './utils/lazyWithRetry.ts';

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const msg = event.reason instanceof Error ? event.reason.message : String(event.reason ?? '');
    if (/Failed to fetch dynamically imported module|ChunkLoadError/i.test(msg)) {
      event.preventDefault();
      reloadOnceForChunkError();
    }
  });

  if ('serviceWorker' in navigator) {
    if (import.meta.env.DEV) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          for (const reg of regs) {
            void reg.unregister();
          }
        })
        .catch(() => {});
      if ('caches' in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          .catch(() => {});
      }
    } else {
      try {
        const updateSW = registerSW({
          immediate: true,
          onNeedRefresh() {
            void updateSW(true);
          },
          onRegisterError() {
            // Ignore async service worker registration errors in restricted iframe/sandbox modes
          },
        });
      } catch {
        // Ignore synchronous service worker registration errors
      }
    }
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(
      <LanguageProvider>
        <BrandingProvider>
          <ThemeProvider>
            <App />
          </ThemeProvider>
        </BrandingProvider>
      </LanguageProvider>
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected startup error.';
    rootEl.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.style.cssText =
      'min-height:100vh;background:#06090F;color:#F8FAFC;display:flex;align-items:center;justify-content:center;padding:24px;font-family:system-ui,-apple-system,sans-serif;';
    const card = document.createElement('div');
    card.style.cssText =
      'max-width:420px;width:100%;background:#0B1019;border:1px solid rgba(255,255,255,0.12);border-radius:16px;padding:24px;text-align:center;';
    const title = document.createElement('h2');
    title.textContent = 'Display Recovered';
    title.style.cssText = 'font-size:16px;font-weight:700;margin:0 0 8px;';
    const desc = document.createElement('p');
    desc.textContent = msg;
    desc.style.cssText = 'font-size:12px;color:#94A3B8;margin:0 0 16px;line-height:1.5;';
    const btn = document.createElement('button');
    btn.textContent = 'Reload Application';
    btn.style.cssText =
      'background:#0EA5E9;color:#020617;border:none;border-radius:8px;padding:8px 16px;font-size:12px;font-weight:600;cursor:pointer;';
    btn.onclick = () => window.location.reload();
    card.append(title, desc, btn);
    wrapper.appendChild(card);
    rootEl.appendChild(wrapper);
  }
}
