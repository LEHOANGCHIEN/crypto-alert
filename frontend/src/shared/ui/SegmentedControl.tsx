export type Segment<T extends string> = { value: T; label: string; testId?: string };

/** One-choice control drawn as joined buttons (radio-group semantics). The active segment uses `--color-segment-active`. */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
  testId,
}: {
  value: T | null;
  options: Segment<T>[];
  onChange: (v: T) => void;
  label: string;
  testId?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} data-testid={testId} className="inline-flex flex-wrap gap-1 rounded-button border border-border bg-surface-2 p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            data-testid={o.testId}
            onClick={() => onChange(o.value)}
            className={`h-9 whitespace-nowrap rounded-chip px-3 text-body font-medium ${active ? 'bg-segment-active text-text' : 'text-text-muted hover:text-text'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
