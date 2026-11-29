import { useTranslation } from 'react-i18next';
import type { TechRating } from '../../shared/api/types';

const R = 80;
const CX = 100;
const CY = 100;

/** Needle angle of a group score −1…1: −1 → 0° (left end), 0 → 90°, 1 → 180° (right end) (AC-SYM-02). */
export const scoreAngle = (score: number): number => ((Math.min(1, Math.max(-1, score)) + 1) / 2) * 180;

/** The five rating zones on the 0–100 scale of the gauge (score −1…1 → 0–100): thresholds of SPEC §4.2. */
const ZONES: { rating: TechRating; from: number; to: number; cls: string }[] = [
  { rating: 'STRONG_SELL', from: 0, to: 25, cls: 'stroke-down' },
  { rating: 'SELL', from: 25, to: 45, cls: 'stroke-down/60' },
  { rating: 'NEUTRAL', from: 45, to: 55, cls: 'stroke-text-faint' },
  { rating: 'BUY', from: 55, to: 75, cls: 'stroke-accent-soft' },
  { rating: 'STRONG_BUY', from: 75, to: 100, cls: 'stroke-accent' },
];

/** Point of the semicircle at `percent` (0 = left end, 100 = right end). */
const point = (percent: number) => {
  const a = Math.PI * (1 - percent / 100);
  return `${(CX + R * Math.cos(a)).toFixed(2)} ${(CY - R * Math.sin(a)).toFixed(2)}`;
};

/** Semicircle rating gauge: sell zones in the down color, neutral muted, buy zones in the accent (green/red stay reserved for price direction). */
export function RatingGauge({ score, rating, testId }: { score: number | null; rating: TechRating | null; testId: string }) {
  const { t } = useTranslation();
  const angle = score === null ? 90 : scoreAngle(score);
  return (
    <svg
      data-testid={testId}
      data-score={score ?? ''}
      data-angle={score === null ? '' : angle}
      data-rating={rating ?? ''}
      role="img"
      aria-label={rating ? t(`screener.rating.${rating}`) : t('symbol.technicals.notEnough')}
      viewBox="0 0 200 112"
      className="h-auto w-full max-w-60"
    >
      {ZONES.map((z) => (
        <path key={z.rating} d={`M ${point(z.from + 0.8)} A ${R} ${R} 0 0 1 ${point(z.to - 0.8)}`} fill="none" strokeWidth="12" strokeLinecap="butt" className={z.cls} />
      ))}
      {score !== null && (
        <g data-testid={`${testId}-needle`} style={{ transform: `rotate(${angle - 90}deg)`, transformOrigin: `${CX}px ${CY}px` }}>
          <line x1={CX} y1={CY} x2={CX} y2={CY - R + 14} className="stroke-text" strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
      <circle cx={CX} cy={CY} r="6" className="fill-text" />
    </svg>
  );
}
