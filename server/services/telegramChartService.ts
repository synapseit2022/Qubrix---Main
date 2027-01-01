import zlib from 'node:zlib';
import type { Candle } from '../../src/types/quant.ts';
import type { TelegramEventType } from '../../src/types/telegram.ts';
import { fetchCandles } from '../providers/marketData.ts';

export const TELEGRAM_CHART_PREFIX = 'signal_chart:';

export interface TelegramSignalChartSpec {
  symbol: string;
  pair: string;
  exchange?: string;
  marketType?: 'Spot' | 'Futures';
  direction: 'LONG' | 'SHORT';
  eventType: TelegramEventType | string;
  entryPrice?: number | null;
  currentPrice?: number | null;
  exitPrice?: number | null;
  stopLoss?: number | null;
  tp1?: number | null;
  tp2?: number | null;
  tp3?: number | null;
  riskReward?: string | number | null;
  timeframe?: string;
  confidence?: number | null;
  signalId?: string;
  statusLabel?: string;
  eventTimeIso?: string;
}

export function encodeTelegramChartSpec(spec: TelegramSignalChartSpec): string {
  return `${TELEGRAM_CHART_PREFIX}${JSON.stringify(spec)}`;
}

export function parseTelegramChartSpec(mediaUrl: string): TelegramSignalChartSpec | null {
  if (!mediaUrl || !mediaUrl.startsWith(TELEGRAM_CHART_PREFIX)) return null;
  try {
    const parsed = JSON.parse(mediaUrl.slice(TELEGRAM_CHART_PREFIX.length)) as Partial<TelegramSignalChartSpec>;
    if (!parsed || typeof parsed !== 'object' || !parsed.symbol) return null;
    return {
      symbol: String(parsed.symbol).toUpperCase().replace('/USDT', '').trim(),
      pair: String(parsed.pair || `${parsed.symbol}/USDT`).trim(),
      exchange: typeof parsed.exchange === 'string' ? parsed.exchange : 'Binance',
      marketType: parsed.marketType === 'Futures' ? 'Futures' : 'Spot',
      direction: parsed.direction === 'SHORT' ? 'SHORT' : 'LONG',
      eventType: String(parsed.eventType || 'NEW_SIGNAL'),
      entryPrice: typeof parsed.entryPrice === 'number' && Number.isFinite(parsed.entryPrice) ? parsed.entryPrice : null,
      currentPrice: typeof parsed.currentPrice === 'number' && Number.isFinite(parsed.currentPrice) ? parsed.currentPrice : null,
      exitPrice: typeof parsed.exitPrice === 'number' && Number.isFinite(parsed.exitPrice) ? parsed.exitPrice : null,
      stopLoss: typeof parsed.stopLoss === 'number' && Number.isFinite(parsed.stopLoss) ? parsed.stopLoss : null,
      tp1: typeof parsed.tp1 === 'number' && Number.isFinite(parsed.tp1) ? parsed.tp1 : null,
      tp2: typeof parsed.tp2 === 'number' && Number.isFinite(parsed.tp2) ? parsed.tp2 : null,
      tp3: typeof parsed.tp3 === 'number' && Number.isFinite(parsed.tp3) ? parsed.tp3 : null,
      riskReward: parsed.riskReward ?? null,
      timeframe: typeof parsed.timeframe === 'string' ? parsed.timeframe : '1h',
      confidence: typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence) ? parsed.confidence : null,
      signalId: typeof parsed.signalId === 'string' ? parsed.signalId : '',
      statusLabel: typeof parsed.statusLabel === 'string' ? parsed.statusLabel : '',
      eventTimeIso: typeof parsed.eventTimeIso === 'string' ? parsed.eventTimeIso : '',
    };
  } catch {
    return null;
  }
}

// ── PNG Encoding (RFC 2083, zero dependencies) ────────────────────────────────

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodeRgbPng(width: number, height: number, pixels: Uint8Array): Buffer {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type 0 (None)
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: Truecolor RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = zlib.deflateSync(raw, { level: 6 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ── Compact 5×7 Bitmap Font (uppercase + digits + trading punctuation) ────────

const FONT_5X7: Record<string, string[]> = {
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  'D': ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  'I': ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  'J': ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  'K': ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  'W': ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  'X': ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  'Y': ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '$': ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
  ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '#': ['01010', '11111', '01010', '01010', '11111', '01010', '00000'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '|': ['00100', '00100', '00100', '00100', '00100', '00100', '00100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '·': ['00000', '00000', '00000', '00110', '00110', '00000', '00000'],
};

type Rgb = [number, number, number];

class PixelCanvas {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 3);
  }

  blendPixel(x: number, y: number, color: Rgb, alpha = 1): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height || alpha <= 0) return;
    const idx = (iy * this.width + ix) * 3;
    if (alpha >= 0.999) {
      this.data[idx] = color[0];
      this.data[idx + 1] = color[1];
      this.data[idx + 2] = color[2];
    } else {
      const inv = 1 - alpha;
      this.data[idx] = Math.round(this.data[idx] * inv + color[0] * alpha);
      this.data[idx + 1] = Math.round(this.data[idx + 1] * inv + color[1] * alpha);
      this.data[idx + 2] = Math.round(this.data[idx + 2] * inv + color[2] * alpha);
    }
  }

  fillVerticalGradient(top: Rgb, bottom: Rgb): void {
    const h = Math.max(1, this.height - 1);
    for (let y = 0; y < this.height; y++) {
      const t = y / h;
      const r = Math.round(top[0] + (bottom[0] - top[0]) * t);
      const g = Math.round(top[1] + (bottom[1] - top[1]) * t);
      const b = Math.round(top[2] + (bottom[2] - top[2]) * t);
      for (let x = 0; x < this.width; x++) {
        const idx = (y * this.width + x) * 3;
        this.data[idx] = r;
        this.data[idx + 1] = g;
        this.data[idx + 2] = b;
      }
    }
  }

  fillRect(x: number, y: number, w: number, h: number, color: Rgb, alpha = 1): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.ceil(x + w));
    const y1 = Math.min(this.height, Math.ceil(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.blendPixel(px, py, color, alpha);
      }
    }
  }

  strokeRect(x: number, y: number, w: number, h: number, color: Rgb, thickness = 1, alpha = 1): void {
    this.fillRect(x, y, w, thickness, color, alpha);
    this.fillRect(x, y + h - thickness, w, thickness, color, alpha);
    this.fillRect(x, y, thickness, h, color, alpha);
    this.fillRect(x + w - thickness, y, thickness, h, color, alpha);
  }

  fillRoundedRect(x: number, y: number, w: number, h: number, radius: number, color: Rgb, alpha = 1): void {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.ceil(x + w));
    const y1 = Math.min(this.height, Math.ceil(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const dx = Math.max(x + r - px, 0, px - (x + w - r));
        const dy = Math.max(y + r - py, 0, py - (y + h - r));
        const dist = Math.hypot(dx, dy);
        if (dist <= r + 0.5) {
          const cov = dist <= r - 0.5 ? 1 : r + 0.5 - dist;
          this.blendPixel(px, py, color, alpha * cov);
        }
      }
    }
  }

  strokeRoundedRect(x: number, y: number, w: number, h: number, radius: number, color: Rgb, alpha = 1): void {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.ceil(x + w));
    const y1 = Math.min(this.height, Math.ceil(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const dx = Math.max(x + r - px, 0, px - (x + w - r));
        const dy = Math.max(y + r - py, 0, py - (y + h - r));
        const dist = Math.hypot(dx, dy);
        if (Math.abs(dist - r) <= 0.7 && (dx > 0 || dy > 0)) {
          this.blendPixel(px, py, color, alpha);
        } else if (
          (py === Math.round(y) || py === Math.round(y + h - 1)) &&
          px >= x + r &&
          px <= x + w - r
        ) {
          this.blendPixel(px, py, color, alpha);
        } else if (
          (px === Math.round(x) || px === Math.round(x + w - 1)) &&
          py >= y + r &&
          py <= y + h - r
        ) {
          this.blendPixel(px, py, color, alpha);
        }
      }
    }
  }

  drawHLine(x0: number, x1: number, y: number, color: Rgb, alpha = 1, dashOn = 0, dashOff = 0): void {
    const start = Math.max(0, Math.floor(Math.min(x0, x1)));
    const end = Math.min(this.width - 1, Math.ceil(Math.max(x0, x1)));
    const iy = Math.round(y);
    if (iy < 0 || iy >= this.height) return;
    const period = dashOn + dashOff;
    for (let x = start; x <= end; x++) {
      if (period > 0 && ((x - start) % period) >= dashOn) continue;
      this.blendPixel(x, iy, color, alpha);
    }
  }

  drawVLine(x: number, y0: number, y1: number, color: Rgb, alpha = 1): void {
    const ix = Math.round(x);
    if (ix < 0 || ix >= this.width) return;
    const start = Math.max(0, Math.floor(Math.min(y0, y1)));
    const end = Math.min(this.height - 1, Math.ceil(Math.max(y0, y1)));
    for (let y = start; y <= end; y++) {
      this.blendPixel(ix, y, color, alpha);
    }
  }

  drawLine(x0: number, y0: number, x1: number, y1: number, color: Rgb, thickness = 1, alpha = 1): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
    const half = (thickness - 1) / 2;
    for (let i = 0; i <= steps; i++) {
      const px = x0 + (dx * i) / steps;
      const py = y0 + (dy * i) / steps;
      if (thickness <= 1.2) {
        this.blendPixel(px, py, color, alpha);
      } else {
        this.fillCircle(px, py, half + 0.35, color, alpha);
      }
    }
  }

  fillCircle(cx: number, cy: number, r: number, color: Rgb, alpha = 1): void {
    const x0 = Math.floor(cx - r - 1);
    const x1 = Math.ceil(cx + r + 1);
    const y0 = Math.floor(cy - r - 1);
    const y1 = Math.ceil(cy + r + 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r + 0.5) {
          const cov = d <= r - 0.5 ? 1 : r + 0.5 - d;
          this.blendPixel(x, y, color, alpha * cov);
        }
      }
    }
  }

  measureText(text: string, scale = 2, spacing = 1): number {
    if (!text) return 0;
    return text.length * (5 * scale + spacing * scale) - spacing * scale;
  }

  drawText(
    text: string,
    x: number,
    y: number,
    color: Rgb,
    scale = 2,
    spacing = 1,
    alpha = 1
  ): void {
    const upper = String(text || '').toUpperCase();
    let cursorX = Math.round(x);
    const startY = Math.round(y);
    for (let i = 0; i < upper.length; i++) {
      const ch = upper[i];
      const glyph = FONT_5X7[ch] || FONT_5X7[' '];
      for (let row = 0; row < glyph.length; row++) {
        const line = glyph[row];
        for (let col = 0; col < line.length; col++) {
          if (line[col] === '1') {
            this.fillRect(cursorX + col * scale, startY + row * scale, scale, scale, color, alpha);
          }
        }
      }
      cursorX += (5 + spacing) * scale;
    }
  }

  toPng(): Buffer {
    return encodeRgbPng(this.width, this.height, this.data);
  }
}

// ── Formatting & Timeframe Helpers ────────────────────────────────────────────

function formatChartPrice(val?: number | null): string {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return '--';
  if (val >= 10000) return `$${val.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  if (val >= 1000) return `$${val.toFixed(1).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  if (val >= 100) return `$${val.toFixed(2)}`;
  if (val >= 1) return `$${val.toFixed(3).replace(/\.?0+$/, '')}`;
  if (val >= 0.01) return `$${val.toFixed(4)}`;
  // Expand tiny numbers to exact decimal form (never emit scientific notation like 1.000e-12)
  const exp = Math.floor(Math.log10(val));
  const decimals = Math.min(20, Math.max(4, Math.abs(exp) + 4));
  return `$${val.toFixed(decimals).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1')}`;
}

function formatAxisTime(tsMs: number, tf: string): string {
  const d = new Date(tsMs);
  if (Number.isNaN(d.getTime())) return '';
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  if (tf === '1d') return `${mo}/${da}`;
  return `${da} ${hh}:${mm}`;
}

function formatFooterTime(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return 'UTC';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm} UTC`;
}

function resolveCandleTimeframe(raw?: string): string {
  const t = (raw || '1h').toLowerCase().trim();
  if (t === '15m' || t === '30m' || t === '1h' || t === '2h' || t === '4h' || t === '6h' || t === '12h' || t === '1d') {
    return t;
  }
  if (t === '24h' || t === '1w') return '1h';
  return '1h';
}

function computeEma(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    out.push(values[i] * k + out[i - 1] * (1 - k));
  }
  return out;
}

function formatEventBadge(eventType: string): { label: string; bg: Rgb; text: Rgb; border: Rgb } {
  const e = eventType.toUpperCase();
  if (e === 'TP1_HIT' || e === 'TP2_HIT' || e === 'TP3_HIT') {
    return {
      label: e.replace('_', ' '),
      bg: [13, 54, 42],
      text: [52, 211, 153],
      border: [16, 185, 129],
    };
  }
  if (e.startsWith('SL_')) {
    return {
      label: e === 'SL_CONFIRMED' ? 'SL HIT' : 'STOP LOSS',
      bg: [66, 20, 31],
      text: [251, 113, 133],
      border: [244, 63, 94],
    };
  }
  if (e === 'NEW_SIGNAL') {
    return {
      label: 'NEW SIGNAL',
      bg: [16, 42, 74],
      text: [96, 165, 250],
      border: [59, 130, 246],
    };
  }
  return {
    label: e.replace(/_/g, ' ').slice(0, 14),
    bg: [30, 41, 59],
    text: [203, 213, 225],
    border: [71, 85, 105],
  };
}

async function fetchCandlesWithTimeout(symbol: string, timeframe: string, limit = 72): Promise<Candle[]> {
  try {
    const cleanSym = symbol.toUpperCase().replace('/USDT', '').trim();
    if (!cleanSym) return [];
    const res = await Promise.race([
      fetchCandles(cleanSym, timeframe, limit),
      new Promise<{ candles: Candle[]; source: string }>((resolve) =>
        setTimeout(() => resolve({ candles: [], source: 'timeout' }), 4500)
      ),
    ]);
    return Array.isArray(res?.candles) ? res.candles.filter((c) => c && c.high > 0 && c.low > 0) : [];
  } catch {
    return [];
  }
}

// ── Main Renderer (960 × 540 PNG) ─────────────────────────────────────────────

interface PriceLevel {
  tag: string;
  price: number;
  lineColor: Rgb;
  pillBg: Rgb;
  pillText: Rgb;
  dashed: boolean;
  priority: number;
}

export async function renderTelegramSignalChartPng(spec: TelegramSignalChartSpec): Promise<Buffer> {
  const W = 960;
  const H = 540;
  const canvas = new PixelCanvas(W, H);

  // Palette
  const BG_TOP: Rgb = [9, 14, 24];
  const BG_BOT: Rgb = [12, 19, 32];
  const HEADER_BG: Rgb = [13, 20, 34];
  const FOOTER_BG: Rgb = [10, 16, 27];
  const BORDER: Rgb = [32, 46, 68];
  const GRID: Rgb = [23, 33, 51];
  const TEXT_MAIN: Rgb = [248, 250, 252];
  const TEXT_MUTED: Rgb = [148, 163, 184];
  const TEXT_DIM: Rgb = [100, 116, 139];
  const BULL: Rgb = [16, 185, 129];
  const BEAR: Rgb = [244, 63, 94];
  const SKY: Rgb = [56, 189, 248];
  const TP2_COL: Rgb = [52, 211, 153];
  const TP3_COL: Rgb = [45, 212, 191];
  const NOW_COL: Rgb = [248, 250, 252];

  const isLong = spec.direction !== 'SHORT';
  const dirColor = isLong ? BULL : BEAR;
  const dirBg: Rgb = isLong ? [11, 48, 38] : [62, 18, 30];
  const dirText: Rgb = isLong ? [52, 211, 153] : [251, 113, 133];
  const candleTf = resolveCandleTimeframe(spec.timeframe);

  const rawCandles = await fetchCandlesWithTimeout(spec.symbol, candleTf, 72);
  const candles = rawCandles.slice(-56);

  // Background & outer frame
  canvas.fillVerticalGradient(BG_TOP, BG_BOT);
  canvas.fillRect(0, 0, W, 68, HEADER_BG);
  canvas.drawHLine(0, W - 1, 68, BORDER);
  canvas.fillRect(0, H - 46, W, 46, FOOTER_BG);
  canvas.drawHLine(0, W - 1, H - 46, BORDER);

  // Subtle decorative top accent bar
  canvas.fillRect(0, 0, W, 3, dirColor, 0.9);

  // ── Header Bar ──────────────────────────────────────────────────────────────
  const pairLabel = (spec.pair || `${spec.symbol}/USDT`).toUpperCase();
  canvas.drawText(pairLabel, 24, 16, TEXT_MAIN, 3, 1);
  const pairW = canvas.measureText(pairLabel, 3, 1);

  // Direction pill
  const dirLabel = isLong ? 'LONG' : 'SHORT';
  const dirPillW = canvas.measureText(dirLabel, 2, 1) + 20;
  const dirPillX = 24 + pairW + 14;
  canvas.fillRoundedRect(dirPillX, 15, dirPillW, 24, 5, dirBg);
  canvas.strokeRoundedRect(dirPillX, 15, dirPillW, 24, 5, dirColor, 0.75);
  canvas.drawText(dirLabel, dirPillX + 10, 20, dirText, 2, 1);

  // Event pill
  const evBadge = formatEventBadge(spec.eventType);
  const evPillW = canvas.measureText(evBadge.label, 2, 1) + 18;
  const evPillX = dirPillX + dirPillW + 10;
  if (evPillX + evPillW < 640) {
    canvas.fillRoundedRect(evPillX, 15, evPillW, 24, 5, evBadge.bg);
    canvas.strokeRoundedRect(evPillX, 15, evPillW, 24, 5, evBadge.border, 0.75);
    canvas.drawText(evBadge.label, evPillX + 9, 20, evBadge.text, 2, 1);
  }

  // Sub-meta line
  const venue = (spec.exchange || 'BINANCE').toUpperCase();
  const mkt = (spec.marketType || 'SPOT').toUpperCase();
  const tfText = (spec.timeframe || candleTf).toUpperCase();
  canvas.drawText(`${venue}  |  ${mkt}  |  TF ${tfText}`, 24, 46, TEXT_DIM, 1, 1);

  // Header Right Stat Blocks
  const stats: Array<{ label: string; value: string; color: Rgb }> = [];
  if (spec.entryPrice && spec.entryPrice > 0) {
    stats.push({ label: 'ENTRY', value: formatChartPrice(spec.entryPrice), color: SKY });
  }
  const evUpper = String(spec.eventType || '').toUpperCase();
  const isOutcomeEvent =
    evUpper === 'TP1_HIT' ||
    evUpper === 'TP2_HIT' ||
    evUpper === 'TP3_HIT' ||
    evUpper.startsWith('SL_') ||
    evUpper === 'TRADE_CLOSED_MANUAL';
  if (isOutcomeEvent && spec.entryPrice && spec.entryPrice > 0) {
    const refPx =
      spec.exitPrice && spec.exitPrice > 0
        ? spec.exitPrice
        : spec.currentPrice && spec.currentPrice > 0
          ? spec.currentPrice
          : evUpper === 'TP1_HIT'
            ? spec.tp1
            : evUpper === 'TP2_HIT'
              ? spec.tp2
              : evUpper === 'TP3_HIT'
                ? spec.tp3
                : evUpper.startsWith('SL_')
                  ? spec.stopLoss
                  : null;
    if (refPx && refPx > 0) {
      const pct = isLong
        ? ((refPx - spec.entryPrice) / spec.entryPrice) * 100
        : ((spec.entryPrice - refPx) / spec.entryPrice) * 100;
      if (Number.isFinite(pct)) {
        const sign = pct > 0 ? '+' : '';
        const dec = Math.abs(pct) >= 0.01 ? 2 : 4;
        stats.push({
          label: pct >= 0 ? 'PROFIT' : 'RESULT',
          value: `${sign}${pct.toFixed(dec)}%`,
          color: pct >= 0 ? BULL : BEAR,
        });
      }
    }
  }
  let rightX = W - 24;
  for (let i = stats.length - 1; i >= 0; i--) {
    const s = stats[i];
    const vw = canvas.measureText(s.value, 2, 1);
    const lw = canvas.measureText(s.label, 1, 1);
    const boxW = Math.max(vw, lw) + 18;
    rightX -= boxW;
    canvas.fillRoundedRect(rightX, 14, boxW, 42, 6, [17, 25, 42]);
    canvas.strokeRoundedRect(rightX, 14, boxW, 42, 6, BORDER, 0.9);
    canvas.drawText(s.label, rightX + 9, 20, TEXT_DIM, 1, 1);
    canvas.drawText(s.value, rightX + 9, 34, s.color, 2, 1);
    rightX -= 10;
  }

  // ── Chart Plot Geometry ─────────────────────────────────────────────────────
  const plotLeft = 24;
  const plotTop = 86;
  const plotRight = 772;
  const plotBottom = 468;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;
  const volAreaH = Math.round(plotH * 0.16);
  const pricePlotTop = plotTop + 12;
  const pricePlotBottom = plotBottom - volAreaH - 18;
  const pricePlotH = pricePlotBottom - pricePlotTop;

  // Build horizontal trade levels
  const levels: PriceLevel[] = [];
  if (spec.tp3 && spec.tp3 > 0) {
    levels.push({ tag: 'TP3', price: spec.tp3, lineColor: TP3_COL, pillBg: [13, 56, 54], pillText: [94, 234, 212], dashed: true, priority: 3 });
  }
  if (spec.tp2 && spec.tp2 > 0) {
    levels.push({ tag: 'TP2', price: spec.tp2, lineColor: TP2_COL, pillBg: [12, 58, 43], pillText: [110, 231, 183], dashed: true, priority: 4 });
  }
  if (spec.tp1 && spec.tp1 > 0) {
    levels.push({ tag: 'TP1', price: spec.tp1, lineColor: BULL, pillBg: [10, 62, 42], pillText: [236, 253, 245], dashed: true, priority: 5 });
  }
  if (spec.entryPrice && spec.entryPrice > 0) {
    levels.push({ tag: 'ENTRY', price: spec.entryPrice, lineColor: SKY, pillBg: [12, 74, 110], pillText: [224, 242, 254], dashed: false, priority: 6 });
  }
  if (spec.stopLoss && spec.stopLoss > 0) {
    levels.push({ tag: 'SL', price: spec.stopLoss, lineColor: BEAR, pillBg: [127, 29, 45], pillText: [255, 228, 230], dashed: true, priority: 5 });
  }
  const activeNow = spec.exitPrice && spec.exitPrice > 0
    ? spec.exitPrice
    : spec.currentPrice && spec.currentPrice > 0
      ? spec.currentPrice
      : candles.length > 0
        ? candles[candles.length - 1].close
        : null;
  if (
    activeNow &&
    activeNow > 0 &&
    (!spec.entryPrice || Math.abs(activeNow - spec.entryPrice) / spec.entryPrice > 0.0015)
  ) {
    levels.push({ tag: 'NOW', price: activeNow, lineColor: NOW_COL, pillBg: [51, 65, 85], pillText: TEXT_MAIN, dashed: false, priority: 2 });
  }

  // Compute price bounds encompassing both candles AND trade plan levels
  let minP = Infinity;
  let maxP = -Infinity;
  for (const c of candles) {
    if (c.low < minP) minP = c.low;
    if (c.high > maxP) maxP = c.high;
  }
  for (const lv of levels) {
    if (lv.price < minP) minP = lv.price;
    if (lv.price > maxP) maxP = lv.price;
  }
  if (!Number.isFinite(minP) || !Number.isFinite(maxP) || minP <= 0 || maxP <= 0) {
    minP = 1;
    maxP = 2;
  }
  if (Math.abs(maxP - minP) < minP * 0.002) {
    minP *= 0.98;
    maxP *= 1.02;
  }
  const pad = (maxP - minP) * 0.08;
  minP = Math.max(0.00000001, minP - pad);
  maxP += pad;

  const yOf = (price: number): number => {
    const ratio = (price - minP) / Math.max(1e-12, maxP - minP);
    return pricePlotBottom - ratio * pricePlotH;
  };

  // Plot frame background tint
  canvas.fillRect(plotLeft, plotTop, plotW, plotH, [10, 15, 26], 0.65);

  // Compute Y positions for right-axis pills with collision avoidance FIRST
  const orderedLevels = [...levels].sort((a, b) => b.priority - a.priority);
  const placedPillYs: number[] = [];
  const minPillGap = 24;
  const pillLayouts = orderedLevels
    .map((lv) => ({
      lv,
      rawY: Math.max(plotTop + 4, Math.min(plotBottom - 22, yOf(lv.price) - 10)),
      drawY: 0,
    }))
    .sort((a, b) => a.rawY - b.rawY);

  for (const item of pillLayouts) {
    let y = item.rawY;
    for (const prev of placedPillYs) {
      if (Math.abs(y - prev) < minPillGap) {
        y = prev + minPillGap;
      }
    }
    if (y > plotBottom - 22) y = plotBottom - 22;
    item.drawY = y;
    placedPillYs.push(y);
  }

  for (let i = pillLayouts.length - 2; i >= 0; i--) {
    if (pillLayouts[i + 1].drawY - pillLayouts[i].drawY < minPillGap) {
      pillLayouts[i].drawY = Math.max(plotTop + 4, pillLayouts[i + 1].drawY - minPillGap);
    }
  }

  // Horizontal grid lines + axis ticks (skip tick text if it collides with a level pill)
  const gridSteps = 5;
  for (let i = 0; i <= gridSteps; i++) {
    const ratio = i / gridSteps;
    const p = minP + (maxP - minP) * ratio;
    const gy = Math.round(yOf(p));
    canvas.drawHLine(plotLeft, plotRight, gy, GRID, 0.95);
    const collidesWithPill = pillLayouts.some((pl) => Math.abs((pl.drawY + 10) - gy) < 16);
    if (!collidesWithPill) {
      canvas.drawText(formatChartPrice(p), plotRight + 12, gy - 3, TEXT_DIM, 1, 1);
    }
  }

  // Vertical grid lines & time labels
  const vSteps = 5;
  for (let i = 0; i <= vSteps; i++) {
    const gx = Math.round(plotLeft + (plotW * i) / vSteps);
    canvas.drawVLine(gx, plotTop, plotBottom, GRID, 0.55);
    if (candles.length >= 2 && i > 0 && i < vSteps) {
      const idx = Math.min(candles.length - 1, Math.round(((candles.length - 1) * i) / vSteps));
      const label = formatAxisTime(candles[idx].timestamp, candleTf);
      const lw = canvas.measureText(label, 1, 1);
      canvas.drawText(label, gx - lw / 2, plotBottom + 6, TEXT_DIM, 1, 1);
    }
  }

  // Translucent Risk / Reward Zones on right portion (or full width if no candles)
  const zoneStartX = candles.length >= 8 ? Math.round(plotLeft + plotW * 0.62) : plotLeft;
  const zoneW = plotRight - zoneStartX;
  if (spec.entryPrice && spec.entryPrice > 0) {
    const ey = yOf(spec.entryPrice);
    const topTarget = spec.tp2 && spec.tp2 > 0 ? spec.tp2 : spec.tp1 && spec.tp1 > 0 ? spec.tp1 : null;
    if (topTarget && topTarget > 0) {
      const ty = yOf(topTarget);
      canvas.fillRect(zoneStartX, Math.min(ey, ty), zoneW, Math.max(1, Math.abs(ty - ey)), BULL, 0.09);
    }
    if (spec.stopLoss && spec.stopLoss > 0) {
      const sy = yOf(spec.stopLoss);
      canvas.fillRect(zoneStartX, Math.min(ey, sy), zoneW, Math.max(1, Math.abs(sy - ey)), BEAR, 0.10);
    }
  }

  // ── Candlesticks + Volume + EMA20 ───────────────────────────────────────────
  if (candles.length >= 6) {
    const candleAreaRight = plotRight - Math.round(plotW * 0.14); // leave breathing room for projected target zone
    const usableW = candleAreaRight - (plotLeft + 8);
    const slotW = usableW / candles.length;
    const bodyW = Math.max(3, Math.min(11, Math.floor(slotW * 0.68)));
    const maxVol = Math.max(1e-9, ...candles.map((c) => c.volume || 0));

    // Volume histogram
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const cx = plotLeft + 8 + i * slotW + slotW / 2;
      const vh = Math.max(1, ((c.volume || 0) / maxVol) * (volAreaH - 6));
      const vCol = c.close >= c.open ? BULL : BEAR;
      canvas.fillRect(cx - bodyW / 2, plotBottom - vh, bodyW, vh, vCol, 0.30);
    }

    // EMA-20 line
    const ema20 = computeEma(candles.map((c) => c.close), 20);
    for (let i = 1; i < ema20.length; i++) {
      const x0 = plotLeft + 8 + (i - 1) * slotW + slotW / 2;
      const y0 = yOf(ema20[i - 1]);
      const x1 = plotLeft + 8 + i * slotW + slotW / 2;
      const y1 = yOf(ema20[i]);
      canvas.drawLine(x0, y0, x1, y1, SKY, 2, 0.72);
    }

    // OHLC Candles
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const isUp = c.close >= c.open;
      const col = isUp ? BULL : BEAR;
      const cx = plotLeft + 8 + i * slotW + slotW / 2;
      const yh = yOf(c.high);
      const yl = yOf(c.low);
      const yo = yOf(c.open);
      const yc = yOf(c.close);

      canvas.drawVLine(cx, yh, yl, col, 0.95);
      const bodyTop = Math.min(yo, yc);
      const bodyH = Math.max(2, Math.abs(yc - yo));
      canvas.fillRect(cx - bodyW / 2, bodyTop, bodyW, bodyH, col, 1);
    }

    // Highlight last candle close dot
    const last = candles[candles.length - 1];
    const lastX = plotLeft + 8 + (candles.length - 1) * slotW + slotW / 2;
    const lastY = yOf(last.close);
    canvas.fillCircle(lastX, lastY, 4.5, NOW_COL, 1);
    canvas.fillCircle(lastX, lastY, 2.2, last.close >= last.open ? BULL : BEAR, 1);
  } else {
    // Fallback clean Trade Plan Visual when live candle history isn't available
    canvas.drawText('TRADE PLAN LEVEL MAP', plotLeft + 20, plotTop + 20, TEXT_MUTED, 2, 1);
    const barLeft = plotLeft + 60;
    const barRight = plotRight - 60;
    const barMidX = Math.round((barLeft + barRight) / 2);
    if (spec.entryPrice && spec.entryPrice > 0) {
      const ey = yOf(spec.entryPrice);
      const arrowTarget = spec.tp1 && spec.tp1 > 0 ? spec.tp1 : null;
      if (arrowTarget) {
        const ty = yOf(arrowTarget);
        canvas.drawLine(barMidX, ey, barMidX, ty, BULL, 4, 0.9);
        canvas.fillCircle(barMidX, ty, 7, BULL, 1);
      }
      if (spec.stopLoss && spec.stopLoss > 0) {
        const sy = yOf(spec.stopLoss);
        canvas.drawLine(barMidX, ey, barMidX, sy, BEAR, 4, 0.9);
        canvas.fillCircle(barMidX, sy, 7, BEAR, 1);
      }
      canvas.fillCircle(barMidX, ey, 8, SKY, 1);
    }
  }

  // ── Horizontal Level Lines (drawn first so badges sit cleanly above) ────────
  for (const lv of orderedLevels) {
    const ly = Math.max(pricePlotTop, Math.min(pricePlotBottom, yOf(lv.price)));
    if (lv.dashed) {
      canvas.drawHLine(plotLeft, plotRight, ly, lv.lineColor, 0.9, 6, 4);
    } else {
      canvas.drawHLine(plotLeft, plotRight, ly, lv.lineColor, 0.95);
      canvas.drawHLine(plotLeft, plotRight, ly + 1, lv.lineColor, 0.55);
    }
  }

  // Left inline percentage tags with collision avoidance (drawn ON TOP of lines)
  const leftTagMinGap = 16;
  const leftTagLayouts = orderedLevels
    .filter((lv) => lv.tag !== 'NOW')
    .map((lv) => {
      const pctText =
        lv.tag !== 'ENTRY' && spec.entryPrice && spec.entryPrice > 0
          ? `${(((lv.price - spec.entryPrice) / spec.entryPrice) * 100) >= 0 ? '+' : ''}${(((lv.price - spec.entryPrice) / spec.entryPrice) * 100).toFixed(1)}%`
          : '';
      const label = pctText ? `${lv.tag} ${pctText}` : lv.tag;
      const ly = Math.max(plotTop + 20, Math.min(pricePlotBottom - 16, yOf(lv.price) - 7));
      return { lv, label, rawY: ly, drawY: ly };
    })
    .sort((a, b) => a.rawY - b.rawY);

  const placedLeftYs: number[] = [];
  for (const item of leftTagLayouts) {
    let y = item.rawY;
    for (const prev of placedLeftYs) {
      if (Math.abs(y - prev) < leftTagMinGap) y = prev + leftTagMinGap;
    }
    if (y > plotBottom - 18) y = plotBottom - 18;
    item.drawY = y;
    placedLeftYs.push(y);
  }
  for (let i = leftTagLayouts.length - 2; i >= 0; i--) {
    if (leftTagLayouts[i + 1].drawY - leftTagLayouts[i].drawY < leftTagMinGap) {
      leftTagLayouts[i].drawY = Math.max(plotTop + 20, leftTagLayouts[i + 1].drawY - leftTagMinGap);
    }
  }
  for (const item of leftTagLayouts) {
    const lW = canvas.measureText(item.label, 1, 1) + 10;
    canvas.fillRoundedRect(plotLeft + 6, item.drawY, lW, 13, 3, item.lv.pillBg, 0.96);
    canvas.strokeRoundedRect(plotLeft + 6, item.drawY, lW, 13, 3, item.lv.lineColor, 0.55);
    canvas.drawText(item.label, plotLeft + 11, item.drawY + 3, item.lv.pillText, 1, 1);
  }

  for (const item of pillLayouts) {
    const lv = item.lv;
    const priceStr = formatChartPrice(lv.price);
    const pillText = `${lv.tag} ${priceStr}`;
    const pillW = Math.min(W - plotRight - 14, Math.max(122, canvas.measureText(pillText, 1, 1) + 18));
    canvas.fillRoundedRect(plotRight + 6, item.drawY, pillW, 20, 4, lv.pillBg, 0.98);
    canvas.strokeRoundedRect(plotRight + 6, item.drawY, pillW, 20, 4, lv.lineColor, 0.75);
    canvas.drawText(pillText, plotRight + 13, item.drawY + 7, lv.pillText, 1, 1);
  }

  // Plot border frame
  canvas.strokeRect(plotLeft, plotTop, plotW, plotH, BORDER, 1, 0.95);

  // Subtle legend top-left inside plot
  if (candles.length >= 6) {
    canvas.drawHLine(plotLeft + 10, plotLeft + 24, plotTop + 10, SKY, 0.85);
    canvas.drawText('EMA20', plotLeft + 28, plotTop + 7, TEXT_DIM, 1, 1);
  }

  // ── Footer Strip (No company name, no Signal ID, no timestamp) ───────────────
  const footerParts: string[] = [];
  if (spec.stopLoss && spec.stopLoss > 0) footerParts.push(`SL ${formatChartPrice(spec.stopLoss)}`);
  if (spec.tp1 && spec.tp1 > 0) footerParts.push(`TP1 ${formatChartPrice(spec.tp1)}`);
  if (spec.tp2 && spec.tp2 > 0) footerParts.push(`TP2 ${formatChartPrice(spec.tp2)}`);
  if (spec.tp3 && spec.tp3 > 0) footerParts.push(`TP3 ${formatChartPrice(spec.tp3)}`);
  canvas.drawText(footerParts.join('  |  '), 24, H - 28, TEXT_MUTED, 1, 1);

  return canvas.toPng();
}
