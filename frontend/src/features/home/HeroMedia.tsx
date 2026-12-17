import { useEffect, useRef, useState } from 'react';
import { useReduceMotion } from '../../shared/settings/settings.store';
import { HERO_POSTER, heroSources, heroVariant, MOBILE_QUERY } from './heroMedia';

/**
 * Looping NASA "Black Marble" video behind the hero (decision 7c4 §4). Effective reduce motion → no `<video>`, the poster image
 * only. The video pauses while the hero is out of view or the tab is hidden and resumes when it is back.
 */
export function HeroMedia() {
  const reduce = useReduceMotion();
  // Small files below 1024 px, chosen once before the element mounts.
  const [variant] = useState(() => heroVariant(typeof window.matchMedia === 'function' && window.matchMedia(MOBILE_QUERY).matches));
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (reduce || !video) return;
    video.muted = true; // the `muted` attribute alone is not always honoured by React → autoplay would be blocked
    let inView = true;
    const sync = () => {
      if (inView && !document.hidden) void video.play().catch(() => undefined);
      else video.pause();
    };
    const observer = new IntersectionObserver((entries) => {
      inView = entries[entries.length - 1]?.isIntersecting ?? true;
      sync();
    });
    observer.observe(video);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      video.pause();
    };
  }, [reduce]);

  if (reduce) {
    return <img data-testid="hero-poster" src={HERO_POSTER} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />;
  }
  return (
    <video
      ref={ref}
      data-testid="hero-video"
      data-variant={variant}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      poster={HERO_POSTER}
      aria-hidden="true"
      className="absolute inset-0 h-full w-full object-cover"
    >
      {heroSources(variant).map((s) => (
        <source key={s.src} src={s.src} type={s.type} />
      ))}
    </video>
  );
}
