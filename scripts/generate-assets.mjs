/**
 * Draws Foldly's app images in code (spec §23) and writes them to `assets/images/` (plus the
 * 512² Play Store icon in `store-listing/assets/`). No downloads: every image is an SVG built here
 * and rasterised with sharp, so running the script twice gives the same files.
 *
 * The mark ("Origami arcade" palette, handoff/ui-revamp-brief.md): a white sheet of paper, tilted a
 * little, whose top-right corner is folded down as a coral dog-ear. A soft valley down the middle
 * is the crease, and a pair of mirrored stars is punched through the sheet, one on each side of it:
 * fold, punch, unfold, mirrored holes. The holes show what is behind the sheet, as in the game: the
 * indigo→violet gradient on the launcher icon. A sunshine sparkle sits by the top-left corner.
 *
 * Outputs (file names are the ones app.config.ts references):
 * - icon.png                    1024², full-bleed, legacy launcher icon
 * - android-icon-foreground.png 1024², transparent, mark inside the adaptive-icon safe zone
 * - android-icon-background.png 1024², the indigo→violet gradient
 * - android-icon-monochrome.png 1024², one-colour silhouette for Android 13 themed icons
 * - splash-icon.png             1024², transparent, the mark inside the Android 12 splash mask
 * - notification-icon.png       96², white on transparent (expo-notifications small icon)
 * - favicon.png                 48²
 * - store-listing/assets/play-icon-512.png  512², full-bleed Play Store icon
 *
 * Usage: `yarn assets:generate` (`ASSETS_OUT_DIR` / `STORE_OUT_DIR` redirect the output).
 */
import { Buffer } from 'node:buffer';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = process.env.ASSETS_OUT_DIR ?? join(ROOT, 'assets', 'images');
const STORE_DIR = process.env.STORE_OUT_DIR ?? join(ROOT, 'store-listing', 'assets');

/** Colours from the UI palette (handoff/ui-revamp-brief.md). */
const COLORS = {
  indigoDeep: '#2C2878',
  indigo: '#3E3A9E',
  violet: '#8B6CF6',
  glow: '#B9A6FF',
  paper: '#FFFFFF',
  /** The bottom of the soft valley along the centre crease. */
  paperShade: '#DCD4F5',
  coral: '#FF5E45',
  coralLight: '#FF8A6B',
  coralDark: '#D43E28',
  sunshine: '#FFC53D',
  shadow: '#1A163C',
};

const CANVAS = 1024;
/** Android adaptive icons: 108 dp canvas, a 66 dp circle is never masked. */
const ADAPTIVE_SAFE_DIAMETER = (66 / 108) * CANVAS;
/** Android 12 splash: the icon is masked to a circle of 2/3 of the image. */
const SPLASH_MASK_DIAMETER = (2 / 3) * CANVAS;

/** Sheet tilt in degrees (negative lifts the right side). */
const TILT = -8;
/** Dog-ear size as a fraction of the sheet side. */
const EAR = 0.3;
/** Corner radius as a fraction of the side. */
const RADIUS = 0.085;

/** A five-point star centred on (x, y) with outer radius r, rotated by `rot` degrees. */
function starPoints(x, y, r, rot) {
  const inner = r * 0.5;
  const out = [];
  for (let i = 0; i < 10; i += 1) {
    const a = ((-90 + rot + i * 36) * Math.PI) / 180;
    const rr = i % 2 === 0 ? r : inner;
    out.push([x + rr * Math.cos(a), y + rr * Math.sin(a)]);
  }
  return out;
}

const pts = (points) => points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

/**
 * Sheet geometry for a sheet of `side` px centred on (0, 0) (callers translate and rotate). The
 * outline is a rounded square with the top-right corner cut along the crease.
 */
function sheetGeometry(side) {
  const h = side / 2;
  const r = side * RADIUS;
  const e = side * EAR;
  const outline =
    `M ${-h + r} ${-h} L ${h - e} ${-h} L ${h} ${-h + e} L ${h} ${h - r} ` +
    `Q ${h} ${h} ${h - r} ${h} L ${-h + r} ${h} Q ${-h} ${h} ${-h} ${h - r} ` +
    `L ${-h} ${-h + r} Q ${-h} ${-h} ${-h + r} ${-h} Z`;
  // The dog-ear: the cut corner reflected across the crease.
  const flap = [
    [h - e, -h],
    [h, -h + e],
    [h - e, -h + e],
  ];
  const starR = side * 0.19;
  const gapX = side * 0.235;
  const starY = side * 0.1;
  return {
    side,
    h,
    outline,
    flap,
    stars: [
      { points: starPoints(-gapX, starY, starR, -12), r: starR },
      { points: starPoints(gapX, starY, starR, 12), r: starR },
    ],
  };
}

const svg = (size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`;

/** Star holes for a mask: black, with fat round joins so they stay chunky when small. */
const starHoles = (g, fill) =>
  g.stars
    .map(
      (s) =>
        `<polygon points="${pts(s.points)}" fill="${fill}" stroke="${fill}" stroke-width="${(s.r * 0.22).toFixed(2)}" stroke-linejoin="round"/>`,
    )
    .join('');

/** Four-point sparkle. */
function sparkle(x, y, r, color) {
  const k = r * 0.28;
  return `<path d="M ${x} ${y - r} Q ${x + k} ${y - k} ${x + r} ${y} Q ${x + k} ${y + k} ${x} ${y + r} Q ${x - k} ${y + k} ${x - r} ${y} Q ${x - k} ${y - k} ${x} ${y - r} Z" fill="${color}"/>`;
}

/**
 * The full-colour mark centred on (cx, cy). Holes are cut with a mask, so whatever is behind
 * shows through. `withSparkle` adds the sunshine sparkle by the top-left corner.
 */
function coloredMark(cx, cy, side, id, withSparkle = true) {
  const g = sheetGeometry(side);
  const s = side;
  const flapPath = `M ${pts(g.flap).replace(/ /g, ' L ')} Z`;
  return `
  <defs>
    <mask id="${id}-holes" maskUnits="userSpaceOnUse" x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}">
      <rect x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}" fill="#fff"/>${starHoles(g, '#000')}
    </mask>
    <clipPath id="${id}-sheet"><path d="${g.outline}"/></clipPath>
    <linearGradient id="${id}-flap" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${COLORS.coralLight}"/>
      <stop offset="1" stop-color="${COLORS.coral}"/>
    </linearGradient>
    <linearGradient id="${id}-crease" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${COLORS.paper}"/>
      <stop offset="0.44" stop-color="${COLORS.paper}"/>
      <stop offset="0.5" stop-color="${COLORS.paperShade}"/>
      <stop offset="0.62" stop-color="${COLORS.paper}"/>
      <stop offset="1" stop-color="${COLORS.paper}"/>
    </linearGradient>
    <filter id="${id}-drop" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="${s * 0.035}"/>
    </filter>
    <filter id="${id}-lift" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="${s * 0.022}"/>
    </filter>
  </defs>
  <g transform="translate(${cx} ${cy}) rotate(${TILT})">
    <g mask="url(#${id}-holes)">
      <path d="${g.outline}" fill="${COLORS.shadow}" opacity="0.38"
        transform="translate(${s * 0.02} ${s * 0.05})" filter="url(#${id}-drop)"/>
    </g>
    <g mask="url(#${id}-holes)">
      <path d="${g.outline}" fill="${COLORS.paper}"/>
      <g clip-path="url(#${id}-sheet)">
        <rect x="${-g.h}" y="${-g.h}" width="${s}" height="${s}" fill="url(#${id}-crease)"/>
        <path d="${flapPath}" fill="${COLORS.shadow}" opacity="0.35"
          transform="translate(${-s * 0.03} ${s * 0.04})" filter="url(#${id}-lift)"/>
      </g>
    </g>
    <path d="${flapPath}" fill="url(#${id}-flap)" stroke="url(#${id}-flap)" stroke-width="${s * 0.03}"
      stroke-linejoin="round"/>
  </g>
  ${withSparkle ? sparkle(cx - s * 0.47, cy - s * 0.47, s * 0.11, COLORS.sunshine) + sparkle(cx - s * 0.6, cy - s * 0.27, s * 0.05, COLORS.sunshine) : ''}`;
}

/**
 * One-colour silhouette: the sheet with the stars cut out and a transparent gap along the
 * dog-ear's crease, so the fold still reads without colour.
 */
function silhouette(cx, cy, side, id, color, gap) {
  const g = sheetGeometry(side);
  const s = side;
  const [a, b, c] = g.flap;
  return `
  <defs>
    <mask id="${id}-cut" maskUnits="userSpaceOnUse" x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}">
      <rect x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}" fill="#fff"/>
      <polyline points="${pts([a, c, b])}" fill="none" stroke="#000" stroke-width="${gap}"
        stroke-linejoin="round" stroke-linecap="round"/>
      ${starHoles(g, '#000')}
    </mask>
  </defs>
  <g transform="translate(${cx} ${cy}) rotate(${TILT})">
    <g mask="url(#${id}-cut)">
      <path d="${g.outline}" fill="${color}"/>
      <polygon points="${pts(g.flap)}" fill="${color}" stroke="${color}" stroke-width="${s * 0.03}"
        stroke-linejoin="round"/>
    </g>
  </g>`;
}

const gradientBackground = (size) => `
  <defs>
    <linearGradient id="bg" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stop-color="${COLORS.indigo}"/>
      <stop offset="1" stop-color="${COLORS.violet}"/>
    </linearGradient>
    <radialGradient id="bg-glow" cx="32%" cy="26%" r="55%">
      <stop offset="0" stop-color="${COLORS.glow}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="${COLORS.glow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="bg-vignette" cx="50%" cy="50%" r="75%">
      <stop offset="0.6" stop-color="${COLORS.indigoDeep}" stop-opacity="0"/>
      <stop offset="1" stop-color="${COLORS.indigoDeep}" stop-opacity="0.45"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#bg)"/>
  <rect width="${size}" height="${size}" fill="url(#bg-glow)"/>
  <rect width="${size}" height="${size}" fill="url(#bg-vignette)"/>`;

/** Full-bleed launcher / store icon. */
const ICON_SIDE = 560;
const iconSvg = () =>
  svg(
    CANVAS,
    gradientBackground(CANVAS) + coloredMark(CANVAS / 2, CANVAS / 2 + 10, ICON_SIDE, 'icon'),
  );

/**
 * Adaptive foreground: the tilted sheet's corners (and the sparkle) stay inside the safe circle.
 * A rounded square of side s spans about 0.68 s from its centre at the corners.
 */
const adaptiveSide = (ADAPTIVE_SAFE_DIAMETER / 2 / 0.7) * 0.98;
const foregroundSvg = () =>
  svg(CANVAS, coloredMark(CANVAS / 2, CANVAS / 2 + 8, adaptiveSide, 'fg'));

const backgroundSvg = () => svg(CANVAS, gradientBackground(CANVAS));

const monochromeSvg = () =>
  svg(CANVAS, silhouette(CANVAS / 2, CANVAS / 2, adaptiveSide, 'mono', '#000', 26));

/** The mark alone, inside the Android 12 splash mask, over the indigo splash background. */
const splashSide = (SPLASH_MASK_DIAMETER / 2 / 0.7) * 0.96;
const splashSvg = () => svg(CANVAS, coloredMark(CANVAS / 2, CANVAS / 2 + 8, splashSide, 'splash'));

/** Status-bar icon: 24 dp with a 2 dp margin, drawn at xxxhdpi (96 px). */
const NOTIFICATION_SIZE = 96;
const notificationSvg = () => svg(NOTIFICATION_SIZE, silhouette(48, 48, 74, 'notif', '#FFFFFF', 7));

async function writePng(dir, name, svgText, size) {
  const file = join(dir, name);
  await sharp(Buffer.from(svgText))
    .resize(size, size)
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(file);
  return file;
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

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(STORE_DIR, { recursive: true });
  const icon = iconSvg();
  const written = [
    await writePng(OUT_DIR, 'icon.png', icon, CANVAS),
    await writePng(OUT_DIR, 'android-icon-foreground.png', foregroundSvg(), CANVAS),
    await writePng(OUT_DIR, 'android-icon-background.png', backgroundSvg(), CANVAS),
    await writePng(OUT_DIR, 'android-icon-monochrome.png', monochromeSvg(), CANVAS),
    await writePng(OUT_DIR, 'splash-icon.png', splashSvg(), CANVAS),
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
  for (const file of written) console.log(`wrote ${file}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
