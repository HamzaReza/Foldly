/**
 * Screen-reader text for the board (spec §10, §18). The canvas is not accessible by itself, so
 * the target pattern gets a row-by-row description and every crease and cell a label.
 */
import type { TFunction } from 'i18next';

/** "2, 3 and 5" in the current language. */
export function joinList(t: TFunction, items: readonly (string | number)[]): string {
  const parts = items.map(String);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(t('a11y.listSeparator'))}${t('a11y.listLast')}${parts[parts.length - 1]}`;
}

/** "Row 1: holes in columns 2 and 3. Row 2: no holes. …" (1-based, physical left to right). */
export function describePattern(
  t: TFunction,
  cells: ArrayLike<number>,
  w: number,
  h: number,
): string {
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    const columns: number[] = [];
    for (let x = 0; x < w; x++) if (cells[y * w + x] === 1) columns.push(x + 1);
    rows.push(
      columns.length === 0
        ? t('a11y.rowEmpty', { row: y + 1 })
        : t('a11y.rowHoles', { row: y + 1, count: columns.length, columns: joinList(t, columns) }),
    );
  }
  return rows.join('. ');
}

export function creaseLabel(t: TFunction, axis: 'v' | 'h', k: number): string {
  return t(axis === 'v' ? 'a11y.creaseV' : 'a11y.creaseH', { k, a: k, b: k + 1 });
}
