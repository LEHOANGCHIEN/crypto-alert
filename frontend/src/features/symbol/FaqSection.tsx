import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SymbolInfo, SymbolOverview, Ticker } from '../../shared/api/types';
import { useFormat } from '../../shared/format/useFormat';
import { coinName } from '../chart';
import { firstSentences } from './lib/faq';
import { descriptionLabelKey, type PickedDescription } from './lib/description';

type Item = { id: string; question: string; answer: string; label?: ReturnType<typeof descriptionLabelKey> };

/** Accordion of templated questions (AC-SYM-08); answers use the same numbers as the page, unknown ones are omitted, no "where to buy". */
export function FaqSection({ info, ticker, overview, description }: { info: SymbolInfo; ticker: Ticker | undefined; overview: SymbolOverview | undefined; description: PickedDescription | null }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [open, setOpen] = useState<string | null>(null);
  const name = overview?.name ?? coinName(info.baseAsset) ?? info.baseAsset;
  const o = overview;
  const items: Item[] = [];
  if (description) items.push({ id: 'what', question: t('symbol.faq.what', { name }), answer: firstSentences(description.text, 2), label: descriptionLabelKey(description) });
  if (ticker) items.push({ id: 'price', question: t('symbol.faq.price', { name }), answer: t('symbol.faq.priceAnswer', { name, price: fmt.price(ticker.lastPrice, info.pricePrecision), quote: info.quoteAsset, change: fmt.percent(ticker.priceChangePercent) }) });
  if (o?.maxSupply != null) items.push({ id: 'supply', question: t('symbol.faq.supply', { name }), answer: t('symbol.faq.supplyAnswer', { name, supply: fmt.compact(o.maxSupply), symbol: info.baseAsset }) });
  if (o?.athUsd != null) items.push({ id: 'ath', question: t('symbol.faq.ath', { name }), answer: t('symbol.faq.athAnswer', { name, ath: fmt.autoPrice(o.athUsd), change: o.athChangePct === null ? '—' : fmt.percent(o.athChangePct) }) });
  if (o?.marketCapUsd != null) items.push({ id: 'cap', question: t('symbol.faq.cap', { name }), answer: t('symbol.faq.capAnswer', { name, cap: fmt.usd(o.marketCapUsd) }) });
  if (items.length === 0) return null;
  return (
    <section data-testid="faq" aria-label={t('symbol.faq.title', { name })} className="flex flex-col gap-3">
      <h2 className="text-site-section font-semibold">{t('symbol.faq.title', { name })}</h2>
      <div className="flex flex-col divide-y divide-border rounded-site-card border border-border bg-surface">
        {items.map((i) => (
          <div key={i.id}>
            <h3>
              <button type="button" data-testid={`faq-q-${i.id}`} aria-expanded={open === i.id} aria-controls={`faq-a-${i.id}`} onClick={() => setOpen(open === i.id ? null : i.id)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-section font-medium text-text hover:bg-surface-2">
                {i.question}
                <span aria-hidden="true" className="text-text-muted">
                  {open === i.id ? '−' : '+'}
                </span>
              </button>
            </h3>
            <div id={`faq-a-${i.id}`} data-testid={`faq-a-${i.id}`} role="region" hidden={open !== i.id} className="px-5 pb-4 text-body text-text-muted">
              {i.answer}
            </div>
            {i.label && (
              <p data-testid="faq-description-lang" hidden={open !== i.id} className="px-5 pb-4 text-meta text-text-faint">
                {t(i.label)}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
