import { useTranslation } from 'react-i18next';
import type { AssistantToolCall } from '../../shared/api/types';
import { toolErrorText, toolLabel } from './lib/toolLabel';

/** What the assistant looked up, one chip per tool call; the labels are ours (translated), never model text. */
export function ToolChips({ calls }: { calls: AssistantToolCall[] }) {
  const { t } = useTranslation();
  if (calls.length === 0) return null;
  return (
    <ul data-testid="assistant-tools" aria-label={t('assistant.toolsLabel')} className="flex flex-wrap gap-1.5">
      {calls.map((c, i) => (
        <li
          key={i}
          data-testid="assistant-tool"
          data-tool={c.name}
          data-ok={String(c.ok)}
          data-code={c.code ?? undefined}
          title={c.ok ? undefined : toolErrorText(t, c.code)}
          className={`flex items-center gap-1 rounded-chip border border-border px-2 py-0.5 text-meta ${c.ok ? 'text-text-muted' : 'text-text-faint'}`}
        >
          <span aria-hidden="true">{c.ok ? '✓' : '✕'}</span>
          <span>{toolLabel(t, c)}</span>
          {!c.ok && <span className="sr-only">{`${t('assistant.tool.failed')}: ${toolErrorText(t, c.code)}`}</span>}
        </li>
      ))}
    </ul>
  );
}
