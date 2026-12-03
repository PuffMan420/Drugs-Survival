# Agent rules for Drugs Survival

Read this at the start of every chat. These rules always apply, even if a prompt forgets them.

## Golden rules (from Ted)

1. Only Ted makes rules. Bots can suggest them.
2. Nothing goes live until Ted says so.
3. Check the existing code first, including whether it's already built, and don't guess.
4. Don't say it works or it's done unless you ran it, or Ted confirmed it.
5. Make the smallest change that works, one job at a time, and the game must still start after each change.
6. Don't touch files, game numbers or mechanics nobody asked about.
7. Ask Ted before deleting or moving files.
8. When you're done, list what changed and how to test it. One owner per area, so two bots never edit the same files at once.

Ted's permission: full access to Ted's PC for anything that benefits the game (rule 7 still applies). Max 10 rules; only Ted adds more.

All game files are in `C:\Drugs Survival Dev`.

## Game facts

- Browser game in JavaScript, Three.js 0.180 and Rapier. Top-down rotating 3D view inspired by GTA: Chinatown Wars, adults only.
- Sizes are in car units, never meters. Characters are `CHARACTER_HEIGHT = 37.35` (see `js/characters.js`).
- All characters are Quaternius Ultimate Modular Men/Women on the Quaternius Universal Animation Library (UAL1 + UAL2) skeleton. Never KayKit. Never swap the character model or skeleton unless Ted asks.
- Every tuning number is a named exported constant and is listed in `docs/balance.md`. Do not change numbers Ted did not ask about.
- The live site https://drugs-survival.pages.dev/ updates automatically from `main` on GitHub.

## Testing

- Test in the local game from the normal gameplay camera. Check that walking, weapons, driving, the map and the start menu still work, with no errors in the browser console.

## Graphics

- Nothing enters the game below the GPU's max anisotropy. Use `installMaxAnisotropy` in `js/anisotropy.js`. Do not cap it.
- Never use `NearestFilter`, never turn mipmaps off, and never render at low resolution and upscale.
- Skip anisotropy only where it has no effect: no mipmaps, render targets and shadow maps.
- Blender is installed on Ted's PC. With his OK you may run it in the background to inspect or fix models.