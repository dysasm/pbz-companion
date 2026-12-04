# Agent instructions

PBZ Companion: a Tauri 2 map completion companion and save editor for Phantom Blade Zero. `crates/core` (Rust) holds all save logic; `apps/desktop/src` is the React UI; `apps/desktop/src-tauri` wires them together.

## Definition of done

A change is done when these pass, and not before; say which ran:
- `pnpm check`: Biome, TypeScript, unit tests, the production build, and Rust fmt, Clippy and tests (plus browser UI tests once added).
- A bug the user reports gets a test that fails without the fix, in the UI regression tests for UI bugs or the core's tests for save logic. Show it failing before the fix.

## Building the Windows app

From WSL or Linux, `pnpm desktop:win` (`scripts/build-windows.sh`) is the only build to hand to the user: it embeds the UI instead of pointing at the dev server. Keep one editor window open on the user's desktop: close the running one before launching a new build.

## Resources

The WSL machine has about 15 GiB of RAM shared with the user's editor. Run Rust builds under `systemd-run --user --scope -p MemoryMax=6G -p MemorySwapMax=0` with `-j 4`.

## Components

The UI uses shadcn on Radix (`apps/desktop/components.json`). Add components from the same registry; do not mix in Base UI.
