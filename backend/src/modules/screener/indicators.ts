/** Pure indicator functions of the technical rating (SPEC §4.1/§4.2). Closes are ascending, the last one is the open candle. */

/** Simple moving average of the last `n` values, null without enough data. */
export function sma(values: number[], n: number): number | null {
  if (values.length < n) return null;
  let sum = 0;
  for (let i = values.length - n; i < values.length; i++) sum += values[i];
  return sum / n;
}

/** EMA series (α = 2/(n+1)) seeded with the SMA of the first n values (Pine `ta.ema`); `out[i]` belongs to `values[i + n - 1]`. */
export function emaSeries(values: number[], n: number): number[] {
  if (values.length < n) return [];
  const k = 2 / (n + 1);
  let e = values.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const out = [e];
  for (let i = n; i < values.length; i++) {
    e = values[i] * k + e * (1 - k);
    out.push(e);
  }
  return out;
}

export function ema(values: number[], n: number): number | null {
  const s = emaSeries(values, n);
  return s.length === 0 ? null : s[s.length - 1];
}

/** Wilder RSI: first averages = SMA of the first n changes, then `avg = (prev × (n−1) + current) / n`; avgLoss = 0 → 100. */
export function rsi(values: number[], n = 14): number | null {
  if (values.length < n + 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / n;
  let avgLoss = loss / n;
  for (let i = n + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    avgGain = (avgGain * (n - 1) + Math.max(d, 0)) / n;
    avgLoss = (avgLoss * (n - 1) + Math.max(-d, 0)) / n;
  }
  return avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
}

/** MACD(12,26,9): line = EMA12 − EMA26, signal = EMA9 of the line (SMA seed). Null before 34 values. */
export function macd(values: number[], fast = 12, slow = 26, signalN = 9): { macd: number; signal: number } | null {
  const f = emaSeries(values, fast);
  const s = emaSeries(values, slow);
  if (s.length === 0) return null;
  const offset = slow - fast; // f[i + offset] is aligned with s[i]
  const line = s.map((v, i) => f[i + offset] - v);
  const sig = emaSeries(line, signalN);
  if (sig.length === 0) return null;
  return { macd: line[line.length - 1], signal: sig[sig.length - 1] };
}

/** Momentum(n) = close − close[n]. */
export function momentum(values: number[], n = 10): number | null {
  return values.length < n + 1 ? null : values[values.length - 1] - values[values.length - 1 - n];
}

// ---- Oscillators added in Phase 7c (SPEC §4.2). Each series function returns one value per candle that has enough history. ----

/** Rolling SMA series: `out[i]` belongs to `values[i + n - 1]`. */
export function smaSeries(values: number[], n: number): number[] {
  if (values.length < n) return [];
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out.push(sum / n);
  }
  return out;
}

const last = (xs: number[]): number | null => (xs.length === 0 ? null : xs[xs.length - 1]);
const prev = (xs: number[]): number | null => (xs.length < 2 ? null : xs[xs.length - 2]);

/** A latest value and the value on the previous candle (for the rising/falling rules). */
export type Pair = { value: number; previous: number | null };
const pair = (xs: number[]): Pair | null => (xs.length === 0 ? null : { value: xs[xs.length - 1], previous: prev(xs) });

/**
 * Stochastic %K(kN, kSmooth) with %D(dN): raw %K = 100 × (close − lowest low) / (highest high − lowest low) over kN candles
 * (0 when the range is 0), slow %K = SMA(raw %K, kSmooth), %D = SMA(slow %K, dN). Returns the latest values.
 */
export function stochastic(highs: number[], lows: number[], closes: number[], kN = 14, kSmooth = 3, dN = 3): { k: number; d: number } | null {
  if (closes.length < kN) return null;
  const raw: number[] = [];
  for (let i = kN - 1; i < closes.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - kN + 1; j <= i; j++) {
      hh = Math.max(hh, highs[j]);
      ll = Math.min(ll, lows[j]);
    }
    raw.push(hh === ll ? 0 : (100 * (closes[i] - ll)) / (hh - ll));
  }
  const k = last(smaSeries(raw, kSmooth));
  const d = last(smaSeries(smaSeries(raw, kSmooth), dN));
  return k === null || d === null ? null : { k, d };
}

/** CCI(n) = (typical price − SMA(tp, n)) / (0.015 × mean absolute deviation); typical price = (high + low + close) / 3. Latest and previous value. */
export function cci(highs: number[], lows: number[], closes: number[], n = 20): Pair | null {
  const tp = closes.map((c, i) => (highs[i] + lows[i] + c) / 3);
  const out: number[] = [];
  for (let i = n - 1; i < tp.length; i++) {
    const win = tp.slice(i - n + 1, i + 1);
    const mean = win.reduce((a, b) => a + b, 0) / n;
    const dev = win.reduce((a, b) => a + Math.abs(b - mean), 0) / n;
    out.push(dev === 0 ? 0 : (tp[i] - mean) / (0.015 * dev));
  }
  return pair(out);
}

/** Williams %R(n) = −100 × (highest high − close) / (highest high − lowest low). Latest and previous value. */
export function williamsR(highs: number[], lows: number[], closes: number[], n = 14): Pair | null {
  const out: number[] = [];
  for (let i = n - 1; i < closes.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - n + 1; j <= i; j++) {
      hh = Math.max(hh, highs[j]);
      ll = Math.min(ll, lows[j]);
    }
    out.push(hh === ll ? 0 : (-100 * (hh - closes[i])) / (hh - ll));
  }
  return pair(out);
}

/** Awesome Oscillator = SMA(median price, fast) − SMA(median price, slow); median price = (high + low) / 2. Latest and previous value. */
export function awesomeOscillator(highs: number[], lows: number[], fast = 5, slow = 34): Pair | null {
  const mid = highs.map((h, i) => (h + lows[i]) / 2);
  const f = smaSeries(mid, fast);
  const s = smaSeries(mid, slow);
  if (s.length === 0) return null;
  const offset = slow - fast; // f[i + offset] is aligned with s[i]
  return pair(s.map((v, i) => f[i + offset] - v));
}
