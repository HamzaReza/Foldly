/**
 * Pure layout for the album's pattern cards (spec §8, §12.5), unit-tested.
 */
export const ALBUM_COLUMNS = 4;
/** Height under each pattern for its stars. */
export const STAR_ROW = 16;

export interface CardRect {
  x: number;
  y: number;
  /** Pattern area: a square `size` × `size` at (x, y); the star row sits below it. */
  size: number;
}

export interface AlbumGrid {
  cardSize: number;
  cardHeight: number;
  width: number;
  height: number;
  cards: CardRect[];
}

/** `count` cards in rows of `columns`, inside `width` (gaps between cards, none outside). */
export function albumGrid(width: number, count: number, columns: number, gap: number): AlbumGrid {
  const cardSize = Math.max(1, Math.floor((width - (columns - 1) * gap) / columns));
  const cardHeight = cardSize + STAR_ROW;
  const rows = Math.ceil(count / columns);
  const cards: CardRect[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    cards.push({ x: col * (cardSize + gap), y: row * (cardHeight + gap), size: cardSize });
  }
  return {
    cardSize,
    cardHeight,
    width: columns * cardSize + (columns - 1) * gap,
    height: rows === 0 ? 0 : rows * cardHeight + (rows - 1) * gap,
    cards,
  };
}

export interface SheetFit {
  /** Top-left of the sheet inside the card's pattern square. */
  x: number;
  y: number;
  cell: number;
}

/** A w×h sheet centred in a `size` square with `inset` margin, whole-dp cells (at least 1). */
export function fitSheet(w: number, h: number, size: number, inset: number): SheetFit {
  const cell = Math.max(1, Math.floor((size - 2 * inset) / Math.max(w, h, 1)));
  return { x: (size - cell * w) / 2, y: (size - cell * h) / 2, cell };
}
