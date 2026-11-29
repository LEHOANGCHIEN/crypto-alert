import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';

export type Column<R> = {
  id: string;
  label: string;
  /** Sort key sent to `onSort`; columns without one are not sortable. */
  sortId?: string;
  align?: 'left' | 'right';
  /** CSS grid track, e.g. `minmax(120px, 1fr)`. */
  width?: string;
  render: (row: R) => ReactNode;
};

export const VIRTUAL_THRESHOLD = 100;

type Props<R> = {
  testId: string;
  columns: Column<R>[];
  rows: R[];
  rowKey: (row: R) => string;
  /** Link target of a row; `null`/undefined = the row is not a link. */
  rowHref?: (row: R) => string | null | undefined;
  sort?: { id: string; dir: 'asc' | 'desc' };
  onSort?: (sortId: string) => void;
  /** Header cells get `data-testid="<testId>-th-<column id>"`. */
  empty?: ReactNode;
};

const ROW_HEIGHT = 48;

/**
 * Table made of ARIA-role divs: sortable headers (`aria-sort`), sticky first column, horizontal scroll inside its own
 * container (the page never scrolls sideways), and row virtualisation above 100 rows (docs/frontend notes 7.2).
 */
export function DataTable<R>({ testId, columns, rows, rowKey, rowHref, sort, onSort, empty }: Props<R>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtual = rows.length > VIRTUAL_THRESHOLD;
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual is not memoisation-safe; the table is not memoised
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 12, enabled: virtual });
  const template = columns.map((c) => c.width ?? 'minmax(110px, 1fr)').join(' ');
  const items = virtual ? virtualizer.getVirtualItems() : rows.map((_, index) => ({ index, start: index * ROW_HEIGHT }));

  const cellClass = (c: Column<R>, i: number, header: boolean) =>
    `flex items-center px-3 ${c.align === 'right' ? 'justify-end text-right' : 'justify-start text-left'} ${i === 0 ? `sticky left-0 z-10 ${header ? 'bg-surface' : 'bg-bg'}` : ''}`;

  const renderRow = (row: R, index: number, offset?: number) => {
    const href = rowHref?.(row);
    const cls = `grid h-row items-stretch border-b border-border text-row ${href ? 'hover:bg-surface-2' : ''}`;
    const style = { gridTemplateColumns: template, ...(offset === undefined ? {} : { position: 'absolute' as const, top: 0, left: 0, width: '100%', transform: `translateY(${offset}px)` }) };
    const cells = columns.map((c, i) => (
      <div key={c.id} role="cell" data-testid={`${testId}-cell-${c.id}`} className={cellClass(c, i, false)}>
        {c.render(row)}
      </div>
    ));
    return href ? (
      <Link key={rowKey(row)} to={href} role="row" data-testid={`${testId}-row-${rowKey(row)}`} data-index={index} className={cls} style={style}>
        {cells}
      </Link>
    ) : (
      <div key={rowKey(row)} role="row" data-testid={`${testId}-row-${rowKey(row)}`} data-index={index} className={cls} style={style}>
        {cells}
      </div>
    );
  };

  return (
    <div
      ref={scrollRef}
      data-testid={testId}
      data-virtual={String(virtual)}
      data-rows={rows.length}
      role="table"
      className={`w-full overflow-auto rounded-site-card border border-border bg-bg ${virtual ? 'max-h-table' : ''}`}
    >
      <div className="min-w-max">
        <div role="row" className="sticky top-0 z-20 grid h-10 border-b border-border bg-surface text-meta font-medium uppercase text-text-faint" style={{ gridTemplateColumns: template }}>
          {columns.map((c, i) => {
            const sorted = sort && c.sortId === sort.id;
            return (
              <div
                key={c.id}
                role="columnheader"
                aria-sort={sorted ? (sort.dir === 'asc' ? 'ascending' : 'descending') : c.sortId ? 'none' : undefined}
                className={cellClass(c, i, true)}
              >
                {c.sortId && onSort ? (
                  <button type="button" data-testid={`${testId}-th-${c.id}`} onClick={() => onSort(c.sortId!)} className={`flex items-center gap-1 uppercase hover:text-text ${sorted ? 'text-text' : ''}`}>
                    {c.label}
                    <span aria-hidden="true" className="w-3">{sorted ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
                  </button>
                ) : (
                  <span data-testid={`${testId}-th-${c.id}`}>{c.label}</span>
                )}
              </div>
            );
          })}
        </div>
        {rows.length === 0 ? (
          <div data-testid={`${testId}-empty`}>{empty}</div>
        ) : virtual ? (
          <div role="rowgroup" className="relative" style={{ height: virtualizer.getTotalSize() }}>
            {items.map((v) => renderRow(rows[v.index], v.index, v.start))}
          </div>
        ) : (
          <div role="rowgroup">{items.map((v) => renderRow(rows[v.index], v.index))}</div>
        )}
      </div>
    </div>
  );
}
