# Final production browser long-run record

Date: 2026-10-09, Asia/Tokyo. **The latest 245-test production candidate completed 614 active seconds of ordinary play and retained its new underground chest through explicit save/page-reload, but performance still failed: maximum frame time was 2.794 seconds.** The formerly unreadable long-travel world had already recovered in the preceding corrected build, with its original chest and inventory retained. The earlier 647-active-second run's save failure and measurements remain below as before-fix history; they are not substituted for the latest run.

## Latest candidate: after-fix 614-second run

Candidate: the full build with 49-second compilation, 528 generated pages and successful postbuild, following 245 passing tests, one diagnostic skip, TypeScript and Lint. It includes the cache/save-validation and mob combat corrections. Source stayed fixed during measurement, with no heavy build/test commands running alongside the browser. The same Performance world was used in the same Windows / in-app Chromium / RTX3070 environment, at 1280×720, FOV 75, render distance 3 and Fast quality.

The root walked, jumped, mined shafts through naturally generated underground blocks, placed torches and built plank pillars to return upward. A second shaft and return passed approximately Y58–Y72. Flying was **not verified** in this run. A new chest was placed near `(-0.4,68,-59.9)` and received 16 planks, leaving 16 carried. These are ordinary Creative controls and inventory operations, not Survival acquisition.

After the run, explicit save reached the actual saved status. A page reload restored the same position, world time 11435 and clear weather, with carried planks16/chest64/torch64/diamond pickaxe1. Resuming and using the new chest showed its 16 planks intact. Screenshot: `browser-postfix-chest-after-reload.jpg`; its time11440 is the later chest-open state after resuming, not the initial restored timestamp. Console inspection reported no error logs, with only existing AppCheck/GoogleSync cloud warnings. This verifies the observed fields and container through a new save cycle; it is not a complete audit of every saved entity or ongoing process.

Raw DOM diagnostics: [`browser-postfix-long-run.json`](browser-postfix-long-run.json). The last record's label says 613 seconds, but its actual `activeSeconds` value is 614; this record uses the measured value. Durations below are milliseconds except active seconds. Mean is cumulative; p95 is the current window of up to 12,000 frames, not a full-run percentile.

| Phase | Active seconds | Mean | p95 | Session max | Heap MiB | Loaded chunks | Geometries |
|---|---:|---:|---:|---:|---:|---:|---:|
| Northward walking/jumping |94|9.12|53|2036|214|47|112|
| Mined shaft / plank return |239|14.79|67|2736|514|49|145|
| Underground mining at Y58 |331|15.98|80|2794|309|49|160|
| Second shaft / return at Y72 |520|10.92|47|2794|161|49|154|
| Return toward southern slope |590|9.96|8|2794|632|42|194|
| Final underground chest |614|9.94|9|2794|109|49|198|

Final totals: 649 elapsed seconds, 614 active seconds, 61,774 active frames and 4,489 frames above 50 ms. Maximum simulation tick 128 ms, draw CPU 102 ms, mesh 266 ms and generation 46 ms. Final scene: 49 loaded chunks, 198 geometries and 173,582 triangles. The frame catch-up cap discarded 53,891 ms of simulation time. Heap samples ranged 109–632 MiB with collection-related drops; they do not prove leak-free operation.

**Performance acceptance remains failed.** A 9.94 ms mean and 9 ms final-window p95 do not erase the 2.794-second maximum, earlier p95 values up to 80 ms, or discarded simulation time. The corrections did not eliminate long pauses in this run. Before/after routes and game states differ, so these observations do not establish a controlled percentage improvement or the precise cause of every stall. No constant 60 FPS, absence of freezes, full real-time simulation during stalls, or leak-free claim is made.

## Earlier before-cache-fix run: build and environment

- Tested build: exit0, 28.2-second compilation, TypeScript passed, 528 pages generated, postbuild completed. The immutable checkpoint output is `build-before-redstone-cache-fix.log`; `build-final.log` can be replaced by the later corrected candidate.
- Production command: `$env:NODE_ENV='production'; $env:PORT='3006'; npm run start`. Server reported `Ready on http://localhost:3006`; local `/minecraft` returned HTTP200.
- Browser operated by the root implementation task: Codex in-app Chromium, 1280×720, FOV 75, render distance 3, Fast quality. Fresh diagnostics confirmed `ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002488) Direct3D11 vs_5_0 ps_5_0, D3D11)`.
- World: `検証 Performance 118`, id `f6942f8e-80b2-4e23-b672-fbdb8ff50ca9`, seed `console-performance-118`, Creative/Normal. Creative item selection is ordinary game UI testing, not evidence of Survival acquisition.
- Resume point from the previous saved run: approximately `(1969.7,145.2,-301.6)`, flying. The earlier chest near `(0.5,88,0.5)` contains 32 planks; the expected carried stacks are planks32/chest64/torch64. These are the comparison baseline, not a new verification result.

## Method

Use normal keyboard/menu/slot controls. Read the visible F3 diagnostics from its DOM text; do not inject hidden game state, move the player through internal APIs, or grant test items. Hold keys for at most 15–20 seconds per browser command and verify the next visible state. Capture visible terrain looking downward from high altitude, descend and check continued ground rendering, travel between chunks, mine/place blocks, return to the known chest, save and reload to compare contents.

Record elapsed wall time and active gameplay time separately. Frame mean is cumulative over active frames; p95 is the current rolling frame sample window; maxima are session maxima. Heap values, where exposed by Chromium, are samples affected by garbage collection and do not independently prove a leak or its absence. Geometry/triangle counts and terrain screenshots qualify whether performance samples include the intended scene.

## Observed ordinary operations

- Continued the saved world, descended from high altitude and observed ground on screen at approximately Y106. The rain/fog-darkened `browser-final-high-flight.jpg` does not by itself establish the high-altitude fix; `browser-mountain-flight.jpg` shows the actual mountain scene during travel. Exact high-altitude visibility in clear weather remains a separate visual check.
- Travelled from X≈1969 toward the origin across many loaded/unloaded chunks and returned to the original chest. Opened it through the normal interface and observed its 32 planks still present. Image: `browser-chest-after-travel.jpg`. **Travel retention passed, but the subsequent explicit save/page-reload failed before gameplay loaded. This is not a successful chest save round trip.**
- Selected a diamond pickaxe from the normal Creative catalogue and received one, rather than an invalid 64-item tool stack.
- On the surface, used Z mining and F placement to remove a block, place planks, mine the placed planks and place them again. These were ordinary input controls, without injected item/terrain/position state. Creative supplies are not evidence of Survival resource acquisition.
- Paused after 647 active seconds / 673 elapsed seconds. Image: `browser-long-run-paused.jpg`. The period contains actual movement, chunk travel, mining, placement and container operations; it is not merely an idle wall-clock wait.

## Samples and performance result

Raw visible diagnostics: [`browser-long-run-samples-before-cache-fix.json`](browser-long-run-samples-before-cache-fix.json). All durations below are milliseconds except active seconds. Mean is cumulative; p95 uses the most recent up to 12,000 frame samples. The final row is a paused snapshot of the completed active interval.

| Phase | Active seconds | Mean | p95 | Session max | Heap MiB | Loaded chunks | Geometries |
|---|---:|---:|---:|---:|---:|---:|---:|
| Descent/return |90|11.94|28|1908|323|49|138|
| Return near X1200 |164|17.12|44|2458|129|42|121|
| Return near X1000 |224|20.59|47|2458|434|49|187|
| Mountain ascent |328|25.02|69|2974|322|49|249|
| Return / sprint key held |384|22.62|69|2974|263|42|210|
| Return near X400 |452|20.20|61|2974|318|49|254|
| Near original X |524|15.91|17|3194|444|42|347|
| Final paused |647|12.36|25|3194|297|49|452|

Final totals: 52,336 active frames; 1,119 frames above 50 ms; maximum tick 152 ms, draw CPU 105 ms, chunk mesh 197 ms and generation 80 ms; 222,784 triangles. The catch-up cap discarded 59,408 ms of simulation time during long frames. A low average therefore does not mean smooth play or real-time simulation through stalls.

The raw phase name `fast-return` identifies an interval using Control+A; no movement-speed comparison established that strafing became faster. It is not evidence of sprint-speed fidelity.

The operator also observed transient heap samples from 119 to 844 MiB before collection, followed by lower values. The saved samples above vary 129–444 MiB and finish at 297 MiB. Garbage-collection variation and a single run do not prove either an absence or presence of a persistent memory leak. Geometry count growth and retained world edits also require further isolation.

**Performance remains unsatisfactory:** the 3.194-second maximum and discarded simulation time fail the intended smooth-play acceptance. No constant 60 FPS, absence of freezes, or leak-free claim is made.

## Discovered follow-up

Read-only review during the run found redstone power-zero records accumulating for ordinary non-circuit blocks, inflating cache/snapshot state. A source correction removes useless zero entries, filters legacy records and avoids JSON copying in redstone serialization. Its causal contribution to the observed periodic stalls has not yet been measured. It is not present in the production bundle measured above; targeted/full tests, a rebuilt server and a separate after-fix measurement are required.

The reload failure exposed inconsistent fluid-queue validation: saving accepted a snapshot whose pending updates exceeded 100,000, but restore rejected that same saved queue. The persistence implementation task unified content validation and removed the conflicting restore-only limits while retaining the store's general size bounds. The source regression saves/loads a generated queue of 100,001 entries; that checkpoint's full suite passed 241 tests, followed by the latest combat candidate's 245-test pass. Browser recovery of the exact retained world and a fresh save/reload are verified below.

## Corrected-build recovery checkpoint

The complete rebuilt candidate (7.5-second compilation, 528 pages, successful postbuild) contains the redstone/cache, fluid validation and launch-card fixes. Through the ordinary Japanese `/games` interface, the root clicked the new LOCAL Minecraft card, reached the title and world list, and reopened the **same** previously failing world id. No world deletion/recreation, database reset, item grants or hidden-state mutation was used.

Recovered state visibly showed approximately `(3.1,89,-0.3)`, time 203, rain, carried planks32/chest64/torch64/diamond pickaxe1. With ordinary keyboard movement/view/use, the root reopened the original chest and observed its 32 planks. Screenshot: `browser-fluid-recovery-chest.jpg`.

The root then explicitly saved, waited for the saved status and reloaded the page. The same world reopened at approximately `(0.8,89,-0.3)`, time 232, rain, with the same carried stacks. Resuming and using the original chest again visibly showed its 32 planks; saving and quitting then returned to the title. This verifies recovery plus a new browser save/reload cycle for these observed fields. After-fix ten-minute performance and every possible saved entity/facility field remain separate checks.

## Tool limitation

The Console-menu subagent could not attach to the root's browser: its CUA inventory returned no browsers, while the root could enumerate the live in-app browser and tab. Browser operation was therefore transferred to the root; the subagent maintains this record from the root's observed evidence. The server remained available. This limitation did not produce a game mutation, completed measurement, or claimed screenshot.

## Separate Survival return checkpoint

Before stopping the pre-cache-fix production server, the root also reopened the independent Survival world. Through ordinary mining/placement it collected three further natural stone blocks and used 12 dirt, four previously smelted stone and three cobblestone to climb from approximately Y74 to Y93 by jumping and placing blocks. It removed the grass at the exit and jumped to the surface at approximately `(7.4,95,-6.4)`, then saved and exited to the title. Image: `browser-survival-surface-return.jpg`. This proves movement/mining/placement in that Survival checkpoint; food and shelter had not yet been tested then. Later food evidence is recorded below.

## Corrected-build Survival input/damage checkpoint

The root harvested four further natural oak logs, changed sprint from left Control to R through the ordinary settings screen, then used R+W+Space to run and jump. The route included forest near `(51,82,8)` and coast near `(136,66,11)`. Hunger visibly decreased from 20 to 16. This confirms the remapping affects gameplay and movement consumes hunger; no timed sprint-speed comparison was made.

During nighttime rain (observed world time16410), mob damage reduced health to0 and caused death with an empty hotbar. Screenshot: `browser-survival-death.jpg`. Respawn returned to `(0.5,95,0.5)` with empty inventory, health20 and hunger20. This verifies that observed damage/death/respawn path, not recovery of the dropped items, every keepInventory variant, bed respawn safety or XP behavior. Player combat and food were still under investigation at that checkpoint; later results follow below.

## Latest candidate Survival animal combat

On the 245-test candidate, the root attacked a naturally encountered cow using arrow-key aim and Z, climbing stepped terrain with W+Space. At approximately `(-6.8,101,24.7)`, world time510/rain, hurt-red feedback and the animal's death were observed; pickup yielded raw beef3, leather1 and displayed experience1. No item grant, mode change, teleport or internal-state control was used. `browser-survival-animal-loot.jpg` captures the paused scene; the reported stack/experience counts came from the root's ordinary interface observation, not a claim that the obscured screenshot alone proves every count.

This verifies one ordinary animal attack/damage/drop/pickup path after the combat corrections. It does not establish all species, exact Java attack timing, shield/projectile behavior or full combat fidelity. Food consumption was subsequently verified below; a completed Survival shelter is still pending.

## Latest candidate Survival food and recovery

Using the three naturally looted raw beef, the root ran/jumped with R+W+Space for14 seconds until the ordinary HUD showed hunger17 and health18.6667. Selecting slot3 and holding F for2200ms consumed one beef: stack3→2, hunger17→20, and health18.9667 at approximately `(-1.5,96,127.7)`, world time860/rain. Later, at time1600/clear weather, health reached20. No item grants or mode change were used.

Image: `browser-survival-food-consumed.jpg`. The pause overlay obscures some HUD details; stack and health/hunger values were read from the rendered interface's DOM during normal play, not inferred from the image alone. This verifies resource consumption, eating and subsequent health recovery in the actual Survival interface. A completed shelter remains pending, and this single food path does not establish every food/status-effect rule.

## Final Survival crafting/save checkpoint

The root harvested further natural logs, converted three logs into12 planks and crafted another workbench, leaving8 planks. It placed the workbench near `(-4.7,94,130.3)`. This was additional ordinary resource gathering/crafting/placement; **a finished shelter was not built or verified**.

After explicit save and page reload, the observed state matched position `(-4.7,94,130.3)`, world time2010/clear, health20, hunger19, displayed experience1, and inventory dirt10/leather1/raw beef2/sapling1/planks8/log1. Resuming and using the placed workbench opened its3×3/category crafting interface; its later open-state time was2014. Evidence: `browser-survival-food-table-after-reload.txt` and `browser-survival-food-table-after-reload.jpg`, both inspected. Final save-and-quit returned to the title.

The playable scope is therefore supported by ordinary gathering, crafting, tool/furnace use, animal combat/food consumption, placement and multiple save/reload observations. This is still not completion of the full requested game or all acceptance conditions: finished Survival shelter, smooth long-run performance, hardware controllers/split screen, original seed/save/protocol compatibility and the unfinished content in the parity matrix remain outstanding. No background work is implied by this record.
