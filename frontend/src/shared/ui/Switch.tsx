/** On/off switch (`role="switch"`); fully round like the other allowed indicators (avatars, status/unread dots, count badges, thin progress/dominance bars). */
export function Switch({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full border border-border ${checked ? 'bg-accent' : 'bg-surface-2'}`}
    >
      <span aria-hidden="true" className={`absolute top-0.5 h-5.5 w-5.5 rounded-full bg-text ${checked ? 'left-[calc(100%-1.5rem)]' : 'left-0.5'}`} />
    </button>
  );
}
