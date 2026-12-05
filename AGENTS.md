# Agent instructions

PBZ Companion: a Tauri 2 companion and save editor for Phantom Blade Zero. `crates/core` (Rust) holds all PBZS crypto/Oodle, lossless JSON patching, and game rules; `apps/desktop/src` is the React 19 UI; `apps/desktop/src-tauri` wires them together.

## Definition of done

A change is done when `pnpm check` passes, and not before; say which checks ran:

- `pnpm check`: Biome lint & format, TypeScript, unit tests, production build, and Rust fmt, Clippy, and tests.
- Bug fixes get a regression test that fails without the fix (in `crates/core` tests for save logic or `apps/desktop/test` for UI state).

## Building the Windows app

From WSL or Linux, `pnpm desktop:win` (`scripts/build-windows.sh`) is the only build to hand to the user: it embeds the production UI and emits `pbz-companion.exe` instead of pointing at the dev server. Keep one editor window open on the user's desktop: close any running instance before launching a new build.

## Resources

The WSL machine has about 15 GiB of RAM shared with the user's editor. Run Rust builds under `systemd-run --user --scope -p MemoryMax=6G -p MemorySwapMax=0` with `-j 4`.

## Components

The UI uses shadcn on Radix (`apps/desktop/components.json`). Add components from the same Radix registry; do not mix in Base UI.
