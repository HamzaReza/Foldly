# Foldly: Paper Fold Puzzle

Android-only paper-folding logic puzzle (Expo, React Native). Fold a gridded sheet along its
creases, punch through every layer at once, and make the unfolded hole pattern match the target
in as few punches as the level allows.

Status: **Phase 5 (retention and polish), in progress**. Phases 0–4 (engine and levels, playable
core, content and meta, Firebase, monetization) are done. Phase 5 adds reminders, the analytics
adapter, the review prompt, generated app images and the "Origami arcade" UI revamp (see
"Phase 5"). Phase 6 (release hardening) is next.

## Setup

Requires Node 22, yarn 1.22.x and (for device builds) JDK 17 and the Android SDK.

```bash
yarn install
cp .env.example .env   # fill in keys as each phase needs them
```

Use `yarn` for everything and `npx expo install` for Expo packages. Never npm or pnpm installs.

## Scripts

| Script                      | What it does                                                                |
| --------------------------- | --------------------------------------------------------------------------- |
| `yarn typecheck`            | `tsc --noEmit`                                                              |
| `yarn lint`                 | ESLint, 0 warnings allowed                                                  |
| `yarn test`                 | Jest                                                                        |
| `yarn calibrate [maxLevel]` | Prints par, cap, holes, node counts and seed attempts per difficulty band   |
| `yarn gen:levels`           | Generates and re-validates levels 1–300 into `src/game/levels.generated.ts` |
| `yarn doctor`               | `expo-doctor`                                                               |
| `yarn android`              | Builds and installs the dev client on a connected phone                     |
| `yarn export:android`       | `expo export --platform android` (JS bundle check, output in `dist/`)       |
| `yarn gen:assets`      | Draws the app icon, splash, notification icon and 512 px Play Store icon    |

### Store screenshots build

`yarn preview:shots` builds `dist/foldly-shots.apk` with the `screenshots` EAS profile (the preview
profile plus `EXPO_PUBLIC_DEMO_PROGRESS=1`). On first launch, signed out, it seeds a mid-game
player (`src/services/demoProgress.ts`): frontier at level 130, 2,450 coins, a 6-day daily streak,
the Sunset skin and Star hole shape equipped. Production and preview never set the variable, so the
seed is dead code there. Never ship this APK.

## Puzzle engine (`shared/fold`)

Plain TypeScript, integer math only, no React Native or Node imports, so the app, Jest and Cloud
Functions get identical results.

- `state.ts`, `fold.ts`, `punch.ts`: the exact game rules over a per-cell `FoldState`
  (spec §6, §7.1–7.3). A fold reflects the moving side across the crease and shifts back to 0;
  the stack shrinks to `max(k, size − k)`.
- `signature.ts`: a vertical fold moves whole columns and a horizontal fold whole rows, so a fold
  configuration is two small integers (each column's and row's current coordinate, 3 bits each).
  Signatures canonicalise mirror images.
- `solver.ts`: A\* by total actions with an integer, consistent lower bound and hole-superset
  dominance. Same optimal answers as breadth-first search with far fewer nodes. Node budget
  (default 300,000), never wall-clock. `step(n)` runs in slices for on-device hints.
- `generator.ts`, `difficulty.ts`, `rng.ts`: seeded (mulberry32) level generation. Random folds and
  punches make the target; the solver validates it and sets par and the punch cap.
- `codec.ts`: compact level strings. `replay.ts`: replay validation for the verified daily
  leaderboard. `stars.ts`, `share.ts`: star thresholds and share text.

## App (Phase 1)

- `app/`: `_layout.tsx` (hydrates the stores, starts i18n and audio, hides the splash after the
  first layout with a 1.5 s safety timeout), `index.tsx` (Home), `play.tsx` (the level).
- `src/game/`: `controller.ts` is the pure game reducer (counters, undo, replay log, snapshot
  restore, input queue of length 1); `usePlaySession.ts` drives it, the animations, sounds,
  haptics, hints (`hints.ts`, sliced solver), stuck handling and the guided levels 1–5
  (`tutorial.ts`).
- `src/render/`: one full-screen Skia canvas (`Board.tsx`). `layout.ts` is the pure screen
  layout and hit testing; `scene.ts` draws the paper, folds and punches as pictures on the UI
  thread; `boardValues.ts` owns the shared values and plays the animations with the durations in
  `timings.ts`.
- `src/state/`: zustand stores persisted to AsyncStorage (`settings`, `progress`, and a debounced
  in-level `game` snapshot), versioned with `migrations.ts`. Economy values: `src/config/economy.ts`.
- `src/ui/`: HUD, minimap counters, toolbar, action bar, fold arrows and the overlays (Pause, Win,
  Stuck, Coins). Android Back goes through `src/utils/backStack.ts`; Back in a level opens Pause.
- `patches/expo-haptics+58.0.8.patch` (applied by `postinstall`) tags haptics as media/game usage so
  the system touch-feedback switch does not silence them; the in-game Vibration toggle decides.

See `docs/DECISIONS.md` for every deviation from the spec.

## i18n convention

- English lives in the core `src/i18n/locales/en.json` (play screen, HUD, overlays) plus one file
  per feature in `src/i18n/locales/en/<feature>.json`: `home`, `levels`, `album`, `daily`,
  `themes`, `settings`, `account` (sign-in, sign-out, delete and sync messages shared by
  Settings, Home and Daily), `shop` (Shop screen, purchase, restore and rewarded-ad toasts) and
  `ads` (rewarded and interstitial UI). A feature file's keys land under its file name: `daily.json`'s
  `"title"` is `t('daily.title')`. A feature may extend a namespace the core file already has
  (`home.json` adds to `home.*`).
- Each screen edits only its own feature file. A new feature file is added to the import list in
  `src/i18n/locales/en/index.ts`.
- `buildLocale` (`src/i18n/buildLocale.ts`) merges them and throws on any key defined twice, so
  two screens can never overwrite each other's text (`__tests__/i18n/locales.test.ts` checks it).
- Counted strings use i18next plural suffixes, always at least `_one` and `_other`, called with
  `t('daily.streak', { count })`. Never build a plural from two strings in code.
- Skin and hole-shape names: `themes.skins.<SkinId>`, `themes.shapes.<HoleShapeId>`.
- Other languages mirror this layout (`locales/<lng>.json` + `locales/<lng>/<feature>.json` +
  `locales/<lng>/index.ts`) and ship once listed in `LOCALES` in `src/i18n/index.ts`. The parity
  test then checks each against English: same keys, the language's own plural categories, no
  empty values, same placeholders.
- Numbers interpolated into strings are formatted with `Intl.NumberFormat` automatically; numbers
  shown outside `t` use `formatNumber(value, i18n.language)` (`src/i18n/numbers.ts`).
- Hermes has no `Intl.PluralRules`; `src/i18n/pluralRules.ts` supplies it for the 13 languages.
- RTL (Arabic): chrome uses `start`/`end` and mirrors direction-carrying icons; anything placed in
  canvas coordinates sits in a `direction: 'ltr'` view. Switching to or from Arabic reloads the
  app (`src/i18n/layoutDirection.ts`).

## Phase 2 contract

Shared data and logic for the Phase 2 screens. Screens read the stores through these selectors and
change them only through these actions; all rules live in the pure functions (tested), never in a
component.

**Rules for selectors.** `useProgressStore(selectX)` with a selector that returns a primitive or a
stored reference. Never select a freshly built object or array (Zustand 5 re-renders forever);
select the raw fields and derive with the pure helpers inside `useMemo`. Pass `useToday()` to the
`…For(today)` factories.

**Today.** `src/utils/useToday.ts`: `useToday()` returns the local `YYYY-MM-DD` key and updates
at midnight and on returning to the foreground. Pure date helpers in `src/utils/date.ts`:
`localDateKey(now)`, `isDateKey`, `addDays`, `daysBetween`, `msUntilNextLocalMidnight`.

**Progress store** (`src/state/progressStore.ts`, model and pure functions in
`src/state/progressModel.ts`, persisted v2):

| Selector                                                                                                                   | Returns                                                 |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `selectLevel`                                                                                                              | next level to play                                      |
| `selectCoins`, `selectHints`, `selectExtraPunches`                                                                         | balances                                                |
| `selectStars`, `selectAlbum`, `selectAlbumRewards`                                                                         | stored records (best stars, cards, paid chapters)       |
| `selectStarsFor(level)`, `selectHasCard(level)`, `selectChapterOpen(chapter)`                                              | one level / chapter                                     |
| `selectStreakFor(today)`, `selectBestStreak`, `selectLastDailyDate`, `selectDailyHistory`, `selectDailyRecordFor(dateKey)` | daily and streak (shown streak is 0 after a missed day) |
| `selectGiftClaimableFor(today)`, `selectGiftDayIndex`                                                                      | daily gift                                              |
| `selectOwnedSkins`, `selectActiveSkin`, `selectOwnedShapes`, `selectActiveShape`, `selectIsVip`, `selectEntitlements`      | cosmetics                                               |
| `selectTutorialDone`                                                                                                       | guided levels done                                      |

| Action (on `useProgressStore.getState()`)                   | Does, in one atomic update                                                                                                           | Returns                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `recordWin({ level, stars, hard })`                         | best stars, album card, coins, completed-chapter album rewards, next level                                                           | `WinOutcome` (`coins`, `previousStars`, `albumRewards[]`)                                   |
| `recordDailyWin({ dateKey, actions, stars })`               | first win of a date: history, streak, daily coins, day-7 chest; otherwise practice (no change)                                       | `DailyOutcome` (`scored`, `coins`, `streak`, `chest`)                                       |
| `claimGift(today)`                                          | grants the gift of the current cycle day and moves the cycle on                                                                      | `GiftOutcome` (`reward`, `dayIndex`) or `null`                                              |
| `unlockSkin(id)`, `unlockShape(id)`                         | spends coins and adds the item; refuses by itself                                                                                    | `{ ok: true, price }` or `{ ok: false, reason: 'owned' \| 'notForSale' \| 'insufficient' }` |
| `setActiveSkin(id)`, `setActiveShape(id)`                   | selects a usable item                                                                                                                | `false` when not usable                                                                     |
| `resetProgress(now)`                                        | Settings → Reset progress; keeps install data, entitlements, Starter Pack skin (also call `useGameStore.getState().clearSnapshot()`) | –                                                                                           |
| `payHint()`, `payExtraPunch(used)`, `touchOpen`, `markSeen` | unchanged from Phase 1                                                                                                               |                                                                                             |

**Settings store** (`src/state/settingsStore.ts`, v2): selectors `selectSound`, `selectVibration`,
`selectHighContrast`, `selectReducedMotion`, `selectQuality`, `selectAutoQualityDowngraded`,
`selectLanguage`; actions `setSound`, `setVibration`, `setHighContrast`, `setReducedMotion`,
`setQuality`, `markAutoQualityDowngraded`, `setLanguage` (`'system'` or a language tag; the root
layout re-runs `initI18n` when it changes).

**Pure game meta** (no React, all tested):

- `src/game/chapters.ts`: `LEVELS_PER_CHAPTER` (30), `BASE_CHAPTER_COUNT` (10), `chapterOf`,
  `chapterFirstLevel`, `chapterLastLevel`, `chapterLevels`, `chapterSkin`, `visibleChapterCount(level)`,
  `isLevelUnlocked(n, level)`, `isChapterOpen(c, level)`, `isAlbumChapterComplete`,
  `albumChapterReward`, `pendingAlbumChapters`, `chapterSummary(chapter, progress)` (header data
  for a level-select page or album section).
- `src/game/dailySeed.ts`: `getDailyLevel(dateKey)` (cached `generateDailyLevel`),
  `isDailyScorable`, `nextStreak`, `displayStreak`, `dailyStatus(history, today)` (`open`/`done`),
  `chestCountdown(state, today)`, `chestFor(streak)`, `DailyRecord`.
- `src/config/economy.ts`: `ECONOMY`, `winCoins`, `winReward`, `streakBonus`, `dailyCoins`,
  `STREAK_CHEST`, `streakChest`, `daysToNextChest`, `giftReward(index)`, `nextGiftIndex`,
  `GIFT_CYCLE_LENGTH`, `albumChapterCoins`, `coinUnlockCheck`, `Reward`.
- `src/state/progressModel.ts`: the pure versions of every action above (`applyWin`,
  `applyDailyWin`, `claimGift`, `canClaimGift`, `unlockSkin`, `unlockShape`, `activateSkin`,
  `activateShape`, `grantAlbumRewards`, `grantReward`, `resetProgress`).

**Cosmetics:**

- `src/render/skins.ts`: `SKINS`, `SKIN_IDS` (display order), `SkinId`, `PaperSkin` (front, back,
  backHatch, edge, crease, accent, background gradient, noise, foldShade, highContrast),
  `skinCoinPrice`, `isSkinUsable(id, owned, vip)`, `resolveBoardSkin(active, owned, vip, highContrast)`.
- `src/render/holeShapes.ts`: `HOLE_SHAPES`, `HOLE_SHAPE_IDS`, `HoleShapeId`, `holeShapeCoinPrice`,
  `isHoleShapeUsable`, `resolveHoleShape`, `addHoleShape(builder, shape, cx, cy, rx, ry)` (a
  worklet; for previews and album cards build a path with `Skia.PathBuilder.Make()`, as
  `src/render/Minimap.tsx` does).
- `src/render/useBoardTheme.ts`: `useBoardTheme()` → `{ skin, shape }` for the board (active
  choices when usable, high contrast applied). The play screen already uses it.

**Left to the screens.** The play screen and its saved game (`gameStore`, v1) still know only
numbered levels: playing the daily (its level from `getDailyLevel`, `recordDailyWin` on the win,
practice afterwards) and resuming it after a kill are part of the Daily screen's work; a new
snapshot field needs a `GAME_VERSION` bump with a migration in `src/state/migrations.ts`. The win
overlay does not show `WinOutcome.albumRewards` yet.

## Phase 3: Firebase

- `initFirebase()` (`src/services/cloud.ts`) starts auth, cloud sync and leaderboard submission;
  it is offline and synchronous. Missing `EXPO_PUBLIC_FIREBASE_*` config puts the account in
  `disabled` mode.
- Sign-in, sign-out and deletion: `src/services/account.ts`; account state:
  `src/state/accountStore.ts`. The pure cloud-save merge is `src/services/cloudSave.ts`; the sync
  runtime is `cloudSync.ts`. `useDailyLeaderboard` and automatic score submission:
  `src/services/leaderboard.ts`. `USE_SERVER_FUNCTIONS` (`src/config/constants.ts`) turns
  submissions off.
- Backend: `functions/` (Cloud Functions v2, Node 22): `submitDailyScore`, `deleteMyAccount`,
  `revenuecatWebhook`. Install with `yarn --cwd functions` and `yarn --cwd firebase/rules-tests`.
  Tests: `yarn functions:test` (unit and golden), `yarn rules:test` and
  `yarn functions:test:emulator` (both need `JAVA_HOME` set to JDK 21 and run on the
  `demo-foldly` emulator project). Shared engine code is copied into `functions/src/shared` by
  `scripts/sync-shared.mjs`; never edit the copies.
- Rules: `firebase/firestore.rules`, indexes: `firebase/firestore.indexes.json`. Deploy rule
  changes before shipping a client that writes new fields.

## Phase 4: Monetization

- Purchases (`src/services/iap.ts`): RevenueCat when `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` is set and
  the build has `react-native-purchases`; otherwise dev builds use the "TEST PURCHASE" mock
  (`iap.mock.ts`, nothing charged, clear with `resetMockPurchases()`) and release builds turn
  purchases off. Entitlements (`noAds`, `vip`) always come from customer info. Signed-in players
  get consumables only from `users/{uid}/grants` (the webhook); guests are fulfilled on the device
  (`src/services/fulfilment.ts`). Both dedupe by transaction id. Guests keep Remove Ads and VIP
  through Restore purchases, but guest coins are lost if the app is deleted before signing in.
- Ads (`src/services/ads.ts`, the only entry point): debug builds show mock ads; preview builds set
  `EXPO_PUBLIC_ADS_USE_TEST_IDS=true`; production needs the `EXPO_PUBLIC_ADMOB_*` ids or ads are
  disabled. Ads start from level 5 after UMP consent. Interstitial rules: `src/game/adScheduler.ts`.
  Grant ad rewards only when `showRewarded` returns `{ ok: true }`.
- Shop: `app/shop.tsx` and `src/ui/shop/*`.

## Phase 5: Retention and polish

- Reminders (`src/services/notifications.ts`, started by `initNotifications()` in the root layout):
  local notifications only, no push tokens. The pure planner is `src/services/notificationPlanner.ts`
  (daily, streak, gift and comeback reminders, quiet hours 22:00–08:00, one per local day). The soft
  prompt is `src/ui/game/NotificationPromptDialog.tsx`; the preference is in the settings store
  (v3). Planned times are kept in AsyncStorage `foldly.notifications`.
- Analytics: `track()` from `@/services/analytics`; logs in development, no-op in release; plug a
  vendor in with `setAnalyticsAdapter`. All 30 spec §21 events are typed; add new events to
  `AnalyticsEvents` rather than passing loose strings.
- Review prompt: `@/game/reviewRules` (pure) and `@/services/review`. It asks Google Play's review
  sheet (`expo-store-review`) after three 3-star wins in a row from level 10, at most once every
  60 days and 3 times in all, never within 2 minutes of an ad. Its state is per device in
  `foldly.review`.
- App images: `yarn gen:assets` (`scripts/generate-assets.mjs`, sharp) draws every image in
  `assets/images/` and `store-listing/assets/play-icon-512.png`. Re-run it after a palette or motif
  change, then rebuild the native app; the icon, the notifications plugin and `expo-store-review`
  all need a native rebuild.
- Design system (`src/ui`, "Origami arcade", DECISIONS rows 200–214): colours, tones, spacing,
  radii and lip heights are in `tokens.ts`. Shared components:
  - `Text` (variants display, title, heading, body, label, caption, number); use it instead of the
    React Native `Text`.
  - `Raised` (a pressable face on a lip) and `Button` (primary, secondary, gold, mint, danger,
    ghost; lg, md, sm), `RoundButton`, `IconButton`.
  - `Card` (optional `dogEar`), `IconTile`, `CoinPill`, `Badge`, `ProgressBar`, `SectionLabel`,
    `SegmentedControl`, `ToggleRow`.
  - `ScreenBackground` (the sky-blue paper desk every screen sits on) and `Dialog` (optional `icon`,
    `tone`, `ribbon`).
- Fonts: Baloo 2 (display) and Nunito (body), loaded in `app/_layout.tsx` from `FONT_ASSETS`.
  `displayFont(lng)` and `bodyFont(lng)` in `src/ui/fonts.ts` fall back to the system face where
  the fonts have no glyphs (display: ru, ar, ja, ko; body: ar, hi, ja, ko). `Text` applies them;
  call them directly only for text that does not go through `Text`.
- Decisions for this phase: `docs/DECISIONS.md` rows 180–214.

## Resolved versions

| Package                                   | Version |
| ----------------------------------------- | ------- |
| expo                                      | 58.1.1  |
| react-native                              | 0.88.1  |
| react                                     | 19.3.0  |
| react-native-reanimated                   | 4.7.1   |
| react-native-worklets                     | 0.13.0  |
| react-native-gesture-handler              | 3.3.0   |
| @shopify/react-native-skia                | 2.14.0  |
| react-native-audio-api                    | 1.0.2   |
| expo-router                               | 58.0.34 |
| firebase                                  | 12.19.0 |
| react-native-purchases                    | 12.1.0  |
| react-native-google-mobile-ads            | 17.5.0  |
| @react-native-google-signin/google-signin | 17.0.0  |
| zustand                                   | 5.1.0   |
| i18next                                   | 27.2.10 |
| typescript                                | 6.0.3   |
| expo-notifications                        | 58.1.11 |
| expo-store-review                         | 58.0.3  |
| @expo-google-fonts/baloo-2                | 0.4.2   |
| @expo-google-fonts/nunito                 | 0.4.2   |
| jest-expo                                 | 58.0.16 |
