# Minecraft browser implementation plan

Updated: 2026-10-09 (Asia/Tokyo). This is an implementation work log, not a claim of complete Java 1.18 parity.

## Target and boundaries

- UI and control organization: Legacy Console Edition inspired menus, category crafting, controller hints, world management. No particular console platform update was supplied; this is an independent web interface, not an official port.
- Gameplay target: **Java Edition 1.18 initial release**, including systems that existed before 1.18. Do not silently import 1.18.1/1.18.2, Bedrock, or later content.
- Priority: playable connected loop, save integrity, rule fidelity, content coverage, presentation. Stage A alone does not satisfy the whole request.
- No production deployment, paid service, account authentication, store simulation, or external game iframe.
- Current generator `azuret-java118-v1` and save schema `1` are project formats. Vanilla seed, Anvil save, network protocol, and pixel/audio compatibility are separate unsupported claims.

## Existing project findings

- App Router pages: `src/app/[locale]/minecraft/page.tsx` and `play/page.tsx`; title and play client files were already present as uncommitted user work. Page wrappers contain unrelated SEO changes and must be preserved.
- Stack: Next.js, React, TypeScript, existing Three.js dependency. `npm run dev` uses `server.ts`; `npm run build`, `npm run lint`, and `npm test` are declared in `package.json`. Type check: `npx tsc --noEmit`.
- Existing Minecraft code under `src/lib/minecraft-switch` includes texture drawing, physics, inventory, crafting, survival, tile entities, mobs, dimensions, redstone, fluids and legacy persistence. A module's existence does not mean it was connected to the previous play page; the previous page displayed a CSS sky and disconnected HUD.
- No applicable `AGENTS.md` was found in the repository, source tree, or checked parent directories.
- Existing user changes outside the Minecraft implementation are retained. No dependency migration is required.
- The existing `/games` hub now has a localized `/minecraft` launch card. Its name, scope and local 1–2-player label are supplied in all 26 locales; unrelated game routes/counts are unchanged. Ordinary Japanese card-click → title → world list → existing-world launch passed in the corrected production build.

## Work stages

| Stage | Implementation sequence | Current gate |
|---|---|---|
| A | Attach actual world/session/renderer to existing route; create/list/rename/delete worlds; movement/mining/placing/inventory; persistent save/load | Ordinary browser title/create/play, movement, natural mining, placement, crafting, explicit save/reload and save/exit are verified. Rename and deletion cancellation survived reload. Final deletion, controller paths and broader save-failure cases remain unverified |
| B | Shared category/manual crafting transaction; chest/furnace progression; survival and entity interaction; approximate 1.18 terrain and lighting | Ordinary Survival progression verified through natural wood, shared crafting, wooden/stone tools and furnace processing/reload. Latest normal cow combat yielded meat/leather/XP; eating reduced beef3→2 and restored hunger17→20, followed by health recovery. Creative chest retention/reload passed separately. Finished Survival shelter and complete broader survival acceptance remain open |
| C | Complete dimensions, progression, redstone/fluid interactions, missing content, controller and local split screen | Open: see parity matrix; old disconnected modules are not counted as complete |
| D | Versioned reference comparisons, regression, controller hardware, ten-minute operation, performance and resource disposal | Latest candidate passed 245 tests (one diagnostic skipped), TypeScript/Lint and full build (528 pages,49-second compilation). Its 614-active-second browser run exercised walking/jumping/mining/placement/chunk travel but **performance failed**: maximum frame2794ms and53891ms simulation catch-up discarded. The new chest retained16 planks through explicit save/page-reload with position/time/weather/inventory restored. Hardware controller checks remain unperformed |

## Architecture and data protection

- `ConsoleMenu` owns title/world management; `SettingsPanel` persists presentation/input preferences separately from world rules.
- `ConsoleSession` advances game state at a 50 ms tick. React renders menus and sampled HUD state; `VoxelRenderer` owns GPU objects and chunk meshes.
- `Java118World` uses deterministic seed/coordinate-derived generation and a separate edit map. Chunk load order and unrelated gameplay random calls must not affect generated terrain.
- `BrowserWorldStore` uses a separate IndexedDB database (`azuret-minecraft-java118`) so old incompatible saves remain untouched. Metadata, snapshots and backups commit through one transaction. Success is reported only after transaction completion.
- Players, inventory metadata, edits, tile entities, time/weather and supported entities must round-trip. Content not actually simulated must not be advertised simply because the schema has a field.
- Persist before leaving the game; use periodic autosaves during play. Pause/error recovery must preserve the current session when saving fails.
- The 647-active-second Creative run exposed a save/reload blocker: completed-save feedback was followed by `Invalid fluid snapshot` on reload. Unified save/restore validation recovered that exact retained world. New explicit save/page-reloads retained the old chest32 and latest-run chest16, along with observed position/inventory/time/weather. After-fix614-second performance still failed due to long pauses; the original save failure remains in the verification history.
- Explicit save-and-quit now uses `ConsoleSession.saveAndExit()` and an exit-only guard. Resume, simulation, inventory/drop/use/crafting, mode changes, local-player changes and dimension travel freeze until the final write commits. A write failure releases the guard while retaining live state; a successful write keeps the source frozen until routing. Ordinary autosaves remain interactive, and an already-running autosave is followed by the latest snapshot before exit.
- `ConsoleGame` uses the existing `useLayoutConfig().setFullscreen` lifecycle to hide shared navigation/footer during play and restore them after cleanup. No shared navigation component was changed. This removes the normal lobby shortcut that bypassed save-and-quit; browser Back and other external/client navigation still have no guaranteed final save. `beforeunload` alone does not cover client-side routing, and no unconfirmed cleanup save is presented as a committed save.

## Latest stabilization changes

- Crafting UI follow-up: replace the dropdown/vertical recipe list with seven icon tabs, horizontal recipe families, up/down material variants, lower-left ingredient/output preview, lower-right inventory and contextual footer. `C` / controller `X` opens hand crafting (2×2); only using a placed workbench opens table crafting (3×3). Both category and classic modes use the existing transactional recipe engine. Unavailable recipes remain inspectable with red missing-material cells. UI input is isolated from gameplay; materials in the manual grid return on mode switch/exit. `crafting-menu.test.ts` checks every displayed preview against the shared engine, hand/table restrictions, repeated ingredient availability and old shortcut migration. An invalid four-column netherite recipe discovered by this test was corrected to the 1.18 shapeless 4 scrap + 4 gold recipe using the inspected R18 data. Follow-up browser evidence and remaining visual differences are in the new verification section.

- The241-test/7.5-second-build result applies to the earlier cache/save-recovery/launch-card checkpoint. The subsequent combat candidate passed245 tests, TypeScript/Lint and a full49-second-compilation build. Ordinary cow loot, eating and health recovery are now browser-verified; a finished Survival shelter remains unverified.
- The combat correction separates panic movement from the older wandering AI, which had overwritten the escape speed on the next tick. Shared mob dimensions constrain rendered body parts and targeting consistently, including child size/yaw; hurt tint is connected. Seventeen focused tests passed and are included in the245-test full pass. Latest ordinary Survival cow attacks on stepped terrain showed hurt tint, death and raw beef3/leather1/XP1 pickup without grants or teleports. This remains an approximate model/AI and does not verify all combat rules; food use and shelter remain separate.
- High-altitude rendering: flying above the per-frame vertical cutoff previously removed terrain whose height map lay below that cutoff. `renderer.ts` now chooses each chunk's lower mesh bound as the smaller of the focus cutoff and the lowest nonempty surface minus one, clamped to the dimension minimum. Empty End/Overworld chunks are skipped, and underground cutoff behavior remains. `renderer-height.test.ts`: **3 passed**, including generated ground at camera Y145/320/500, slopes and empty island-edge columns. Earlier browser descent showed ground; comprehensive clear-weather high-altitude viewing is unverified. The latest614-second performance run did not verify flying and still showed multi-second pauses.
- Creative selection: `session.creativeItem` now requests `getMaxStackSize(item)` rather than 64 of every item. Tools add one, blocks up to 64 and empty buckets up to 16. Full inventories and partially filled stacks preserve existing contents. The category recipe filter also distinguishes actual sticks from unsupported carrot-on-a-stick riding without removing building recipes. `creative-catalog.test.ts`: **4 passed**.
- Save-exit race: delayed persistence previously allowed resume or inventory/mode changes after the snapshot but before route departure, losing those later changes. `session-exit.test.ts`: **3 passed**, covering mutation freeze through commit, failure/retry with preserved inventory, and interactive autosave followed by a fresh final snapshot. The UI presents an exit-in-progress screen, and periodic autosave does not enqueue redundant saves while exit/travel is busy.
- Final candidate checks are recorded: 245 tests passed, one diagnostic profile skipped, TypeScript/Lint passed, and the complete production build passed. The browser completed 614 active seconds, but measured multi-second pauses still fail performance acceptance. Ordinary food use and subsequent Survival save/reload passed; a finished shelter remains unverified. Internal fixtures and browser observations are distinguished in `verification.md` and `artifacts/browser-long-run.md`.

## References actually inspected

1. [Official Java 1.18 release notes](https://feedback.minecraft.net/hc/en-us/articles/4415128577293-Minecraft-Java-Edition-1-18), read 2026-10-09: generation changes, dimensions of the Overworld, ore height rules, caves/aquifers, underground biomes, block-light-zero hostile spawn condition. These notes do not specify the complete pre-1.18 gameplay rules.
2. [PrismarineJS 1.18 recipes](https://github.com/PrismarineJS/minecraft-data/blob/master/data/pc/1.18/recipes.json) and [1.18 items](https://github.com/PrismarineJS/minecraft-data/blob/master/data/pc/1.18/items.json), fetched 2026-10-09. Eight initial crafting patterns and result counts were extracted to `artifacts/reference-initial-recipes.json`; this is a narrow factual comparison, not an audit of every recipe. Fetch used `master` paths, not a pinned historical commit. No full database or library dependency was added.
3. [PrismarineJS README licensing statement](https://github.com/PrismarineJS/minecraft-data#license), read 2026-10-09: project declares MIT and notes provenance caveats for some extracted data. No original Minecraft texture, audio or game binary was downloaded from this source.
4. Existing project rules are useful implementation inputs but not independent proof of 1.18 correctness. Unverified baseline rules remain marked in the matrix.
5. [PrismarineJS data version mapping](https://github.com/PrismarineJS/minecraft-data/blob/master/data/dataPaths.json), fetched 2026-10-09: `pc["1.18"].foods` explicitly points to `pc/1.17`. The upstream-mapped [food nutrition data](https://github.com/PrismarineJS/minecraft-data/blob/master/data/pc/1.17/foods.json) was fetched to `artifacts/reference-foods-1.18.json`. This mapping is recorded explicitly; it does not authorize mixing another gameplay version. Nutrition data does not establish golden-apple effects or natural-healing timings.
6. [Official Java 1.18 version manifest](https://piston-meta.mojang.com/v1/packages/7367ea8b7cad7c7830192441bb2846be0d2ceeac/1.18.json), official server artifact SHA-1 `3cf24a8694aca6267883b17d934efacc5e44440d` and official mappings SHA-1 `a8fe854e35a69df7289d3f03fc0821f6363f2238` were inspected read-only by the persistence/survival implementation task on 2026-10-09. Independently expressed food, exhaustion, healing, effect and use-duration observations are recorded in `artifacts/reference-survival-1.18.json`. Binaries, mappings and JVM instruction listings remain only in ignored local cache, not distributed with the implementation. This is a narrow rules comparison, not execution of the original game, seed equality testing, or a full survival audit.
7. The same verified 1.18 archive's built-in recipe/loot JSON was inspected for flint and steel, gravel, oak/dark-oak leaves and four food animals. Selected factual observations are recorded in `artifacts/reference-progression-1.18.json`; no entire loot tables are redistributed. This comparison does not cover full Fortune/Looting distributions, explosion decay, automatic leaf decay or the complete loot catalogue.

## Assets and license audit

| Material | Inspected source | Decision / remaining limits |
|---|---|---|
| Three.js | Installed `node_modules/three/LICENSE`: MIT | Reuse existing dependency; retain its notices |
| Next.js | Installed `node_modules/next/license.md`: MIT | Reuse framework; retain its notices |
| React | Installed `node_modules/react/LICENSE`: MIT | Reuse framework; retain its notices |
| Block textures | Existing `tex-atlas-assembly.ts` and `tex-draw-*` draw canvas pixels procedurally | Reuse repository code; no new official bitmap imports. Full historical provenance of every pre-existing line has not been independently audited |
| Menu background / lettering | New CSS geometry and installed system monospace fonts | Original CSS, no extracted panorama or official logo asset. Existing unrelated panorama files remain untouched |
| Effects audio | Runtime synthesized effects where connected | Approximate sound, no official audio imported |
| Minecraft marks | Descriptive title and explicit unofficial statement | No Mojang startup screen, fake store, purchase or platform authentication flow |

## Resuming safely

Read `parity-matrix.md` and `verification.md`, inspect current Git status, reproduce the highest-priority incomplete acceptance path, then fix and rerun its relevant tests. Expand Stage C only after save/input blockers are resolved. Do not infer browser success from unit tests or a passing build; do not overwrite unrelated user edits. The pending acceptance list is work still required, not a promise of unattended background execution.


## Craft / Inventory consolidation — 2026-10-09

The follow-up request expands the earlier Craft-only correction to Inventory, containers, Creative selection and their input model. Reuse the existing session/inventory/recipes and persistence; no route, engine or save-schema replacement.

Implemented: compact beveled panels; portrait with vertical equipment slots; 27 storage slots plus separated nine-slot hotbar; Java 1.18 offhand adaptation; horizontal recipe families and material variants; separate hand/table contexts and classic grids; shared A/all, X/half-or-one, Y/quick-move, description and drop actions; keyboard hotbar swaps; controller ownership/deadzone/repeat/held-button priming; Creative category selection; chest and furnace transfer/output; cursor metadata and item icons using original procedural atlas/SVG. Menu close resumes with input suppression rather than forcing another pause screen.

References actually viewed during this follow-up:
- [Xbox One inventory screenshot, MobyGames](https://www.mobygames.com/game/68616/minecraft-playstation-4-edition/screenshots/xbox-one/813283/), including the full-size linked image: armor column and portrait above the 27+9 slots. The page's product title is ambiguous but the capture is explicitly labeled Xbox One; exact title update is unknown.
- [Xbox 360 beta screenshots](https://digiex.net/threads/minecraft-reloaded-xbox-360-beta-screenshots.10416/), attachment `minecraft-reloaded-360-14-jpg.8752`: A Take all, B Exit, X Take half, Y Quick move, RB What's this, and tutorial text about placing one. Beta evidence is used only for these visible operations, not as an exact later-TU baseline.
- [Xbox 360 crafting capture](https://articles.gamerheadquarters.com/images/screenshots/minecraft/mine2.jpg): seven tabs, horizontal families/vertical variants, red missing ingredients and lower-right inventory; torch/TNT in Tools. Pixels were viewed, not bundled as application assets.
- A TrueAchievements Creative image request encountered its security-verification page. That image was **not inspected** and is not evidence. Creative grouping is an adaptation to the implemented catalogue, not certified exact TU parity.

No original Minecraft artwork/font/audio was imported. The existing procedural texture code and new pixel SVGs are used; the player portrait is a simplified original drawing. Independent exact title-update visual/behavior comparison, real controller testing and all pre-existing game completeness gaps remain in the parity matrix.
