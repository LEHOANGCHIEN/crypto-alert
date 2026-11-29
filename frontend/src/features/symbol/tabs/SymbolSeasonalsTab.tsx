import { useSymbolContext } from '../context';
import { SeasonalsTable } from '../SeasonalsTable';

/** Seasonals tab (AC-SYM-06): the overview table plus the rows "Average" and "Positive months %". */
export function SymbolSeasonalsTab() {
  const { symbol } = useSymbolContext();
  return <SeasonalsTable symbol={symbol} extended />;
}
