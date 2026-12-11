# Simulation phase profile and correction

2026-10-09. Host: Windows x64, Node v22.14.0, 12th Gen Intel Core i7-12700. This is an **internal Node fixture**, not browser FPS, ordinary UI survival progression, or ten-minute gameplay evidence. `session-profile.test.ts` is skipped unless `MINECRAFT_PROFILE=1`; it loads 49 actual generated chunks for seed `console-survival-118`, Survival/Normal, position `(0.5, 95, -0.9)`, day time 1675, then times phase wrappers around idle simulation ticks. It grants no items. Terrain is fixed; incidental mob randomness is not pinned. Timing wrappers add some overhead. No FPS threshold assertion is used.

Reproduction in PowerShell (the repository cache avoids Windows sandbox temporary-file rename errors):

```powershell
$env:TEMP=(Resolve-Path node_modules/.cache/minecraft-test-temp).Path
$env:TMP=$env:TEMP
$env:MINECRAFT_PROFILE='1'
$env:MINECRAFT_PROFILE_TICKS='300'
npx vitest run src/lib/minecraft-console/__tests__/session-profile.test.ts
```

| Phase | Before, 300 ticks | After, 300 ticks |
|---|---:|---:|
| Whole simulation total | 42515.29 ms | 377.52 ms |
| Slowest simulation tick | 458.19 ms | 27.89 ms |
| Fluid phase total | 41579.10 ms | 279.61 ms |
| Slowest fluid call | 457.95 ms | 4.09 ms |
| Queued fluid work after run | 36580 | 2292 |

Evidence: `session-profile-300-before.log`, `session-profile-300-after.log`. Initial ten-tick evidence in `session-profile-before.log` did not reproduce the accumulating slowdown; extending the same fixture exposed fluid work growth. The initial before fixture was stopped once while investigating buffered output; the retained 300-tick before log is a later fully completed run. A first fixture attempt used a nonexistent position accessor and failed; it was corrected before these successful measurements.

Cause: every neighboring cell notification scanned the whole queue for an exact-tick duplicate; every simulation tick sorted/scanned the complete queue, including solid and empty cells. Repeated updates accumulated for the same fluid positions.

Correction: a minimum heap selects due work; a map coalesces each position at its earliest deadline; nonfluid notifications clear obsolete levels without adding no-op work. Unloaded work is held by chunk, retained in snapshots, and resumed when that chunk returns. Per-tick processing still has a budget. The scheduler accepts old duplicate entries and preserves the earliest deadline when reading them. This changes the independent engine's scheduling to avoid repeated work; full vanilla liquid tick parity is still not claimed.

Regression evidence: `fluid-scheduling.test.ts` (4 cases) and the existing `world-systems.test.ts` (9 cases), 13 passed. Checks cover deadlines, repeated notifications, water replacing lava, unloaded work persistence, active work continuing, legacy pending queues, flow, drainage and interactions. Scoped ESLint passed. Browser measurements after the correction are tracked separately in `../verification.md`.
