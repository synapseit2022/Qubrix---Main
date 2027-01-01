export type AlertAudioTone = 'bullish' | 'bearish' | 'neutral';

type BrowserAudioContextCtor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;

function getAudioContextCtor(): BrowserAudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: BrowserAudioContextCtor;
    webkitAudioContext?: BrowserAudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export function isBrowserAudioSupported(): boolean {
  return getAudioContextCtor() !== null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

/**
 * Unlocks / resumes the browser AudioContext inside a user gesture handler
 * so subsequent background price-threshold crossings can chime immediately.
 */
export function unlockAlertAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // ignore Web Audio restrictions
  }
}

/**
 * Plays a crisp, browser-native Web Audio API chime when a price threshold is crossed.
 * Uses pure oscillator synthesis so zero external audio files or network fetches are needed.
 */
export function playPriceAlertSound(tone: AlertAudioTone = 'neutral'): boolean {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const scheduleNotes = () => {
      const now = ctx.currentTime + 0.01;
      const notes =
        tone === 'bullish'
          ? [880, 1108.73, 1318.51] // A5 -> C#6 -> E6 ascending major triad
          : tone === 'bearish'
          ? [783.99, 659.25, 523.25] // G5 -> E5 -> C5 descending alert
          : [880, 1318.51]; // A5 -> E6 crisp chime

      notes.forEach((freq, idx) => {
        const start = now + idx * 0.11;
        const duration = idx === notes.length - 1 ? 0.28 : 0.14;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = idx === notes.length - 1 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.16, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + duration + 0.02);
      });
    };

    if (ctx.state === 'running') {
      scheduleNotes();
    } else {
      void ctx
        .resume()
        .then(() => {
          scheduleNotes();
        })
        .catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}
