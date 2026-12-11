# Existing games-list entry

2026-10-09. `src/app/[locale]/games/GamesHub.tsx` now includes one `minecraftConsole` card that routes through the existing localized router to `/minecraft`. It uses the existing card layout and Pickaxe icon, a LOCAL badge, and a translated label for 1–2 local players. Existing cards' routes and player counts were not changed.

`games.minecraftConsole.title`, `.description` and `.players` were added to all 26 supported locale JSON files. Descriptions explicitly identify an unofficial game in development and a gamepad requirement for the second player; they do not claim an official port or complete Java 1.18 compatibility.

All 26 JSON files parsed successfully. Removing just the newly inserted keys from the parsed output produced deep equality with the prior content, confirming no unrelated message values changed. Only insertion spans were written, preserving existing file content and newline style. Scoped ESLint passed with zero errors and the file's pre-existing unused `Crosshair` import warning; log: `lint-games-card.log`.

The corrected production build passed, including its type check. The root clicked the new LOCAL card in the ordinary Japanese `/games` page, reached `/minecraft`, opened the world list and launched the existing Performance world. This verifies the actual application entry in the default locale; all other locales have JSON/content validation but no separate browser walkthrough. No new test was added merely to mirror this reversible data/UI addition.
