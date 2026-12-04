import { SymbolCommunity } from '../../community';
import { useSymbolContext } from '../context';

/** Community tab (AC-COMM-04, AC-COMM-07): ideas and minds about this pair. */
export function SymbolCommunityTab() {
  return <SymbolCommunity symbol={useSymbolContext().symbol} />;
}
