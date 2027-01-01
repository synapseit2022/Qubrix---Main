import { Candle, VolumeProfileMetrics } from '../../src/types/quant.ts';

function roundPrice(p: number): number {
  if (!Number.isFinite(p) || p === 0) return 0;
  const abs = Math.abs(p);
  if (abs >= 1000) return Number(p.toFixed(2));
  if (abs >= 1) return Number(p.toFixed(4));
  if (abs >= 0.01) return Number(p.toFixed(5));
  if (abs >= 0.0001) return Number(p.toFixed(7));
  const leadingZeros = Math.max(0, Math.floor(-Math.log10(abs)));
  const decimals = Math.min(12, Math.max(7, leadingZeros + 5));
  return Number(p.toFixed(decimals));
}

/**
 * Computes a trailing Volume-by-Price Profile (VPVR) over recent OHLCV candles:
 * - Point of Control (POC): highest-volume price bin (strongest magnet/pivot)
 * - Value Area High / Low (VAH / VAL): bounds containing 70% of total volume around POC
 * - Low Volume Nodes (LVN): thin liquidity "air pockets" where breakouts accelerate
 */
export function computeVolumeProfile(
  candles: Candle[],
  lookback = 180,
  numBins = 28
): VolumeProfileMetrics | null {
  const window = candles.length > lookback ? candles.slice(-lookback) : candles;
  if (window.length < 15) return null;

  let minLow = Infinity;
  let maxHigh = -Infinity;
  for (const c of window) {
    if (c.low > 0 && c.low < minLow) minLow = c.low;
    if (c.high > 0 && c.high > maxHigh) maxHigh = c.high;
  }

  if (!Number.isFinite(minLow) || !Number.isFinite(maxHigh) || maxHigh <= minLow) {
    return null;
  }

  const binCount = Math.max(12, Math.min(48, numBins));
  const step = (maxHigh - minLow) / binCount;
  if (step <= 0) return null;

  const volumes = new Array<number>(binCount).fill(0);
  let totalVol = 0;

  for (const c of window) {
    const vol = Math.max(0, c.volume);
    if (vol === 0) continue;
    totalVol += vol;

    const loIdx = Math.max(0, Math.min(binCount - 1, Math.floor((c.low - minLow) / step)));
    const hiIdx = Math.max(0, Math.min(binCount - 1, Math.floor((c.high - minLow) / step)));
    const span = hiIdx - loIdx + 1;
    const perBin = vol / span;
    for (let b = loIdx; b <= hiIdx; b++) {
      volumes[b] += perBin;
    }
  }

  if (totalVol <= 0) return null;

  let pocIdx = 0;
  for (let i = 1; i < binCount; i++) {
    if (volumes[i] > volumes[pocIdx]) pocIdx = i;
  }

  // Expand 70% Value Area outward greedily from POC
  const targetVaVol = totalVol * 0.7;
  let vaVol = volumes[pocIdx];
  let loVaIdx = pocIdx;
  let hiVaIdx = pocIdx;

  while (vaVol < targetVaVol && (loVaIdx > 0 || hiVaIdx < binCount - 1)) {
    const downVol = loVaIdx > 0 ? volumes[loVaIdx - 1] : -1;
    const upVol = hiVaIdx < binCount - 1 ? volumes[hiVaIdx + 1] : -1;
    if (upVol >= downVol && hiVaIdx < binCount - 1) {
      hiVaIdx++;
      vaVol += volumes[hiVaIdx];
    } else if (loVaIdx > 0) {
      loVaIdx--;
      vaVol += volumes[loVaIdx];
    } else {
      break;
    }
  }

  const pocPrice = roundPrice(minLow + (pocIdx + 0.5) * step);
  const vahPrice = roundPrice(minLow + (hiVaIdx + 1) * step);
  const valPrice = roundPrice(minLow + loVaIdx * step);
  const latestClose = window[window.length - 1].close;

  const positionInValueArea: VolumeProfileMetrics['positionInValueArea'] =
    latestClose > vahPrice
      ? 'above_vah'
      : latestClose < valPrice
        ? 'below_val'
        : 'inside_va';

  // Detect interior Low Volume Nodes (local minima below 55% of mean bin volume)
  const meanBinVol = totalVol / binCount;
  const lvnCandidates: Array<{ price: number; vol: number }> = [];
  for (let i = 1; i < binCount - 1; i++) {
    if (
      volumes[i] < volumes[i - 1] &&
      volumes[i] < volumes[i + 1] &&
      volumes[i] < meanBinVol * 0.65
    ) {
      lvnCandidates.push({
        price: roundPrice(minLow + (i + 0.5) * step),
        vol: volumes[i],
      });
    }
  }
  const lvnLevels = lvnCandidates
    .sort((a, b) => a.vol - b.vol)
    .slice(0, 3)
    .map((x) => x.price);

  // Compact bin breakdown (top 14 bins by price order, or downsampled pairs to 14 rows)
  const bins: VolumeProfileMetrics['bins'] = [];
  const stride = Math.max(1, Math.floor(binCount / 14));
  for (let i = 0; i < binCount; i += stride) {
    let sumV = 0;
    let count = 0;
    let midSum = 0;
    let inVa = false;
    for (let j = i; j < Math.min(binCount, i + stride); j++) {
      sumV += volumes[j];
      midSum += minLow + (j + 0.5) * step;
      count++;
      if (j >= loVaIdx && j <= hiVaIdx) inVa = true;
    }
    bins.push({
      priceMid: roundPrice(midSum / Math.max(1, count)),
      volume: Number(sumV.toFixed(2)),
      sharePct: Number(((sumV / totalVol) * 100).toFixed(1)),
      inValueArea: inVa,
    });
  }

  return {
    pocPrice,
    vahPrice,
    valPrice,
    valueAreaWidthPct: valPrice > 0 ? Number((((vahPrice - valPrice) / valPrice) * 100).toFixed(2)) : 0,
    positionInValueArea,
    lvnLevels,
    bins,
  };
}
