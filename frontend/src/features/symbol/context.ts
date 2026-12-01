import { useOutletContext } from 'react-router-dom';
import type { SymbolInfo, SymbolOverview, Ticker } from '../../shared/api/types';

/** What `SymbolPage` hands to its tab pages through the router outlet. */
export type SymbolContext = { symbol: string; info: SymbolInfo; ticker: Ticker | undefined; overview: SymbolOverview | undefined };
export const useSymbolContext = (): SymbolContext => useOutletContext<SymbolContext>();
