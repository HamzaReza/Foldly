import { albumGrid, fitSheet, STAR_ROW } from '../../src/ui/album/albumLayout';

describe('albumGrid', () => {
  it('lays 30 cards in rows of 4 inside the width', () => {
    const grid = albumGrid(328, 30, 4, 8);
    expect(grid.cardSize).toBe(Math.floor((328 - 24) / 4));
    expect(grid.cardHeight).toBe(grid.cardSize + STAR_ROW);
    expect(grid.width).toBeLessThanOrEqual(328);
    expect(grid.cards).toHaveLength(30);
    expect(grid.height).toBe(8 * grid.cardHeight + 7 * 8);
    expect(grid.cards[0]).toEqual({ x: 0, y: 0, size: grid.cardSize });
    expect(grid.cards[5]).toEqual({
      x: grid.cardSize + 8,
      y: grid.cardHeight + 8,
      size: grid.cardSize,
    });
    for (const card of grid.cards) {
      expect(card.x + card.size).toBeLessThanOrEqual(grid.width);
      expect(card.y + grid.cardHeight).toBeLessThanOrEqual(grid.height);
    }
  });

  it('is empty for no cards and never has a zero card size', () => {
    expect(albumGrid(300, 0, 4, 8).height).toBe(0);
    expect(albumGrid(0, 4, 4, 8).cardSize).toBe(1);
  });
});

describe('fitSheet', () => {
  it('centres a sheet in whole-dp cells inside the inset', () => {
    const fit = fitSheet(6, 7, 76, 8);
    expect(fit.cell).toBe(Math.floor(60 / 7));
    expect(fit.x).toBeCloseTo((76 - fit.cell * 6) / 2);
    expect(fit.y).toBeCloseTo((76 - fit.cell * 7) / 2);
    expect(fit.y).toBeGreaterThanOrEqual(8);
  });

  it('keeps at least 1 dp per cell on tiny cards', () => {
    expect(fitSheet(8, 8, 10, 8).cell).toBe(1);
  });
});
