# Minecraft implementation verification

## Inventory/Craft consolidation (2026-10-09, latest follow-up)

This supersedes the earlier Craft-only layout and does not certify exact Console title-update parity. The user's open world `275271f7-a3b9-4162-8a98-6d06147f8a3d` was explicitly saved through the existing menu before local server replacement. Gameplay tests used the separate existing QA worlds, not the user's inventory.

### Automated checks

- `npm test`: **259 passed, one opt-in diagnostic profile skipped**, including nine new internal container tests. Log: [inventory-ui-tests.log](artifacts/inventory-ui-tests.log). Fixtures cover odd-stack half/one placement, merge/overflow with an independent cursor, damaged/enchanted transfers, equipment validation, furnace routing/output/XP, classic-result cursor capacity/atomicity, dropping exact quantities, two-player ownership, and Creative limits/tool durability. These are internal API tests, not controller or browser E2E.
- The pre-existing progression test initially expected furnace output to appear directly in inventory; it failed after the intentional output-to-cursor change. It now asserts the exact cursor stack, places it into a normal empty slot, asserts an empty cursor and the original inventory count, then continues the same progression assertions. No material-count assertion was removed or weakened.
- `npx tsc --noEmit --pretty false`: passed; [typecheck log](artifacts/inventory-ui-typecheck.log). `npm run lint`: exit0,24 existing warnings outside this change. Final scoped Minecraft lint: exit0 with no warnings, [log](artifacts/inventory-ui-lint.log).
- `npm run build`: passed,528 pages; [build log](artifacts/inventory-ui-build.log). The site's robots/sitemap bytes were backed up and restored after postbuild, with matching [hashes](artifacts/inventory-ui-public-restoration.json). No production deployment or new dependency.

### Ordinary browser operations

Environment: Windows, Codex in-app Chromium browser, localhost:3006 production server. Desktop viewport1280×720 and narrow375×812. Existing procedural textures and original SVG icons; no reference-image assets imported. Physical gamepads were unavailable.

1. **Survival Inventory**, world `3c6b3d35-aca6-4085-ba1f-1810222166e9`: dirt10 -> X took5 -> X placed1 in storage -> remaining4 merged into dirt5 -> Y returned storage1 to hotbar, ending at10 with an empty cursor. The new compact panel exposes vertical armor slots, portrait, offhand,27 storage slots and9 hotbar slots. Opening and closing did not mine the targeted workbench.
2. **Category vs classic**, same Survival world: C opened hand2×2. Category Stick consumed planks5->3 and increased sticks6->10. V opened classic2×2; ordinary right-click placed one plank into each of two cells, result click held sticks4 on the cursor, which merged into sticks10->14, leaving one plank. Escape returned directly to gameplay. F-use of the physically targeted workbench opened3×3. This test uses previously harvested resources, no grants or mode change.
3. **Chest**, Creative QA world `f6942f8e-80b2-4e23-b672-fbdb8ff50ca9`: existing chest held16 planks, carried16. Y moved all carried planks into chest32; right-click took half and placed16 back in hotbar. Y moved the diamond pickaxe into chest and back to storage, then key4 exchanged it into hotbar4 with durability1561 retained.
4. **Creative**, same QA world: ordinary catalogue selections acquired furnace64, logs64 and coal64 for equipment UI testing. This is explicitly a Creative fixture, not Survival progression. Catalogue X on Stone acquired exactly one; placing it in hotbar7 and pressing V switched to portrait/equipment inventory with Stone1 preserved.
5. **Furnace**: placed the selected furnace in the world, opened it using F. Y routed logs64 to input and coal64 to fuel. Closed the menu to let simulation run, reopened to see logs62/coal63/charcoal2 and actual burn/progress values. Clicked output to cursor Charcoal2 and placed it in hotbar6. Saved successfully at position(-0.4,68,-59.9), time12519, clear. Reloading the final UI build preserved position/time and hotbar including Charcoal2. Reopening the furnace preserved logs62/coal63 and continued burn/progress state. [Screenshot](artifacts/inventory-ui-furnace-after-reload.jpg).
6. Browser warnings observed were the existing AppCheck/GoogleSync configuration warnings; no errors appeared in the inspected final-build console log. This is not an exhaustive long-session exception audit.

### Final layout and handoff checks

- Final production build compiled in15.8s and generated528 pages. The final local server session is96688 (`PORT=3006`, `NODE_ENV=production`); no external deployment.
- Returned to the Survival QA world after page reload: dirt10, sticks14, planks1, wooden pickaxe durability59, health20, hunger19, XP1 and position(-4.7,94,130.3) were retained.
- Final desktop and375×812 Inventory screenshots were inspected. At UI150%, Inventory fits without covering the guide. Crafting initially compressed its nine-slot column under CSS zoom; an explicit panel width fixes the observed overflow. The rebuilt150% Craft screen was inspected again with all nine slots inside the panel. UI size was restored to100% and the temporary viewport override removed.
- Used the placed workbench again on the final build, viewed category3×3 and classic3×3. Y moved the wooden pickaxe to storage and key8 returned it to hotbar while the classic screen stayed open; this confirms the earlier Y mode-switch collision is removed for keyboard input. Save-and-exit reached the title URL successfully.
- The user's original world was reloaded from its previously confirmed save and its new Inventory opened; no gameplay resources were changed there. QA/reference tabs were closed.
- Evidence: [Inventory](artifacts/inventory-ui-survival.jpg), [375px Inventory](artifacts/inventory-ui-mobile.jpg), [Inventory150%](artifacts/inventory-ui-scale150.jpg), [hand craft150%](artifacts/inventory-ui-craft-hand.jpg), [workbench category](artifacts/inventory-ui-craft-table.jpg), [workbench classic](artifacts/inventory-ui-classic-table.jpg), [Creative](artifacts/inventory-ui-creative.jpg), [furnace reload](artifacts/inventory-ui-furnace-after-reload.jpg). These images were captured from the running app, not generated mockups.

### Main changed files and local launch

- `src/components/minecraft-console/InventoryPanel.tsx`, `ContainerUI.module.css`: Inventory, Creative, chest and furnace presentation, measured viewport fit.
- `CraftingPanel.tsx` / `.module.css`: category and classic screens, hand/table contexts, recipe family/variant selection; explicit panel width fixes zoom compression of the nine-slot row.
- `ContainerSlot.tsx`, `ContainerChrome.tsx`, `useInventoryNavigation.ts`: common slots, carried stack/tooltip, contextual button guide and keyboard/controller navigation.
- `src/lib/minecraft-console/container-actions.ts`, `session.ts`, `src/lib/minecraft-switch/crafting/crafting-engine.ts`: transactional transfers, output-to-cursor, shared material consumption and metadata retention.
- `ItemIcon.tsx`, `src/lib/minecraft-console/item-icons.ts`: original SVG and cached procedural-atlas thumbnails. `container-actions.test.ts`: nine additional regression cases.

After `npm run build`, run in PowerShell:

```powershell
$env:NODE_ENV='production'
$env:PORT='3006'
npm run start
```

Open `http://localhost:3006/en/minecraft`. E opens Inventory; C opens hand crafting; right-click/F uses an aimed workbench; Escape closes a container back to gameplay and pauses during gameplay. In inventory, X/right-click takes half or places one, Y/Shift-click quick-moves,1–9 swaps hotbar, Q drops, I describes. In category crafting Q/E switches categories, arrows select recipe/variant, Enter crafts, V switches classic mode. Guide labels change with input device and selected slot.

### Limits and reproducible differences

- Containers pause the existing session. Reproduce: put fuel/input into a furnace and leave its window open; progress is frozen until closing it. This UI pass does not claim vanilla background simulation parity.
- Physical-pad input, analog cursor feel, hot-plug/reconnect, two-player menu isolation and Pointer Lock capture remain unverified on hardware. Ownership tests and keyboard fallback are not substitutes.
- An exact Console title update is not pinned; Creative grouping, the V/Back classic-mode switch and Java offhand are adaptations. Original fonts, exact button glyphs, animated skin preview, UI sounds, some item silhouettes and full recipe/content coverage are not exact reproductions.
- No new ten-minute performance run was conducted for this UI pass. Prior measured multi-second stalls remain unresolved in the records below. No60FPS or memory-leak-free claim.


## Crafting correction and browser verification (2026-10-09)

The previous audit is retained below as a before-fix record. The replacement now has seven icon categories, horizontal recipe families with up/down variants, a lower-left recipe grid/arrow/output, lower-right inventory, red missing-material cells, description toggle and a contextual footer. Hand crafting and workbench use are separate screens and recipe contexts. Artwork is original SVG/CSS; no reference-image pixels were imported.

### Checks actually run

- `npm test`: **250 passed, one opt-in profile skipped**; `artifacts/crafting-ui-tests.log`. Five new tests cover every displayed recipe preview against the shared engine, 2×2/table restrictions, repeated-material accounting, transactional resource consumption/return and old shortcut migration. These are internal fixtures, not E2E. The test initially failed on the existing impossible four-column netherite-ingot recipe; it now uses eight shapeless ingredients verified against [R18 recipes](https://raw.githubusercontent.com/PrismarineJS/minecraft-data/master/data/pc/1.18/recipes.json) and [item IDs](https://raw.githubusercontent.com/PrismarineJS/minecraft-data/master/data/pc/1.18/items.json). Extract: `artifacts/reference-netherite-recipe-1.18.json`. This does not audit every recipe against vanilla.
- `npx tsc --noEmit --pretty false`: exit0, including the final layout code; `artifacts/crafting-ui-typecheck.log`.
- `npm run lint`: exit0,24 pre-existing warnings; `artifacts/crafting-ui-full-lint.log`. Scoped Minecraft lint and final changed-component lint: no errors/warnings (`crafting-ui-lint.log`, `crafting-ui-final-lint.log`).
- `npm run build`: exit0,528 pages, final compilation6.4s; `artifacts/crafting-ui-build.log`. A sandboxed attempt stopped advancing during compilation and was stopped; the completed build ran with authorized local execution. The6.4s value is compilation only, not total build time. Postbuild robots/sitemap output was restored to pre-turn bytes; matching hashes are in `artifacts/crafting-ui-public-restoration.json`.
- Local production `PORT=3006`, `NODE_ENV=production`, `npm run start` reported Ready; final server session31209. No deployment. Browser console inspection showed the existing AppCheck/GoogleSync warnings and no recorded errors during these checks.

### Ordinary browser operations, without grants or teleports

Used the previously played Survival test world `3c6b3d35-aca6-4085-ba1f-1810222166e9`, at approximately(-4.7,94,130.3), with its naturally acquired inventory and already placed workbench. The user's different open world was saved and preserved. Starting resources included planks8/log1, no sticks, no pickaxe.

1. Opened hand crafting from pause:2×2. Right arrow selected Stick; Enter consumed planks8→6 and produced sticks4. X showed the actual counts/requirement. E moved to Tools without closing the screen; hand Tools contained Flint and Steel, with no wooden pickaxe. Missing ingredients/output appeared red and the unavailable recipe remained selectable.
2. Resumed and used the targeted placed table with F:3×3. Tools selected Wooden Pickaxe. Enter consumed planks6→3 and sticks4→2, adding one wooden pickaxe(durability59).
3. V switched to classic table crafting. Moved log1 from inventory into the grid and clicked output: log1→0, planks3→7. Placed those7 planks into a grid slot and switched back to categories: all7 returned, grid cleared.
4. With the same table in view, resumed and pressed C: **hand2×2, not table3×3**. Classic mode exposed exactly4 slots. Right-click split planks, placed one each in grid1/grid3, returned the cursor remainder and took output: planks7→5, sticks2→6. The grid emptied; no item duplication or missing remainder was observed.
5. Explicit save completed, then page reload preserved position, time2207/clear, health20/hunger19/XP1, dirt10/leather1/raw beef2/sapling1/sticks6/planks5/pickaxe1. Final layout-only build was loaded and the same table was opened again; final test-world save completed at time2411.
6. Keyboard category/recipe selection, description, classic toggle, Esc return, and Tab wrapping from the last footer button to the first category were exercised. Craft operations remained paused; no background block interaction was observed. Fallback F must be held long enough to reach a simulation tick; two rapidly batched F then E events initially opened inventory before F was sampled. Holding F150ms opened the table. This pre-existing short-tap sampling limitation is not fixed by the menu change.

### Visual checks and limitations

Desktop1280×720 and narrow375×812 screenshots were inspected. Narrow mode stacks recipe/inventory vertically and scrolls; document horizontal overflow was false. UI size150% was exercised through Settings at1280×720; the initial top-tab clipping was corrected by including the protruding tabs in layout space. The final screenshot shows tabs, recipe, description and footer reachable. Craft scale is capped to fit the viewport; the settings value was restored to100%, and the temporary viewport override was reset. The gameplay HUD is hidden while crafting so it does not overlap the footer.

Evidence: [hand2×2](artifacts/crafting-ui-hand.jpg), [table3×3](artifacts/crafting-ui-table.jpg), [missing ingredients, before the final spacing adjustment](artifacts/crafting-ui-missing.jpg), [narrow layout](artifacts/crafting-ui-narrow.jpg), [final150% setting](artifacts/crafting-ui-scale150.jpg), [final table DOM](artifacts/crafting-ui-final-table-dom.txt).

**Remaining differences:** exact Legacy Console title update is unknown; category membership and proportions are approximate; many item icons still use generic block fallbacks, and font/item names are not original localized assets. Physical gamepad and split-player menu interaction were not tested. No all-platform or pixel-exact equality is claimed. The earlier game-wide performance and content-parity gaps remain; no new ten-minute performance run was performed for this UI-only follow-up.

## Crafting UI comparison before the requested correction (2026-10-09)

**Pre-fix result: the category-crafting UI was not the same as Legacy Console Edition.** The audit below records the earlier implementation; the subsequent correction is documented separately. Working-crafting observations alone do not establish faithful console layout or interaction.

Opened the running application's paused inventory/category screen through the ordinary menu and inspected its screenshot and accessibility tree. Also inspected `InventoryPanel.tsx` and `Game.module.css`, including the shared workbench category path. Compared against the [actual Xbox 360 crafting screenshot](https://articles.gamerheadquarters.com/images/screenshots/minecraft/mine2.jpg) used in the [Gamerheadquarters Xbox 360 review](https://articles.gamerheadquarters.com/arcadereview32minecraft.html). The reference pixels were opened and viewed in the browser; its exact title-update number was not established. Modern Minecraft.net crafting help was not treated as evidence for Legacy Console layout.

| Element | Reference screenshot | Current implementation |
|---|---|---|
| Categories | Icon tabs across the top | Five-option HTML dropdown, plus category/manual-grid buttons |
| Recipe selection | Horizontal row of item icons | Vertically scrolling text recipe buttons; wood variants repeat as separate rows |
| Selected recipe | Lower-left material arrangement, arrow and output preview | Inline ingredient/count text; no selected-recipe arrangement/output panel in category mode |
| Inventory | Lower right beneath recipe selector | Left column, including equipment and offhand |
| Unavailable ingredients | Selected recipe remains visible with red ingredient/output warnings | Whole recipe button disabled; no corresponding red-slot recipe preview |
| Input guide | Bottom A Create, B Exit, X Show Description, LB/RB Change Group | Back button and textual slot hints; no equivalent contextual craft guide or description toggle |
| Item art and proportions | Recognizable item sprites and compact unified panel | Generic colored SVG icons and a wider two-column panel |

Live implementation evidence: [crafting-ui-audit-current.jpg](artifacts/crafting-ui-audit-current.jpg). The reference image was viewed for comparison, not copied into product assets. Returned to the original pause screen; position, world time and carried stacks remained unchanged. No crafting or gameplay mutation was used for the audit. Physical controller behavior was not tested. This audit changes documentation only; it does not mark the UI discrepancies fixed.

Date: 2026-10-09, Asia/Tokyo. This record distinguishes internal API tests, actual browser operations, and work not yet verified. The requested full Java 1.18 game is **not complete**. See [parity-matrix.md](parity-matrix.md).

## Run locally

```powershell
npm run dev
# The default server listens on http://localhost:3000
# For the verification port:
$env:PORT='3006'
npm run dev
```

Open `/minecraft` (locale routes such as `/ja/minecraft` follow the existing application routing). Choose a world or create one. The game page is `/minecraft/play?world=<world-id>`. Saves belong to the browser origin, so a different port has separate IndexedDB data.

The existing `/ja/games` page now also has a LOCAL Minecraft launch card. Its ordinary browser navigation to the title and saved-world list was exercised. To run the final build locally, use `npm run build`, then `$env:NODE_ENV='production'; $env:PORT='3006'; npm run start`. The final verification server reported `Ready on http://localhost:3006` (terminal session 97768).

Movement: WASD; Space jump; Shift sneak / Creative descend; Control sprint; mouse view; left hold mine/attack; right use/place/eat; E inventory; Q drop; 1–9 or wheel hotbar; F5 camera; Esc pause. If Pointer Lock is unavailable, arrow keys turn, Z mines, and F uses. Creative flight toggles with two Space presses. Settings permit remapping; the fallback bindings yield to assigned keys.

Standard mapped gamepad after the crafting correction: left stick movement, right stick view, A jump, B sneak, RT mine, LT use, Y inventory, X hand crafting, D-pad down drop, bumpers hotbar, Start pause. Menu A confirms/B returns. In category crafting, LB/RB changes category, left/right changes recipe, up/down changes material variant, X toggles description and Y switches classic/category mode. Keyboard C opens hand crafting; Q/E changes category, arrows choose recipe/variant, Enter creates, X describes, V changes mode and Esc exits. Using a placed table with right-click/LT/F opens 3×3; standing near a table does not promote hand crafting to 3×3. A second player joins from pause with a connected controller; maximum two local players. Actual controller hardware remains untested.

## Commands and scope

The final source, including the targeted combat/AI/rendering correction, passed 245 tests, TypeScript, Lint and a complete production build. That build then ran a 614-active-second browser session and additional ordinary Survival hunting, eating, recovery, crafting and save/reload checks. Performance still failed the smooth-play target; details and remaining gaps are below.

| Command | Recorded outcome | Scope / evidence |
|---|---|---|
| `npm run dev` with `PORT=3006` | Started; actual title and WebGL game visited | Next custom server. Development recompilation also produced a transient missing-module factory error; restart/production validation tracked below |
| `npx tsc --noEmit --pretty false` | Final source passed, exit 0 | Whole TypeScript project; `artifacts/typecheck-final.log` |
| `npm run lint` | Exit 0, 24 existing warnings | `artifacts/lint-full-final.log` |
| `npx eslint src/lib/minecraft-switch src/lib/minecraft-console src/components/minecraft-console` | Exit 0, no warnings/errors | `artifacts/lint-scoped-final.log` |
| `npm test` | Current combat-fix source: 245 passed, one opt-in diagnostic skipped, exit 0; 24 files passed / one skipped | `artifacts/tests-full-final.log`; the prior 241-test result is retained in `artifacts/tests-full-before-combat-fix.log` |
| `npm run build` | Final source passed: compiled in 49 seconds, TypeScript passed, 528 pages generated, postbuild completed | `artifacts/build-final.log`; includes combat, fluid recovery, redstone cache and launch-card changes |
| Focused light tests | 4 passed | Negative Y, section boundaries, occlusion route, neighbor unload/reload |
| Focused fluid scheduler + save validation + systems tests | 43 passed | `artifacts/tests-fluid-restore-final.log`: 100,001-entry save round trip, negative coordinates, parked/duplicate updates, invalid-state rejection, circuits/fluids |
| Focused redstone snapshot + systems tests | 15 passed | `artifacts/tests-redstone-cache-final.log`: zero-entry compaction, copy independence, torch/button state, wire/piston save round trips |

On this Windows sandbox, Vitest's default external temporary directory produced `EPERM`. The successful runs set writable temporary paths before the standard command:

```powershell
$env:TEMP=Join-Path (Get-Location).Path 'node_modules/.cache/minecraft-tests'
$env:TMP=$env:TEMP
npm test
```

These tests cover internal state APIs and fixtures, not screen interaction. The session progression test mines naturally generated logs and stone, crafts wooden/stone tools, places/opens a table and furnace, smelts charcoal, crafts torches, builds a small plank wall and restores the snapshot without granting items. It supplies input objects, teleports and aiming through code; it is not an ordinary-operation E2E pass.

## Browser operations actually observed

Environment: Windows, Codex in-app Chromium browser, 1280×720 viewport. WebGL reports `ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002488) Direct3D11 vs_5_0 ps_5_0, D3D11)`. Development run used Fast quality, 0.75 render pixel ratio, FOV 75 and render distance 3 (up to 49 chunk columns). The CPU/runtime used for the separate Node profile are in `artifacts/simulation-profile.md`.

- Title/world list, keyboard menu focus and back navigation were exercised. FOV changed 75→80, persisted across reload, and was restored to 75. See `artifacts/menu-qa.md`.
- Created the disposable `Menu QA 118` world with seed string `9223372036854775807`, reached the game pause screen, renamed it, cancelled its deletion, and confirmed the retained name after reload. No real user world was deleted.
- Created `検証 Survival 118`, seed `console-survival-118`, Survival/Normal. The WebGL scene, safe ground spawn at approximately `(0.5,95,0.5)`, HUD, movement, keyboard view fallback and pause were observed. Empty initial inventory was confirmed; no debug items were granted for this Survival run.
- Save completion feedback was observed. An ordinary backup export produced a 258,599-byte JSON snapshot with 2,054 edits, 10 entity records and saved position `(0.5,95,-0.903025...)`. Export validates the version/schema and enforces 128 MiB; this is an independent JSON format, not an Anvil export. Import/restore UI is not provided.
- Production checkpoints below establish ordinary progression through stone tools and furnace processing, including block/inventory/furnace reload equality. The final build additionally verifies natural cow hunting, meat pickup/consumption, hunger recovery, health regeneration, crafting and another save/reload. A finished shelter, controller operation and two-player hardware isolation remain outstanding.

Screenshots actually captured and reviewed: `artifacts/menu-title.jpg`, `artifacts/menu-worlds.jpg`. Additional game screenshots and final browser results are appended below as verified.

## Performance regression and repair

The initial development game was not acceptably smooth. Measured frame intervals included multi-second stalls; one sample showed mean 1,182.6 ms, p95/max 4,253 ms, maximum individual simulation tick 1,036 ms, maximum draw-call CPU duration 36 ms and maximum mesh build 140 ms. A separate earlier sample reached 5,597 ms. These are actual failed measurements, not 60 FPS evidence.

Profiling isolated fluid scheduling: work duplicated in an array, repeatedly scanned and sorted, growing to 36,580 pending entries after 300 ticks. The repaired scheduler keeps one earliest update per cell in a priority heap and parks unloaded work by chunk. The same internal 300-tick fixture improved from 42,515 ms to 377.5 ms; maximum full tick from 458.2 ms to 27.9 ms. Detailed before/after logs and reproduction commands are in `artifacts/simulation-profile.md`. This benchmark does not establish browser FPS or long-session stability.

Also repaired unnecessary daytime light queries, changed block-light caching to vertical sections with propagation halos, removed hidden internal liquid faces, bounded visible mesh depth, and reduced paused drawing frequency. World simulation/edit storage retains the complete dimension height. Rendering below the visible vertical range is rebuilt when the player changes section; long vertical sight lines differ from vanilla.

## Remaining acceptance gaps

- Ordinary-operation progression through wooden/stone tools and furnace processing passed, and the final build verifies cow hunting, meat consumption and recovery. A finished shelter is still unverified; pillars, a small marker and a placed workbench do not satisfy that acceptance condition. Internal construction coverage alone is insufficient.
- Actual browser quota exhaustion/aborted write, backup recovery and corruption recovery UI are not verified. Validation and transaction commit/failure tests use internal fixtures.
- Both the earlier 647-active-second run and the final corrected 614-active-second run included movement, mining, placement, containers and chunk travel. The earlier save-reload failure was repaired and the retained world recovered. The final run also passed a new chest save/reload, but still had a 2,794 ms maximum frame, 4,489 frames over 50 ms and 53,891 ms discarded simulation time. Performance acceptance remains failed. The routes differ, so no controlled speedup or leak-free claim is made. Final-build flight was not established by this run.
- Physical gamepad, hot unplug, two-controller isolation and split-screen HUD/input/save verification are pending. Keyboard/menu paths and internal two-player inventory tests do not replace these.
- No original-game seed-coordinate comparison, Anvil import/export, Minecraft protocol connection, online multiplayer or minigame server exists.
- Nether/End travel, fluid/circuit interactions and dimension-preserving saves have internal tests, but ordinary browser portal travel is pending. All local players travel together. End bosses/normal return progression are missing; Nether/End beds reject use rather than explode.
- Full structures, biome/ore distributions, complete mobs, farming, enchantment/brewing, trading, vehicles, hopper behavior, commands/advancements, and all 1.18 content/rules are not integrated. Existing legacy modules are not counted as implemented merely because they exist.

## Reproduction and continued checks

For the fixed performance regression, run the opt-in seeded profile described in `artifacts/simulation-profile.md`, then load the Survival seed above and compare F3 metrics over active play. The on-screen diagnostics distinguish wall-clock elapsed time from active gameplay time and include frame percentiles, simulation/draw/mesh maxima, loaded geometry, heap where exposed, and GPU identity. Diagnostics are observational; they do not grant items or bypass gameplay.

For browser save checks, mine/place a distinctive block, store known stacks in a chest, start a furnace, explicitly save, note coordinates/contents/timers, reload the same origin, and compare all values. Leave failed saves open: failure is shown and the current in-memory session is retained. Do not delete the IndexedDB database to hide a migration/corruption failure.

## Final automated verification and production checkpoint

The 11:19 JST checkpoint passed 214 tests with one opt-in profile skipped, TypeScript, Lint and production build (528 generated pages); later intermediate sources passed 224 and 241 tests. The final source after the combat correction passes **245 tests with one opt-in diagnostic skipped**, TypeScript and the full production build (49-second compilation, 528 pages, successful postbuild). Minecraft-only Lint has no warnings/errors; whole-project Lint has zero errors and 24 existing warnings. Logs are in `artifacts/`. An initial full test run overlapped a build and timed out in one five-second dimension fixture; the failure log is preserved as `tests-full-concurrent-timeout.log`. The subsequent unchanged default `npm test` passed; no assertion, timeout or test was weakened. The final server is the build used for the 614-second run and final Survival food/save checks below.

Final source includes repairs for Creative tool selection attempting to grant 64 nonstackable items, high-altitude mesh culling hiding the ground, and save-and-exit allowing changes after its snapshot. All have regression tests. The subsequent long run exposed two additional issues: accumulating zero-power redstone records and a fluid snapshot accepted by storage but rejected by the runtime reader. Their fixes, evidence and remaining performance limits are recorded below.

## Production browser checkpoint (2026-10-09, approximately 11:20–11:35 JST)

- Ordinary Survival actions (no item grants): harvested three oak logs with keyboard fallback mining, picked up drops, crafted 12 planks, consumed 4 for a table and 2 for sticks, placed/opened table and made a wooden pickaxe. Result inventory: sapling1, dirt2, wooden pickaxe1, planks3, sticks2. Explicit save followed by reload retained those stacks, position around(1.5,95,-3.8) and time4895. The placed table remained and was subsequently mined/recovered.
- Used the wooden pickaxe to dig through dirt into natural stone. Collected18 cobblestone, placed the carried table at depth, crafted a stone pickaxe (3 cobblestone+2 sticks) and furnace (8 cobblestone), then placed the furnace.
- Put8 cobblestone in furnace input and3 oak planks in fuel via ordinary slot clicks. Gameplay tick processing yielded4 stone,4 remaining cobblestone and3 seconds of remaining burn time at the observed checkpoint. Explicitly saved, reloaded, opened the same furnace: input4 cobblestone/output4 stone/fuel empty/burn display3 seconds retained. Retrieved4 stone into inventory. Screenshots: browser-furnace-before-reload.jpg and browser-furnace-after-reload.jpg.
- Additional screenshots: browser-inventory.jpg, browser-workbench.jpg, browser-furnace-input.jpg.
- This checkpoint verifies ordinary progression through stone tools and a working furnace. It does not itself verify food use, a finished shelter, chest persistence or full original-game parity. The later Creative recovery checkpoint below separately verifies chest persistence.
- Post-fix production metrics in this underground run: maximum simulation tick45ms, maximum mesh781ms, maximum frame847ms, mean33–47ms across observed windows, p95around125ms. Old seconds-long fluid scheduler stalls were not seen in this interval, but chunk mesh spikes and uneven frame pacing remain. No smooth60FPS claim.

## Creative exploration checkpoint before the high-flight repair

- Separate world `検証 Performance 118`, seed `console-performance-118`, Creative/Normal, started at `(0.5,88,0.5)`. Used the ordinary Creative catalogue for planks, chest and torch. Split 64 planks into two stacks of 32 and moved one stack into a placed chest near the starting point. This is Creative testing, not evidence of Survival item acquisition.
- Flew and walked across positive/negative coordinates and multiple chunk boundaries; landed in a desert near `(-77.9,80,-147)` and placed a small plank marker. `artifacts/browser-chest.jpg` and `browser-surface.jpg` show the actual interface/scene.
- At Y145, a culling defect omitted terrain below the camera's vertical mesh cutoff. It was reproduced visually and fixed by retaining each chunk's lowest nonempty surface. Focused tests cover high camera positions, sloped terrain and empty End columns. The pre-fix `browser-flight.jpg` must not be used as a successful ground-rendering example.
- This run recorded 585 active seconds before saving/exiting successfully. A browser automation key-hold call exceeded its tool timeout and left D held until Escape; the unintended continuation reached `(1969.7,145.2,-301.6)`. That is an automation interruption, not evidence of a deliberate tested route or game controller behavior.
- The pre-fix high-flight measurement (mean6.72ms/p95 8ms, max1756ms, maxmesh184ms, heap339MiB at one sample) is invalid as normal scene-performance evidence because the ground was missing. The final-build run below supplies normal movement/scene evidence but does not establish flight. No memory-leak conclusion is drawn from isolated heap samples.

## Save-and-exit race repair

Read-only review found that, while an exit save was awaiting IndexedDB, Resume and mode/inventory controls remained usable. Reproduction before the repair: delay the write, choose Save and exit, resume/mutate the inventory before completion; the old snapshot could complete and navigate away, losing those intervening changes. The exit operation now freezes simulation and session mutations until its transaction completes. Failure releases the freeze and retains the session; ordinary autosaves do not freeze gameplay. Three internal delayed-write tests cover successful freezing, failure recovery, and an exit that follows an outstanding autosave. This is internal fault injection, not an actual browser quota-failure test.

The game uses the existing fullscreen layout context to hide the shared lobby shortcut while a session is mounted, so its ordinary exit path uses the committed save. Shared navigation code was not changed. Browser Back or unrelated client-side navigation still cannot guarantee a final write: use Save and exit, and rely on completed periodic saves rather than an unload event for crash/abrupt-close recovery.

## Long-run failure, save repair and final browser recovery

The pre-cache/pre-fluid-fix production build completed **647 active seconds / 673 elapsed seconds** of ordinary Creative movement, positive/negative chunk travel, mining, placement and chest interaction in `検証 Performance 118`, seed `console-performance-118`, world id `f6942f8e-80b2-4e23-b672-fbdb8ff50ca9`. The ground was visible during the route. At the end, the original chest still contained 32 planks. After explicit save-complete feedback, however, page reload failed with `ワールドを開始できません / Invalid fluid snapshot`. This was a failed save-reload acceptance check; the world and IndexedDB database were retained. See [the detailed run record](artifacts/browser-long-run.md), [raw diagnostic samples](artifacts/browser-long-run-samples-before-cache-fix.json), `browser-long-run-paused.jpg` and `build-before-redstone-cache-fix.log`.

This run also failed the smooth-play target: mean active frame time 12.36 ms, rolling p95 25 ms, maximum frame 3,194 ms; maximum tick 152 ms, mesh 197 ms, generation 80 ms and draw CPU 105 ms. The catch-up cap discarded 59,408 ms of simulation time. Heap samples ranged from an observed 119 MiB to a transient 844 MiB and later 297 MiB; those samples do not prove a leak or its absence. These are measurements of the earlier bundle, not post-fix performance.

Source investigation found two independently reproducible problems:

- Ordinary terrain/fluid updates retained redstone power `0` in a map, which was repeatedly JSON-copied into snapshots. The corrected engine stores only nonzero power, compacts old zero entries when restoring, and explicitly copies mutable snapshot fields. The fixed fixture reduces 20,001 power entries / 329,141 JSON bytes to one entry / 243 bytes while retaining its active lever. A separate 50,000-coordinate update fixture leaves no power entries. Torch toggles, button timing, wire on/off, piston save/resume and copy isolation have regression coverage. This establishes the eliminated data growth. A controlled browser comparison isolating this change has not been performed; the later final-build run still stalled.
- `FluidSimulator.restore` rejected queues over 100,000 updates or 1,000,000 flow levels even though serialization and storage accepted them. Saving and restoring now share validation of integer clocks/coordinates, entry shapes and fluid levels; the conflicting restore-only limits are removed. The existing store-wide array/depth/plain-data limits remain. A fixture creates 100,001 updates through `scheduleFluidUpdate`, parks work in unloaded negative chunks, passes save validation, restores and reserializes all 100,001 updates. Other tests cover overdue duplicates, negative Y and rejection of malformed state without mutating the live simulation. The real browser save's exact queue count was not extracted; the internal fixture and actual recovery are separate evidence.

The corrected pre-combat production build reopened the **same failing world id**, without deleting/recreating it or resetting IndexedDB. At recovery, ordinary screen inspection showed position approximately `(3.1,89,-0.3)`, time 203, rain, and carried planks32/chest64/torch64/diamond pickaxe1. After ordinary movement/view/use, the original chest showed its 32 planks. The reviewed screenshot [browser-fluid-recovery-chest.jpg](artifacts/browser-fluid-recovery-chest.jpg) shows that later chest inspection at approximately `(0.8,89,-0.3)`, time 232, rain, with the same four carried stacks.

The root browser operator then explicitly saved, waited for the completed-save feedback, and reloaded the page again on the corrected build. Gameplay reopened at approximately `(0.8,89,-0.3)`, time 232, rain, retaining all four carried stacks. Opening the chest through the ordinary use key again showed 32 planks. **Recovery of the retained save and a new explicit save/page-reload/chest round trip both passed.** This does not establish food progression, physical controller behavior, complete 1.18 parity, or a ten-minute performance improvement after the fix.

## Additional Survival exploration, death and respawn

On the same saved Survival world, the root browser operator harvested four further natural oak logs through ordinary controls. In the settings UI, the Sprint action was remapped from `ControlLeft` to `R`; movement with W+R and jumping with Space was observed in gameplay. The route passed a forest around `(51,82,8)` and reached a coast around `(136,66,11)`. Hunger decreased from 20 to 16, and falls/enemy attacks reduced health. This confirms that the remapped control is connected and hunger/damage change during play; it is not a measured comparison of vanilla sprint speed or exhaustion values.

At night in rain, around world time 16,410, hostile attacks reduced health to zero. The death screen appeared and the entire hotbar was empty. Evidence: [browser-survival-death.jpg](artifacts/browser-survival-death.jpg). Clicking the ordinary Respawn button returned the player to approximately `(0.5,95,0.5)` with health 20, hunger 20 and an empty hotbar. Item recovery from the death site was not attempted or verified. This earlier run did not complete eating or a shelter. Eating is verified separately on the final build below; a finished shelter remains unverified. These death/respawn observations precede the targeted combat correction and do not by themselves validate that later build.

## Subsequent combat correction: internal evidence

The combat correction adds four internal regression cases: an attacked cow moves away during panic, session attack inputs can kill a cow standing on a one-block step and produce raw beef, adult/baby mob visuals fit their selection bounds across yaw angles with hurt-color recovery, and a ray aimed at the visible sideways cow head damages that entity. These fixtures deliberately create terrain/entities and set input/aiming through code. They are not themselves evidence of ordinary browser hunting or food acquisition. The final whole-suite result includes these cases; separate final-build browser evidence follows.

## Final-build 614-second Creative run and chest round trip

Using the final 245-test production build, the same browser/GPU and Fast quality/FOV 75/render distance 3 configuration, the root completed **614 active seconds / 649 elapsed seconds** of ordinary Creative walking, jumping, mining, chunk travel, building plank pillars from shafts and operating a newly placed underground chest. No flight behavior was established by this run. Raw F3 samples are preserved in [browser-postfix-long-run.json](artifacts/browser-postfix-long-run.json); its final label says 613 seconds, but the recorded `activeSeconds` value is 614.

Final diagnostics: 61,774 active frames, mean 9.94 ms, rolling p95 9 ms, **maximum frame 2,794 ms**, 4,489 frames over 50 ms, and 53,891 ms of simulation time discarded by the catch-up cap. Maxima were tick 128 ms, mesh 266 ms, generation 46 ms and draw CPU 102 ms. The final snapshot had 49 chunks, 198 geometries and 173,582 triangles. Recorded heap samples ranged from 109 to 632 MiB. Multi-second stalls remain, so **performance acceptance is failed** despite the low final mean/p95. Different routes and garbage collection prevent attributing an improvement to a single fix or concluding that memory growth is absent.

The new underground chest at approximately `(-0.4,68,-59.9)` received 16 planks, leaving 16 carried. The root explicitly saved, observed completed-save feedback, and reloaded the page. Position `(-0.4,68,-59.9)`, world time 11,435, clear weather and carried planks16/chest64/torch64/diamond pickaxe1 were restored. Resuming and using the chest again showed its 16 planks. Evidence: [browser-postfix-chest-after-reload.jpg](artifacts/browser-postfix-chest-after-reload.jpg). Thus this final-build explicit save/reload/container check passed. Observed browser logs contained the existing AppCheck/GoogleSync warnings and no errors during this check.

## Final-build Survival hunting, eating, crafting and save round trip

The root continued the original Survival/Normal world using ordinary controls, without item grants, teleportation or a mode change. Following another night death/respawn and daybreak, the player approached a naturally present cow near `(-6.8,101,24.7)`, aimed with arrow keys and attacked with Z. The cow visibly turned red on damage and died. Pickup produced three raw beef, one leather and XP 1; the visible carried dirt count was four, with health 20 and hunger 20 at time 510 in rain. The paused evidence image is [browser-survival-animal-loot.jpg](artifacts/browser-survival-animal-loot.jpg); item/count observations came from the visible UI/DOM.

After R+W+Space movement for approximately 14 seconds, hunger was 17 and health 18.6667 near `(-1.5,96.9,127.7)`. Selecting slot 3 and holding the ordinary F-use control for 2,200 ms consumed one raw beef: count 3→2, hunger 17→20 and health 18.9667 at approximately Y96, time 860, in rain. A later observation showed health 20 at time 1600 in clear weather, confirming recovery during continued play. [browser-survival-food-consumed.jpg](artifacts/browser-survival-food-consumed.jpg) includes the pause overlay; the operator's visible DOM counts establish the values rather than an inference from the screenshot. This verifies food consumption/resource reduction and recovery, not every Java 1.18 food or damage rule.

The player then crafted three harvested oak logs into 12 planks, used four planks for a new crafting table, and placed the table, retaining eight planks. After explicit save-complete feedback and page reload, the visible state was approximately `(-4.7,94,130.3)`, time 2010 in clear weather, health 20, hunger 19 and XP 1. Inventory contained dirt ×10, leather ×1, raw beef ×2, oak sapling ×1, oak planks ×8 and oak log ×1. Resuming and using F opened the placed table at time 2014. Evidence: [browser-survival-food-table-after-reload.jpg](artifacts/browser-survival-food-table-after-reload.jpg) and its [saved visible DOM](artifacts/browser-survival-food-table-after-reload.txt). Save and exit then returned successfully to the title. This verifies a further ordinary Survival save/reload across inventory, food/health/XP state, position, time/weather and a placed workbench. **A finished shelter remains unverified.**
