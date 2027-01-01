/**
 * Single source of truth for the official Qubrix by Zorted Labs vector logo.
 * Pure code-designed SVG geometry (hexagonal 3D faceted Q emblem, 3 glowing
 * candlesticks, tilted neon orbital swoosh with flare, "Qubrix" wordmark with
 * purple diamond dot on the "i", and "by Zorted Labs" sub-line).
 * Note: "Trade Analyze Grow" tagline is intentionally excluded.
 */

export function escapeBrandXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * SVG <defs> for the hexagonal 3D Q emblem in a 120×120 coordinate space.
 * Unique `idPrefix` prevents gradient/filter ID collisions when multiple logos
 * render on the same page.
 */
export function buildQubrixEmblemDefs(idPrefix: string): string {
  return `
    <linearGradient id="${idPrefix}-cav" x1="36" y1="26" x2="84" y2="86" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#050718" />
      <stop offset="65%" stop-color="#060A1E" />
      <stop offset="100%" stop-color="#0C1738" />
    </linearGradient>
    <linearGradient id="${idPrefix}-left" x1="20" y1="28" x2="58" y2="86" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F0ABFC" />
      <stop offset="22%" stop-color="#D946EF" />
      <stop offset="56%" stop-color="#8B5CF6" />
      <stop offset="100%" stop-color="#3730A3" />
    </linearGradient>
    <linearGradient id="${idPrefix}-left-inner" x1="36" y1="26" x2="52" y2="70" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E879F9" stop-opacity="0.7" />
      <stop offset="48%" stop-color="#7C3AED" stop-opacity="0.52" />
      <stop offset="100%" stop-color="#1E1B4B" stop-opacity="0.2" />
    </linearGradient>
    <linearGradient id="${idPrefix}-top" x1="22" y1="34" x2="88" y2="18" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#E879F9" />
      <stop offset="48%" stop-color="#818CF8" />
      <stop offset="100%" stop-color="#22D3EE" />
    </linearGradient>
    <linearGradient id="${idPrefix}-right" x1="60" y1="12" x2="98" y2="74" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#22D3EE" />
      <stop offset="30%" stop-color="#38BDF8" />
      <stop offset="68%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#1D4ED8" />
    </linearGradient>
    <linearGradient id="${idPrefix}-notch" x1="74" y1="42" x2="96" y2="74" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0EA5E9" />
      <stop offset="55%" stop-color="#1D4ED8" />
      <stop offset="100%" stop-color="#1E3A8A" />
    </linearGradient>
    <linearGradient id="${idPrefix}-bot-l" x1="20" y1="74" x2="60" y2="98" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#9333EA" />
      <stop offset="52%" stop-color="#4F46E5" />
      <stop offset="100%" stop-color="#2563EB" />
    </linearGradient>
    <linearGradient id="${idPrefix}-bot-r" x1="60" y1="74" x2="84" y2="92" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1D4ED8" />
      <stop offset="100%" stop-color="#38BDF8" />
    </linearGradient>
    <linearGradient id="${idPrefix}-tail" x1="59" y1="62" x2="102" y2="94" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F5F3FF" />
      <stop offset="26%" stop-color="#DDD6FE" />
      <stop offset="60%" stop-color="#60A5FA" />
      <stop offset="100%" stop-color="#06B6D4" />
    </linearGradient>
    <linearGradient id="${idPrefix}-tail-edge" x1="60" y1="66" x2="101" y2="93" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.92" />
      <stop offset="55%" stop-color="#BAE6FD" stop-opacity="0.55" />
      <stop offset="100%" stop-color="#22D3EE" stop-opacity="0.15" />
    </linearGradient>
    <linearGradient id="${idPrefix}-c1" x1="47.5" y1="45" x2="47.5" y2="63" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#5EEAD4" />
      <stop offset="50%" stop-color="#14B8A6" />
      <stop offset="100%" stop-color="#0891B2" />
    </linearGradient>
    <linearGradient id="${idPrefix}-c2" x1="60" y1="38" x2="60" y2="59" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F0ABFC" />
      <stop offset="50%" stop-color="#A855F7" />
      <stop offset="100%" stop-color="#6D28D9" />
    </linearGradient>
    <linearGradient id="${idPrefix}-c3" x1="72.5" y1="33" x2="72.5" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#6EE7B7" />
      <stop offset="55%" stop-color="#10B981" />
      <stop offset="100%" stop-color="#06B6D4" />
    </linearGradient>
    <linearGradient id="${idPrefix}-orb-back" x1="6" y1="54" x2="96" y2="28" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#C026D3" stop-opacity="0.25" />
      <stop offset="45%" stop-color="#7C3AED" stop-opacity="0.65" />
      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0.92" />
    </linearGradient>
    <linearGradient id="${idPrefix}-orb-l" x1="4" y1="68" x2="54" y2="78" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F472B6" />
      <stop offset="42%" stop-color="#D946EF" />
      <stop offset="82%" stop-color="#7C3AED" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#4F46E5" stop-opacity="0" />
    </linearGradient>
    <linearGradient id="${idPrefix}-orb-r" x1="64" y1="74" x2="112" y2="28" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0" />
      <stop offset="28%" stop-color="#3B82F6" stop-opacity="0.7" />
      <stop offset="68%" stop-color="#38BDF8" />
      <stop offset="100%" stop-color="#E0F2FE" />
    </linearGradient>
    <radialGradient id="${idPrefix}-flare" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="1" />
      <stop offset="24%" stop-color="#BAE6FD" stop-opacity="0.9" />
      <stop offset="56%" stop-color="#38BDF8" stop-opacity="0.34" />
      <stop offset="100%" stop-color="#1E3A8A" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="${idPrefix}-wm-dark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" />
      <stop offset="72%" stop-color="#EEF2FF" />
      <stop offset="100%" stop-color="#CBD5E1" />
    </linearGradient>
    <linearGradient id="${idPrefix}-wm-light" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0F172A" />
      <stop offset="100%" stop-color="#1E293B" />
    </linearGradient>
    <linearGradient id="${idPrefix}-dot" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#F0ABFC" />
      <stop offset="100%" stop-color="#7C3AED" />
    </linearGradient>
  `;
}

/**
 * SVG shapes for the hexagonal 3D Q emblem in a 120×120 coordinate space.
 */
export function buildQubrixEmblemMarkup(idPrefix: string): string {
  return `
    <!-- Back orbital arc sweeping behind upper-left wall -->
    <g transform="rotate(-22 60 56)">
      <path d="M5 57C8 35 56 26 104 36" fill="none" stroke="url(#${idPrefix}-orb-back)" stroke-width="1.6" stroke-linecap="round" opacity="0.58" />
    </g>

    <!-- Dark hexagonal core cavity -->
    <polygon points="60,24 85,39 85,71 60,85 35,71 35,39" fill="url(#${idPrefix}-cav)" />

    <!-- Three glowing candlesticks inside core -->
    <g>
      <!-- Left cyan-teal candle -->
      <line x1="47.5" y1="40.5" x2="47.5" y2="66.5" stroke="#2DD4BF" stroke-width="1.75" stroke-linecap="round" />
      <rect x="44.2" y="46.5" width="6.6" height="14" rx="0.8" fill="url(#${idPrefix}-c1)" />
      <!-- Center violet-magenta candle -->
      <line x1="60" y1="33.5" x2="60" y2="62.5" stroke="#C084FC" stroke-width="1.75" stroke-linecap="round" />
      <rect x="56.7" y="40" width="6.6" height="17" rx="0.8" fill="url(#${idPrefix}-c2)" />
      <!-- Right emerald-mint candle -->
      <line x1="72.5" y1="29" x2="72.5" y2="57" stroke="#34D399" stroke-width="1.75" stroke-linecap="round" />
      <rect x="69.2" y="34.5" width="6.6" height="16.5" rx="0.8" fill="url(#${idPrefix}-c3)" />
    </g>

    <!-- Bottom facets (slight overlap eliminates any hairline seam) -->
    <path d="M22.5 76.5L60 99L60.8 82.8L38.2 69.5Z" fill="url(#${idPrefix}-bot-l)" stroke="url(#${idPrefix}-bot-l)" stroke-width="0.9" stroke-linejoin="round" />
    <path d="M59.4 99L80 86.5L70.8 74.5L59.4 82.8Z" fill="url(#${idPrefix}-bot-r)" stroke="url(#${idPrefix}-bot-r)" stroke-width="0.9" stroke-linejoin="round" />

    <!-- Left outer beveled ribbon (magenta → violet → indigo) -->
    <path d="M60 11L22.5 32.5V76.5L38.2 69.5V41L60 27.8Z" fill="url(#${idPrefix}-left)" stroke="url(#${idPrefix}-left)" stroke-width="0.9" stroke-linejoin="round" />
    <!-- Glossy inner curved sweep along left cavity wall -->
    <path d="M38.2 41L60 27.8C48.5 34.5 45.2 47.5 47.8 60.5L38.2 69.5Z" fill="url(#${idPrefix}-left-inner)" opacity="0.42" />

    <!-- Right outer ribbon with clean Q inner notch -->
    <path d="M60 11L97.5 32.5V73.5L84 65.5L82.2 49.5L70.8 53L81.5 41L60 27.8Z" fill="url(#${idPrefix}-right)" stroke="url(#${idPrefix}-right)" stroke-width="0.9" stroke-linejoin="round" />
    <!-- Subtle inner shadow wedge tucked cleanly behind tail -->
    <path d="M82.2 49.5L97.5 73.5L84.2 76.5L77.5 60Z" fill="url(#${idPrefix}-notch)" opacity="0.82" />

    <!-- Top outer bevel crown (magenta → violet → cyan) -->
    <path d="M60 11L22.5 32.5L38.2 41L60 27.8L81.5 41L97.5 32.5Z" fill="url(#${idPrefix}-top)" opacity="0.94" stroke="url(#${idPrefix}-top)" stroke-width="0.9" stroke-linejoin="round" />

    <!-- Crisp specular facet edges -->
    <path d="M22.5 32.5L60 11L97.5 32.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.38" stroke-width="0.85" stroke-linejoin="round" />
    <path d="M22.5 32.5L38.2 41M60 11V27.8M97.5 32.5L81.5 41M60 82.8V99" fill="none" stroke="#FFFFFF" stroke-opacity="0.2" stroke-width="0.7" />

    <!-- Signature bold glossy diagonal Q tail ribbon sweeping down-right -->
    <path d="M58 68.5C63.8 60.2 71.8 58.6 79 64.8L102 91.5L83 91.5L66.2 71.2C63.5 68.6 60.4 68.0 58 68.5Z" fill="url(#${idPrefix}-tail)" stroke="url(#${idPrefix}-tail)" stroke-width="0.8" stroke-linejoin="round" />
    <path d="M59.2 67.6C64.8 60.4 72.1 59.3 78.6 65.1L100.8 90.8" fill="none" stroke="url(#${idPrefix}-tail-edge)" stroke-width="1.25" stroke-linecap="round" />

    <!-- Front neon orbital swoosh (smooth tapered ribbons, magenta bottom-left & cyan upper-right) -->
    <g transform="rotate(-22 60 56)">
      <!-- Left magenta tapered crescent -->
      <path d="M7.5 52C2.2 65.5 14 78.5 51.5 76.5C18.5 76 7.6 64 11 52.5C11.7 50.2 8.9 49.3 7.5 52Z" fill="url(#${idPrefix}-orb-l)" />
      <!-- Right cyan-blue tapered crescent sweeping outside top-right crest -->
      <path d="M62 76C95.5 72.5 117.5 54.5 113.5 39C111.2 31.5 103 28.5 92.5 29.8C101 30.8 108 33.8 109.8 40C113 53.5 93.2 70.2 62 76Z" fill="url(#${idPrefix}-orb-r)" />
    </g>

    <!-- Crisp upper-right orbital 4-point star flare positioned right on the blue ring crest -->
    <g transform="translate(100.5 25.5)">
      <circle cx="0" cy="0" r="10" fill="url(#${idPrefix}-flare)" />
      <path d="M0 -7L1.15 -1.15L7 0L1.15 1.15L0 7L-1.15 1.15L-7 0L-1.15 -1.15Z" fill="#FFFFFF" />
    </g>
  `;
}

/**
 * Full standalone SVG string for the hexagonal Q emblem (transparent background).
 */
export function buildStandaloneEmblemSvg(size = 512, idPrefix = 'qbem'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 120 120" fill="none">
  <defs>
    ${buildQubrixEmblemDefs(idPrefix)}
  </defs>
  ${buildQubrixEmblemMarkup(idPrefix)}
</svg>`;
}
