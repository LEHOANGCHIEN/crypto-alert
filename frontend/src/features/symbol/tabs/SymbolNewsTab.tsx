import { NewsList } from '../../news';
import { useSymbolContext } from '../context';

/** News tab (AC-NEWS-05): the articles about this coin, newest first. */
export function SymbolNewsTab() {
  const { symbol } = useSymbolContext();
  return <NewsList filters={{ coin: symbol }} />;
}
