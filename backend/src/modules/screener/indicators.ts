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
