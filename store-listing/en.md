> **DRAFT: needs review before publishing.** English source listing, checked against the build on
> 2026-12-05 (Phase 5: reminders, the new look and the current Shop). Re-check every claim against
> the release build and Play policy before uploading.

# Foldly: Google Play store listing, English (en-US)

Character counts are Unicode code points (what the Play Console counts).

## Title (25/30 characters)

Foldly: Paper Fold Puzzle

## Short description (75/80 characters)

Fold paper, punch holes, unfold the pattern. 300 levels and a daily puzzle.

## Full description (2817/4000 characters)

Foldly is a paper-folding logic puzzle. Fold a sheet along its creases, punch through every layer at once, then unfold it to reveal the hole pattern. Match the target pattern using as few punches as the level allows.

One punch through a folded stack makes many holes. Fold cleverly, punch less.

HOW TO PLAY
• Fold: tap a crease, then tap an arrow to fold that side over.
• Punch: tap a spot to punch a hole through every layer underneath.
• The minimap shows the target pattern next to your sheet as it is now.
• Make the holes match the target exactly to solve the level.
• Undo any move, restart in a tap, use a hint, or add an Extra Punch when you run out.
• The first levels teach you step by step.

300 LEVELS IN 10 CHAPTERS
• 10 chapters of 30 levels, each with its own paper. After level 300, new levels keep coming.
• Every level is checked by a solver, so it can always be solved within its punch limit.
• Grids grow from 3×3 to 8×8, with more folds as you go.
• Every 10th level is a hard level that pays double coins.
• Solve a level in few actions to earn up to 3 stars.

DAILY PUZZLE
• A new puzzle every day, the same for everyone.
• Keep your streak going: every 7th day in a row opens a chest of coins, hints and an Extra Punch.
• Sign in to join the daily leaderboard. Every score is verified on the server, and the fewest actions win.
• Share your result without spoiling the solution.

COLLECT AND CUSTOMIZE
• Every solved level adds a pattern card to your Album. Complete a chapter's album for coins and a new paper.
• Paper themes such as Kraft, Washi, Blueprint and Sunset, and hole shapes such as stars, hearts and flowers.
• Claim a daily gift every day.

A BRIGHT ORIGAMI LOOK
• Colorful folded-paper style with crisp sheets, chunky buttons, popping stars and confetti when you win.

PLAY YOUR WAY
• No account needed: play as a guest. Sign in with Google only if you want a cloud backup and the leaderboard.
• Optional reminders for the daily puzzle, your streak and your gift: at most one a day, never at night, and you can switch them off in Settings.
• Play offline. The leaderboard, cloud backup and purchases need a connection.
• No time limits. Soft paper sounds and haptics.
• Color-blind aids are always on, plus high contrast, reduced motion and screen reader labels.
• Available in 13 languages.

Foldly is free to play and contains ads: optional rewarded videos (bonus coins, a doubled daily gift or skipping a level) and occasional ads between levels from level 6 on. In-app purchases are available: coin packs, Remove Ads (removes the ads between levels; rewarded videos stay optional), a one-time Starter Pack and an optional VIP subscription, weekly or monthly, that renews automatically until you cancel it in Google Play.

Fold, punch, unfold. How few punches do you need?

## Keyword suggestions (15)

Google Play has no keyword field: use these naturally in the descriptions, in-app copy and
promotional text.

- paper fold
- paper folding puzzle
- fold puzzle
- paper puzzle
- hole punch puzzle
- origami puzzle
- logic puzzle
- brain game
- brain teaser
- spatial puzzle
- symmetry puzzle
- pattern puzzle
- relaxing game
- offline game
- daily puzzle

## Play Console declarations (not listing text)

Answers the listing must stay consistent with. Details: `docs/STORE_CHECKLIST.html` and
`docs/PRIVACY_POLICY.html`.

- **Contains ads:** Yes (AdMob rewarded and interstitial; no banners; interstitials only after a win from level 6; release
  builds show no ads until the Google consent form allows them).
- **In-app purchases:** Yes (Google Play Billing through RevenueCat): `coins_500`, `coins_1500`,
  `coins_4000`, `remove_ads`, `starter_pack` (1,500 coins, 10 hints, 5 Extra Punches and the Aurora
  paper; no ad removal), `vip_weekly`, `vip_monthly` (100 coins and 3 hints a day, a free Extra Punch
  per level, the Gold paper, a badge and no ads between levels).
- **Data:** Google sign-in is optional. Signed-in players' email, Google user id, display name
  (first name and last initial on the leaderboard), region and game progress go to Firebase; the
  advertising id goes to AdMob; purchase history to RevenueCat. No analytics data leaves the device
  in release builds. Reminders are local notifications scheduled on the phone (no push server).
  Account and data deletion is in Settings → Account and on the hosted delete-account page.
- **App icon:** `store-listing/assets/play-icon-512.png` (512 × 512, from `yarn assets:generate`).
