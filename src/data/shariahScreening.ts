export type ShariahStatus = 'candidate' | 'review' | 'excluded';

export interface ShariahCoinEntry {
  rank: number;
  symbol: string;
  occurrences: number;
  status: ShariahStatus;
  mainPurpose: string;
  screeningNote: string;
}

export const SHARIAH_DISCLAIMER =
  'Preliminary screening only — not a fatwa or certified halal list. Even a potentially compatible coin does not make every trading method permissible (avoid interest-bearing lending, margin borrowing, futures/perpetuals, short-selling, and gambling-like speculation). Verify with a qualified Shariah authority before displaying certified status.';

export const SHARIAH_SUMMARY_TOTALS = {
  totalEntries: 2400,
  uniqueTickers: 364,
  candidateCount: 11,
  candidateOccurrences: 548,
  reviewCount: 8,
  reviewOccurrences: 264,
  excludedCount: 6,
  excludedOccurrences: 203,
  insufficientCount: 339,
  insufficientOccurrences: 1385,
} as const;

export const SHARIAH_SCREENED_COINS: ShariahCoinEntry[] = [
  { rank: 1, symbol: 'SOL', occurrences: 59, status: 'candidate', mainPurpose: 'Blockchain network', screeningNote: 'Transaction fees and network participation; review staking/lending separately.' },
  { rank: 2, symbol: 'ETH', occurrences: 54, status: 'candidate', mainPurpose: 'Smart-contract network', screeningNote: 'Candidate for Shariah review; screen protocol-level activities separately.' },
  { rank: 3, symbol: 'INIT', occurrences: 45, status: 'candidate', mainPurpose: 'Initia blockchain ecosystem', screeningNote: 'Candidate; verify detailed token mechanics and reward distribution.' },
  { rank: 4, symbol: 'STRK', occurrences: 44, status: 'candidate', mainPurpose: 'Starknet network fees, staking & governance', screeningNote: 'Candidate for further Shariah review.' },
  { rank: 5, symbol: 'WLD', occurrences: 24, status: 'review', mainPurpose: 'Biometric identity network', screeningNote: 'Further review: biometric identity, data privacy, and token distribution concerns.' },
  { rank: 6, symbol: 'LTC', occurrences: 22, status: 'candidate', mainPurpose: 'Payment network', screeningNote: 'Candidate for conservative Shariah review.' },
  { rank: 7, symbol: 'BNB', occurrences: 20, status: 'candidate', mainPurpose: 'Blockchain and ecosystem utility', screeningNote: 'Candidate; review exchange-related revenue and activities.' },
  { rank: 8, symbol: 'XRP', occurrences: 20, status: 'candidate', mainPurpose: 'Payment and settlement', screeningNote: 'Candidate for conservative Shariah review.' },
  { rank: 9, symbol: 'ENA', occurrences: 19, status: 'excluded', mainPurpose: 'Synthetic dollar protocol', screeningNote: 'Excluded: synthetic-dollar and derivatives-based yield model raises serious Shariah concerns.' },
  { rank: 10, symbol: 'PUMP', occurrences: 19, status: 'excluded', mainPurpose: 'Memecoin launchpad token', screeningNote: 'Excluded: entertainment/social-commentary memecoin launchpad token.' },
  { rank: 11, symbol: 'SOXLB', occurrences: 17, status: 'excluded', mainPurpose: '3× leveraged semiconductor ETF token', screeningNote: 'Excluded: tokenized 3× leveraged ETF exposure.' },
  { rank: 12, symbol: 'HOME', occurrences: 16, status: 'review', mainPurpose: 'Pending project verification', screeningNote: 'Further review: exact project, revenue model, and token utility need verification.' },
  { rank: 13, symbol: 'EDEN', occurrences: 15, status: 'review', mainPurpose: 'Pending project verification', screeningNote: 'Further review: verify exact project identity and token utility.' },
  { rank: 14, symbol: 'LISTA', occurrences: 14, status: 'review', mainPurpose: 'DeFi lending & stablecoin', screeningNote: 'Further review: lending, borrowing, and stablecoin-related activities require caution.' },
  { rank: 15, symbol: 'BTC', occurrences: 13, status: 'candidate', mainPurpose: 'Digital payment / store of value', screeningNote: 'Candidate for conservative Shariah review.' },
  { rank: 16, symbol: 'PIEVERSE', occurrences: 13, status: 'review', mainPurpose: 'Pending project verification', screeningNote: 'Further review: verify exact project, revenue model, and token utility.' },
  { rank: 17, symbol: 'PEPE', occurrences: 12, status: 'excluded', mainPurpose: 'Memecoin', screeningNote: 'Excluded: meme-driven token with limited underlying utility.' },
  { rank: 18, symbol: 'UNI', occurrences: 12, status: 'review', mainPurpose: 'Decentralized exchange', screeningNote: 'Further review: supported DEX activities can include non-compliant transactions.' },
  { rank: 19, symbol: 'MMT', occurrences: 11, status: 'review', mainPurpose: 'Pending project verification', screeningNote: 'Further review: exact token identity and project mechanics need verification.' },
  { rank: 20, symbol: 'CKB', occurrences: 10, status: 'candidate', mainPurpose: 'Nervos blockchain infrastructure', screeningNote: 'Candidate for conservative Shariah review.' },
  { rank: 21, symbol: 'SAHARA', occurrences: 9, status: 'candidate', mainPurpose: 'Decentralized AI infrastructure', screeningNote: 'Candidate; review token utility and reward mechanics.' },
  { rank: 22, symbol: 'TAO', occurrences: 9, status: 'candidate', mainPurpose: 'Decentralized AI network', screeningNote: 'Candidate; review subnet incentive mechanisms.' },
  { rank: 23, symbol: 'NMR', occurrences: 8, status: 'excluded', mainPurpose: 'Prediction tournament staking', screeningNote: 'Excluded: prediction-based staking and tournament mechanics raise Shariah concerns.' },
  { rank: 24, symbol: 'SENT', occurrences: 8, status: 'review', mainPurpose: 'Pending project verification', screeningNote: 'Further review: verify exact project and token utility.' },
  { rank: 25, symbol: 'SOXSB', occurrences: 8, status: 'excluded', mainPurpose: '3× inverse semiconductor ETF token', screeningNote: 'Excluded: tokenized 3× inverse leveraged ETF exposure.' },
];

export const SHARIAH_CANDIDATE_SYMBOLS: string[] = SHARIAH_SCREENED_COINS
  .filter((c) => c.status === 'candidate')
  .map((c) => c.symbol);

export function getShariahStatusBySymbol(symbol: string): ShariahCoinEntry | null {
  const clean = String(symbol || '')
    .toUpperCase()
    .replace(/\/?USDT$/, '')
    .replace(/^\$/, '')
    .trim();
  return SHARIAH_SCREENED_COINS.find((c) => c.symbol === clean) || null;
}

export function buildShariahScreeningCsv(): string {
  const labelMap: Record<ShariahStatus, string> = {
    candidate: 'Potential Candidate (Not Certified)',
    review: 'Further Review Required',
    excluded: 'Excluded from Conservative List',
  };
  const header = ['Rank', 'Ticker', 'Occurrences', 'Preliminary Screening Status', 'Main Purpose', 'Screening Notes', 'Certified Halal?'];
  const rows = SHARIAH_SCREENED_COINS.map((c) => [
    String(c.rank),
    c.symbol,
    String(c.occurrences),
    labelMap[c.status],
    c.mainPurpose,
    c.screeningNote,
    'No — Preliminary Review Only',
  ]);
  return [header, ...rows]
    .map((cols) => cols.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}
