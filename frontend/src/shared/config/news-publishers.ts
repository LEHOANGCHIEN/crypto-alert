/** Publishers of the news feeds (docs/DATA-SOURCES.md §3e), credited in the footer on every site page. */
export const NEWS_PUBLISHERS = [
  { id: 'coindesk', name: 'CoinDesk', url: 'https://www.coindesk.com/' },
  { id: 'cointelegraph', name: 'Cointelegraph', url: 'https://cointelegraph.com/' },
  { id: 'decrypt', name: 'Decrypt', url: 'https://decrypt.co/' },
  { id: 'bitcoinmagazine', name: 'Bitcoin Magazine', url: 'https://bitcoinmagazine.com/' },
  { id: 'theblock', name: 'The Block', url: 'https://www.theblock.co/' },
] as const;
