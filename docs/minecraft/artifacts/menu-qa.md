# Menu browser QA observations

Date: 2026-10-09 (Asia/Tokyo). Browser: Codex in-app Chromium browser, screenshot viewport 1280×720. Local development server: `http://localhost:3006/minecraft`. Controls used: normal browser mouse, native key presses and visible form locators; no game-state injection.

Observed successful actions:

- Title displayed the original CSS pixel landscape, usable four-button menu, visible selected/focused primary button, bottom keyboard guide and explicit unofficial statement. Screenshot visually inspected and saved as `menu-title.jpg`.
- Keyboard Down → Enter opened Settings; Escape returned to the title. The focus returned to the primary title action.
- FOV slider changed from 75 to 80 with the Right key. The actual output and saved status changed. After a browser reload, reopening Settings showed `80`. Left restored `75` before other gameplay tests.
- World list rendered existing test saves with names, modes, difficulty, timestamp and seed.
- Used the ordinary create form to enter name `Menu QA 118`, seed `9223372036854775807`, Survival, Peaceful, keepInventory enabled. The form screenshot was visually inspected; all fields fit and the seed was displayed intact.
- Create navigated to `/minecraft/play?world=f29908e3-c4c4-4b1b-b1ff-4f0b38b12945`. World loaded into pause with XYZ `-3.5 / 96.0 / -3.5`, empty hotbar, health20 and hunger20. No gameplay items were injected.
- Clicking Save and exit changed the status to saved, indicating the write completed. It did **not** finish visible route navigation during the observation window.
- After the later direct title navigation eventually completed, the saved list still contained the created world with its exact long seed, difficulty, mode and timestamp.
- Changed its name to `Menu QA 118 renamed` using the normal rename dialog. The committed name and success status appeared. Opened its delete confirmation, observed initial focus on Cancel, and cancelled. After reloading and reopening the world list, the renamed world still existed. Screenshot saved as `menu-worlds.jpg`.
- Escape returned from the world list to the title, restoring primary-action focus. The temporary title tab then closed normally.

Limits and failures:

- Before the dev server finished compiling, both localhost and IPv4 requests timed out. A read-only diagnostic showed TCP3006 listening on `::`.
- After loading the world, dev compilation and heavy gameplay rendering produced CDP deadlines and severe UI delays. Waiting for title URL after save timed out. A subsequent direct title navigation and first normal tab close also timed out; the direct navigation later completed. This is not counted as a successful save/exit E2E path.
- Root agent is addressing renderer costs and owns subsequent gameplay/performance tests. This tab stayed paused; there was no movement/mining/building test in this menu QA run.
- Final deletion, physical gamepad, virtual keyboard, responsive small viewport, and gameplay setting effects were not completed in this run. Do not mark them verified from code inspection or keyboard-only tests.
- Artifacts: `docs/minecraft/artifacts/menu-title.jpg` and `docs/minecraft/artifacts/menu-worlds.jpg` are actual 1280×720 browser screenshots, saved from the documented screenshot API's returned JPEG bytes. Earlier form/settings screenshots were inline observations only.
