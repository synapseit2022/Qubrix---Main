import {
  SOCIAL_PLATFORM_FORMATS,
  SOCIAL_THEMES,
  SocialImageDesignConfig,
  SocialMetricItem,
  SocialPlatformFormat,
  SocialThemePalette,
} from '../types/socialImage.ts';

export function getSocialFormat(formatId: string): SocialPlatformFormat {
  return (
    SOCIAL_PLATFORM_FORMATS.find((f) => f.id === formatId) || SOCIAL_PLATFORM_FORMATS[0]
  );
}

export function getSocialTheme(design: SocialImageDesignConfig): SocialThemePalette {
  const base = SOCIAL_THEMES.find((t) => t.id === design.themeId) || SOCIAL_THEMES[0];
  const custom = (design.customAccentHex || '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(custom)) {
    return { ...base, accent: custom };
  }
  return base;
}

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (![r, g, b].every(Number.isFinite)) return `rgba(56, 189, 248, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatAxisNumber(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs >= 10000) return `$${Math.round(val).toLocaleString('en-US')}`;
  if (abs >= 100) return `$${val.toFixed(1)}`;
  if (abs >= 1) return `$${val.toFixed(2)}`;
  if (abs >= 0.01) return `$${val.toFixed(4)}`;
  return `$${val.toPrecision(4)}`;
}

interface ChartGuideLevel {
  label: string;
  price: number;
  color: string;
}

function extractChartGuideLevels(
  design: SocialImageDesignConfig,
  theme: SocialThemePalette,
  seriesMin: number,
  seriesMax: number
): ChartGuideLevel[] {
  if (design.showTargetGuides === false) return [];
  const guides: ChartGuideLevel[] = [];
  const lowBound = seriesMin * 0.45;
  const highBound = seriesMax * 2.2;

  const parseNumericPrice = (raw: string): number | null => {
    const match = String(raw || '').replace(/,/g, '').match(/\$?\s*(\d+(?:\.\d+)?)/);
    if (!match) return null;
    const num = Number(match[1]);
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  for (const m of design.metrics.slice(0, 4)) {
    const lbl = (m.label || '').toLowerCase();
    const num = parseNumericPrice(m.value);
    if (num == null || num < lowBound || num > highBound) continue;
    if (lbl.includes('tp 1') || lbl.includes('tp1') || lbl.includes('target')) {
      guides.push({ label: 'TP1', price: num, color: theme.positive });
    } else if (lbl.includes('sl') || lbl.includes('stop') || lbl.includes('invalid')) {
      guides.push({ label: 'SL', price: num, color: theme.negative });
    } else if (lbl.includes('entry') || lbl.includes('spot')) {
      guides.push({ label: 'ENTRY', price: num, color: theme.accent });
    }
  }
  return guides.slice(0, 3);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateLineToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = String(text || '').trim();
  if (!clean || maxWidth <= 8) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let trimmed = clean;
  while (trimmed.length > 2 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed ? `${trimmed}…` : '';
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number | string,
  family: string,
  maxSize: number,
  minSize: number,
  maxWidth: number
): number {
  let size = maxSize;
  const clean = String(text || '').trim();
  if (!clean) return maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(clean).width <= maxWidth) {
      return size;
    }
    size -= 2;
  }
  ctx.font = `${weight} ${minSize}px ${family}`;
  return minSize;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = String(text || '').trim();
  if (!clean || maxLines <= 0) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  let wordIndex = 0;

  while (wordIndex < words.length) {
    const word = words[wordIndex];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      wordIndex += 1;
    } else if (current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        current = '';
        break;
      }
      current = '';
    } else {
      lines.push(truncateLineToWidth(ctx, word, maxWidth));
      wordIndex += 1;
      if (lines.length >= maxLines) {
        current = '';
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (wordIndex < words.length && lines.length === maxLines) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = truncateLineToWidth(ctx, `${last}…`, maxWidth);
  }
  return lines;
}

function wrapSvgLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const clean = String(text || '').trim();
  if (!clean || maxLines <= 0) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  let idx = 0;

  while (idx < words.length) {
    const w = words[idx];
    const cand = current ? `${current} ${w}` : w;
    if (cand.length <= maxCharsPerLine) {
      current = cand;
      idx += 1;
    } else if (current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        current = '';
        break;
      }
      current = '';
    } else {
      lines.push(w.slice(0, Math.max(4, maxCharsPerLine - 1)) + '…');
      idx += 1;
      if (lines.length >= maxLines) {
        current = '';
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (idx < words.length && lines.length === maxLines) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length >= maxCharsPerLine - 1
        ? `${last.slice(0, Math.max(4, maxCharsPerLine - 2))}…`
        : `${last}…`;
  }
  return lines;
}

function drawChartPanelOnCanvas(
  ctx: CanvasRenderingContext2D,
  design: SocialImageDesignConfig,
  theme: SocialThemePalette,
  x: number,
  y: number,
  w: number,
  h: number,
  lineColor: string,
  options?: {
    showGuides?: boolean;
    titleLabel?: string;
    fontMono?: string;
  }
) {
  const fontMono = options?.fontMono || '"JetBrains Mono", ui-monospace, monospace';
  const showGuides = options?.showGuides ?? true;

  ctx.save();
  ctx.fillStyle = theme.surface;
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const valid = design.sparklinePoints.filter(Number.isFinite);
  const pts = valid.length >= 2 ? valid : [100, 102, 101, 104, 103, 106, 108];
  const rawMin = Math.min(...pts);
  const rawMax = Math.max(...pts);

  const guides = showGuides ? extractChartGuideLevels(design, theme, rawMin, rawMax) : [];
  let plotMin = rawMin;
  let plotMax = rawMax;
  for (const g of guides) {
    if (g.price < plotMin) plotMin = g.price;
    if (g.price > plotMax) plotMax = g.price;
  }
  const span = Math.max(plotMax - plotMin, Math.abs(plotMax) * 0.004, 1e-9);
  const yMin = plotMin - span * 0.14;
  const yMax = plotMax + span * 0.14;

  const axisSpace = w >= 360 ? 96 : 74;
  const headerBand = h >= 170 ? 34 : 24;
  const pxLeft = x + 22;
  const pxRight = x + w - axisSpace - 14;
  const pyTop = y + headerBand + 10;
  const pyBot = y + h - 18;
  const plotW = Math.max(80, pxRight - pxLeft);
  const plotH = Math.max(52, pyBot - pyTop);

  const yFor = (val: number) => pyTop + ((yMax - val) / Math.max(yMax - yMin, 1e-9)) * plotH;

  // Top micro telemetry bar inside chart card
  const startV = pts[0];
  const endV = pts[pts.length - 1];
  const seriesDeltaPct = startV !== 0 ? ((endV - startV) / Math.abs(startV)) * 100 : 0;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.textMuted;
  ctx.font = `600 ${h >= 190 ? 13 : 11}px ${fontMono}`;
  ctx.fillText(
    options?.titleLabel || `${design.symbol || 'ASSET'} · PRICE ACTION CURVE`,
    pxLeft,
    y + headerBand * 0.54
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = seriesDeltaPct >= 0 ? theme.positive : theme.negative;
  ctx.fillText(
    `${seriesDeltaPct >= 0 ? '+' : ''}${seriesDeltaPct.toFixed(2)}% RANGE`,
    x + w - 20,
    y + headerBand * 0.54
  );
  ctx.textAlign = 'left';

  // Horizontal grid + Y-axis labels
  const gridTicks = [yMax, (yMax + yMin) / 2, yMin];
  ctx.font = `500 11px ${fontMono}`;
  gridTicks.forEach((tickVal, idx) => {
    const gy = pyTop + (idx / 2) * plotH;
    ctx.strokeStyle = hexToRgba(theme.textMuted, theme.isLight ? 0.14 : 0.12);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pxLeft, gy);
    ctx.lineTo(pxRight, gy);
    ctx.stroke();

    ctx.fillStyle = theme.textMuted;
    ctx.textAlign = 'left';
    ctx.fillText(formatAxisNumber(tickVal), pxRight + 10, gy);
  });

  // Guide target rails (Entry / TP1 / SL)
  const usedLabelYs: number[] = [];
  for (const g of guides) {
    const gy = yFor(g.price);
    ctx.save();
    ctx.strokeStyle = hexToRgba(g.color, 0.72);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(pxLeft, gy);
    ctx.lineTo(pxRight, gy);
    ctx.stroke();
    ctx.restore();

    let badgeY = Math.max(pyTop + 8, Math.min(pyBot - 8, gy));
    for (const prev of usedLabelYs) {
      if (Math.abs(badgeY - prev) < 16) badgeY = prev + 16;
    }
    badgeY = Math.min(pyBot - 6, badgeY);
    usedLabelYs.push(badgeY);

    ctx.fillStyle = g.color;
    ctx.font = `700 10px ${fontMono}`;
    ctx.fillText(`${g.label} ${formatAxisNumber(g.price)}`, pxRight + 10, badgeY);
  }

  // Curve coordinates
  const coords = pts.map((val, idx) => ({
    px: pxLeft + (idx / (pts.length - 1)) * plotW,
    py: yFor(val),
  }));

  // Gradient area fill
  ctx.beginPath();
  ctx.moveTo(coords[0].px, pyBot);
  for (const c of coords) {
    ctx.lineTo(c.px, c.py);
  }
  ctx.lineTo(coords[coords.length - 1].px, pyBot);
  ctx.closePath();
  const areaGrad = ctx.createLinearGradient(0, pyTop, 0, pyBot);
  areaGrad.addColorStop(0, hexToRgba(lineColor, 0.3));
  areaGrad.addColorStop(1, hexToRgba(lineColor, 0.0));
  ctx.fillStyle = areaGrad;
  ctx.fill();

  // Baseline dotted guide from start price
  ctx.save();
  ctx.strokeStyle = hexToRgba(lineColor, 0.25);
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(pxLeft, coords[0].py);
  ctx.lineTo(pxRight, coords[0].py);
  ctx.stroke();
  ctx.restore();

  // Smooth curve stroke
  ctx.beginPath();
  coords.forEach((c, i) => {
    if (i === 0) ctx.moveTo(c.px, c.py);
    else ctx.lineTo(c.px, c.py);
  });
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 3.6;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // Start + Live endpoint beacons
  ctx.fillStyle = hexToRgba(lineColor, 0.55);
  ctx.beginPath();
  ctx.arc(coords[0].px, coords[0].py, 4, 0, Math.PI * 2);
  ctx.fill();

  const last = coords[coords.length - 1];
  ctx.fillStyle = hexToRgba(lineColor, 0.24);
  ctx.beginPath();
  ctx.arc(last.px, last.py, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = lineColor;
  ctx.beginPath();
  ctx.arc(last.px, last.py, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMetricTile(
  ctx: CanvasRenderingContext2D,
  m: SocialMetricItem,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: SocialThemePalette,
  fontSans: string,
  fontMono: string
) {
  const toneCol =
    m.tone === 'positive'
      ? theme.positive
      : m.tone === 'negative'
      ? theme.negative
      : m.tone === 'accent'
      ? theme.accent
      : theme.textPrimary;

  ctx.save();
  ctx.fillStyle = theme.surface;
  roundRectPath(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left accent bar inside tile
  ctx.fillStyle = m.tone === 'neutral' ? hexToRgba(theme.accent, 0.65) : toneCol;
  roundRectPath(ctx, x + 10, y + 14, 4, Math.max(20, h - 28), 2);
  ctx.fill();

  const innerX = x + 26;
  const innerW = Math.max(60, w - 42);
  const labelSize = h >= 115 ? 17 : 15;
  const maxValSize = h >= 135 ? 30 : h >= 110 ? 27 : 23;

  ctx.textBaseline = 'top';
  ctx.fillStyle = theme.textMuted;
  ctx.font = `600 ${labelSize}px ${fontSans}`;
  ctx.fillText(truncateLineToWidth(ctx, m.label.toUpperCase(), innerW), innerX, y + Math.max(14, h * 0.16));

  const valSize = fitFontSize(ctx, m.value, 700, fontMono, maxValSize, 16, innerW);
  ctx.fillStyle = toneCol;
  ctx.font = `700 ${valSize}px ${fontMono}`;
  const valY = h >= 120 ? y + h * 0.43 : y + Math.max(38, h * 0.45);
  ctx.fillText(truncateLineToWidth(ctx, m.value, innerW), innerX, valY);

  if (h >= 125) {
    const caption =
      m.sub ||
      (m.tone === 'positive'
        ? 'UPSIDE OBJECTIVE'
        : m.tone === 'negative'
        ? 'RISK GUARD LEVEL'
        : m.tone === 'accent'
        ? 'VERIFIED SIGNAL'
        : 'REFERENCE ANCHOR');
    ctx.fillStyle = hexToRgba(theme.textMuted, 0.78);
    ctx.font = `600 12px ${fontMono}`;
    ctx.fillText(truncateLineToWidth(ctx, caption, innerW), innerX, y + h - 24);
  }
  ctx.restore();
}

function drawHighlightStrip(
  ctx: CanvasRenderingContext2D,
  items: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  theme: SocialThemePalette,
  fontSans: string,
  fontMono: string,
  heading = 'KEY DRIVERS & VALIDATION'
) {
  const cleanItems = items.map((s) => s.trim()).filter(Boolean).slice(0, 3);
  if (cleanItems.length === 0 || h < 85) return;

  ctx.save();
  ctx.fillStyle = theme.surface;
  roundRectPath(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = theme.accent;
  ctx.font = `700 13px ${fontMono}`;
  ctx.fillText(heading, x + 22, y + 16);

  const startY = y + 42;
  const availH = Math.max(36, h - 54);
  const rowH = availH / cleanItems.length;

  cleanItems.forEach((hl, i) => {
    const ry = startY + i * rowH;
    ctx.fillStyle = theme.accent;
    ctx.font = `700 15px ${fontMono}`;
    ctx.fillText(`0${i + 1}`, x + 22, ry + 2);

    ctx.fillStyle = theme.textPrimary;
    const textFontSize = rowH >= 54 ? 19 : 16;
    ctx.font = `500 ${textFontSize}px ${fontSans}`;
    const maxLines = rowH >= 56 ? 2 : 1;
    const lines = wrapTextLines(ctx, hl, w - 88, maxLines);
    lines.forEach((ln, li) => {
      ctx.fillText(ln, x + 64, ry + li * (textFontSize + 5));
    });
  });

  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  theme: SocialThemePalette,
  design: SocialImageDesignConfig
) {
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, theme.bgPrimary);
  bgGrad.addColorStop(1, theme.bgSecondary);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Corner radial ambient glow
  const glow = ctx.createRadialGradient(
    W * 0.85,
    H * 0.14,
    20,
    W * 0.85,
    H * 0.14,
    Math.max(W, H) * 0.65
  );
  glow.addColorStop(0, hexToRgba(theme.accent, theme.isLight ? 0.12 : 0.16));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const glowBottom = ctx.createRadialGradient(
    W * 0.15,
    H * 0.9,
    10,
    W * 0.15,
    H * 0.9,
    Math.max(W, H) * 0.45
  );
  glowBottom.addColorStop(0, hexToRgba(theme.positive, theme.isLight ? 0.05 : 0.08));
  glowBottom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glowBottom;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  if (design.bgPattern === 'grid') {
    ctx.strokeStyle = theme.gridColor;
    ctx.lineWidth = 1;
    const step = 56;
    for (let gx = 0; gx < W; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }
  } else if (design.bgPattern === 'dots') {
    ctx.fillStyle = theme.gridColor;
    const step = 36;
    for (let dx = 24; dx < W; dx += step) {
      for (let dy = 24; dy < H; dy += step) {
        ctx.beginPath();
        ctx.arc(dx, dy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (design.bgPattern === 'diagonal') {
    ctx.strokeStyle = theme.gridColor;
    ctx.lineWidth = 1;
    const step = 48;
    for (let x = -H; x < W + H; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + H, H);
      ctx.stroke();
    }
  } else if (design.bgPattern === 'radial') {
    ctx.strokeStyle = theme.gridColor;
    ctx.lineWidth = 1.2;
    for (let r = 140; r < Math.max(W, H) * 1.15; r += 130) {
      ctx.beginPath();
      ctx.arc(W * 0.82, H * 0.25, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function renderSocialGraphicToCanvas(
  canvas: HTMLCanvasElement,
  design: SocialImageDesignConfig
) {
  const format = getSocialFormat(design.formatId);
  const theme = getSocialTheme(design);
  const W = format.width;
  const H = format.height;

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isPortrait = H > W;
  const isStory = H >= 1650 && isPortrait;
  const isCompactBanner = H <= 700 && W >= 1100;
  const pad = isPortrait ? 60 : isCompactBanner ? 44 : 64;
  const contentW = W - pad * 2;
  const fontDisplay = '"Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
  const fontSans = '"DM Sans", system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  drawBackground(ctx, W, H, theme, design);

  // Outer crisp architectural frame
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  roundRectPath(ctx, 24, 24, W - 48, H - 48, 28);
  ctx.stroke();

  // Top Header Strip
  const headerY = pad - 4;
  const logoSize = isCompactBanner ? 34 : 40;
  ctx.fillStyle = theme.accent;
  roundRectPath(ctx, pad, headerY, logoSize, logoSize, 10);
  ctx.fill();

  // Geometric Qubrix cube inside mark
  ctx.strokeStyle = theme.isLight ? '#FFFFFF' : '#06090F';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  const cx = pad + logoSize / 2;
  const cy = headerY + logoSize / 2;
  const r = logoSize * 0.28;
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy - r * 0.45);
  ctx.lineTo(cx + r, cy + r * 0.55);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy + r * 0.55);
  ctx.lineTo(cx - r, cy - r * 0.45);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = theme.textPrimary;
  ctx.font = `700 ${isCompactBanner ? 19 : 22}px ${fontDisplay}`;
  ctx.textBaseline = 'middle';
  const brandLabel = design.brandName || 'QUBRIX BY ZORTED LABS';
  ctx.fillText(
    truncateLineToWidth(ctx, brandLabel, contentW * 0.52),
    pad + logoSize + 15,
    headerY + logoSize / 2
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = theme.textMuted;
  const rightMeta = [design.kicker, design.dateLabel].filter(Boolean).join(' · ');
  const metaSize = fitFontSize(ctx, rightMeta, 600, fontMono, isCompactBanner ? 15 : 17, 12, contentW * 0.42);
  ctx.font = `600 ${metaSize}px ${fontMono}`;
  ctx.fillText(truncateLineToWidth(ctx, rightMeta, contentW * 0.44), W - pad, headerY + logoSize / 2);
  ctx.textAlign = 'left';

  // Header divider line
  const bodyTop = headerY + logoSize + (isCompactBanner ? 22 : 28);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, bodyTop - 11);
  ctx.lineTo(W - pad, bodyTop - 11);
  ctx.stroke();

  const footerH = isCompactBanner ? 44 : 52;
  const footerY = H - pad - footerH + 14;
  const bodyBottom = footerY - 22;
  const bodyH = bodyBottom - bodyTop;

  const dirColor =
    design.directionLabel === 'SHORT'
      ? theme.negative
      : design.directionLabel === 'WAIT' || design.directionLabel === 'NEUTRAL'
      ? '#F59E0B'
      : theme.positive;

  // TEMPLATE LAYOUTS (100% Proportional Fill · Zero Blank Space)
  if (design.templateId === 'trade_signal') {
    if (isPortrait) {
      let curY = bodyTop + 8;
      ctx.textBaseline = 'top';
      ctx.fillStyle = dirColor;
      const kickerLine = `${design.symbol} · ${design.directionLabel} CONSENSUS SETUP`;
      const kSize = fitFontSize(ctx, kickerLine, 700, fontMono, 22, 16, contentW);
      ctx.font = `700 ${kSize}px ${fontMono}`;
      ctx.fillText(kickerLine, pad, curY);
      curY += kSize + 14;

      const priceFontSize = fitFontSize(ctx, design.priceText, 800, fontMono, isStory ? 78 : 68, 40, contentW);
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `800 ${priceFontSize}px ${fontMono}`;
      ctx.fillText(design.priceText, pad, curY);
      curY += priceFontSize + 10;

      const deltaLine = `${design.changePctText} (24H) · ${design.assetLabel}`;
      const deltaSize = fitFontSize(ctx, deltaLine, 700, fontMono, 26, 17, contentW);
      ctx.fillStyle = design.isPositiveChange ? theme.positive : theme.negative;
      ctx.font = `700 ${deltaSize}px ${fontMono}`;
      ctx.fillText(truncateLineToWidth(ctx, deltaLine, contentW), pad, curY);
      curY += deltaSize + 20;

      const headFont = isStory ? 42 : 35;
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${headFont}px ${fontDisplay}`;
      const hLines = wrapTextLines(ctx, design.headline, contentW, isStory ? 3 : 2);
      for (const line of hLines) {
        ctx.fillText(line, pad, curY);
        curY += headFont + 10;
      }

      if (isStory && design.subheadline.trim()) {
        ctx.fillStyle = theme.textMuted;
        ctx.font = `400 21px ${fontSans}`;
        const subLines = wrapTextLines(ctx, design.subheadline, contentW, 2);
        curY += 6;
        for (const sl of subLines) {
          ctx.fillText(sl, pad, curY);
          curY += 29;
        }
      }

      curY += 16;
      const remH = Math.max(360, bodyBottom - curY);
      const showHighlights = design.highlights.some((h) => h.trim()) && remH >= 520;
      const hlH = showHighlights ? Math.round(Math.min(250, remH * 0.25)) : 0;
      const gapY = 20;
      const gridTotalH = showHighlights
        ? Math.round((remH - hlH - gapY * 2) * 0.46)
        : Math.round((remH - gapY) * 0.45);
      const chartH = remH - gridTotalH - hlH - gapY * (showHighlights ? 2 : 1);

      drawChartPanelOnCanvas(ctx, design, theme, pad, curY, contentW, chartH, dirColor, {
        showGuides: true,
        fontMono,
      });

      const gridY = curY + chartH + gapY;
      const colW = (contentW - 18) / 2;
      const cellH = (gridTotalH - 18) / 2;
      design.metrics.slice(0, 4).forEach((m, i) => {
        const cxCell = pad + (i % 2) * (colW + 18);
        const cyCell = gridY + Math.floor(i / 2) * (cellH + 18);
        drawMetricTile(ctx, m, cxCell, cyCell, colW, cellH, theme, fontSans, fontMono);
      });

      if (showHighlights) {
        const hlY = gridY + gridTotalH + gapY;
        drawHighlightStrip(
          ctx,
          design.highlights,
          pad,
          hlY,
          contentW,
          bodyBottom - hlY,
          theme,
          fontSans,
          fontMono,
          'EXECUTION THESIS & ALIGNMENT'
        );
      }
    } else {
      // Landscape / Square / OG Banner
      const leftW = Math.round(contentW * 0.56);
      const rightX = pad + leftW + 28;
      const rightW = contentW - leftW - 28;

      let ly = bodyTop + 4;
      ctx.textBaseline = 'top';
      ctx.fillStyle = dirColor;
      const kickerTxt = `${design.symbol} · ${design.directionLabel} CONSENSUS`;
      const kSize = fitFontSize(ctx, kickerTxt, 700, fontMono, isCompactBanner ? 18 : 21, 14, leftW);
      ctx.font = `700 ${kSize}px ${fontMono}`;
      ctx.fillText(kickerTxt, pad, ly);
      ly += kSize + 10;

      const priceFontSize = fitFontSize(
        ctx,
        design.priceText,
        800,
        fontMono,
        isCompactBanner ? 46 : 58,
        32,
        leftW
      );
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `800 ${priceFontSize}px ${fontMono}`;
      ctx.fillText(design.priceText, pad, ly);
      ly += priceFontSize + 8;

      const subDelta = `${design.changePctText} · ${design.assetLabel}`;
      const subDeltaSize = fitFontSize(ctx, subDelta, 700, fontMono, isCompactBanner ? 18 : 22, 14, leftW);
      ctx.fillStyle = design.isPositiveChange ? theme.positive : theme.negative;
      ctx.font = `700 ${subDeltaSize}px ${fontMono}`;
      ctx.fillText(truncateLineToWidth(ctx, subDelta, leftW), pad, ly);
      ly += subDeltaSize + 16;

      const headFont = isCompactBanner ? 26 : 33;
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${headFont}px ${fontDisplay}`;
      const hLines = wrapTextLines(ctx, design.headline, leftW, isCompactBanner ? 2 : 3);
      for (const line of hLines) {
        ctx.fillText(line, pad, ly);
        ly += headFont + 9;
      }

      if (!isCompactBanner && design.subheadline.trim() && bodyBottom - ly > 260) {
        ctx.fillStyle = theme.textMuted;
        ctx.font = `400 18px ${fontSans}`;
        const subL = wrapTextLines(ctx, design.subheadline, leftW, 2);
        ly += 4;
        for (const sl of subL) {
          ctx.fillText(sl, pad, ly);
          ly += 25;
        }
      }

      const sparkY = ly + 14;
      const sparkH = Math.max(130, bodyBottom - sparkY);
      drawChartPanelOnCanvas(ctx, design, theme, pad, sparkY, leftW, sparkH, dirColor, {
        showGuides: true,
        fontMono,
      });

      const cards = design.metrics.slice(0, 4);
      const gap = 14;
      const cellH = (bodyH - gap * (cards.length - 1)) / Math.max(1, cards.length);
      cards.forEach((m, i) => {
        const cyCell = bodyTop + i * (cellH + gap);
        drawMetricTile(ctx, m, rightX, cyCell, rightW, cellH, theme, fontSans, fontMono);
      });
    }
  } else if (design.templateId === 'accuracy_proof') {
    ctx.textBaseline = 'top';
    let curY = bodyTop + 4;

    if (isPortrait) {
      // Hero Scorecard Panel
      const heroBoxH = isStory ? 265 : 225;
      ctx.fillStyle = theme.surface;
      roundRectPath(ctx, pad, curY, contentW, heroBoxH, 20);
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = theme.accent;
      ctx.font = `700 20px ${fontMono}`;
      ctx.fillText(
        truncateLineToWidth(ctx, `${design.heroStatLabel} · ${design.symbol}`, contentW - 52),
        pad + 26,
        curY + 22
      );

      const heroSize = fitFontSize(ctx, design.heroStatValue, 800, fontMono, 108, 56, contentW - 52);
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `800 ${heroSize}px ${fontMono}`;
      ctx.fillText(design.heroStatValue, pad + 26, curY + 56);

      // Visual accuracy progress gauge inside Hero box
      const parsedPct = Math.max(10, Math.min(100, parseFloat(design.heroStatValue.replace(/[^0-9.]/g, '')) || 82));
      const barY = curY + heroBoxH - 36;
      ctx.fillStyle = hexToRgba(theme.textMuted, 0.16);
      roundRectPath(ctx, pad + 26, barY, contentW - 52, 12, 6);
      ctx.fill();
      ctx.fillStyle = theme.positive;
      roundRectPath(ctx, pad + 26, barY, ((contentW - 52) * parsedPct) / 100, 12, 6);
      ctx.fill();

      curY += heroBoxH + 22;

      const headFont = isStory ? 38 : 32;
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${headFont}px ${fontDisplay}`;
      const hLines = wrapTextLines(ctx, design.headline, contentW, 2);
      for (const line of hLines) {
        ctx.fillText(line, pad, curY);
        curY += headFont + 10;
      }

      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 20px ${fontSans}`;
      const sLines = wrapTextLines(ctx, design.subheadline, contentW, 2);
      curY += 4;
      for (const sl of sLines) {
        ctx.fillText(sl, pad, curY);
        curY += 28;
      }

      curY += 16;
      const remH = Math.max(320, bodyBottom - curY);
      const showHl = isStory && design.highlights.some((h) => h.trim()) && remH >= 520;
      const hlH = showHl ? Math.round(Math.min(240, remH * 0.27)) : 0;
      const gapY = 18;
      const metricBandH = showHl
        ? Math.round((remH - hlH - gapY * 2) * 0.47)
        : Math.round((remH - gapY) * 0.48);
      const chartH = remH - metricBandH - hlH - gapY * (showHl ? 2 : 1);

      drawChartPanelOnCanvas(ctx, design, theme, pad, curY, contentW, chartH, theme.positive, {
        showGuides: false,
        titleLabel: 'SETTLED PERFORMANCE CURVE · BENCHMARK',
        fontMono,
      });

      const gridY = curY + chartH + gapY;
      const colW = (contentW - 18) / 2;
      const cellH = (metricBandH - 18) / 2;
      design.metrics.slice(0, 4).forEach((m, i) => {
        const cxCell = pad + (i % 2) * (colW + 18);
        const cyCell = gridY + Math.floor(i / 2) * (cellH + 18);
        drawMetricTile(ctx, m, cxCell, cyCell, colW, cellH, theme, fontSans, fontMono);
      });

      if (showHl) {
        const hlY = gridY + metricBandH + gapY;
        drawHighlightStrip(
          ctx,
          design.highlights,
          pad,
          hlY,
          contentW,
          bodyBottom - hlY,
          theme,
          fontSans,
          fontMono,
          'AUDIT VERIFICATION NOTES'
        );
      }
    } else {
      // Landscape / Square / OG Banner
      const leftHeroW = Math.round(contentW * 0.52);
      const chartX = pad + leftHeroW + 24;
      const chartW = contentW - leftHeroW - 24;
      const topRowH = Math.round(Math.min(220, bodyH * 0.36));

      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${isCompactBanner ? 17 : 20}px ${fontMono}`;
      ctx.fillText(
        truncateLineToWidth(ctx, `${design.heroStatLabel} · ${design.symbol}`, leftHeroW),
        pad,
        curY + 4
      );

      const heroValSize = fitFontSize(
        ctx,
        design.heroStatValue,
        800,
        fontMono,
        isCompactBanner ? 74 : 96,
        46,
        leftHeroW
      );
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `800 ${heroValSize}px ${fontMono}`;
      ctx.fillText(design.heroStatValue, pad, curY + 38);

      const parsedPct = Math.max(10, Math.min(100, parseFloat(design.heroStatValue.replace(/[^0-9.]/g, '')) || 82));
      const gaugeY = curY + Math.max(heroValSize + 52, topRowH - 18);
      ctx.fillStyle = hexToRgba(theme.textMuted, 0.16);
      roundRectPath(ctx, pad, gaugeY, leftHeroW - 12, 10, 5);
      ctx.fill();
      ctx.fillStyle = theme.positive;
      roundRectPath(ctx, pad, gaugeY, ((leftHeroW - 12) * parsedPct) / 100, 10, 5);
      ctx.fill();

      drawChartPanelOnCanvas(ctx, design, theme, chartX, curY, chartW, topRowH, theme.positive, {
        showGuides: false,
        titleLabel: 'VERIFIED EQUITY CURVE',
        fontMono,
      });

      curY += topRowH + 22;
      const headFont = isCompactBanner ? 26 : 34;
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 ${headFont}px ${fontDisplay}`;
      const hLines = wrapTextLines(ctx, design.headline, contentW, 2);
      for (const line of hLines) {
        ctx.fillText(line, pad, curY);
        curY += headFont + 8;
      }

      if (design.subheadline.trim()) {
        ctx.fillStyle = theme.textMuted;
        ctx.font = `400 ${isCompactBanner ? 16 : 20}px ${fontSans}`;
        const sLines = wrapTextLines(ctx, design.subheadline, contentW, 2);
        curY += 4;
        for (const sl of sLines) {
          ctx.fillText(sl, pad, curY);
          curY += isCompactBanner ? 22 : 27;
        }
      }

      const rowY = curY + 18;
      const remGridH = Math.max(106, bodyBottom - rowY);
      const isSquare = W === H;
      const cols = isSquare ? 2 : Math.min(4, Math.max(1, design.metrics.length));
      const rows = isSquare ? 2 : 1;
      const colW = (contentW - 18 * (cols - 1)) / cols;
      const cellH = (remGridH - 16 * (rows - 1)) / rows;
      design.metrics.slice(0, 4).forEach((m, i) => {
        const cxCell = pad + (i % cols) * (colW + 18);
        const cyCell = rowY + Math.floor(i / cols) * (cellH + 16);
        drawMetricTile(ctx, m, cxCell, cyCell, colW, cellH, theme, fontSans, fontMono);
      });
    }
  } else if (design.templateId === 'alpha_thesis') {
    ctx.textBaseline = 'top';
    let curY = bodyTop + 6;
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${isCompactBanner ? 17 : 20}px ${fontMono}`;
    ctx.fillText(
      truncateLineToWidth(ctx, `${design.symbol || 'MARKET THESIS'} · ${design.assetLabel}`, contentW),
      pad,
      curY
    );
    curY += 34;

    const remH = bodyBottom - curY;
    const quoteH = Math.round(remH * (isPortrait ? 0.56 : 0.6));
    const lowerY = curY + quoteH + 18;
    const lowerH = Math.max(120, bodyBottom - lowerY);

    // Architectural editorial quote card (tightly filled)
    ctx.fillStyle = theme.surface;
    roundRectPath(ctx, pad, curY, contentW, quoteH, 22);
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Left accent spine
    ctx.fillStyle = theme.accent;
    roundRectPath(ctx, pad + 18, curY + 26, 6, quoteH - 52, 3);
    ctx.fill();

    ctx.fillStyle = hexToRgba(theme.accent, 0.45);
    ctx.font = `800 ${isCompactBanner ? 62 : 76}px ${fontDisplay}`;
    ctx.fillText('“', pad + 42, curY + 14);

    const headSize = isPortrait ? (isStory ? 44 : 38) : isCompactBanner ? 30 : 38;
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `700 ${headSize}px ${fontDisplay}`;
    const hLines = wrapTextLines(ctx, design.headline, contentW - 104, isPortrait ? 5 : 3);
    let qy = curY + (isCompactBanner ? 62 : 76);
    for (const ln of hLines) {
      ctx.fillText(ln, pad + 48, qy);
      qy += headSize + 12;
    }

    if (design.subheadline.trim()) {
      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 ${isCompactBanner ? 17 : 21}px ${fontSans}`;
      const subLines = wrapTextLines(ctx, design.subheadline, contentW - 104, isPortrait ? 4 : 2);
      qy += 10;
      for (const sl of subLines) {
        if (qy + 30 > curY + quoteH - 56) break;
        ctx.fillText(sl, pad + 48, qy);
        qy += isCompactBanner ? 24 : 30;
      }
    }

    // Bottom attribution anchor bar inside quote box
    const anchorY = curY + quoteH - 44;
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${isCompactBanner ? 16 : 19}px ${fontMono}`;
    ctx.fillText(
      truncateLineToWidth(
        ctx,
        `${design.symbol} · ${design.priceText} (${design.changePctText}) · ${design.directionLabel}`,
        contentW - 104
      ),
      pad + 48,
      anchorY
    );

    // Lower context band (Chart + Thesis Metrics — fills remainder of canvas completely!)
    if (isPortrait && lowerH >= 380) {
      const chartH = Math.round(lowerH * 0.5);
      drawChartPanelOnCanvas(
        ctx,
        design,
        theme,
        pad,
        lowerY,
        contentW,
        chartH,
        design.isPositiveChange ? theme.positive : theme.negative,
        { showGuides: false, titleLabel: `${design.symbol} CONTEXT TREND`, fontMono }
      );
      const mY = lowerY + chartH + 16;
      const mH = bodyBottom - mY;
      const colW = (contentW - 16) / 2;
      const cellH = (mH - 16) / 2;
      design.metrics.slice(0, 4).forEach((m, i) => {
        drawMetricTile(
          ctx,
          m,
          pad + (i % 2) * (colW + 16),
          mY + Math.floor(i / 2) * (cellH + 16),
          colW,
          cellH,
          theme,
          fontSans,
          fontMono
        );
      });
    } else {
      const leftMetricsW = Math.round(contentW * 0.54);
      const rightChartX = pad + leftMetricsW + 18;
      const rightChartW = contentW - leftMetricsW - 18;
      const cols = 2;
      const rows = lowerH >= 190 ? 2 : 1;
      const colW = (leftMetricsW - 14) / cols;
      const cellH = (lowerH - (rows > 1 ? 14 : 0)) / rows;
      design.metrics.slice(0, cols * rows).forEach((m, i) => {
        drawMetricTile(
          ctx,
          m,
          pad + (i % cols) * (colW + 14),
          lowerY + Math.floor(i / cols) * (cellH + 14),
          colW,
          cellH,
          theme,
          fontSans,
          fontMono
        );
      });
      drawChartPanelOnCanvas(
        ctx,
        design,
        theme,
        rightChartX,
        lowerY,
        rightChartW,
        lowerH,
        design.isPositiveChange ? theme.positive : theme.negative,
        { showGuides: false, titleLabel: 'PRICE CONTEXT', fontMono }
      );
    }
  } else if (design.templateId === 'market_pulse') {
    ctx.textBaseline = 'top';
    let curY = bodyTop + 4;
    const headFont = isPortrait ? (isStory ? 44 : 38) : isCompactBanner ? 31 : 40;
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `800 ${headFont}px ${fontDisplay}`;
    const hLines = wrapTextLines(ctx, design.headline, contentW, 2);
    for (const line of hLines) {
      ctx.fillText(line, pad, curY);
      curY += headFont + 8;
    }

    if (design.subheadline.trim() && !isCompactBanner) {
      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 18px ${fontSans}`;
      const subL = wrapTextLines(ctx, design.subheadline, contentW, isPortrait ? 2 : 1);
      curY += 2;
      for (const sl of subL) {
        ctx.fillText(sl, pad, curY);
        curY += 25;
      }
    }

    curY += 14;
    const remH = Math.max(300, bodyBottom - curY);
    const showHighlights = isStory && design.highlights.some((h) => h.trim()) && remH >= 640;
    const hlH = showHighlights ? Math.round(Math.min(240, remH * 0.25)) : 0;
    const gapY = 18;
    const spotH = showHighlights
      ? Math.round((remH - hlH - gapY * 2) * 0.45)
      : Math.round((remH - gapY) * (isPortrait ? 0.52 : 0.56));
    const stripY = curY + spotH + gapY;
    const stripH = remH - spotH - hlH - gapY * (showHighlights ? 2 : 1);

    // Main feature spot card
    ctx.fillStyle = theme.surface;
    roundRectPath(ctx, pad, curY, contentW, spotH, 20);
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (isPortrait && spotH >= 340) {
      // Portrait tall spot card: Price block on top, tall chart below inside hero box
      ctx.fillStyle = theme.textMuted;
      ctx.font = `600 18px ${fontMono}`;
      ctx.fillText(
        truncateLineToWidth(ctx, `${design.symbol} · ${design.assetLabel}`, contentW - 52),
        pad + 26,
        curY + 22
      );

      const pSize = fitFontSize(ctx, design.priceText, 800, fontMono, 64, 38, contentW * 0.55);
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `800 ${pSize}px ${fontMono}`;
      ctx.fillText(design.priceText, pad + 26, curY + 52);

      const moveText = `${design.changePctText} · ${design.directionLabel}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = design.isPositiveChange ? theme.positive : theme.negative;
      ctx.font = `700 26px ${fontMono}`;
      ctx.fillText(moveText, pad + contentW - 26, curY + 68);
      ctx.textAlign = 'left';

      drawChartPanelOnCanvas(
        ctx,
        design,
        theme,
        pad + 20,
        curY + 132,
        contentW - 40,
        spotH - 152,
        design.isPositiveChange ? theme.positive : theme.negative,
        { showGuides: true, fontMono }
      );
    } else {
      const leftCardW = contentW * 0.43;
      ctx.fillStyle = theme.textMuted;
      ctx.font = `600 ${isCompactBanner ? 15 : 17}px ${fontMono}`;
      ctx.fillText(
        truncateLineToWidth(ctx, `${design.symbol} · ${design.assetLabel}`, leftCardW - 24),
        pad + 28,
        curY + 22
      );

      const pSize = fitFontSize(ctx, design.priceText, 800, fontMono, isCompactBanner ? 44 : 54, 30, leftCardW - 24);
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `800 ${pSize}px ${fontMono}`;
      ctx.fillText(design.priceText, pad + 28, curY + 54);

      ctx.fillStyle = design.isPositiveChange ? theme.positive : theme.negative;
      ctx.font = `700 ${isCompactBanner ? 20 : 24}px ${fontMono}`;
      ctx.fillText(
        truncateLineToWidth(ctx, `${design.changePctText} · ${design.directionLabel}`, leftCardW - 24),
        pad + 28,
        curY + 54 + pSize + 14
      );

      drawChartPanelOnCanvas(
        ctx,
        design,
        theme,
        pad + leftCardW + 12,
        curY + 16,
        contentW - leftCardW - 28,
        spotH - 32,
        design.isPositiveChange ? theme.positive : theme.negative,
        { showGuides: true, fontMono }
      );
    }

    // Metrics strip cleanly filling remaining height
    const isSquare = W === H;
    const cols = isPortrait || isSquare ? 2 : Math.min(4, Math.max(1, design.metrics.length));
    const rows = isPortrait || isSquare ? 2 : 1;
    const colW = (contentW - 18 * (cols - 1)) / cols;
    const cellH = (stripH - 16 * (rows - 1)) / rows;
    design.metrics.slice(0, 4).forEach((m, i) => {
      const cxCell = pad + (i % cols) * (colW + 18);
      const cyCell = stripY + Math.floor(i / cols) * (cellH + 16);
      drawMetricTile(ctx, m, cxCell, cyCell, colW, cellH, theme, fontSans, fontMono);
    });

    if (showHighlights) {
      const hlY = stripY + stripH + gapY;
      drawHighlightStrip(
        ctx,
        design.highlights,
        pad,
        hlY,
        contentW,
        bodyBottom - hlY,
        theme,
        fontSans,
        fontMono,
        'KEY MARKET DRIVERS'
      );
    }
  } else if (design.templateId === 'vs_comparison') {
    // Structural Two-Column Comparison Matrix
    ctx.textBaseline = 'top';
    let curY = bodyTop + 4;
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${isCompactBanner ? 17 : 20}px ${fontMono}`;
    ctx.fillText(
      truncateLineToWidth(ctx, `${design.symbol} · STRUCTURAL COMPARISON MATRIX`, contentW),
      pad,
      curY
    );
    curY += 32;

    const headFont = isPortrait ? (isStory ? 42 : 36) : isCompactBanner ? 28 : 38;
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `800 ${headFont}px ${fontDisplay}`;
    const hLines = wrapTextLines(ctx, design.headline, contentW, 2);
    for (const line of hLines) {
      ctx.fillText(line, pad, curY);
      curY += headFont + 8;
    }

    if (design.subheadline.trim()) {
      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 ${isCompactBanner ? 16 : 20}px ${fontSans}`;
      const subLines = wrapTextLines(ctx, design.subheadline, contentW, isPortrait ? 2 : 1);
      curY += 4;
      for (const sl of subLines) {
        ctx.fillText(sl, pad, curY);
        curY += isCompactBanner ? 22 : 27;
      }
    }

    curY += 18;
    const remH = Math.max(220, bodyBottom - curY);
    const showBottomMetrics = isPortrait && remH >= 520;
    const metricsBandH = showBottomMetrics ? Math.round(Math.min(240, remH * 0.28)) : 0;
    const matrixH = showBottomMetrics ? remH - metricsBandH - 18 : remH;

    const leftColTitle = design.compareLeftLabel || 'LEGACY WORKFLOW';
    const rightColTitle = design.compareRightLabel || `${design.brandName.split(' ')[0] || 'QUBRIX'} ENGINE`;
    const colGap = 20;
    const colW = (contentW - colGap) / 2;

    // Left (Baseline) Card & Right (Qubrix Advantage) Card
    const drawCompareColumn = (
      x: number,
      title: string,
      isAdvantaged: boolean,
      rows: Array<{ label: string; text: string }>
    ) => {
      ctx.save();
      ctx.fillStyle = theme.surface;
      roundRectPath(ctx, x, curY, colW, matrixH, 20);
      ctx.fill();
      ctx.strokeStyle = isAdvantaged ? hexToRgba(theme.accent, 0.65) : theme.border;
      ctx.lineWidth = isAdvantaged ? 2 : 1.5;
      ctx.stroke();

      // Column header
      ctx.fillStyle = isAdvantaged ? hexToRgba(theme.accent, 0.14) : hexToRgba(theme.textMuted, 0.08);
      roundRectPath(ctx, x + 1, curY + 1, colW - 2, 52, 18);
      ctx.fill();

      ctx.textBaseline = 'middle';
      ctx.fillStyle = isAdvantaged ? theme.accent : theme.textMuted;
      ctx.font = `700 15px ${fontMono}`;
      ctx.fillText(truncateLineToWidth(ctx, title, colW - 44), x + 22, curY + 27);

      const listTop = curY + 66;
      const listAvailH = Math.max(80, matrixH - 78);
      const itemH = listAvailH / Math.max(1, rows.length);

      ctx.textBaseline = 'top';
      rows.forEach((row, idx) => {
        const ry = listTop + idx * itemH;
        if (idx > 0) {
          ctx.strokeStyle = hexToRgba(theme.textMuted, 0.12);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 20, ry - 4);
          ctx.lineTo(x + colW - 20, ry - 4);
          ctx.stroke();
        }

        ctx.fillStyle = isAdvantaged ? theme.positive : theme.negative;
        ctx.font = `700 18px ${fontMono}`;
        ctx.fillText(isAdvantaged ? '✓' : '—', x + 22, ry + 6);

        ctx.fillStyle = theme.textMuted;
        ctx.font = `600 12px ${fontMono}`;
        ctx.fillText(truncateLineToWidth(ctx, row.label.toUpperCase(), colW - 64), x + 52, ry + 8);

        ctx.fillStyle = isAdvantaged ? theme.textPrimary : theme.textMuted;
        const bodyFont = itemH >= 96 ? 19 : 16;
        ctx.font = `500 ${bodyFont}px ${fontSans}`;
        const wrapped = wrapTextLines(ctx, row.text, colW - 64, itemH >= 105 ? 3 : 2);
        wrapped.forEach((ln, li) => {
          ctx.fillText(ln, x + 52, ry + 28 + li * (bodyFont + 5));
        });
      });

      ctx.restore();
    };

    const hlRows = design.highlights.map((h) => h.trim()).filter(Boolean);
    const metricRows = design.metrics.slice(0, 4);
    const advRows =
      hlRows.length > 0
        ? hlRows.slice(0, 4).map((h, i) => ({
            label: metricRows[i]?.label || `CAPABILITY 0${i + 1}`,
            text: h,
          }))
        : metricRows.map((m) => ({ label: m.label, text: m.value }));

    const baseRows = advRows.map((r, i) => ({
      label: r.label,
      text:
        i === 0
          ? 'Manual screenshot markup & static spreadsheets'
          : i === 1
          ? 'Unverified single-timeframe alerts without calibration'
          : i === 2
          ? 'Fragmented tools with delayed execution telemetry'
          : 'Unlogged discretionary guesses & manual tracking',
    }));

    drawCompareColumn(pad, leftColTitle, false, baseRows);
    drawCompareColumn(pad + colW + colGap, rightColTitle, true, advRows);

    if (showBottomMetrics) {
      const mY = curY + matrixH + 18;
      const mColW = (contentW - 18) / 2;
      const mCellH = (bodyBottom - mY - 16) / 2;
      design.metrics.slice(0, 4).forEach((m, i) => {
        drawMetricTile(
          ctx,
          m,
          pad + (i % 2) * (mColW + 18),
          mY + Math.floor(i / 2) * (mCellH + 16),
          mColW,
          mCellH,
          theme,
          fontSans,
          fontMono
        );
      });
    }
  } else {
    // feature_launch
    ctx.textBaseline = 'top';
    let curY = bodyTop + 4;
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${isCompactBanner ? 17 : 20}px ${fontMono}`;
    ctx.fillText(
      truncateLineToWidth(ctx, `${design.heroStatValue} · ${design.heroStatLabel}`, contentW),
      pad,
      curY
    );
    curY += 32;

    const headFont = isPortrait ? (isStory ? 44 : 38) : isCompactBanner ? 31 : 42;
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `800 ${headFont}px ${fontDisplay}`;
    const hLines = wrapTextLines(ctx, design.headline, contentW, 2);
    for (const line of hLines) {
      ctx.fillText(line, pad, curY);
      curY += headFont + 8;
    }

    if (design.subheadline.trim()) {
      ctx.fillStyle = theme.textMuted;
      ctx.font = `400 ${isCompactBanner ? 17 : 21}px ${fontSans}`;
      const subLines = wrapTextLines(ctx, design.subheadline, contentW, 2);
      curY += 4;
      for (const line of subLines) {
        ctx.fillText(line, pad, curY);
        curY += isCompactBanner ? 24 : 29;
      }
    }

    curY += 20;
    const cleanHighlights = design.highlights.map((h) => h.trim()).filter(Boolean).slice(0, 4);
    const items = cleanHighlights.length > 0 ? cleanHighlights : ['Programmatic Quant Engine Live'];
    const remH = Math.max(180, bodyBottom - curY);

    // On tall formats (4:5, 9:16), include bottom 2x2 metrics strip so 100% of height is balanced
    const includeBottomKpis = isPortrait && remH >= 480 && design.metrics.length > 0;
    const kpiBandH = includeBottomKpis ? Math.round(Math.min(260, remH * 0.34)) : 0;
    const listAreaH = includeBottomKpis ? remH - kpiBandH - 20 : remH;
    const rowGap = 14;
    const rowH = (listAreaH - rowGap * (items.length - 1)) / items.length;

    items.forEach((hl, i) => {
      const cyRow = curY + i * (rowH + rowGap);
      ctx.fillStyle = theme.surface;
      roundRectPath(ctx, pad, cyRow, contentW, rowH, 16);
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Accent left indicator
      ctx.fillStyle = theme.accent;
      roundRectPath(ctx, pad + 12, cyRow + 16, 4, Math.max(20, rowH - 32), 2);
      ctx.fill();

      const textX = pad + 88;
      const textMaxW = contentW - 114;
      const hlFontSize = rowH >= 110 ? 22 : isCompactBanner ? 18 : 20;
      ctx.font = `600 ${hlFontSize}px ${fontSans}`;
      const wrapped = wrapTextLines(ctx, hl, textMaxW, rowH >= 96 ? 2 : 1);
      const totalTextH = wrapped.length * (hlFontSize + 6) - 6;
      const startTextY = cyRow + (rowH - totalTextH) / 2;

      ctx.fillStyle = theme.accent;
      ctx.font = `700 22px ${fontMono}`;
      ctx.fillText(`0${i + 1}`, pad + 32, cyRow + rowH / 2 - 11);

      ctx.fillStyle = theme.textPrimary;
      ctx.font = `600 ${hlFontSize}px ${fontSans}`;
      wrapped.forEach((ln, li) => {
        ctx.fillText(ln, textX, startTextY + li * (hlFontSize + 6));
      });
    });

    if (includeBottomKpis) {
      const kpiY = curY + listAreaH + 20;
      const colW = (contentW - 18) / 2;
      const cellH = (bodyBottom - kpiY - 16) / 2;
      design.metrics.slice(0, 4).forEach((m, i) => {
        drawMetricTile(
          ctx,
          m,
          pad + (i % 2) * (colW + 18),
          kpiY + Math.floor(i / 2) * (cellH + 16),
          colW,
          cellH,
          theme,
          fontSans,
          fontMono
        );
      });
    }
  }

  // Footer CTA Strip
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, footerY - 14);
  ctx.lineTo(W - pad, footerY - 14);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.textPrimary;
  ctx.font = `600 ${isCompactBanner ? 17 : 19}px ${fontSans}`;
  ctx.fillText(
    truncateLineToWidth(ctx, design.footerCta || 'qubrix.ai', contentW * 0.68),
    pad,
    footerY + 12
  );

  if (design.showWatermark) {
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${isCompactBanner ? 17 : 19}px ${fontMono}`;
    ctx.fillText(
      truncateLineToWidth(ctx, design.handleText || '@QubrixLabs', contentW * 0.3),
      W - pad,
      footerY + 12
    );
    ctx.textAlign = 'left';
  }
}

export async function exportSocialGraphicBlob(
  design: SocialImageDesignConfig,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png'
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  renderSocialGraphicToCanvas(canvas, design);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Canvas image export failed.'));
        else resolve(blob);
      },
      mimeType,
      0.96
    );
  });
}

function buildSvgChart(
  design: SocialImageDesignConfig,
  theme: SocialThemePalette,
  x: number,
  y: number,
  w: number,
  h: number,
  lineColor: string,
  titleLabel?: string
): string {
  const pts =
    design.sparklinePoints.filter(Number.isFinite).length >= 2
      ? design.sparklinePoints.filter(Number.isFinite)
      : [100, 102, 101, 104, 103, 106, 108];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = Math.max(max - min, Math.abs(max) * 0.004, 1e-9);
  const axisW = w >= 360 ? 92 : 70;
  const pxLeft = x + 20;
  const pxRight = x + w - axisW - 12;
  const pyTop = y + 38;
  const pyBot = y + h - 18;
  const plotW = Math.max(60, pxRight - pxLeft);
  const plotH = Math.max(40, pyBot - pyTop);
  const yMin = min - span * 0.14;
  const yMax = max + span * 0.14;
  const yFor = (v: number) => pyTop + ((yMax - v) / Math.max(yMax - yMin, 1e-9)) * plotH;

  const coords = pts.map((v, i) => ({
    px: pxLeft + (i / (pts.length - 1)) * plotW,
    py: yFor(v),
  }));
  const poly = coords.map((c) => `${c.px.toFixed(1)},${c.py.toFixed(1)}`).join(' ');
  const areaPoly = `${pxLeft.toFixed(1)},${pyBot.toFixed(1)} ${poly} ${pxRight.toFixed(1)},${pyBot.toFixed(1)}`;
  const deltaPct = pts[0] !== 0 ? ((pts[pts.length - 1] - pts[0]) / Math.abs(pts[0])) * 100 : 0;
  const last = coords[coords.length - 1];
  const gradId = `chartGrad_${Math.round(x)}_${Math.round(y)}`;

  return `
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${lineColor}" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="${lineColor}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.5"/>
    <text x="${pxLeft}" y="${y + 22}" fill="${theme.textMuted}" font-family="JetBrains Mono, monospace" font-size="12" font-weight="600">${escapeXml(titleLabel || `${design.symbol} · PRICE CURVE`)}</text>
    <text x="${x + w - 18}" y="${y + 22}" text-anchor="end" fill="${deltaPct >= 0 ? theme.positive : theme.negative}" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(2)}% RANGE</text>
    <line x1="${pxLeft}" y1="${pyTop}" x2="${pxRight}" y2="${pyTop}" stroke="${theme.gridColor}" stroke-width="1"/>
    <line x1="${pxLeft}" y1="${(pyTop + pyBot) / 2}" x2="${pxRight}" y2="${(pyTop + pyBot) / 2}" stroke="${theme.gridColor}" stroke-width="1"/>
    <line x1="${pxLeft}" y1="${pyBot}" x2="${pxRight}" y2="${pyBot}" stroke="${theme.gridColor}" stroke-width="1"/>
    <text x="${pxRight + 8}" y="${pyTop + 4}" fill="${theme.textMuted}" font-family="JetBrains Mono, monospace" font-size="11">${escapeXml(formatAxisNumber(yMax))}</text>
    <text x="${pxRight + 8}" y="${(pyTop + pyBot) / 2 + 4}" fill="${theme.textMuted}" font-family="JetBrains Mono, monospace" font-size="11">${escapeXml(formatAxisNumber((yMax + yMin) / 2))}</text>
    <text x="${pxRight + 8}" y="${pyBot + 4}" fill="${theme.textMuted}" font-family="JetBrains Mono, monospace" font-size="11">${escapeXml(formatAxisNumber(yMin))}</text>
    <polygon fill="url(#${gradId})" points="${areaPoly}"/>
    <polyline fill="none" stroke="${lineColor}" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round" points="${poly}"/>
    <circle cx="${last.px.toFixed(1)}" cy="${last.py.toFixed(1)}" r="9" fill="${lineColor}" fill-opacity="0.22"/>
    <circle cx="${last.px.toFixed(1)}" cy="${last.py.toFixed(1)}" r="4.5" fill="${lineColor}"/>
  `;
}

function buildSvgMetricTile(
  m: SocialMetricItem,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: SocialThemePalette
): string {
  const toneCol =
    m.tone === 'positive'
      ? theme.positive
      : m.tone === 'negative'
      ? theme.negative
      : m.tone === 'accent'
      ? theme.accent
      : theme.textPrimary;
  const barCol = m.tone === 'neutral' ? theme.accent : toneCol;
  const valFont = m.value.length > 16 ? 19 : 25;
  return `
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.5"/>
    <rect x="${x + 10}" y="${y + 14}" width="4" height="${Math.max(20, h - 28)}" rx="2" fill="${barCol}"/>
    <text x="${x + 26}" y="${y + Math.max(30, h * 0.3)}" fill="${theme.textMuted}" font-family="DM Sans, system-ui, sans-serif" font-size="15" font-weight="600">${escapeXml(m.label.toUpperCase())}</text>
    <text x="${x + 26}" y="${y + Math.max(64, h * 0.65)}" fill="${toneCol}" font-family="JetBrains Mono, monospace" font-size="${valFont}" font-weight="700">${escapeXml(m.value)}</text>
  `;
}

export function exportSocialGraphicSvg(design: SocialImageDesignConfig): string {
  const format = getSocialFormat(design.formatId);
  const theme = getSocialTheme(design);
  const W = format.width;
  const H = format.height;
  const isPortrait = H > W;
  const isCompactBanner = H <= 700 && W >= 1100;
  const pad = isPortrait ? 60 : isCompactBanner ? 44 : 64;
  const contentW = W - pad * 2;
  const bodyTop = pad + 64;
  const footerY = H - pad - (isCompactBanner ? 30 : 38);
  const bodyBottom = footerY - 22;
  const bodyH = bodyBottom - bodyTop;
  const dirColor =
    design.directionLabel === 'SHORT'
      ? theme.negative
      : design.directionLabel === 'WAIT' || design.directionLabel === 'NEUTRAL'
      ? '#F59E0B'
      : theme.positive;

  // Background pattern overlay
  let patternDefs = '';
  let patternRect = '';
  if (design.bgPattern === 'grid') {
    patternDefs = `<pattern id="qbPat" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M 56 0 L 0 0 0 56" fill="none" stroke="${theme.gridColor}" stroke-width="1"/></pattern>`;
    patternRect = `<rect width="${W}" height="${H}" fill="url(#qbPat)"/>`;
  } else if (design.bgPattern === 'dots') {
    patternDefs = `<pattern id="qbPat" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="18" cy="18" r="1.8" fill="${theme.gridColor}"/></pattern>`;
    patternRect = `<rect width="${W}" height="${H}" fill="url(#qbPat)"/>`;
  } else if (design.bgPattern === 'diagonal') {
    patternDefs = `<pattern id="qbPat" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M-12,12 l24,-24 M0,48 l48,-48 M36,60 l24,-24" stroke="${theme.gridColor}" stroke-width="1"/></pattern>`;
    patternRect = `<rect width="${W}" height="${H}" fill="url(#qbPat)"/>`;
  } else if (design.bgPattern === 'radial') {
    patternRect = [180, 320, 460, 600, 740]
      .map((r) => `<circle cx="${W * 0.82}" cy="${H * 0.25}" r="${r}" fill="none" stroke="${theme.gridColor}" stroke-width="1.2"/>`)
      .join('');
  }

  let bodySvg = '';

  if (design.templateId === 'trade_signal') {
    if (isPortrait) {
      const hLines = wrapSvgLines(design.headline, 36, 3);
      const headEnd = bodyTop + 170 + hLines.length * 46;
      const remH = Math.max(360, bodyBottom - headEnd);
      const chartH = Math.round(remH * 0.44);
      const gridY = headEnd + chartH + 20;
      const colW = (contentW - 18) / 2;
      const cellH = (bodyBottom - gridY - 18) / 2;

      bodySvg = `
        <text x="${pad}" y="${bodyTop + 26}" fill="${dirColor}" font-family="JetBrains Mono, monospace" font-size="20" font-weight="700">${escapeXml(design.symbol)} · ${escapeXml(design.directionLabel)} SETUP</text>
        <text x="${pad}" y="${bodyTop + 98}" fill="${theme.textPrimary}" font-family="JetBrains Mono, monospace" font-size="64" font-weight="800">${escapeXml(design.priceText)}</text>
        <text x="${pad}" y="${bodyTop + 136}" fill="${design.isPositiveChange ? theme.positive : theme.negative}" font-family="JetBrains Mono, monospace" font-size="24" font-weight="700">${escapeXml(design.changePctText)} (24H) · ${escapeXml(design.assetLabel)}</text>
        ${hLines.map((ln, idx) => `<text x="${pad}" y="${bodyTop + 188 + idx * 46}" fill="${theme.textPrimary}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="36" font-weight="700">${escapeXml(ln)}</text>`).join('')}
        ${buildSvgChart(design, theme, pad, headEnd, contentW, chartH, dirColor)}
        ${design.metrics.slice(0, 4).map((m, i) => buildSvgMetricTile(m, pad + (i % 2) * (colW + 18), gridY + Math.floor(i / 2) * (cellH + 18), colW, cellH, theme)).join('')}
      `;
    } else {
      const leftW = Math.round(contentW * 0.56);
      const rightX = pad + leftW + 28;
      const rightW = contentW - leftW - 28;
      const hLines = wrapSvgLines(design.headline, 34, isCompactBanner ? 2 : 3);
      const sy = bodyTop + (isCompactBanner ? 182 : 244) + (hLines.length - 1) * 34;
      const sh = Math.max(130, bodyBottom - sy);
      const cards = design.metrics.slice(0, 4);
      const cellH = (bodyH - 14 * (cards.length - 1)) / Math.max(1, cards.length);

      bodySvg = `
        <text x="${pad}" y="${bodyTop + 22}" fill="${dirColor}" font-family="JetBrains Mono, monospace" font-size="20" font-weight="700">${escapeXml(design.symbol)} · ${escapeXml(design.directionLabel)} CONSENSUS</text>
        <text x="${pad}" y="${bodyTop + (isCompactBanner ? 74 : 92)}" fill="${theme.textPrimary}" font-family="JetBrains Mono, monospace" font-size="${isCompactBanner ? 44 : 54}" font-weight="800">${escapeXml(design.priceText)}</text>
        <text x="${pad}" y="${bodyTop + (isCompactBanner ? 112 : 134)}" fill="${design.isPositiveChange ? theme.positive : theme.negative}" font-family="JetBrains Mono, monospace" font-size="22" font-weight="700">${escapeXml(design.changePctText)} · ${escapeXml(design.assetLabel)}</text>
        ${hLines.map((ln, idx) => `<text x="${pad}" y="${bodyTop + (isCompactBanner ? 152 : 186) + idx * 38}" fill="${theme.textPrimary}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="${isCompactBanner ? 26 : 31}" font-weight="700">${escapeXml(ln)}</text>`).join('')}
        ${buildSvgChart(design, theme, pad, sy, leftW, sh, dirColor)}
        ${cards.map((m, i) => buildSvgMetricTile(m, rightX, bodyTop + i * (cellH + 14), rightW, cellH, theme)).join('')}
      `;
    }
  } else if (design.templateId === 'accuracy_proof') {
    const hLines = wrapSvgLines(design.headline, isPortrait ? 38 : 48, 2);
    const topH = Math.round(bodyH * (isPortrait ? 0.25 : 0.34));
    const headY = bodyTop + topH + 34;
    const afterHeadY = headY + hLines.length * 42 + 44;
    const remH = Math.max(200, bodyBottom - afterHeadY);
    const cols = isPortrait || W === H ? 2 : Math.min(4, Math.max(1, design.metrics.length));
    const rows = isPortrait || W === H ? 2 : 1;
    const colW = (contentW - 18 * (cols - 1)) / cols;
    const cellH = (remH - 16 * (rows - 1)) / rows;

    bodySvg = `
      <text x="${pad}" y="${bodyTop + 26}" fill="${theme.accent}" font-family="JetBrains Mono, monospace" font-size="20" font-weight="700">${escapeXml(design.heroStatLabel)} · ${escapeXml(design.symbol)}</text>
      <text x="${pad}" y="${bodyTop + (isPortrait ? 120 : 128)}" fill="${theme.textPrimary}" font-family="JetBrains Mono, monospace" font-size="${isPortrait ? 92 : 86}" font-weight="800">${escapeXml(design.heroStatValue)}</text>
      ${!isPortrait ? buildSvgChart(design, theme, pad + Math.round(contentW * 0.54), bodyTop, Math.round(contentW * 0.46), topH, theme.positive, 'VERIFIED PERFORMANCE CURVE') : ''}
      ${hLines.map((ln, idx) => `<text x="${pad}" y="${headY + idx * 42}" fill="${theme.textPrimary}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="34" font-weight="700">${escapeXml(ln)}</text>`).join('')}
      <text x="${pad}" y="${headY + hLines.length * 42 + 8}" fill="${theme.textMuted}" font-family="DM Sans, system-ui, sans-serif" font-size="20">${escapeXml(design.subheadline.slice(0, 90))}</text>
      ${design.metrics.slice(0, 4).map((m, i) => buildSvgMetricTile(m, pad + (i % cols) * (colW + 18), afterHeadY + Math.floor(i / cols) * (cellH + 16), colW, cellH, theme)).join('')}
    `;
  } else if (design.templateId === 'alpha_thesis') {
    const quoteH = Math.round(bodyH * 0.58);
    const lowerY = bodyTop + 36 + quoteH + 18;
    const lowerH = Math.max(140, bodyBottom - lowerY);
    const hLines = wrapSvgLines(design.headline, isPortrait ? 30 : 42, 4);
    const leftW = isPortrait ? contentW : Math.round(contentW * 0.54);
    const cols = 2;
    const colW = (leftW - 14) / 2;

    bodySvg = `
      <text x="${pad}" y="${bodyTop + 20}" fill="${theme.accent}" font-family="JetBrains Mono, monospace" font-size="20" font-weight="700">${escapeXml(design.symbol)} · ${escapeXml(design.assetLabel)}</text>
      <rect x="${pad}" y="${bodyTop + 36}" width="${contentW}" height="${quoteH}" rx="22" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.5"/>
      <rect x="${pad + 18}" y="${bodyTop + 60}" width="6" height="${quoteH - 48}" rx="3" fill="${theme.accent}"/>
      <text x="${pad + 44}" y="${bodyTop + 92}" fill="${theme.accent}" fill-opacity="0.45" font-family="Plus Jakarta Sans, sans-serif" font-size="68" font-weight="800">“</text>
      ${hLines.map((ln, idx) => `<text x="${pad + 46}" y="${bodyTop + 144 + idx * 46}" fill="${theme.textPrimary}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="36" font-weight="700">${escapeXml(ln)}</text>`).join('')}
      <text x="${pad + 46}" y="${bodyTop + 36 + quoteH - 26}" fill="${theme.accent}" font-family="JetBrains Mono, monospace" font-size="18" font-weight="700">${escapeXml(design.symbol)} · ${escapeXml(design.priceText)} (${escapeXml(design.changePctText)})</text>
      ${
        isPortrait
          ? buildSvgChart(design, theme, pad, lowerY, contentW, lowerH, design.isPositiveChange ? theme.positive : theme.negative, 'CONTEXT TREND')
          : `${design.metrics.slice(0, 2).map((m, i) => buildSvgMetricTile(m, pad + (i % cols) * (colW + 14), lowerY, colW, lowerH, theme)).join('')}
             ${buildSvgChart(design, theme, pad + leftW + 18, lowerY, contentW - leftW - 18, lowerH, design.isPositiveChange ? theme.positive : theme.negative, 'CONTEXT TREND')}`
      }
    `;
  } else if (design.templateId === 'market_pulse') {
    const hLines = wrapSvgLines(design.headline, isPortrait ? 34 : 44, 2);
    const cardY = bodyTop + hLines.length * 48 + 20;
    const remH = Math.max(300, bodyBottom - cardY);
    const spotH = Math.round(remH * 0.5);
    const stripY = cardY + spotH + 20;
    const stripH = bodyBottom - stripY;
    const cols = isPortrait || W === H ? 2 : Math.min(4, Math.max(1, design.metrics.length));
    const rows = isPortrait || W === H ? 2 : 1;
    const colW = (contentW - 18 * (cols - 1)) / cols;
    const cellH = (stripH - 16 * (rows - 1)) / rows;

    bodySvg = `
      ${hLines.map((ln, idx) => `<text x="${pad}" y="${bodyTop + 32 + idx * 46}" fill="${theme.textPrimary}" font-family="Plus Jakarta Sans, sans-serif" font-size="38" font-weight="800">${escapeXml(ln)}</text>`).join('')}
      <rect x="${pad}" y="${cardY}" width="${contentW}" height="${spotH}" rx="20" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.5"/>
      <text x="${pad + 26}" y="${cardY + 38}" fill="${theme.textMuted}" font-family="JetBrains Mono, monospace" font-size="18" font-weight="600">${escapeXml(design.symbol)} · ${escapeXml(design.assetLabel)}</text>
      <text x="${pad + 26}" y="${cardY + 98}" fill="${theme.textPrimary}" font-family="JetBrains Mono, monospace" font-size="50" font-weight="800">${escapeXml(design.priceText)}</text>
      <text x="${pad + 26}" y="${cardY + 140}" fill="${design.isPositiveChange ? theme.positive : theme.negative}" font-family="JetBrains Mono, monospace" font-size="24" font-weight="700">${escapeXml(design.changePctText)} · ${escapeXml(design.directionLabel)}</text>
      ${buildSvgChart(design, theme, pad + contentW * 0.45, cardY + 16, contentW * 0.55 - 16, spotH - 32, design.isPositiveChange ? theme.positive : theme.negative)}
      ${design.metrics.slice(0, 4).map((m, i) => buildSvgMetricTile(m, pad + (i % cols) * (colW + 18), stripY + Math.floor(i / cols) * (cellH + 16), colW, cellH, theme)).join('')}
    `;
  } else {
    // feature_launch OR vs_comparison
    const hLines = wrapSvgLines(design.headline, isPortrait ? 34 : 44, 2);
    const listY = bodyTop + 60 + hLines.length * 46 + 24;
    const remH = Math.max(200, bodyBottom - listY);
    const items = design.highlights.filter((x) => x.trim()).slice(0, 4);
    const rowH = (remH - 14 * Math.max(0, items.length - 1)) / Math.max(1, items.length);

    bodySvg = `
      <text x="${pad}" y="${bodyTop + 24}" fill="${theme.accent}" font-family="JetBrains Mono, monospace" font-size="20" font-weight="700">${escapeXml(design.templateId === 'vs_comparison' ? `${design.symbol} STRUCTURAL COMPARISON` : `${design.heroStatValue} · ${design.heroStatLabel}`)}</text>
      ${hLines.map((ln, idx) => `<text x="${pad}" y="${bodyTop + 68 + idx * 46}" fill="${theme.textPrimary}" font-family="Plus Jakarta Sans, sans-serif" font-size="38" font-weight="800">${escapeXml(ln)}</text>`).join('')}
      ${items.map((hl, i) => {
        const ry = listY + i * (rowH + 14);
        const wLines = wrapSvgLines(hl, isPortrait ? 52 : 76, 2);
        return `
          <rect x="${pad}" y="${ry}" width="${contentW}" height="${rowH}" rx="16" fill="${theme.surface}" stroke="${theme.border}" stroke-width="1.5"/>
          <rect x="${pad + 12}" y="${ry + 16}" width="4" height="${Math.max(20, rowH - 32)}" rx="2" fill="${theme.accent}"/>
          <text x="${pad + 32}" y="${ry + rowH / 2 + 6}" fill="${theme.accent}" font-family="JetBrains Mono, monospace" font-size="22" font-weight="700">0${i + 1}</text>
          ${wLines.map((wl, li) => `<text x="${pad + 86}" y="${ry + rowH / 2 + (li - (wLines.length - 1) / 2) * 26 + 6}" fill="${theme.textPrimary}" font-family="DM Sans, system-ui, sans-serif" font-size="20" font-weight="600">${escapeXml(wl)}</text>`).join('')}
        `;
      }).join('')}
    `;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <linearGradient id="qbBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${theme.bgPrimary}"/>
      <stop offset="100%" stop-color="${theme.bgSecondary}"/>
    </linearGradient>
    ${patternDefs}
  </defs>
  <rect width="${W}" height="${H}" fill="url(#qbBg)"/>
  ${patternRect}
  <rect x="24" y="24" width="${W - 48}" height="${H - 48}" rx="28" fill="none" stroke="${theme.border}" stroke-width="2"/>
  <rect x="${pad}" y="${pad}" width="38" height="38" rx="9" fill="${theme.accent}"/>
  <text x="${pad + 54}" y="${pad + 26}" fill="${theme.textPrimary}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="22" font-weight="700">${escapeXml(design.brandName)}</text>
  <text x="${W - pad}" y="${pad + 26}" text-anchor="end" fill="${theme.textMuted}" font-family="JetBrains Mono, monospace" font-size="17" font-weight="600">${escapeXml([design.kicker, design.dateLabel].filter(Boolean).join(' · '))}</text>
  <line x1="${pad}" y1="${pad + 54}" x2="${W - pad}" y2="${pad + 54}" stroke="${theme.border}" stroke-width="1.5"/>
  ${bodySvg}
  <line x1="${pad}" y1="${footerY - 14}" x2="${W - pad}" y2="${footerY - 14}" stroke="${theme.border}" stroke-width="1.5"/>
  <text x="${pad}" y="${footerY + 14}" fill="${theme.textPrimary}" font-family="DM Sans, system-ui, sans-serif" font-size="19" font-weight="600">${escapeXml(design.footerCta)}</text>
  ${design.showWatermark ? `<text x="${W - pad}" y="${footerY + 14}" text-anchor="end" fill="${theme.accent}" font-family="JetBrains Mono, monospace" font-size="19" font-weight="700">${escapeXml(design.handleText)}</text>` : ''}
</svg>`;
}
