# Phase 0 calibration (levels 1–300)

Output of `yarn calibrate 300` on 2026-12-04 (seeded, identical on every run). Par = minimal total
actions (folds + punches). "Hint nodes" = solver nodes to solve the level from the start with no
fold limit (budget 300,000).

| Levels  | Grids         | Par (min / median / max) | Folds in par | Punch cap | Target holes (median / max) | Hint nodes (median / p90 / max) |
| ------- | ------------- | ------------------------ | ------------ | --------- | --------------------------- | ------------------------------- |
| 1–5     | 3×3, 3×4, 4×4 | 2 / 2 / 2                | 1            | 1         | 2 / 2                       | 11 / 24 / 24                    |
| 6–20    | 4×4, 4×5, 5×5 | 3 / 3 / 4                | 1–2          | 1–3       | 4 / 6                       | 34 / 129 / 290                  |
| 21–60   | 5×5, 5×6, 6×6 | 4 / 5 / 7                | 1–4          | 1–5       | 6 / 14                      | 354 / 1,871 / 4,433             |
| 61–150  | 6×6, 6×7, 7×7 | 5 / 6 / 8                | 1–5          | 2–6       | 9 / 19                      | 1,665 / 21,520 / 66,208         |
| 151–300 | 7×7, 7×8, 8×8 | 6 / 8 / 9                | 1–6          | 2–7       | 15 / 28                     | 31,482 / 152,256 / 266,940      |

- All 300 levels re-verified solvable within their cap; every hint search from the start solved.
- Seed attempts: median 1–5 per band; one fallback to a conservative config (band 151–300).
- Repeated targets: 4 levels re-seeded so every target is unique up to mirror images and turns
  (10, 12, 14 in band 6–20; 76 in band 61–150). See DECISIONS row 44.
- Generation time per level: median 1–638 ms, max 14.9 s (desktop Node, run alongside the test
  suite); full set ≈ 4.0 min.
- Par plateaus at 8–9 in 151–300: harder targets mostly exceed the 300k node budget and get
  rejected, because a level must stay hintable on a phone.
