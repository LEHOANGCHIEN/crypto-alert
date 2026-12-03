import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui/Button';
import { QUERY_MAX, QUERY_MIN } from './lib/filters';

/** Sent with Enter or the button, never per key stroke (each new text of a logged-in user costs one AI call). Emptying the box ends the search. */
export function NewsSearchForm({ value, onSearch }: { value: string | undefined; onSearch: (q: string | undefined) => void }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(value);
  const [draft, setDraft] = useState(value ?? '');
  const [tooShort, setTooShort] = useState(false);
  // Back / forward or "Clear filters" changed the URL: the box follows it.
  if (shown !== value) {
    setShown(value);
    setDraft(value ?? '');
    setTooShort(false);
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = draft.trim();
    const short = q.length > 0 && q.length < QUERY_MIN;
    setTooShort(short);
    if (!short && (q || undefined) !== value) onSearch(q || undefined);
  };
  return (
    <form role="search" data-testid="news-search" onSubmit={submit} className="w-full sm:w-search-width">
      <div className="flex gap-2">
        <input
          type="search"
          data-testid="news-search-input"
          value={draft}
          maxLength={QUERY_MAX}
          placeholder={t('news.search.placeholder')}
          aria-label={t('news.search.label')}
          aria-invalid={tooShort || undefined}
          aria-describedby={tooShort ? 'news-search-error' : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setTooShort(false);
            if (e.target.value === '' && value !== undefined) onSearch(undefined);
          }}
          className="h-9 min-w-0 flex-1 rounded-input border border-border bg-surface-2 px-3 text-body text-text placeholder:text-text-faint"
        />
        <Button type="submit" variant="secondary" data-testid="news-search-submit" className="h-9">
          {t('news.search.submit')}
        </Button>
      </div>
      {tooShort && (
        <p id="news-search-error" data-testid="news-search-error" className="mt-1 text-meta text-danger">
          {t('validation.TOO_SHORT', { min: QUERY_MIN })}
        </p>
      )}
    </form>
  );
}
