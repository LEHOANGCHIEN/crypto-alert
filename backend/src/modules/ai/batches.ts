/** New items share requests of `size`; one that already failed is sent alone, so a bad item cannot fail its neighbours again. */
export function batches<T>(due: T[], size: number, attempts: (item: T) => number): T[][] {
  const fresh = due.filter((i) => attempts(i) === 0);
  const shared: T[][] = [];
  for (let i = 0; i < fresh.length; i += size) shared.push(fresh.slice(i, i + size));
  return [...shared, ...due.filter((i) => attempts(i) > 0).map((i) => [i])];
}
