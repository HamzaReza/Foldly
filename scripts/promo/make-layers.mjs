/**
 * Renders the static layers for the Foldly promo video (1920 × 1080), in the "Origami arcade"
 * look of the store art:
 *   - per-scene backgrounds: the sky paper sheet with fold lines (scripts/paper-background.mjs), a
 *     soft glow in the scene's accent colour behind the card, paper confetti and the card shadow
 *   - per-scene headline overlays (heavy rounded system font: the ink line plus a coral accent
 *     line with a white rim and a dark lip, like the feature graphic's wordmark)
 *   - rounded-corner alpha masks and rims for the phone-capture cards, and layout.json with each
 *     card's box
 *   - intro and end-card PNG frame sequences: Paper Buddy pops in on its sky disc with a burst of
 *     confetti, then the "Foldly" wordmark and the tagline (intro) or a "Free on Google Play"
 *     pill (end card)
 * Text is drawn with the macOS system fonts through librsvg, so run it on a Mac.
 *
 * Usage (run by build-promo.sh): node scripts/promo/make-layers.mjs <outDir> [scenes.json]
 */
import { Buffer } from 'node:buffer';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import { buddy, COLORS, DISPLAY_FONT, place, skyDisc } from '../generate-assets.mjs';
import { confetti, PAPER, paperBackground } from '../paper-background.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ?? join(HERE, 'work', 'layers');
const CONFIG = JSON.parse(readFileSync(process.argv[3] ?? join(HERE, 'scenes.json'), 'utf8'));
mkdirSync(OUT, { recursive: true });

const W = 1920;
const H = 1080;
const FPS = CONFIG.fps;
const PARALLEL = Math.max(1, Math.min(8, availableParallelism() - 1));

/** The largest card: the full crop (864 × 1792) fills 980 px of height. */
const CARD_MAX_W = 560;
const CARD_MAX_H = 980;
const CARD_R = 40;
const CARD_CX = { right: 1330, left: 590 };
const TEXT_MAX_W = 720;
const HEAD_MAX_SIZE = 124;
const SUB_SIZE = 42;
const SUB_COLOR = '#4A5578';
const SHADOW = COLORS.shadow;
/** The lip under ink headline runs: a pale paper blue, like the sheet's shaded edge. */
const INK_LIP = '#A9C3E3';

const fmt = (n) => (Math.round(n * 100) / 100).toString();
const clamp = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeOutBack = (t) => {
  const c1 = 1.70158;
  return 1 + (c1 + 1) * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};
const escapeXml = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Deterministic PRNG (mulberry32), so every run draws the same confetti. */
const rng = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
const blur = (id, sd) =>
  `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${sd}"/></filter>`;

const CONFETTI_COLORS = [
  PAPER.coral,
  PAPER.sunshine,
  PAPER.mint,
  PAPER.skyAccent,
  PAPER.pink,
  PAPER.violet,
];

// ---------- card geometry ----------

const cropOf = (scene) => {
  const c = { ...CONFIG.capture, ...(scene.crop ?? {}) };
  return {
    x: c.cropLeft,
    y: c.cropTop,
    w: c.width - c.cropLeft - c.cropRight,
    h: c.height - c.cropTop - c.cropBottom,
  };
};

const even = (n) => 2 * Math.round(n / 2);

const cardBox = (scene) => {
  const crop = cropOf(scene);
  const k = Math.min(CARD_MAX_W / crop.w, CARD_MAX_H / crop.h);
  const w = even(crop.w * k);
  const h = even(crop.h * k);
  return { x: Math.round(CARD_CX[scene.side] - w / 2), y: Math.round((H - h) / 2), w, h };
};

/** Text column centre: the middle of the free space beside the card. */
const textCx = (scene) => {
  const { x, w } = cardBox(scene);
  return scene.side === 'right' ? x / 2 + 20 : (x + w + W) / 2 - 20;
};

// ---------- text ----------

/**
 * A centred line of display text; `*accent*` runs are painted with `accent`, the rest with `fill`;
 * `attrs` adds attributes to the <text>, `accentAttrs` to the accent runs.
 */
const textEl = (line, cx, baseline, size, { fill, accent, attrs = '', accentAttrs = '' }) => {
  const runs = line
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((r) =>
      r.startsWith('*')
        ? `<tspan fill="${accent}"${accentAttrs}>${escapeXml(r.slice(1, -1))}</tspan>`
        : `<tspan>${escapeXml(r)}</tspan>`,
    )
    .join('');
  return `<text x="${fmt(cx)}" y="${fmt(baseline)}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-weight="800" font-size="${size}" letter-spacing="${fmt(-size / 60)}" fill="${fill}"${attrs}>${runs}</text>`;
};

/** Rendered ink width of a line at `size`, measured by rasterising it and trimming. */
async function inkWidth(line, size) {
  const el = textEl(line, W, H / 2, size, { fill: '#000', accent: '#000' });
  const { info } = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>${el}</svg>`,
    ),
  )
    .trim()
    .toBuffer({ resolveWithObject: true });
  return info.width;
}

/**
 * A line with the wordmark treatment: dark lip below, white rim, then the fill. Plain runs are
 * ink with an ink-blue lip; accent runs are coral with the coral-dark lip.
 */
const lipLine = (line, cx, baseline, size) => {
  const lip = size * 0.07;
  const rim = Math.max(6, size * 0.08);
  const stroke = (color) => ` stroke="${color}" stroke-width="${fmt(rim)}" stroke-linejoin="round"`;
  return [
    textEl(line, cx, baseline + lip, size, {
      fill: INK_LIP,
      accent: COLORS.coralDark,
      attrs: stroke(INK_LIP),
      accentAttrs: ` stroke="${COLORS.coralDark}"`,
    }),
    textEl(line, cx, baseline, size, {
      fill: '#FFFFFF',
      accent: '#FFFFFF',
      attrs: stroke('#FFFFFF'),
    }),
    textEl(line, cx, baseline, size, { fill: COLORS.ink, accent: COLORS.coral }),
  ].join('');
};

/** A small four-pointed sparkle. */
const sparkle = (x, y, r, color, opacity = 1) =>
  `<path d="M${fmt(x)} ${fmt(y - r)} Q${fmt(x + r * 0.18)} ${fmt(y - r * 0.18)} ${fmt(x + r)} ${fmt(y)} Q${fmt(x + r * 0.18)} ${fmt(y + r * 0.18)} ${fmt(x)} ${fmt(y + r)} Q${fmt(x - r * 0.18)} ${fmt(y + r * 0.18)} ${fmt(x - r)} ${fmt(y)} Q${fmt(x - r * 0.18)} ${fmt(y - r * 0.18)} ${fmt(x)} ${fmt(y - r)}Z" fill="${color}" opacity="${opacity}"/>`;

async function textSvg(scene) {
  const cx = textCx(scene);
  const lines = scene.headline.split('\n');
  const widths = await Promise.all(lines.map((l) => inkWidth(l, 100)));
  const widest = Math.max(...widths);
  const size = Math.min(HEAD_MAX_SIZE, Math.floor((TEXT_MAX_W / widest) * 100));
  const gap = size * 1.12;
  const sub = scene.sub ?? '';
  let subSize = SUB_SIZE;
  if (sub) {
    const subW = await inkWidth(sub, SUB_SIZE);
    if (subW > TEXT_MAX_W) subSize = Math.floor((SUB_SIZE * TEXT_MAX_W) / subW);
  }
  const capH = size * 0.72;
  const blockH = (lines.length - 1) * gap + capH + (sub ? 44 + subSize * 0.72 : 0);
  const top = H / 2 - blockH / 2 + capH;
  const head = lines.map((l, i) => lipLine(l, cx, top + i * gap, size)).join('');
  const subBaseline = top + (lines.length - 1) * gap + 44 + subSize * 0.72 + 8;
  const firstW = (widths[0] * size) / 100;
  const nearY = top - capH * 0.75;
  const left = cx - firstW / 2;
  const right = cx + firstW / 2;
  const sparkles = [
    sparkle(left - 48, nearY, 20, PAPER.sunshine),
    sparkle(left - 20, nearY + 44, 8, PAPER.coral, 0.8),
    sparkle(right + 46, nearY + 30, 16, PAPER.sunshine),
    sparkle(right + 22, nearY - 10, 7, PAPER.skyAccent, 0.8),
  ].join('');
  return svg(`
    <defs>${blur('ts', 8)}</defs>
    <g filter="url(#ts)" opacity="0.22" transform="translate(0 10)">
      ${lines.map((l, i) => textEl(l, cx, top + i * gap, size, { fill: SHADOW, accent: SHADOW, attrs: ` stroke="${SHADOW}" stroke-width="10"` })).join('')}
    </g>
    ${head}
    ${sub ? `<text x="${fmt(cx)}" y="${fmt(subBaseline)}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-weight="700" font-size="${subSize}" fill="${SUB_COLOR}">${escapeXml(sub)}</text>` : ''}
    ${sparkles}`);
}

// ---------- backgrounds ----------

/** Paper confetti scattered over the canvas, kept away from `avoid` boxes and each other. */
function scatter(seed, avoid, count, minSize = 22, maxSize = 46) {
  const random = rng(seed);
  const placed = [];
  let tries = 0;
  while (placed.length < count && tries < 2000) {
    tries += 1;
    const size = minSize + random() * (maxSize - minSize);
    const x = 40 + random() * (W - 80);
    const y = 40 + random() * (H - 80);
    const m = size + 24;
    const hit = avoid.some(
      (b) => x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m,
    );
    const crowded = placed.some((c) => Math.hypot(c.x - x, c.y - y) < 190);
    if (hit || crowded) continue;
    placed.push({
      x,
      y,
      size,
      rot: Math.round((random() - 0.5) * 80),
      color: CONFETTI_COLORS[placed.length % CONFETTI_COLORS.length],
      phase: random() * Math.PI * 2,
    });
  }
  return placed;
}

const glowDefs = (id, color, cx, cy, r) => `
  <radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}">
    <stop offset="0" stop-color="${color}" stop-opacity="0.30"/>
    <stop offset="0.55" stop-color="${color}" stop-opacity="0.08"/>
    <stop offset="1" stop-color="${color}" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="${id}-top" gradientUnits="userSpaceOnUse" cx="${W / 2}" cy="-120" r="1000">
    <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.7"/>
    <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
  </radialGradient>`;

/** A big folded-down paper corner (the brand's dog-ear) tucked into a canvas corner. */
const cornerFold = (corner, size) => {
  const [x, y, sx, sy] = {
    tl: [0, 0, 1, 1],
    tr: [W, 0, -1, 1],
    bl: [0, H, 1, -1],
    br: [W, H, -1, -1],
  }[corner];
  return `<g transform="translate(${x} ${y}) scale(${sx} ${sy})">
    <path d="M0 0 L${size} 0 L0 ${size} Z" fill="#FFFFFF" opacity="0.5"/>
    <path d="M${size + 4} 0 L0 ${size + 4}" stroke="#9CC6EE" stroke-opacity="0.45" stroke-width="5"/>
    <path d="M${size} 0 L0 ${size}" stroke="#FFFFFF" stroke-width="3"/>
  </g>`;
};

function sceneBackgroundSvg(scene, seed) {
  const box = cardBox(scene);
  const cx = textCx(scene);
  const textBox = { x: cx - TEXT_MAX_W / 2 - 90, y: 230, w: TEXT_MAX_W + 180, h: 620 };
  const bits = scatter(seed, [box, textBox], 9)
    .map((c) => confetti(fmt(c.x), fmt(c.y), fmt(c.size), c.rot, c.color))
    .join('');
  const folds =
    scene.side === 'right'
      ? cornerFold('bl', 240) + cornerFold('tr', 170)
      : cornerFold('br', 240) + cornerFold('tl', 170);
  return svg(`
    ${paperBackground(W, H, 'bg', 260)}
    <defs>${glowDefs('glow', scene.glow, box.x + box.w / 2, H / 2, 700)}${blur('shadow', 30)}</defs>
    <rect width="${W}" height="${H}" fill="url(#glow-top)"/>
    <rect width="${W}" height="${H}" fill="url(#glow)"/>
    ${folds}
    ${bits}
    <rect x="${box.x}" y="${box.y + 26}" width="${box.w}" height="${box.h}" rx="${CARD_R}" fill="${SHADOW}" fill-opacity="0.38" filter="url(#shadow)"/>`);
}

const maskSvg = (w, h, r) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#000"/><rect width="${w}" height="${h}" rx="${r}" fill="#fff"/></svg>`;
const rimSvg = (w, h, r) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="${r - 3}" fill="none" stroke="#FFFFFF" stroke-opacity="0.95" stroke-width="6"/><rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="${r}" fill="none" stroke="#9CC6EE" stroke-opacity="0.9" stroke-width="2.5"/></svg>`;

async function png(svgText, file, { flatten = false, gray = false } = {}) {
  let img = sharp(Buffer.from(svgText));
  if (flatten) img = img.flatten({ background: PAPER.sky }).removeAlpha();
  if (gray) img = img.flatten({ background: '#000' }).greyscale().removeAlpha();
  await img.png().toFile(join(OUT, file));
}

// ---------- intro / end card ----------

const DISC = { cx: W / 2, cy: 318, r: 178 };
const WORD_BASE = 712;
const WORD_SIZE = 200;

/** The coral "Foldly" wordmark of the feature graphic, centred on x. */
const wordmark = (cx, baseline, size) => {
  const word = (dy, fill, extra = '') =>
    `<text x="${cx}" y="${fmt(baseline + dy)}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-weight="800" font-size="${size}" letter-spacing="${fmt(-size / 75)}" fill="${fill}"${extra}>Foldly</text>`;
  const rim = size / 15;
  return (
    word(
      size / 15,
      COLORS.coralDark,
      ` stroke="${COLORS.coralDark}" stroke-width="${fmt(rim)}" stroke-linejoin="round"`,
    ) +
    word(0, '#FFFFFF', ` stroke="#FFFFFF" stroke-width="${fmt(rim)}" stroke-linejoin="round"`) +
    word(0, COLORS.coral)
  );
};

/** The confetti that bursts out of the disc as the buddy lands. */
function burst(seed) {
  const avoid = [
    { x: DISC.cx - 260, y: 90, w: 520, h: 460 },
    { x: W / 2 - 420, y: 540, w: 840, h: 360 },
  ];
  return scatter(seed, avoid, 16, 24, 50).map((c, i) => ({ ...c, delay: ((i * 5) % 7) * 0.035 }));
}

const coralPill = (cx, y, label, size, tw) => {
  const ph = size * 2.05;
  const pw = tw + size * 2.6;
  const x = cx - pw / 2;
  return `
    <rect x="${fmt(x)}" y="${fmt(y + 9)}" width="${fmt(pw)}" height="${fmt(ph)}" rx="${fmt(ph / 2)}" fill="${COLORS.coralDark}"/>
    <rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(pw)}" height="${fmt(ph)}" rx="${fmt(ph / 2)}" fill="url(#pill)"/>
    <rect x="${fmt(x + ph * 0.35)}" y="${fmt(y + ph * 0.14)}" width="${fmt(pw - ph * 0.7)}" height="${fmt(ph * 0.22)}" rx="${fmt(ph * 0.11)}" fill="#FFFFFF" opacity="0.22"/>
    <text x="${fmt(cx)}" y="${fmt(y + ph / 2 + size * 0.36)}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-weight="800" font-size="${size}" fill="#FFFFFF">${escapeXml(label)}</text>`;
};

async function renderSequence({ prefix, frames, seed, mode }) {
  const pillLabel = 'Free on Google Play';
  const pillTextW = mode === 'intro' ? 0 : await inkWidth(pillLabel, 48);
  const bg = await sharp(
    Buffer.from(
      svg(`
      ${paperBackground(W, H, 'bg', 260)}
      <defs>${glowDefs('glow', PAPER.skyAccent, W / 2, 380, 820)}</defs>
      <rect width="${W}" height="${H}" fill="url(#glow-top)"/>
      <rect width="${W}" height="${H}" fill="url(#glow)"/>
      ${cornerFold('tl', 220)}${cornerFold('br', 280)}`),
    ),
  )
    .flatten({ background: PAPER.sky })
    .removeAlpha()
    .png()
    .toBuffer();
  const bits = burst(seed);
  const frame = async (f) => {
    const t = f / FPS;
    // Disc and buddy pop with an overshoot; the buddy wobbles a little as it lands.
    const pd = clamp((t - 0.05) / 0.5);
    const discScale = pd <= 0 ? 0 : 0.4 + 0.6 * easeOutBack(pd);
    const pb = clamp((t - 0.18) / 0.55);
    const buddyScale = pb <= 0 ? 0 : 0.3 + 0.7 * easeOutBack(pb);
    const wobble = pb > 0 ? 9 * Math.exp(-t * 3.2) * Math.sin(t * 13) : 0;
    const bob = 6 * Math.sin(Math.max(0, t - 0.9) * 2.6);
    const pw = easeOutCubic(clamp((t - 0.5) / 0.55));
    const pt = easeOutCubic(clamp((t - 0.85) / 0.55));
    const confettiSvg = bits
      .map((c) => {
        const p = easeOutCubic(clamp((t - 0.3 - c.delay) / 0.9));
        if (p <= 0) return '';
        const x = DISC.cx + (c.x - DISC.cx) * p;
        const y = DISC.cy + (c.y - DISC.cy) * p + 8 * Math.sin(t * 1.8 + c.phase) * p;
        const rot = c.rot + (1 - p) * 220 + 6 * Math.sin(t * 1.3 + c.phase);
        return `<g opacity="${fmt(clamp(p * 3))}">${confetti(fmt(x), fmt(y), fmt(c.size * (0.5 + 0.5 * p)), fmt(rot), c.color)}</g>`;
      })
      .join('');
    const discSvg =
      discScale > 0
        ? `<g transform="translate(${DISC.cx} ${DISC.cy}) scale(${fmt(discScale)}) translate(${-DISC.cx} ${-DISC.cy})">${skyDisc(DISC.cx, DISC.cy, DISC.r, 'd')}</g>`
        : '';
    const buddySvg =
      buddyScale > 0
        ? `<g transform="translate(0 ${fmt(bob * pb)}) rotate(${fmt(wobble)} ${DISC.cx} ${DISC.cy + 120})">${place(DISC.cx, DISC.cy, 0.84 * buddyScale, buddy('b'))}</g>`
        : '';
    const wordY = WORD_BASE + (1 - pw) * 46;
    const wordSparkles = `<g opacity="${fmt(pw)}">
      ${sparkle(W / 2 - 330, WORD_BASE - 150, 24, PAPER.sunshine)}
      ${sparkle(W / 2 - 292, WORD_BASE - 96, 10, PAPER.coral, 0.8)}
      ${sparkle(W / 2 + 330, WORD_BASE - 120, 20, PAPER.sunshine)}
      ${sparkle(W / 2 + 300, WORD_BASE - 168, 9, PAPER.skyAccent, 0.8)}
    </g>`;
    let tail;
    if (mode === 'intro') {
      tail = `<text opacity="${fmt(pt)}" x="${W / 2}" y="${fmt(812 + (1 - pt) * 26)}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-weight="800" font-size="60" letter-spacing="1" fill="${COLORS.ink}">Fold. Punch. Unfold.</text>`;
    } else {
      const pop = pt <= 0 ? 0 : 0.85 + 0.15 * easeOutBack(clamp((t - 0.85) / 0.5));
      tail = `<g opacity="${fmt(pt)}" transform="translate(${W / 2} 852) scale(${fmt(pop)}) translate(${-W / 2} -852)">
        ${coralPill(W / 2, 803, pillLabel, 48, pillTextW)}
      </g>`;
    }
    const overlay = svg(`
      <defs>
        <linearGradient id="pill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${COLORS.coralLight}"/>
          <stop offset="1" stop-color="${COLORS.coral}"/>
        </linearGradient>
      </defs>
      ${confettiSvg}
      ${discSvg}
      ${buddySvg}
      <g opacity="${fmt(pw)}">${wordmark(W / 2, wordY, WORD_SIZE)}</g>
      ${wordSparkles}
      ${tail}`);
    await sharp(bg)
      .composite([{ input: Buffer.from(overlay), left: 0, top: 0 }])
      .removeAlpha()
      .png({ compressionLevel: 1 })
      .toFile(join(OUT, `${prefix}_${String(f).padStart(3, '0')}.png`));
  };
  // librsvg renders one SVG per thread: a few frames at a time keeps the cores busy.
  for (let f = 0; f < frames; f += PARALLEL) {
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL, frames - f) }, (_, k) => frame(f + k)),
    );
  }
}

async function main() {
  const layout = {};
  for (const [i, scene] of CONFIG.scenes.entries()) {
    const box = cardBox(scene);
    await png(sceneBackgroundSvg(scene, 101 + i * 17), `bg_${scene.id}.png`, { flatten: true });
    await png(await textSvg(scene), `text_${scene.id}.png`);
    await png(maskSvg(box.w, box.h, CARD_R), `mask_${scene.id}.png`, { gray: true });
    await png(rimSvg(box.w, box.h, CARD_R), `rim_${scene.id}.png`);
    layout[scene.id] = box;
  }
  writeFileSync(join(OUT, 'layout.json'), JSON.stringify(layout, null, 2));
  await renderSequence({
    prefix: 'intro',
    frames: Math.round(CONFIG.intro * FPS),
    seed: 7,
    mode: 'intro',
  });
  await renderSequence({
    prefix: 'outro',
    frames: Math.round(CONFIG.outro * FPS),
    seed: 29,
    mode: 'outro',
  });
  console.log('layers written to', OUT);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
