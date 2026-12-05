# Store listing drafts

One Markdown file per Google Play listing language: 14 listings for the app's 13 languages.
`en.md` (English source) plus `es-419.md` (Spanish, Latin America), `es-ES.md` (Spanish, Spain;
"puzle" spelling), `pt-BR.md`, `fr.md`, `de.md`, `it.md`, `ru.md`, `tr.md`, `id.md`, `ar.md`,
`hi.md`, `ja.md`, `ko.md` (spec §18, §23, §25). Play has no plain `es` listing, so Spanish ships
twice; the app itself has one `es` locale.

They were first written from the Foldly spec, then rewritten on 2026-12-05 against the Phase 5
build: 300 levels in 10 chapters, the Daily puzzle (streak, day-7 chest, verified leaderboard),
the Album, paper themes and hole shapes, hints and Extra Punches, optional reminders, guest play
without sign-in, the "origami arcade" look, and the current ads and purchases. Re-check them
against the release build before uploading.

## Format

Each file has:

1. A **draft banner** (blockquote) stating that the text is a draft needing review.
2. `# Foldly: Google Play store listing, <Language> (<tag>)`.
3. `## Title (n/30 characters)`: keeps "Foldly" and localizes the keyword part. The English title
   is exactly `Foldly: Paper Fold Puzzle` (25 characters).
4. `## Short description (n/80 characters)`.
5. `## Full description (n/4000 characters)`: plain text; Play allows simple line breaks and
   bullet characters, no HTML or Markdown formatting.
6. `## Keyword suggestions`: search terms to weave into the texts (Play has no keyword field).
7. `en.md` only: `## Play Console declarations`, the ads, in-app purchase and data answers the
   texts must agree with (not listing text).

Counts are Unicode code points, which is what the Play Console counts. Recount after every edit, for
example with `node -e 'console.log([...require("fs").readFileSync(0,"utf8").trim()].length)'` on the
pasted text.

Play Console language codes: `en-US`, `es-419`, `es-ES`, `pt-BR`, `fr-FR`, `de-DE`, `it-IT`,
`ru-RU`, `tr-TR`, `id`, `ar`, `hi-IN`, `ja-JP`, `ko-KR`.

## Review requirement

The English listing is a draft written against the spec's features; the other 13 are
**machine-drafted translations**. Before publishing, every file needs:

- **Native-speaker review** of all 13 languages: natural phrasing, store-search terms people
  actually use, and RTL punctuation in Arabic.
- A **truthfulness check** against the build: 300 precomputed levels in 10 chapters (new levels
  keep coming after), grid sizes 3×3 to 8×8, a hard level every 10th level (double coins), the
  paper skins and hole shapes that actually ship (the texts name Kraft, Washi, Blueprint, Sunset,
  stars, hearts and flowers), the day-7 chest (coins, hints, an Extra Punch), the verified daily
  leaderboard (needs sign-in), optional local reminders (at most one a day, never 22:00–08:00,
  off in Settings), the 13 languages, ads (rewarded and interstitial, interstitials only after a
  win from level 6; Remove Ads removes only the ads between levels), in-app purchases (coin packs,
  Remove Ads, Starter Pack, VIP weekly/monthly auto-renewing). Do not promise anything the build
  lacks ("no ads", "no internet ever needed").
- A **policy check**: no ranking claims ("#1", "best"), no competitor or other games' names, no
  keyword stuffing, no emoji-heavy or all-caps titles, no prices or promotions in the title.

## Asset checklist

| Asset                | Requirement                                                                                      | Status |
| -------------------- | ------------------------------------------------------------------------------------------------ | ------ |
| App icon             | 512 × 512 PNG, 32-bit, ≤ 1 MB (Play applies the rounded mask)                                    | Done: `assets/play-icon-512.png` (89 KB; "Paper Buddy": a tilted white paper character with a coral dog-ear, glossy eyes, blush and a punched star, on a sky-blue gradient with confetti), drawn by `yarn gen:assets` |
| Feature graphic      | 1024 × 500 JPG or **24-bit PNG, no alpha** (flatten with `sharp`); keep text away from edges     | Done: `assets/feature-graphic.png` (121 KB, 1024 × 500 RGB, no alpha; Paper Buddy on a sky disc, confetti, coral "Foldly" wordmark and "Fold. Punch. Unfold." on the sky paper), drawn by `yarn gen:assets` |
| Phone screenshots    | 2–8 per language, 9:16 portrait, at least 1080 × 1920 recommended (4+ for promotion eligibility) | Script ready: `yarn screenshots:compose`; raw captures needed |
| 7-inch tablet shots  | Optional, up to 8                                                                                | Optional |
| 10-inch tablet shots | Optional, up to 8                                                                                | Optional |
| Promo video          | Optional YouTube URL, landscape, no age restriction                                              | Optional |

Suggested screenshot set (portrait, real gameplay, a short localized caption each):

1. **Fold the paper**: a crease selected with the fold arrows showing.
2. **One punch, many holes**: the punch tool coming down on a folded stack.
3. **Unfold the pattern**: the win reveal with the full hole pattern and stars.
4. **Gets tricky**: a hard 8×8 level with the crown.
5. **Daily puzzle**: the calendar, streak and leaderboard.
6. **Pattern album**: a chapter's cards.
7. **Paper skins and hole shapes**: the Themes screen.
8. **VIP**: the shop showing VIP benefits.

Take every shot on **one device size**, with **no status bar** and dialogs centered
(`docs/DEVICE_NOTES.html` has the adb demo-mode commands), and switch the in-app language for each
locale's set.

### How to capture

The composer (`scripts/compose-screenshots.mjs`) puts each raw capture on the sky paper background
under a localized caption from `screenshot-captions.json` and writes 1080 × 1920 (9:16) RGB PNGs to
`assets/screenshots/<locale>/`. Play rejects the raw 1080 × 2400 captures (the long side may be at
most twice the short side), so upload the composed ones.

1. Hide the status bar with demo mode (from `docs/DEVICE_NOTES.html`):

   ```sh
   adb shell settings put global sysui_demo_allowed 1
   adb shell am broadcast -a com.android.systemui.demo -e command enter
   adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 1000
   adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false
   ```

2. Set up each scene and capture it with `adb exec-out screencap -p > <n>-<slug>.png`, saved as
   `assets/screenshots/raw/<locale>/<n>-<slug>.png`. The names are the keys in
   `screenshot-captions.json`: `1-fold`, `2-punch`, `3-unfold`, `4-levels`, `5-daily`,
   `6-themes`. Capture `raw/en/` first: any locale without its own file falls back to the English
   capture.
3. Leave demo mode: `adb shell am broadcast -a com.android.systemui.demo -e command exit`.
4. Run `yarn screenshots:compose` (or `yarn screenshots:compose --locale ja` for one language) on
   a Mac: captions use the macOS system fonts for Arabic, Devanagari, Japanese and Korean.
