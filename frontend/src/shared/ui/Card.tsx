import type { ReactNode } from 'react';

/** Site-page card: 8 px radius (--radius-site-card), 1 px border, no shadow (ARCHITECTURE §11.3). */
export function Card({ children, className = '', testId, ...rest }: { children: ReactNode; className?: string; testId?: string; 'data-kind'?: string }) {
  return (
    <div data-testid={testId} data-kind={rest['data-kind']} className={`rounded-site-card border border-border bg-surface ${className}`}>
      {children}
    </div>
  );
}
