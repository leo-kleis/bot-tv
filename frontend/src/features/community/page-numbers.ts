const MAX_VISIBLE_PAGES = 5;
const NEAR_EDGE = 3;

export type PageItem = number | 'ellipsis';

/** Números de página a mostrar: los extremos y las vecinas de la actual, con "..." entre medio. */
export function getPageNumbers(current: number, total: number): PageItem[] {
  if (total <= MAX_VISIBLE_PAGES) return Array.from({ length: total }, (_, index) => index + 1);

  let start = Math.max(2, current - 1);
  let end = Math.min(total - 1, current + 1);
  if (current <= NEAR_EDGE) end = 4;
  else if (current >= total - 2) start = total - 3;

  const pages: PageItem[] = [1];
  if (start > 2) pages.push('ellipsis');
  for (let page = start; page <= end; page += 1) pages.push(page);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}
