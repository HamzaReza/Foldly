/**
 * Composes the Google Play phone screenshots: each raw phone capture is placed on the sky-blue
 * paper background (the same look as the feature graphic and the app), under a localized caption,
 * and written as a 1080 × 1920 (9:16) opaque RGB PNG. Play rejects the raw 1080 × 2400 captures
 * (the long side may be at most twice the short side), which is why we compose.
 *
 * Input:  store-listing/assets/screenshots/raw/<locale>/<n>-<slug>.png (1080 × 2400, status bar
 *         hidden; see store-listing/README.md "How to capture"). A missing locale file falls back
 *         to raw/en/<n>-<slug>.png, so the English shots can carry every caption until the localized
 *         ones exist.
 * Captions: store-listing/screenshot-captions.json, { "<locale>": { "<n>-<slug>": "caption" } }.
 * Output: store-listing/assets/screenshots/<locale>/<n>-<slug>.png.
 *
 * Usage:
 *   yarn screenshots:compose                  every locale in the captions file
 *   yarn screenshots:compose --locale ja      one locale
 * `SCREENSHOTS_RAW_DIR` / `SCREENSHOTS_OUT_DIR` redirect the input / output folders.
 *
 * Captions are drawn with system fonts through librsvg, so run it on a Mac: the font stacks below
 * name the macOS fonts that cover Latin, Cyrillic, Arabic, Devanagari, Japanese and Korean.
 */
import { Buffer } from 'node:buffer';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import { confetti, PAPER, paperBackground } from './paper-background.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = join(ROOT, 'store-listing', 'assets', 'screenshots');
const RAW_DIR = process.env.SCREENSHOTS_RAW_DIR ?? join(SHOTS_DIR, 'raw');
const OUT_DIR = process.env.SCREENSHOTS_OUT_DIR ?? SHOTS_DIR;
const CAPTIONS_FILE = join(ROOT, 'store-listing', 'screenshot-captions.json');
const FALLBACK_LOCALE = 'en';

const W = 1080;
const H = 1920;
/** Caption band at the top; the screenshot fills the rest down to BOTTOM_MARGIN. */
const BAND_H = 340;
const BOTTOM_MARGIN = 72;
const SIDE_MARGIN = 60;
/** Measured ink width may sit a few px off the anchor (side bearings): keep a little slack. */
const TEXT_MAX_W = W - 2 * SIDE_MARGIN - 16;
const BORDER = 10;
const RADIUS = 36;

/** Largest and smallest caption sizes; one line is kept only down to ONE_LINE_MIN. */
const FONT_MAX = 104;
const FONT_MIN = 56;
const ONE_LINE_MIN = 92;
const LINE_HEIGHT = 1.2;

/** Every stack ends with all the script fonts, so a stray glyph still finds a face. */
const ALL_SCRIPTS = `'Helvetica Neue', Arial, 'Hiragino Sans', 'Apple SD Gothic Neo', 'Geeza Pro', 'Kohinoor Devanagari', 'Arial Unicode MS', sans-serif`;
const FONTS = {
  latin: { family: `'SF Pro Rounded', 'Arial Rounded MT Bold', ${ALL_SCRIPTS}`, weight: 800 },
  // Arial Rounded has no Cyrillic: go straight to Helvetica Neue if SF Pro Rounded is missing.
  ru: { family: `'SF Pro Rounded', ${ALL_SCRIPTS}`, weight: 800 },
  // 800 picks Hiragino W8/W9, which clogs dense kanji; 700 is W6/W7.
  ja: { family: `'Hiragino Sans', ${ALL_SCRIPTS}`, weight: 700 },
  ko: { family: `'Apple SD Gothic Neo', ${ALL_SCRIPTS}`, weight: 800 },
  ar: { family: `'Geeza Pro', ${ALL_SCRIPTS}`, weight: 700 },
  hi: { family: `'Kohinoor Devanagari', ${ALL_SCRIPTS}`, weight: 700 },
};
const fontFor = (locale) => FONTS[locale] ?? FONTS.latin;
const RTL = new Set(['ar']);
/** Scripts written without spaces between words: wrap between characters instead. */
const CHAR_WRAP = new Set(['ja']);

const escapeXml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function parseArgs(argv) {
  const args = { locale: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--locale') {
      args.locale = argv[i + 1];
      i += 1;
    } else if (argv[i].startsWith('--locale=')) {
      args.locale = argv[i].slice('--locale='.length);
    } else {
      throw new Error(
        `Unknown argument "${argv[i]}". Usage: compose-screenshots.mjs [--locale xx]`,
      );
    }
  }
  if (args.locale === undefined || args.locale === '') {
    throw new Error('--locale needs a value, e.g. --locale ja');
  }
  return args;
}

const textAttrs = (locale, size) => {
  const font = fontFor(locale);
  const dir = RTL.has(locale) ? ' direction="rtl"' : '';
  return `font-family="${font.family}" font-weight="${font.weight}" font-size="${size}"${dir}`;
};

const widthCache = new Map();

/** Rendered width of one line of text in px: drawn alone by librsvg, then trimmed. */
async function measure(locale, size, text) {
  const key = `${locale}|${size}|${text}`;
  if (widthCache.has(key)) return widthCache.get(key);
  const canvasW = 4000;
  const canvasH = Math.ceil(size * 2);
  const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}">
    <rect width="${canvasW}" height="${canvasH}" fill="#FFFFFF"/>
    <text x="${canvasW / 2}" y="${size * 1.3}" text-anchor="middle" ${textAttrs(locale, size)} fill="#000000">${escapeXml(text)}</text>
  </svg>`;
  const { info } = await sharp(Buffer.from(svgText))
    .trim({ background: '#FFFFFF' })
    .toBuffer({ resolveWithObject: true });
  widthCache.set(key, info.width);
  return info.width;
}

/** Candidate two-line splits: at spaces, or between characters for no-space scripts. */
function splits(locale, caption) {
  const out = [];
  if (!CHAR_WRAP.has(locale) && caption.includes(' ')) {
    const words = caption.split(' ');
    for (let i = 1; i < words.length; i += 1) {
      out.push([words.slice(0, i).join(' '), words.slice(i).join(' ')]);
    }
  } else {
    const chars = [...caption];
    // Japanese: never start a line with small kana, the long-vowel mark or punctuation.
    const noStart = /^[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮー・、。，．！？」』）)]/u;
    for (let i = 1; i < chars.length; i += 1) {
      const second = chars.slice(i).join('');
      if (noStart.test(second)) continue;
      out.push([chars.slice(0, i).join('').trimEnd(), second.trimStart()]);
    }
  }
  return out;
}

/** Largest size (stepping by 4) at which `fits(size)` holds, or null below FONT_MIN. */
async function largestSize(fits) {
  for (let size = FONT_MAX; size >= FONT_MIN; size -= 4) {
    const result = await fits(size);
    if (result) return { size, result };
  }
  return null;
}

/**
 * Fits the caption. One line wins if it fits at ONE_LINE_MIN or more, or at least as large as two
 * lines would; otherwise two lines, at the most balanced split. This keeps sizes even across a
 * set (no tiny one-liner next to a big two-liner).
 */
async function layoutCaption(locale, caption) {
  const one = await largestSize(
    async (size) => (await measure(locale, size, caption)) <= TEXT_MAX_W,
  );
  if (one && one.size >= ONE_LINE_MIN) return { size: one.size, lines: [caption] };
  const candidates = splits(locale, caption);
  const two = await largestSize(async (size) => {
    let best = null;
    for (const lines of candidates) {
      const widest = Math.max(...(await Promise.all(lines.map((l) => measure(locale, size, l)))));
      if (widest <= TEXT_MAX_W && (best === null || widest < best.widest)) best = { widest, lines };
    }
    return best?.lines ?? null;
  });
  if (one && (!two || one.size >= two.size)) return { size: one.size, lines: [caption] };
  if (two) return { size: two.size, lines: two.result };
  throw new Error(`[${locale}] caption does not fit in two lines at ${FONT_MIN}px: "${caption}"`);
}

/** Screenshot frame: the largest 1080:2400 box that fits under the caption band. */
function frameFor(rawW, rawH) {
  const maxOuterH = H - BAND_H - BOTTOM_MARGIN;
  const innerH = maxOuterH - 2 * BORDER;
  const innerW = Math.round((innerH * rawW) / rawH);
  const outerW = innerW + 2 * BORDER;
  const x = Math.round((W - outerW) / 2);
  return { x, y: BAND_H, innerW, innerH, outerW, outerH: maxOuterH };
}

function backgroundSvg(locale, layout, frame) {
  const { size, lines } = layout;
  const lineH = size * LINE_HEIGHT;
  const blockH = lineH * lines.length;
  // Centre the text block in the band; the baseline sits ~0.36 em under each line's middle.
  const top = (BAND_H - blockH) / 2 + 6;
  const text = lines
    .map(
      (line, i) =>
        `<text x="${W / 2}" y="${(top + lineH * i + lineH / 2 + size * 0.36).toFixed(1)}" text-anchor="middle" ${textAttrs(locale, size)} fill="${PAPER.ink}">${escapeXml(line)}</text>`,
    )
    .join('\n  ');
  const { x, y, outerW, outerH } = frame;
  const r = RADIUS + BORDER;
  const bits = [
    confetti(96, 430, 34, 20, PAPER.coral),
    confetti(1000, 540, 28, -24, PAPER.mint),
    confetti(72, 1010, 24, -16, PAPER.sunshine),
    confetti(1012, 1180, 34, 28, PAPER.violet),
    confetti(112, 1560, 28, 34, PAPER.skyAccent),
    confetti(984, 1770, 22, -36, PAPER.pink),
    confetti(150, 1850, 16, 10, PAPER.mint),
  ].join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${paperBackground(W, H, 'shot-bg')}
  <defs>
    <filter id="shot-shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="22"/>
    </filter>
  </defs>
  ${bits}
  <rect x="${x}" y="${y + 20}" width="${outerW}" height="${outerH}" rx="${r}" fill="#1A2A5A" opacity="0.28" filter="url(#shot-shadow)"/>
  <rect x="${x}" y="${y}" width="${outerW}" height="${outerH}" rx="${r}" fill="#FFFFFF"/>
  ${text}
</svg>`;
}

/** The raw capture scaled into the frame, with rounded corners (transparent outside them). */
async function roundedShot(file, frame) {
  const { innerW, innerH } = frame;
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${innerW}" height="${innerH}"><rect width="${innerW}" height="${innerH}" rx="${RADIUS}" fill="#fff"/></svg>`,
  );
  return sharp(file)
    .resize(innerW, innerH, { fit: 'cover', position: 'top' })
    .ensureAlpha()
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

async function compose(locale, caption, rawFile, outFile) {
  const meta = await sharp(rawFile).metadata();
  const frame = frameFor(meta.width, meta.height);
  const layout = await layoutCaption(locale, caption);
  const shot = await roundedShot(rawFile, frame);
  await sharp(Buffer.from(backgroundSvg(locale, layout, frame)))
    .composite([{ input: shot, left: frame.x + BORDER, top: frame.y + BORDER }])
    .flatten({ background: PAPER.sky })
    .removeAlpha()
    .toColourspace('srgb')
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(outFile);
  const out = await sharp(outFile).metadata();
  if (out.width !== W || out.height !== H || out.channels !== 3 || out.hasAlpha !== false) {
    throw new Error(
      `${outFile}: expected ${W}×${H} RGB without alpha, got ${out.width}×${out.height} x${out.channels}`,
    );
  }
  if (meta.width / meta.height > 0.5 || meta.width / meta.height < 0.4) {
    console.warn(
      `  note: ${rawFile} is ${meta.width}×${meta.height}, expected a 1080×2400 capture`,
    );
  }
  return layout;
}

const pngNames = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.toLowerCase().endsWith('.png'))
        .sort()
    : [];

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const captions = JSON.parse(readFileSync(CAPTIONS_FILE, 'utf8'));
  const fallbackDir = join(RAW_DIR, FALLBACK_LOCALE);
  const fallbackNames = pngNames(fallbackDir);
  if (fallbackNames.length === 0) {
    throw new Error(
      `No raw captures in ${fallbackDir}. Capture the English set first as <n>-<slug>.png ` +
        '(see store-listing/README.md, "How to capture").',
    );
  }
  const locales = args.locale ? [args.locale] : Object.keys(captions);
  if (args.locale && !captions[args.locale]) {
    throw new Error(
      `No captions for "${args.locale}" in ${CAPTIONS_FILE}. Known: ${Object.keys(captions).join(', ')}`,
    );
  }
  const known = new Set(Object.keys(captions[FALLBACK_LOCALE] ?? {}));
  for (const name of fallbackNames) {
    const key = name.replace(/\.png$/i, '');
    if (!known.has(key)) console.warn(`warning: ${name} has no caption key "${key}", skipped`);
  }

  const summary = [];
  for (const locale of locales) {
    const outDir = join(OUT_DIR, locale);
    const own = new Set(pngNames(join(RAW_DIR, locale)));
    let written = 0;
    let fromFallback = 0;
    const missing = [];
    for (const [key, caption] of Object.entries(captions[locale])) {
      const name = `${key}.png`;
      let rawFile = null;
      if (own.has(name)) rawFile = join(RAW_DIR, locale, name);
      else if (fallbackNames.includes(name)) {
        rawFile = join(fallbackDir, name);
        if (locale !== FALLBACK_LOCALE) fromFallback += 1;
      }
      if (!rawFile) {
        missing.push(key);
        continue;
      }
      mkdirSync(outDir, { recursive: true });
      const layout = await compose(locale, caption, rawFile, join(outDir, name));
      written += 1;
      console.log(
        `  ${locale}/${name}  ${layout.size}px, ${layout.lines.length} line${layout.lines.length > 1 ? 's' : ''}`,
      );
    }
    summary.push({ locale, written, fromFallback, missing });
  }

  console.log('\nSummary');
  for (const { locale, written, fromFallback, missing } of summary) {
    const notes = [];
    if (fromFallback) notes.push(`${fromFallback} from raw/${FALLBACK_LOCALE}`);
    if (missing.length) notes.push(`no capture: ${missing.join(', ')}`);
    console.log(
      `  ${locale.padEnd(7)} ${written} written${notes.length ? ` (${notes.join('; ')})` : ''}`,
    );
  }
  const total = summary.reduce((n, s) => n + s.written, 0);
  console.log(`  ${total} screenshot${total === 1 ? '' : 's'} in ${OUT_DIR}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
