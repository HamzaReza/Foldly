/**
 * Draws Foldly's app images in code (spec §23) and writes them to `assets/images/` (plus the
 * 512² Play Store icon and the feature graphic in `store-listing/assets/`). No downloads: every
 * image is an SVG built here and rasterised with sharp, so running the script twice gives the same
 * files.
 *
 * The mark is "Paper Buddy" (DECISIONS row 215, picked from 6 concepts): a white sheet
 * of paper with a face, tilted a little, whose top-right corner is folded down as a coral dog-ear
 * like a hair flick. Big glossy navy eyes, pink blush, a small smile and a star punched through
 * its lower-right corner. It floats over a soft ground shadow on a sky-blue radial gradient, with
 * a few bits of paper confetti around it on the launcher icon.
 *
 * The buddy is drawn in the 512-unit space of the concept (body centre 256, 270) and placed with
 * a translate + scale, so every output shares one drawing.
 *
 * Outputs (file names are the ones app.config.ts references):
 * - icon.png                    1024², full-bleed, legacy launcher icon (the concept as drawn)
 * - android-icon-foreground.png 1024², transparent, the buddy inside the adaptive-icon safe circle
 * - android-icon-background.png 1024², the sky gradient with confetti that no launcher mask clips
 * - android-icon-monochrome.png 1024², one-colour silhouette for Android 13 themed icons: face,
 *   star and the dog-ear's edge are gaps
 * - splash-icon.png             1024², transparent, the buddy inside the Android 12 splash mask
 * - notification-icon.png       96², white on transparent (expo-notifications small icon): the
 *   sheet with the dog-ear and the eyes as holes
 * - favicon.png                 48²
 * - store-listing/assets/play-icon-512.png  512², full-bleed Play Store icon
 * - store-listing/assets/feature-graphic.png 1024 × 500, opaque RGB (no alpha), Play feature
 *   graphic: the buddy on a sky disc over the sky-blue paper background with confetti, the coral
 *   "Foldly" wordmark and the tagline. Text uses system fonts (heavy rounded stack), so render it
 *   on a Mac.
 *
 * Checks: the foreground, monochrome and splash images stay inside their mask circles, the
 * notification icon is pure white, and the feature graphic is 1024 × 500 RGB without alpha.
 *
 * Usage: `yarn gen:assets` (`ASSETS_OUT_DIR` / `STORE_OUT_DIR` redirect the output). The buddy,
 * `place`, `skyDisc` and the display font are exported for the promo video (scripts/promo/).
 */
import { Buffer } from 'node:buffer';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import { confetti, PAPER, paperBackground } from './paper-background.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = process.env.ASSETS_OUT_DIR ?? join(ROOT, 'assets', 'images');
const STORE_DIR = process.env.STORE_OUT_DIR ?? join(ROOT, 'store-listing', 'assets');

/** Colours from the UI palette (src/ui/tokens.ts) and the Paper Buddy concept. */
export const COLORS = {
  skyPale: '#D3EEFF',
  skyLight: '#8FCCFF',
  sky: '#4DA8F5',
  skyDeep: '#2C7DD4',
  paper: '#FFFFFF',
  paperMid: '#F7FAFF',
  paperShade: '#D6E6F8',
  paperLine: '#C8DBF2',
  coral: '#FF5E45',
  coralLight: '#FF9B80',
  coralDark: '#D43E28',
  coralShine: '#FFD2C4',
  eyeLight: '#3A4A78',
  eyeDark: '#141C36',
  ink: '#1F2A4A',
  blush: '#F2649A',
  starPunch: '#4DA8F5',
  /** Shadows are a deep sky blue, not grey, so they sit in the gradient. */
  shadow: '#174C8C',
  ground: '#123E78',
  sunshine: '#FFC53D',
  mint: '#2EC4A0',
  violet: '#8B6CF6',
  tangerine: '#FF9A3C',
};

const CANVAS = 1024;
/** Android adaptive icons: 108 dp canvas, a 66 dp circle is never masked. */
const ADAPTIVE_SAFE_DIAMETER = (66 / 108) * CANVAS;
/** Android 12 splash: the icon is masked to a circle of 2/3 of the image. */
const SPLASH_MASK_DIAMETER = (2 / 3) * CANVAS;

/** The concept's drawing space: 512 units, the body centred on (256, 270), tilted by TILT. */
const UNIT = 512;
const BODY_CX = 256;
const BODY_CY = 270;
const TILT = -6;
/**
 * The centre of the sheet's bounding box (tilted body plus dog-ear, measured: x 113–399,
 * y 129–413). Every output centres this point, so the buddy's visual mass sits in the middle of
 * its circle and the shadow falls straight under it.
 */
const SHEET_CY = 271;
/** The soft ground shadow's centre, close under the sheet so it stays inside the mask circles. */
const GROUND_CY = 432;

/** A five-point star path centred on (x, y), outer radius R, inner radius r, rotated by `rot`°. */
function starPath(x, y, R, r, rot = 0) {
  let d = '';
  for (let i = 0; i < 10; i += 1) {
    const a = ((-90 + rot + i * 36) * Math.PI) / 180;
    const rr = i % 2 === 0 ? R : r;
    d += `${i === 0 ? 'M' : 'L'}${(x + rr * Math.cos(a)).toFixed(2)} ${(y + rr * Math.sin(a)).toFixed(2)}`;
  }
  return `${d}Z`;
}

const svg = (width, body, height = width) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;

const stops = (list) =>
  list
    .map(
      ([offset, color, opacity]) =>
        `<stop offset="${offset}" stop-color="${color}"${opacity === undefined ? '' : ` stop-opacity="${opacity}"`}/>`,
    )
    .join('');

/** Drop shadow that keeps the source on top: blurred alpha, offset, flooded with `color`. */
const shadowFilter = (id, dy, blur, color, opacity) =>
  `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="${blur}"/>
    <feOffset dx="0" dy="${dy}" result="o"/>
    <feFlood flood-color="${color}" flood-opacity="${opacity}"/>
    <feComposite in2="o" operator="in" result="s"/>
    <feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>`;

const blurFilter = (id, sd) =>
  `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${sd}"/></filter>`;

/** The sheet: a rounded square with its top-right corner cut along the dog-ear's fold. */
const BODY =
  'M158 140L314 140L386 212L386 368Q386 400 354 400L158 400Q126 400 126 368L126 172Q126 140 158 140Z';
/** The dog-ear, folded down over the sheet. */
const EAR = 'M314 140L386 212L330 214Q312 214 312 196Z';
/** Its inner edge (where it lies on the sheet), the gap in the one-colour versions. */
const EAR_EDGE = 'M386 212L330 214Q312 214 312 196L314 140';
const STAR = starPath(338, 356, 22, 10, 12);
const EYES = [
  [206, 262],
  [304, 262],
];
const MOUTH = 'M234 304Q255 326 276 304';

/** The sky gradient for a `size`² square. */
const skyBackground = (size, id) => `
  <defs>
    <radialGradient id="${id}" cx="35%" cy="25%" r="85%">${stops([
      [0, COLORS.skyPale],
      [0.35, COLORS.skyLight],
      [0.75, COLORS.sky],
      [1, COLORS.skyDeep],
    ])}</radialGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#${id})"/>`;

/**
 * Paper confetti in the 512 space: [shape, colour, x, y, rotation]. Each bit gets a small soft
 * shadow. `scale` grows them for the background layer, where the launcher shows them smaller.
 */
function confettiBits(id, bits, scale = 1) {
  const shape = (kind, fill) => {
    switch (kind) {
      case 'rect':
        return `<rect x="-13" y="-8" width="26" height="16" rx="3" fill="${fill}"/>`;
      case 'small-rect':
        return `<rect x="-11" y="-7" width="22" height="14" rx="3" fill="${fill}"/>`;
      case 'triangle':
        return `<path d="M0 -14L13 9L-13 9Z" fill="${fill}" stroke="${fill}" stroke-width="4" stroke-linejoin="round"/>`;
      case 'star':
        return `<path d="${starPath(0, 0, 15, 7)}" fill="${fill}" stroke="${fill}" stroke-width="3" stroke-linejoin="round"/>`;
      default:
        return `<circle r="8" fill="${fill}"/>`;
    }
  };
  return `
  <defs>${shadowFilter(`${id}-csh`, 4, 3, COLORS.shadow, 0.35)}</defs>
  ${bits
    .map(
      ([kind, fill, x, y, rot]) =>
        `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})" filter="url(#${id}-csh)">${shape(kind, fill)}</g>`,
    )
    .join('\n  ')}`;
}

/** The concept's confetti, around the edges of the full-bleed icon. */
const ICON_CONFETTI = [
  ['rect', COLORS.sunshine, 92, 128, 28],
  ['triangle', COLORS.mint, 432, 318, -18],
  ['star', COLORS.blush, 84, 330, -12],
  ['small-rect', COLORS.violet, 440, 140, -30],
  ['dot', COLORS.tangerine, 408, 432, 0],
];

/**
 * The full-colour buddy in the 512 space. `ground` adds the soft floor shadow under it. The star
 * is punched with a mask; `starFill` paints what shows through it (none: the real background).
 */
export function buddy(id, { ground = true, starFill } = {}) {
  const I = (n) => `${id}-${n}`;
  const U = (n) => `url(#${id}-${n})`;
  const eyes = EYES.map(
    ([x, y]) =>
      `<ellipse cx="${x}" cy="${y}" rx="26" ry="32" fill="${U('eye')}"/>` +
      `<circle cx="${x - 9}" cy="${y - 13}" r="10" fill="#fff"/>` +
      `<circle cx="${x + 8}" cy="${y + 14}" r="5" fill="#fff" opacity="0.85"/>`,
  ).join('');
  return `
  <defs>
    <linearGradient id="${I('paper')}" x1="126" y1="140" x2="386" y2="400" gradientUnits="userSpaceOnUse">${stops(
      [
        [0, COLORS.paper],
        [0.6, COLORS.paperMid],
        [1, COLORS.paperShade],
      ],
    )}</linearGradient>
    <linearGradient id="${I('ear')}" x1="350" y1="176" x2="316" y2="210" gradientUnits="userSpaceOnUse">${stops(
      [
        [0, COLORS.coralLight],
        [0.55, COLORS.coral],
        [1, COLORS.coralDark],
      ],
    )}</linearGradient>
    <radialGradient id="${I('eye')}" cx="40%" cy="35%" r="70%">${stops([
      [0, COLORS.eyeLight],
      [1, COLORS.eyeDark],
    ])}</radialGradient>
    ${shadowFilter(I('sh'), 14, 12, COLORS.shadow, 0.42)}
    ${blurFilter(I('b'), 5)}
    ${blurFilter(I('b2'), 12)}
    <mask id="${I('m')}" maskUnits="userSpaceOnUse" x="0" y="0" width="${UNIT}" height="${UNIT}">
      <rect width="${UNIT}" height="${UNIT}" fill="#fff"/>
      <path d="${STAR}" fill="#000" stroke="#000" stroke-width="6" stroke-linejoin="round"/>
    </mask>
  </defs>
  ${ground ? `<ellipse cx="${BODY_CX}" cy="${GROUND_CY}" rx="112" ry="16" fill="${COLORS.ground}" opacity="0.35" filter="${U('b2')}"/>` : ''}
  <g transform="rotate(${TILT} ${BODY_CX} ${BODY_CY})">
    ${starFill ? `<path d="${STAR}" fill="${starFill}" stroke="${starFill}" stroke-width="8" stroke-linejoin="round"/>` : ''}
    <g filter="${U('sh')}"><g mask="url(#${I('m')})">
      <path d="${BODY}" fill="${U('paper')}" stroke="${U('paper')}" stroke-width="6" stroke-linejoin="round"/>
      <path d="M138 380Q256 396 374 380" fill="none" stroke="${COLORS.paperLine}" stroke-width="4" stroke-linecap="round" opacity="0.7"/>
      <path d="M150 158L300 158" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
      <ellipse cx="174" cy="308" rx="24" ry="13" fill="${COLORS.blush}" opacity="0.5" filter="${U('b')}"/>
      <ellipse cx="338" cy="308" rx="24" ry="13" fill="${COLORS.blush}" opacity="0.5" filter="${U('b')}"/>
    </g></g>
    <path d="${EAR}" fill="${COLORS.shadow}" opacity="0.35" transform="translate(-4 7)" filter="${U('b')}"/>
    <path d="${EAR}" fill="${U('ear')}" stroke="${U('ear')}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M318 146L378 206" stroke="${COLORS.coralShine}" stroke-width="3.5" stroke-linecap="round"/>
    ${eyes}
    <path d="${MOUTH}" fill="none" stroke="${COLORS.ink}" stroke-width="8" stroke-linecap="round"/>
  </g>`;
}

/**
 * One-colour buddy in the 512 space: the sheet and dog-ear filled with `color`, with gaps for the
 * dog-ear's inner edge and holes for the face (and the star when `face` is 'full'). 'eyes' keeps
 * only the eyes, larger, for the tiny notification icon.
 */
function silhouette(id, color, { gap, face = 'full' }) {
  const eyeScale = face === 'eyes' ? 1.25 : 1;
  const eyes = EYES.map(
    ([x, y]) =>
      `<ellipse cx="${x}" cy="${y + (face === 'eyes' ? 8 : 0)}" rx="${26 * eyeScale}" ry="${32 * eyeScale}" fill="#000"/>`,
  ).join('');
  const extras =
    face === 'full'
      ? `<path d="${MOUTH}" fill="none" stroke="#000" stroke-width="12" stroke-linecap="round"/>
      <path d="${STAR}" fill="#000" stroke="#000" stroke-width="6" stroke-linejoin="round"/>`
      : '';
  return `
  <defs>
    <mask id="${id}-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="${UNIT}" height="${UNIT}">
      <rect width="${UNIT}" height="${UNIT}" fill="#fff"/>
      <path d="${EAR_EDGE}" fill="none" stroke="#000" stroke-width="${gap}" stroke-linejoin="round" stroke-linecap="round"/>
      ${eyes}
      ${extras}
    </mask>
  </defs>
  <g transform="rotate(${TILT} ${BODY_CX} ${BODY_CY})" mask="url(#${id}-cut)">
    <path d="${BODY}" fill="${color}" stroke="${color}" stroke-width="6" stroke-linejoin="round"/>
    <path d="${EAR}" fill="${color}" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>
  </g>`;
}

/** Places 512-space content so that the sheet's centre (BODY_CX, cy) lands on (x, y), scaled by `k`. */
export const place = (x, y, k, body, cy = SHEET_CY) =>
  `<g transform="translate(${x} ${y}) scale(${k}) translate(${-BODY_CX} ${-cy})">${body}</g>`;

/** Full-bleed launcher / store icon: the concept, with the sheet centred on the canvas. */
const iconSvg = () =>
  svg(
    CANVAS,
    skyBackground(CANVAS, 'icon-bg') +
      `<g transform="scale(${CANVAS / UNIT})">${confettiBits('icon', ICON_CONFETTI)}` +
      `<g transform="translate(0 ${UNIT / 2 - SHEET_CY})">${buddy('icon')}</g></g>`,
  );

/**
 * Adaptive foreground: the buddy and its ground shadow fill the 66 dp safe circle (checked by
 * `checkInsideCircle`), so it reads big under any launcher mask.
 */
const ADAPTIVE_SCALE = 1.51;
const foregroundSvg = () => svg(CANVAS, place(CANVAS / 2, CANVAS / 2, ADAPTIVE_SCALE, buddy('fg')));

/**
 * Adaptive background: the sky gradient, with confetti in the gaps beside the buddy. They stay
 * within 320 px of the centre, inside the 72 dp (341 px) circle every launcher shows, so no mask
 * cuts them.
 */
const BACKGROUND_CONFETTI = [
  ['rect', COLORS.sunshine, 276, 424, 28],
  ['star', COLORS.blush, 270, 612, -12],
  ['small-rect', COLORS.violet, 784, 430, -30],
  ['triangle', COLORS.mint, 790, 612, -18],
];
const backgroundSvg = () =>
  svg(CANVAS, skyBackground(CANVAS, 'bg') + confettiBits('bg', BACKGROUND_CONFETTI, 1.3));

/** No shadows to fit in, so the silhouette can be a little larger than the colour buddy. */
const MONOCHROME_SCALE = 1.7;
const monochromeSvg = () =>
  svg(
    CANVAS,
    place(CANVAS / 2, CANVAS / 2, MONOCHROME_SCALE, silhouette('mono', '#000', { gap: 16 })),
  );

/** The buddy alone, inside the Android 12 splash mask, over the sky splash background. */
const SPLASH_SCALE = 1.65;
const splashSvg = () => svg(CANVAS, place(CANVAS / 2, CANVAS / 2, SPLASH_SCALE, buddy('splash')));

/** Status-bar icon: 24 dp with a 2 dp margin, drawn at xxxhdpi (96 px). */
const NOTIFICATION_SIZE = 96;
const notificationSvg = () =>
  svg(
    NOTIFICATION_SIZE,
    place(48, 48, 0.27, silhouette('notif', '#FFFFFF', { gap: 22, face: 'eyes' })),
  );

async function writePng(dir, name, svgText, size) {
  const file = join(dir, name);
  await sharp(Buffer.from(svgText))
    .resize(size, size)
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(file);
  return file;
}

/**
 * Fails when anything visible lies outside the centred circle of `diameter` px. The soft shadows
 * fade out gradually, so pixels below `maxAlpha` are allowed.
 */
async function checkInsideCircle(file, diameter, maxAlpha = 12) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const r = diameter / 2;
  const c = info.width / 2;
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const alpha = data[(y * info.width + x) * info.channels + info.channels - 1];
      if (alpha > maxAlpha && Math.hypot(x + 0.5 - c, y + 0.5 - c) > r) {
        throw new Error(
          `${file}: alpha ${alpha} at (${x}, ${y}), outside the ${diameter}px circle`,
        );
      }
    }
  }
}

/** The notification icon must be pure white on transparent: Android tints it by alpha only. */
async function checkNotificationIcon(file) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  if (info.width !== NOTIFICATION_SIZE || info.channels !== 4) {
    throw new Error(
      `${file}: expected ${NOTIFICATION_SIZE}² RGBA, got ${info.width}² x${info.channels}`,
    );
  }
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 0 && (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250)) {
      throw new Error(`${file}: non-white pixel at index ${i / 4}`);
    }
  }
}

/** Play feature graphic: 1024 × 500, everything ≥ 64 px from the edges. */
const FEATURE_W = 1024;
const FEATURE_H = 500;
/** Heavy rounded faces first; Helvetica Neue / Arial keep it heavy where those are missing. */
export const DISPLAY_FONT = `'SF Pro Rounded', 'Arial Rounded MT Bold', 'Helvetica Neue', Arial, sans-serif`;

/**
 * A sky disc behind the buddy, so the white sheet stands out from the pale paper background: the
 * icon's gradient, a pale rim and a soft shadow.
 */
export function skyDisc(cx, cy, r, id) {
  return `
  <defs>
    <radialGradient id="${id}-disc" cx="35%" cy="25%" r="85%">${stops([
      [0, COLORS.skyPale],
      [0.35, COLORS.skyLight],
      [0.75, COLORS.sky],
      [1, COLORS.skyDeep],
    ])}</radialGradient>
    ${blurFilter(`${id}-disc-sh`, 10)}
  </defs>
  <circle cx="${cx}" cy="${cy + 10}" r="${r}" fill="${COLORS.shadow}" opacity="0.25" filter="url(#${id}-disc-sh)"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}-disc)" stroke="#FFFFFF" stroke-width="8"/>`;
}

function featureGraphicSvg() {
  const markCx = 262;
  const markCy = 250;
  const textCx = 694;
  const bits = [
    confetti(96, 430, 30, 18, PAPER.mint),
    confetti(455, 92, 26, -22, PAPER.skyAccent),
    confetti(468, 410, 22, 30, PAPER.pink),
    confetti(560, 446, 18, -12, PAPER.sunshine),
    confetti(930, 84, 30, 24, PAPER.violet),
    confetti(948, 420, 24, -28, PAPER.coral),
    confetti(818, 60, 16, 40, PAPER.sunshine),
    confetti(64 + 22, 70, 18, -30, PAPER.pink),
  ].join('\n');
  const word = (dy, fill, extra = '') =>
    `<text x="${textCx}" y="${248 + dy}" text-anchor="middle" font-family="${DISPLAY_FONT}" font-weight="800" font-size="150" letter-spacing="-2" fill="${fill}"${extra}>Foldly</text>`;
  return svg(
    FEATURE_W,
    `
  ${paperBackground(FEATURE_W, FEATURE_H, 'fg-bg', 170)}
  ${bits}
  ${skyDisc(markCx, markCy, 178, 'feature')}
  ${place(markCx, markCy, 0.82, buddy('feature'))}
  ${word(10, COLORS.coralDark, ` stroke="${COLORS.coralDark}" stroke-width="10" stroke-linejoin="round"`)}
  ${word(0, '#FFFFFF', ' stroke="#FFFFFF" stroke-width="10" stroke-linejoin="round"')}
  ${word(0, COLORS.coral)}
  <text x="${textCx}" y="330" text-anchor="middle" font-family="${DISPLAY_FONT}" font-weight="800" font-size="46" fill="${PAPER.ink}">Fold. Punch. Unfold.</text>`,
    FEATURE_H,
  );
}

/** Writes the feature graphic flattened onto the sky paper colour: Play rejects any alpha. */
async function writeFeatureGraphic(dir) {
  const file = join(dir, 'feature-graphic.png');
  await sharp(Buffer.from(featureGraphicSvg()))
    .resize(FEATURE_W, FEATURE_H)
    .flatten({ background: PAPER.sky })
    .removeAlpha()
    .toColourspace('srgb')
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(file);
  const meta = await sharp(file).metadata();
  if (
    meta.width !== FEATURE_W ||
    meta.height !== FEATURE_H ||
    meta.channels !== 3 ||
    meta.hasAlpha !== false
  ) {
    throw new Error(
      `${file}: expected ${FEATURE_W}×${FEATURE_H} RGB without alpha, got ${meta.width}×${meta.height} x${meta.channels} alpha=${meta.hasAlpha}`,
    );
  }
  return file;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(STORE_DIR, { recursive: true });
  const icon = iconSvg();
  const foreground = await writePng(
    OUT_DIR,
    'android-icon-foreground.png',
    foregroundSvg(),
    CANVAS,
  );
  await checkInsideCircle(foreground, ADAPTIVE_SAFE_DIAMETER);
  const monochrome = await writePng(
    OUT_DIR,
    'android-icon-monochrome.png',
    monochromeSvg(),
    CANVAS,
  );
  await checkInsideCircle(monochrome, ADAPTIVE_SAFE_DIAMETER);
  const splash = await writePng(OUT_DIR, 'splash-icon.png', splashSvg(), CANVAS);
  await checkInsideCircle(splash, SPLASH_MASK_DIAMETER);
  const written = [
    await writePng(OUT_DIR, 'icon.png', icon, CANVAS),
    foreground,
    await writePng(OUT_DIR, 'android-icon-background.png', backgroundSvg(), CANVAS),
    monochrome,
    splash,
    await writePng(OUT_DIR, 'favicon.png', icon, 48),
    await writePng(STORE_DIR, 'play-icon-512.png', icon, 512),
  ];
  const notification = await writePng(
    OUT_DIR,
    'notification-icon.png',
    notificationSvg(),
    NOTIFICATION_SIZE,
  );
  await checkNotificationIcon(notification);
  written.push(notification);
  written.push(await writeFeatureGraphic(STORE_DIR));
  for (const file of written) console.log(`wrote ${file}`);
}

/** Runs only as a script, so `scripts/promo/make-layers.mjs` can import the buddy drawing. */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
