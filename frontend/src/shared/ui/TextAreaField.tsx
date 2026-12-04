import type { TextareaHTMLAttributes } from 'react';
import { useFormat } from '../format/useFormat';

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'value'> & {
  name: string;
  label: string;
  value: string;
  /** Longest text the server accepts; the counter turns to the error colour above it. */
  max: number;
  error?: string;
  /** The label stays for screen readers only (composers with a placeholder). */
  hideLabel?: boolean;
};

/** Labelled multi-line input with a live character counter and an inline error (translated by the caller). */
export function TextAreaField({ name, label, value, max, error, hideLabel, className = '', ...rest }: Props) {
  const fmt = useFormat();
  const errId = `${name}-error`;
  const length = value.trim().length;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className={hideLabel ? 'sr-only' : 'text-meta font-medium text-text-muted'}>
        {label}
      </label>
      <textarea
        id={name}
        name={name}
        data-testid={`field-${name}`}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errId : undefined}
        className={`w-full resize-y rounded-input border bg-surface-2 px-3 py-2 text-body text-text placeholder:text-text-faint ${error ? 'border-danger' : 'border-border'} ${className}`}
        {...rest}
      />
      <div className="flex items-start justify-between gap-3 text-meta">
        <p id={errId} data-testid={error ? `error-${name}` : undefined} className="text-danger">
          {error}
        </p>
        <span data-testid={`counter-${name}`} className={`shrink-0 ${length > max ? 'text-danger' : 'text-text-faint'}`}>
          {fmt.decimal(length, 0)}/{fmt.decimal(max, 0)}
        </span>
      </div>
    </div>
  );
}
