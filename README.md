# Foldly: Paper Fold Puzzle

Android-only paper-folding logic puzzle (Expo, React Native). Fold a gridded sheet along its
creases, punch through every layer at once, and make the unfolded hole pattern match the target
in as few punches as the level allows.

Status: **Phase 0 (engine and calibration)**. There is no UI yet.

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

See `docs/DECISIONS.md` for every deviation from the spec.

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
| jest-expo                                 | 58.0.16 |
