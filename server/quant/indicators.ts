import { Candle, TechnicalIndicatorsResult } from '../../src/types/quant.ts';

function smaArray(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function emaArray(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function wmaArray(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period || period <= 0) return out;
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i++) {
    let weighted = 0;
    for (let j = 0; j < period; j++) {
      weighted += values[i - period + 1 + j] * (j + 1);
    }
    out[i] = weighted / denom;
  }
  return out;
}

function computeHmaSeries(values: number[], period = 20): Array<number | null> {
  const half = Math.max(2, Math.floor(period / 2));
  const sqrtP = Math.max(2, Math.round(Math.sqrt(period)));
  const wHalf = wmaArray(values, half);
  const wFull = wmaArray(values, period);
  const diffIndices: number[] = [];
  const diffVals: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (wHalf[i] !== null && wFull[i] !== null) {
      diffIndices.push(i);
      diffVals.push(2 * wHalf[i]! - wFull[i]!);
    }
  }
  const hmaCompact = wmaArray(diffVals, sqrtP);
  const out: Array<number | null> = new Array(values.length).fill(null);
  diffIndices.forEach((origIdx, k) => {
    out[origIdx] = hmaCompact[k];
  });
  return out;
}

function detectRsiDivergence(
  candles: Candle[],
  rsiArr: Array<number | null>
): 'bullish' | 'bearish' | 'none' {
  const n = candles.length;
  if (n < 30) return 'none';
  const start = Math.max(2, n - 30);
  const swingLows: Array<{ idx: number; price: number; rsi: number }> = [];
  const swingHighs: Array<{ idx: number; price: number; rsi: number }> = [];

  for (let i = start; i < n - 2; i++) {
    const r = rsiArr[i];
    if (r === null) continue;
    if (
      candles[i].low <= candles[i - 1].low &&
      candles[i].low <= candles[i - 2].low &&
      candles[i].low <= candles[i + 1].low &&
      candles[i].low <= candles[i + 2].low
    ) {
      swingLows.push({ idx: i, price: candles[i].low, rsi: r });
    }
    if (
      candles[i].high >= candles[i - 1].high &&
      candles[i].high >= candles[i - 2].high &&
      candles[i].high >= candles[i + 1].high &&
      candles[i].high >= candles[i + 2].high
    ) {
      swingHighs.push({ idx: i, price: candles[i].high, rsi: r });
    }
  }

  if (swingLows.length >= 2) {
    const prev = swingLows[swingLows.length - 2];
    const curr = swingLows[swingLows.length - 1];
    if (curr.price < prev.price * 0.998 && curr.rsi > prev.rsi + 2.5 && curr.rsi < 52) {
      return 'bullish';
    }
  }
  if (swingHighs.length >= 2) {
    const prev = swingHighs[swingHighs.length - 2];
    const curr = swingHighs[swingHighs.length - 1];
    if (curr.price > prev.price * 1.002 && curr.rsi < prev.rsi - 2.5 && curr.rsi > 48) {
      return 'bearish';
    }
  }
  return 'none';
}

function rsiArray(closes: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function trueRangeArray(candles: Candle[]): number[] {
  const tr: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (i === 0) {
      tr.push(candles[i].high - candles[i].low);
    } else {
      const prevClose = candles[i - 1].close;
      tr.push(
        Math.max(
          candles[i].high - candles[i].low,
          Math.abs(candles[i].high - prevClose),
          Math.abs(candles[i].low - prevClose)
        )
      );
    }
  }
  return tr;
}

function atrArray(candles: Candle[], period: number): Array<number | null> {
  const tr = trueRangeArray(candles);
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length < period) return out;

  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

function computeAdx(candles: Candle[], period = 14) {
  const n = candles.length;
  if (n < period * 2 + 1) {
    return { adx: null, plusDI: null, minusDI: null };
  }
  const tr = trueRangeArray(candles);
  const plusDM = new Array(n).fill(0);
  const minusDM = new Array(n).fill(0);

  for (let i = 1; i < n; i++) {
    const upMove = candles[i].high - candles[i - 1].high;
    const downMove = candles[i - 1].low - candles[i].low;
    plusDM[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDM[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }

  let trSmooth = 0;
  let plusSmooth = 0;
  let minusSmooth = 0;
  for (let i = 1; i <= period; i++) {
    trSmooth += tr[i];
    plusSmooth += plusDM[i];
    minusSmooth += minusDM[i];
  }

  const dxValues: number[] = [];
  let lastPlusDI = 0;
  let lastMinusDI = 0;

  for (let i = period; i < n; i++) {
    if (i > period) {
      trSmooth = trSmooth - trSmooth / period + tr[i];
      plusSmooth = plusSmooth - plusSmooth / period + plusDM[i];
      minusSmooth = minusSmooth - minusSmooth / period + minusDM[i];
    }
    lastPlusDI = trSmooth > 0 ? (100 * plusSmooth) / trSmooth : 0;
    lastMinusDI = trSmooth > 0 ? (100 * minusSmooth) / trSmooth : 0;
    const denom = lastPlusDI + lastMinusDI;
    const dx = denom > 0 ? (100 * Math.abs(lastPlusDI - lastMinusDI)) / denom : 0;
    dxValues.push(dx);
  }

  if (dxValues.length < period) {
    return { adx: null, plusDI: lastPlusDI, minusDI: lastMinusDI };
  }

  let adx = 0;
  for (let i = 0; i < period; i++) adx += dxValues[i];
  adx /= period;
  for (let i = period; i < dxValues.length; i++) {
    adx = (adx * (period - 1) + dxValues[i]) / period;
  }

  return { adx, plusDI: lastPlusDI, minusDI: lastMinusDI };
}

function computeParabolicSar(candles: Candle[], step = 0.02, maxAf = 0.2): number | null {
  if (candles.length < 5) return null;
  let isLong = candles[1].close >= candles[0].close;
  let sar = isLong ? candles[0].low : candles[0].high;
  let ep = isLong ? candles[1].high : candles[1].low;
  let af = step;

  for (let i = 2; i < candles.length; i++) {
    const c = candles[i];
    sar = sar + af * (ep - sar);
    if (isLong) {
      sar = Math.min(sar, candles[i - 1].low, candles[i - 2].low);
      if (c.low < sar) {
        isLong = false;
        sar = ep;
        ep = c.low;
        af = step;
      } else if (c.high > ep) {
        ep = c.high;
        af = Math.min(af + step, maxAf);
      }
    } else {
      sar = Math.max(sar, candles[i - 1].high, candles[i - 2].high);
      if (c.high > sar) {
        isLong = true;
        sar = ep;
        ep = c.high;
        af = step;
      } else if (c.low < ep) {
        ep = c.low;
        af = Math.min(af + step, maxAf);
      }
    }
  }
  return sar;
}

function computeSupertrend(candles: Candle[], period = 10, mult = 3.0) {
  const atr = atrArray(candles, period);
  const series: Array<number | null> = new Array(candles.length).fill(null);
  let direction: 'bullish' | 'bearish' = 'bullish';

  let finalUpper = 0;
  let finalLower = 0;
  let st = 0;

  for (let i = 0; i < candles.length; i++) {
    const a = atr[i];
    if (a === null) continue;
    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpper = hl2 + mult * a;
    const basicLower = hl2 - mult * a;

    if (i === period - 1) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      direction = candles[i].close >= hl2 ? 'bullish' : 'bearish';
      st = direction === 'bullish' ? finalLower : finalUpper;
      series[i] = st;
      continue;
    }

    const prevClose = candles[i - 1].close;
    finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
    finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

    if (direction === 'bullish') {
      if (candles[i].close < finalLower) {
        direction = 'bearish';
        st = finalUpper;
      } else {
        st = finalLower;
      }
    } else {
      if (candles[i].close > finalUpper) {
        direction = 'bullish';
        st = finalLower;
      } else {
        st = finalUpper;
      }
    }
    series[i] = st;
  }

  return {
    value: series[candles.length - 1],
    direction,
    series,
  };
}

function lastValid(arr: Array<number | null>): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] !== null && Number.isFinite(arr[i])) return arr[i];
  }
  return null;
}

export function calculateTechnicalIndicators(
  candles: Candle[],
  timeframe: string
): TechnicalIndicatorsResult {
  const n = candles.length;
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const vols = candles.map((c) => c.volume);
  const latestClose = closes[n - 1] ?? 0;

  // Trend
  const sma20Arr = smaArray(closes, 20);
  const sma50Arr = smaArray(closes, 50);
  const sma100Arr = smaArray(closes, 100);
  const sma200Arr = smaArray(closes, 200);

  const ema9Arr = emaArray(closes, 9);
  const ema20Arr = emaArray(closes, 20);
  const ema50Arr = emaArray(closes, 50);
  const ema100Arr = emaArray(closes, 100);
  const ema200Arr = emaArray(closes, 200);

  // MACD (12, 26, 9)
  const ema12 = emaArray(closes, 12);
  const ema26 = emaArray(closes, 26);
  const macdLineArr: Array<number | null> = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? ema12[i]! - ema26[i]! : null
  );
  const validMacdIndices: number[] = [];
  const validMacdVals: number[] = [];
  macdLineArr.forEach((v, i) => {
    if (v !== null) {
      validMacdIndices.push(i);
      validMacdVals.push(v);
    }
  });
  const macdSignalCompact = emaArray(validMacdVals, 9);
  const macdSignalArr: Array<number | null> = new Array(n).fill(null);
  validMacdIndices.forEach((origIdx, k) => {
    macdSignalArr[origIdx] = macdSignalCompact[k];
  });
  const macdHistArr: Array<number | null> = closes.map((_, i) =>
    macdLineArr[i] !== null && macdSignalArr[i] !== null
      ? macdLineArr[i]! - macdSignalArr[i]!
      : null
  );

  let crossover: 'bullish' | 'bearish' | 'none' = 'none';
  if (n >= 2) {
    const currH = macdHistArr[n - 1];
    const prevH = macdHistArr[n - 2];
    if (currH !== null && prevH !== null) {
      if (prevH <= 0 && currH > 0) crossover = 'bullish';
      else if (prevH >= 0 && currH < 0) crossover = 'bearish';
    }
  }

  const adxRes = computeAdx(candles, 14);
  const parabolicSar = computeParabolicSar(candles);
  const supertrend = computeSupertrend(candles, 10, 3.0);

  // Ichimoku Cloud
  const midPoint = (period: number, endIdx: number): number | null => {
    if (endIdx < period - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let i = endIdx - period + 1; i <= endIdx; i++) {
      if (highs[i] > hi) hi = highs[i];
      if (lows[i] < lo) lo = lows[i];
    }
    return (hi + lo) / 2;
  };
  const tenkan = midPoint(9, n - 1);
  const kijun = midPoint(26, n - 1);
  const senkouA = tenkan !== null && kijun !== null ? (tenkan + kijun) / 2 : null;
  const senkouB = midPoint(52, n - 1);
  const chikou = n > 26 ? closes[n - 1] : null;
  let cloudBias: 'bullish' | 'bearish' | 'neutral' = 'neutral';
  if (senkouA !== null && senkouB !== null) {
    const cloudTop = Math.max(senkouA, senkouB);
    const cloudBot = Math.min(senkouA, senkouB);
    if (latestClose > cloudTop) cloudBias = 'bullish';
    else if (latestClose < cloudBot) cloudBias = 'bearish';
  }

  // Momentum
  const rsi7Arr = rsiArray(closes, 7);
  const rsi14Arr = rsiArray(closes, 14);
  const rsi21Arr = rsiArray(closes, 21);

  // Stochastic RSI (14, 14, 3, 3)
  const validRsi14: number[] = [];
  rsi14Arr.forEach((v) => {
    if (v !== null) validRsi14.push(v);
  });
  const stochRsiKRaw: number[] = [];
  for (let i = 13; i < validRsi14.length; i++) {
    const slice = validRsi14.slice(i - 13, i + 1);
    const lo = Math.min(...slice);
    const hi = Math.max(...slice);
    stochRsiKRaw.push(hi === lo ? 50 : ((validRsi14[i] - lo) / (hi - lo)) * 100);
  }
  const stochRsiKArr = smaArray(stochRsiKRaw, 3);
  const stochRsiKClean = stochRsiKArr.filter((v): v is number => v !== null);
  const stochRsiDArr = smaArray(stochRsiKClean, 3);

  // Stochastic Oscillator (14, 3, 3)
  const stochRawK: number[] = [];
  for (let i = 13; i < n; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - 13; j <= i; j++) {
      if (highs[j] > hi) hi = highs[j];
      if (lows[j] < lo) lo = lows[j];
    }
    stochRawK.push(hi === lo ? 50 : ((closes[i] - lo) / (hi - lo)) * 100);
  }
  const stochKArr = smaArray(stochRawK, 3);
  const stochKClean = stochKArr.filter((v): v is number => v !== null);
  const stochDArr = smaArray(stochKClean, 3);

  // CCI (20)
  let cci20: number | null = null;
  if (n >= 20) {
    const tpSlice: number[] = [];
    for (let i = n - 20; i < n; i++) {
      tpSlice.push((highs[i] + lows[i] + closes[i]) / 3);
    }
    const meanTp = tpSlice.reduce((a, b) => a + b, 0) / 20;
    const meanDev = tpSlice.reduce((a, b) => a + Math.abs(b - meanTp), 0) / 20;
    cci20 = meanDev === 0 ? 0 : (tpSlice[19] - meanTp) / (0.015 * meanDev);
  }

  // Williams %R (14)
  let williamsR14: number | null = null;
  if (n >= 14) {
    const hi = Math.max(...highs.slice(n - 14));
    const lo = Math.min(...lows.slice(n - 14));
    williamsR14 = hi === lo ? -50 : ((hi - latestClose) / (hi - lo)) * -100;
  }

  // ROC (12) & Momentum (10)
  const roc12 = n > 12 && closes[n - 13] !== 0 ? ((latestClose - closes[n - 13]) / closes[n - 13]) * 100 : null;
  const momentum10 = n > 10 ? latestClose - closes[n - 11] : null;

  // Volatility: Bollinger Bands (20, 2)
  const bbUpperArr: Array<number | null> = new Array(n).fill(null);
  const bbLowerArr: Array<number | null> = new Array(n).fill(null);
  let bbBandwidthPct: number | null = null;
  let bbPercentB: number | null = null;
  for (let i = 19; i < n; i++) {
    const mean = sma20Arr[i]!;
    let sq = 0;
    for (let j = i - 19; j <= i; j++) {
      const diff = closes[j] - mean;
      sq += diff * diff;
    }
    const std = Math.sqrt(sq / 20);
    bbUpperArr[i] = mean + 2 * std;
    bbLowerArr[i] = mean - 2 * std;
    if (i === n - 1 && mean > 0) {
      bbBandwidthPct = ((bbUpperArr[i]! - bbLowerArr[i]!) / mean) * 100;
      const denom = bbUpperArr[i]! - bbLowerArr[i]!;
      bbPercentB = denom > 0 ? (latestClose - bbLowerArr[i]!) / denom : 0.5;
    }
  }

  const atr14Arr = atrArray(candles, 14);
  const atr14 = lastValid(atr14Arr);
  const atrPct = atr14 !== null && latestClose > 0 ? (atr14 / latestClose) * 100 : null;

  // Keltner Channels (EMA 20, ATR 10 * 2)
  const atr10Arr = atrArray(candles, 10);
  const lastAtr10 = lastValid(atr10Arr);
  const lastEma20 = lastValid(ema20Arr);
  const keltner = {
    middle: lastEma20,
    upper: lastEma20 !== null && lastAtr10 !== null ? lastEma20 + 2 * lastAtr10 : null,
    lower: lastEma20 !== null && lastAtr10 !== null ? lastEma20 - 2 * lastAtr10 : null,
  };

  // Donchian Channels (20)
  let donchian = { upper: null as number | null, middle: null as number | null, lower: null as number | null };
  if (n >= 20) {
    const u = Math.max(...highs.slice(n - 20));
    const l = Math.min(...lows.slice(n - 20));
    donchian = { upper: u, lower: l, middle: (u + l) / 2 };
  }

  // Historical Volatility (20-period annualized)
  let historicalVolatilityPct: number | null = null;
  if (n >= 21) {
    const logReturns: number[] = [];
    for (let i = n - 20; i < n; i++) {
      if (closes[i - 1] > 0 && closes[i] > 0) {
        logReturns.push(Math.log(closes[i] / closes[i - 1]));
      }
    }
    if (logReturns.length >= 10) {
      const mean = logReturns.reduce((a, b) => a + b, 0) / logReturns.length;
      const variance = logReturns.reduce((a, b) => a + (b - mean) ** 2, 0) / (logReturns.length - 1);
      const periodsPerYear =
        timeframe === '15m'
          ? 35040
          : timeframe === '30m'
            ? 17520
            : timeframe === '1h'
              ? 8760
              : timeframe === '2h'
                ? 4380
                : timeframe === '4h'
                  ? 2190
                  : timeframe === '6h'
                    ? 1460
                    : timeframe === '12h'
                      ? 730
                      : 365;
      historicalVolatilityPct = Math.sqrt(variance * periodsPerYear) * 100;
    }
  }

  // Volume indicators
  let obv = 0;
  const obvArr: number[] = [0];
  for (let i = 1; i < n; i++) {
    if (closes[i] > closes[i - 1]) obv += vols[i];
    else if (closes[i] < closes[i - 1]) obv -= vols[i];
    obvArr.push(obv);
  }
  const obvSlope = n >= 10 ? (obvArr[n - 1] - obvArr[n - 10]) / 10 : null;

  // VWAP (rolling over available window up to 48 bars)
  const vwapArr: Array<number | null> = new Array(n).fill(null);
  let cumPV = 0;
  let cumV = 0;
  const vwapStart = Math.max(0, n - 48);
  for (let i = 0; i < n; i++) {
    if (i < vwapStart) continue;
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    cumPV += tp * vols[i];
    cumV += vols[i];
    vwapArr[i] = cumV > 0 ? cumPV / cumV : closes[i];
  }

  // MFI (14)
  let mfi14: number | null = null;
  if (n >= 15) {
    let posFlow = 0;
    let negFlow = 0;
    for (let i = n - 14; i < n; i++) {
      const tp = (highs[i] + lows[i] + closes[i]) / 3;
      const prevTp = (highs[i - 1] + lows[i - 1] + closes[i - 1]) / 3;
      const rawMf = tp * vols[i];
      if (tp > prevTp) posFlow += rawMf;
      else if (tp < prevTp) negFlow += rawMf;
    }
    mfi14 = negFlow === 0 ? 100 : 100 - 100 / (1 + posFlow / negFlow);
  }

  // CMF (20)
  let cmf20: number | null = null;
  if (n >= 20) {
    let mfVolSum = 0;
    let volSum = 0;
    for (let i = n - 20; i < n; i++) {
      const hl = highs[i] - lows[i];
      const mfMult = hl === 0 ? 0 : (closes[i] - lows[i] - (highs[i] - closes[i])) / hl;
      mfVolSum += mfMult * vols[i];
      volSum += vols[i];
    }
    cmf20 = volSum === 0 ? 0 : mfVolSum / volSum;
  }

  // Volume Oscillator (EMA 5 vs EMA 20)
  const volEma5 = emaArray(vols, 5);
  const volEma20 = emaArray(vols, 20);
  const lastVol5 = lastValid(volEma5);
  const lastVol20 = lastValid(volEma20);
  const volumeOscillatorPct =
    lastVol5 !== null && lastVol20 !== null && lastVol20 > 0
      ? ((lastVol5 - lastVol20) / lastVol20) * 100
      : null;

  // Accumulation/Distribution
  let ad = 0;
  for (let i = 0; i < n; i++) {
    const hl = highs[i] - lows[i];
    const clv = hl === 0 ? 0 : (closes[i] - lows[i] - (highs[i] - closes[i])) / hl;
    ad += clv * vols[i];
  }

  // Volume spike ratio (latest vs 20-bar avg)
  let volumeSpikeRatio: number | null = null;
  if (n >= 21) {
    const avg20Vol = vols.slice(n - 21, n - 1).reduce((a, b) => a + b, 0) / 20;
    volumeSpikeRatio = avg20Vol > 0 ? vols[n - 1] / avg20Vol : 1;
  }

  // Hull Moving Average (20) & Choppiness Index (14)
  const hma20Arr = computeHmaSeries(closes, 20);
  const hma20 = lastValid(hma20Arr);
  const hmaPrev = n >= 4 ? hma20Arr[n - 3] : null;
  const hmaSlopePct =
    hma20 !== null && hmaPrev !== null && hmaPrev > 0 ? ((hma20 - hmaPrev) / hmaPrev) * 100 : null;

  let chop14: number | null = null;
  if (n >= 15) {
    const tr = trueRangeArray(candles);
    const trSum = tr.slice(n - 14).reduce((a, b) => a + b, 0);
    const maxH = Math.max(...highs.slice(n - 14));
    const minL = Math.min(...lows.slice(n - 14));
    const range = maxH - minL;
    if (range > 0 && trSum > 0) {
      chop14 = Math.max(0, Math.min(100, (100 * Math.log10(trSum / range)) / Math.log10(14)));
    }
  }

  // RSI Divergence, Fisher Transform (10), TRIX (15)
  const rsiDivergence = detectRsiDivergence(candles, rsi14Arr);

  let fisherTransform: number | null = null;
  if (n >= 12) {
    let val1 = 0;
    let fish = 0;
    for (let i = 9; i < n; i++) {
      const hi10 = Math.max(...highs.slice(i - 9, i + 1));
      const lo10 = Math.min(...lows.slice(i - 9, i + 1));
      const hl2 = (highs[i] + lows[i]) / 2;
      const rawNorm = hi10 !== lo10 ? 2 * ((hl2 - lo10) / (hi10 - lo10) - 0.5) : 0;
      val1 = Math.max(-0.999, Math.min(0.999, 0.33 * rawNorm + 0.67 * val1));
      fish = 0.5 * Math.log((1 + val1) / (1 - val1)) + 0.5 * fish;
    }
    fisherTransform = Number.isFinite(fish) ? fish : null;
  }

  let trix15: number | null = null;
  const emaT1 = emaArray(closes, 15).filter((v): v is number => v !== null);
  const emaT2 = emaArray(emaT1, 15).filter((v): v is number => v !== null);
  const emaT3 = emaArray(emaT2, 15).filter((v): v is number => v !== null);
  if (emaT3.length >= 2 && emaT3[emaT3.length - 2] > 0) {
    trix15 = ((emaT3[emaT3.length - 1] - emaT3[emaT3.length - 2]) / emaT3[emaT3.length - 2]) * 100;
  }

  // TTM Volatility Squeeze (Bollinger 20,2 inside Keltner EMA20 +/- 1.5*ATR20) & Z-Score(20)
  const atr20 = lastValid(atrArray(candles, 20));
  const lastBbUpper = lastValid(bbUpperArr);
  const lastBbLower = lastValid(bbLowerArr);
  const lastSma20 = lastValid(sma20Arr);
  const ttmSqueeze =
    lastBbUpper !== null &&
    lastBbLower !== null &&
    lastEma20 !== null &&
    atr20 !== null &&
    lastBbUpper < lastEma20 + 1.5 * atr20 &&
    lastBbLower > lastEma20 - 1.5 * atr20;

  let zScore20: number | null = null;
  if (n >= 20 && lastSma20 !== null) {
    let sq = 0;
    for (let j = n - 20; j < n; j++) {
      const diff = closes[j] - lastSma20;
      sq += diff * diff;
    }
    const std20 = Math.sqrt(sq / 20);
    if (std20 > 0) zScore20 = (latestClose - lastSma20) / std20;
  }

  const lastVwap = lastValid(vwapArr);
  const vwapDistancePct =
    lastVwap !== null && lastVwap > 0 ? ((latestClose - lastVwap) / lastVwap) * 100 : null;

  // Volume-weighted Buying Pressure % (last 10 bars)
  let buyingPressurePct: number | null = null;
  if (n >= 10) {
    let buyVol = 0;
    let totalVol = 0;
    for (let i = n - 10; i < n; i++) {
      const hl = highs[i] - lows[i];
      const ratio = hl > 0 ? (closes[i] - lows[i]) / hl : closes[i] >= candles[i].open ? 0.65 : 0.35;
      buyVol += ratio * vols[i];
      totalVol += vols[i];
    }
    buyingPressurePct = totalVol > 0 ? (buyVol / totalVol) * 100 : 50;
  }

  // Regime classification
  const lastEma50 = lastValid(ema50Arr);
  let regime: TechnicalIndicatorsResult['regime'] = 'Ranging / Chop';
  if (ttmSqueeze) {
    regime = 'Volatility Squeeze';
  } else if (chop14 !== null && chop14 > 61.8) {
    regime = 'Ranging / Chop';
  } else if (lastEma20 !== null && lastEma50 !== null) {
    if (latestClose > lastEma20 && lastEma20 > lastEma50) regime = 'Trending Bullish';
    else if (latestClose < lastEma20 && lastEma20 < lastEma50) regime = 'Trending Bearish';
    else if (supertrend.direction === 'bullish' && (adxRes.adx ?? 0) >= 22) regime = 'Trending Bullish';
    else if (supertrend.direction === 'bearish' && (adxRes.adx ?? 0) >= 22) regime = 'Trending Bearish';
  }

  const seriesStart = Math.max(0, n - 400);
  const series = candles.slice(seriesStart).map((c, idx) => {
    const i = seriesStart + idx;
    return {
      timestamp: c.timestamp,
      sma20: sma20Arr[i],
      ema20: ema20Arr[i],
      ema50: ema50Arr[i],
      bbUpper: bbUpperArr[i],
      bbLower: bbLowerArr[i],
      supertrend: supertrend.series[i],
      rsi14: rsi14Arr[i],
      macdLine: macdLineArr[i],
      macdSignal: macdSignalArr[i],
      macdHist: macdHistArr[i],
      vwap: vwapArr[i],
    };
  });

  return {
    timeframe,
    lastUpdated: candles[n - 1]?.timestamp ?? Date.now(),
    candleCount: n,
    latestClose,
    regime,
    trend: {
      sma20: lastSma20,
      sma50: lastValid(sma50Arr),
      sma100: lastValid(sma100Arr),
      sma200: lastValid(sma200Arr),
      ema9: lastValid(ema9Arr),
      ema20: lastEma20,
      ema50: lastEma50,
      ema100: lastValid(ema100Arr),
      ema200: lastValid(ema200Arr),
      hma20,
      hmaSlopePct,
      chop14,
      macd: {
        line: lastValid(macdLineArr),
        signal: lastValid(macdSignalArr),
        histogram: lastValid(macdHistArr),
        crossover,
      },
      adx: adxRes,
      parabolicSar,
      supertrend: {
        value: supertrend.value,
        direction: supertrend.direction,
      },
      ichimoku: {
        tenkan,
        kijun,
        senkouA,
        senkouB,
        chikou,
        cloudBias,
      },
    },
    momentum: {
      rsi7: lastValid(rsi7Arr),
      rsi14: lastValid(rsi14Arr),
      rsi21: lastValid(rsi21Arr),
      rsiDivergence,
      stochRsi: {
        k: lastValid(stochRsiKArr),
        d: lastValid(stochRsiDArr),
      },
      stochastic: {
        k: lastValid(stochKArr),
        d: lastValid(stochDArr),
      },
      cci20,
      williamsR14,
      roc12,
      momentum10,
      fisherTransform,
      trix15,
    },
    volatility: {
      bollinger: {
        upper: lastBbUpper,
        middle: lastSma20,
        lower: lastBbLower,
        bandwidthPct: bbBandwidthPct,
        percentB: bbPercentB,
      },
      atr14,
      atrPct,
      keltner,
      donchian,
      historicalVolatilityPct,
      ttmSqueeze,
      zScore20,
    },
    volume: {
      obv,
      obvSlope,
      vwap: lastVwap,
      vwapDistancePct,
      mfi14,
      cmf20,
      volumeOscillatorPct,
      accumulationDistribution: ad,
      volumeSpikeRatio,
      buyingPressurePct,
    },
    series,
  };
}
