/** Hero background files (committed outputs of `scripts/build-hero-media.sh`, served by the backend under `/media`). */
export type HeroVariant = '960' | '1920';

export const HERO_POSTER = '/media/hero-earth-poster.webp';
export const heroSources = (variant: HeroVariant): { src: string; type: string }[] => [
  { src: `/media/hero-earth-${variant}.webm`, type: 'video/webm; codecs="vp9"' },
  { src: `/media/hero-earth-${variant}.mp4`, type: 'video/mp4' },
];

/** The small files are used below 1024 px (phones and small tablets); chosen once, before the element mounts. */
export const heroVariant = (narrow: boolean): HeroVariant => (narrow ? '960' : '1920');

export const MOBILE_QUERY = '(max-width: 1023px)';
