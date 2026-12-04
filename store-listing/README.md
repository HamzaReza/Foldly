# Store listing drafts

One Markdown file per Google Play listing language: 14 listings for the app's 13 languages.
`en.md` (English source) plus `es-419.md` (Spanish, Latin America), `es-ES.md` (Spanish, Spain;
"puzle" spelling), `pt-BR.md`, `fr.md`, `de.md`, `it.md`, `ru.md`, `tr.md`, `id.md`, `ar.md`,
`hi.md`, `ja.md`, `ko.md` (spec §18, §23, §25). Play has no plain `es` listing, so Spanish ships
twice; the app itself has one `es` locale.

These were written **from the Foldly spec before the app was built**. Re-check them against the
finished build before uploading.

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
- A **truthfulness check** against the build: 300 precomputed levels in 10 chapters (endless
  after), grid sizes 3×3 to 8×8, the paper skins and hole shapes that actually ship (the texts name
  Kraft, Washi, Blueprint, stars and hearts), the verified daily leaderboard (needs sign-in), the 13
  languages, ads (rewarded and interstitial; Remove Ads removes only the ads between levels),
  in-app purchases (coin packs, Remove Ads, Starter Pack, VIP weekly/monthly auto-renewing). Do not
  promise anything the build lacks ("no ads", "no internet ever needed").
- A **policy check**: no ranking claims ("#1", "best"), no competitor or other games' names, no
  keyword stuffing, no emoji-heavy or all-caps titles, no prices or promotions in the title.

## Asset checklist

| Asset                | Requirement                                                                                      | Status |
| -------------------- | ------------------------------------------------------------------------------------------------ | ------ |
| App icon             | 512 × 512 PNG, 32-bit, ≤ 1 MB (Play applies the rounded mask)                                    | To do: export from the app's `icon.png` (`yarn gen:assets`) → `assets/play-icon-512.png` |
| Feature graphic      | 1024 × 500 JPG or **24-bit PNG, no alpha** (flatten with `sharp`); keep text away from edges     | To do → `assets/feature-graphic.png` |
| Phone screenshots    | 2–8 per language, 9:16 portrait, at least 1080 × 1920 recommended (4+ for promotion eligibility) | To do (needs the running app) |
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
