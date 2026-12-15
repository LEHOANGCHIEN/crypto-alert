/** The pair of a symbol or chart page (`/symbols/BTCUSDT/…`, `/chart/BTCUSDT`), else null: the dock's "Đang xem" context. */
export function viewingSymbol(pathname: string): string | null {
  const m = /^\/(?:symbols|chart)\/([A-Za-z0-9]{2,20})(?:\/|$)/.exec(pathname);
  return m ? m[1].toUpperCase() : null;
}
