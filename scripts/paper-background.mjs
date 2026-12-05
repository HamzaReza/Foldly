/**
 * The sky-blue paper background shared by the store art (`generate-assets.mjs` feature graphic,
 * `compose-screenshots.mjs`): a soft #EAF5FF → #D6EBFF sheet with faint diagonal fold lines, the
 * same look as the app's `ScreenBackground` ("Origami arcade", handoff/ui-revamp-brief.md).
 */

export const PAPER = {
  sky: '#EAF5FF',
  skyDeep: '#D6EBFF',
  ink: '#1F2A4A',
  coral: '#FF5E45',
  coralDark: '#D43E28',
  sunshine: '#FFC53D',
  mint: '#2EC4A0',
  skyAccent: '#4DA8F5',
  pink: '#F2649A',
  violet: '#8B6CF6',
};

/**
 * SVG body for a `width` × `height` paper background. Each fold is a pair of lines: a pale
 * highlight and, next to it, a faint blue shade, like a crease pressed into the sheet. `gap` is the
 * distance between folds measured along the x axis.
 */
export function paperBackground(width, height, id, gap = 210) {
  const folds = [];
  // 45° lines going up to the right: x + y = c, for c across the whole canvas.
  for (let c = gap / 2; c < width + height; c += gap) {
    folds.push(
      `<line x1="${c}" y1="0" x2="${c - height}" y2="${height}" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="3"/>`,
      `<line x1="${c + 3}" y1="0" x2="${c + 3 - height}" y2="${height}" stroke="#9CC6EE" stroke-opacity="0.3" stroke-width="2"/>`,
    );
  }
  return `
  <defs>
    <linearGradient id="${id}-paper" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="${PAPER.sky}"/>
      <stop offset="1" stop-color="${PAPER.skyDeep}"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#${id}-paper)"/>
  ${folds.join('\n  ')}`;
}

/** A small rounded paper square (confetti), centred on (x, y), rotated by `rot` degrees. */
export function confetti(x, y, size, rot, color) {
  const h = size / 2;
  return `<g transform="translate(${x} ${y}) rotate(${rot})">
    <rect x="${-h + size * 0.06}" y="${-h + size * 0.1}" width="${size}" height="${size}" rx="${size * 0.18}" fill="#1A163C" opacity="0.12"/>
    <rect x="${-h}" y="${-h}" width="${size}" height="${size}" rx="${size * 0.18}" fill="${color}"/>
    <path d="M ${h - size * 0.38} ${-h} L ${h} ${-h + size * 0.38} L ${h - size * 0.38} ${-h + size * 0.38} Z" fill="#FFFFFF" opacity="0.35"/>
  </g>`;
}
