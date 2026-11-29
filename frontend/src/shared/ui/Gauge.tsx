import { useTranslation } from 'react-i18next';
import { GAUGE_ZONES, gaugeAngle } from '../../features/sentiment/lib';

const R = 80;
const CX = 100;
const CY = 100;
const ZONE_CLASS = {
  EXTREME_FEAR: 'stroke-danger',
  FEAR: 'stroke-warning',
  NEUTRAL: 'stroke-text-faint',
  GREED: 'stroke-accent-soft',
  EXTREME_GREED: 'stroke-accent',
} as const;

/** Point of the semicircle at `percent` (0 = left end, 100 = right end). */
const point = (percent: number) => {
  const a = Math.PI * (1 - percent / 100);
  return `${(CX + R * Math.cos(a)).toFixed(2)} ${(CY - R * Math.sin(a)).toFixed(2)}`;
};

/**
 * Semicircle gauge with a needle: angle = value / 100 × 180° from the left end (AC-OVW-07). Zones use accent / warning /
 * neutral tokens — green and red are reserved for price direction.
 */
export function Gauge({ value, testId = 'fg-gauge' }: { value: number; testId?: string }) {
  const { t } = useTranslation();
  const angle = gaugeAngle(value);
  return (
    <svg
      data-testid={testId}
      data-value={value}
      data-angle={angle}
      role="img"
      aria-label={t('sentiment.gaugeLabel', { value })}
      viewBox="0 0 200 112"
      className="h-auto w-full max-w-60"
    >
      {GAUGE_ZONES.map((z) => (
        <path key={z.cls} d={`M ${point(z.from + 0.8)} A ${R} ${R} 0 0 1 ${point(z.to - 0.8)}`} fill="none" strokeWidth="12" strokeLinecap="butt" className={ZONE_CLASS[z.cls]} />
      ))}
      {/* The needle points left at 0° and right at 180°; it is drawn pointing up and rotated by angle − 90°. */}
      <g data-testid={`${testId}-needle`} style={{ transform: `rotate(${angle - 90}deg)`, transformOrigin: `${CX}px ${CY}px` }}>
        <line x1={CX} y1={CY} x2={CX} y2={CY - R + 14} className="stroke-text" strokeWidth="3" strokeLinecap="round" />
      </g>
      <circle cx={CX} cy={CY} r="6" className="fill-text" />
    </svg>
  );
}
