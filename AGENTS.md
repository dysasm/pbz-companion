# Agent instructions

PBZ Companion: a Tauri 2 companion and save editor for Phantom Blade Zero. `crates/core` (Rust) holds all PBZS crypto/Oodle, lossless JSON patching, and game rules; `apps/desktop/src` is the React 19 UI; `apps/desktop/src-tauri` wires them together.

## Definition of done

A change is done when `pnpm check` passes, and not before; say which checks ran:

- `pnpm check`: Biome lint & format, TypeScript, unit tests, the browser UI tests (`pnpm test:ui`), production build, and Rust fmt, Clippy, and tests.
- For a UI change, the UI tests of the screens it touches (`pnpm test:ui test/ui/<file>`) and a look at their fresh screenshots under `apps/desktop/test/ui/__screenshots__/`; name the screenshots you looked at.
- Bug fixes get a regression test that fails without the fix: `crates/core` tests for save logic, `apps/desktop/test` for store and component state, `apps/desktop/test/ui/regressions.test.ts` for behaviour in the running UI.

Screenshot baselines change only on purpose (`pnpm test:ui -u`), and the commit says which changed and why. Never loosen a layout check or a pixel threshold to make a test pass; find the layout bug.

## Building the Windows app

From WSL or Linux, `pnpm desktop:win` (`scripts/build-windows.sh`) is the only build to hand to the user: it embeds the production UI and emits `pbz-companion.exe` instead of pointing at the dev server. Keep one editor window open on the user's desktop: close any running instance before launching a new build.

## Resources

The WSL machine has about 15 GiB of RAM shared with the user's editor. Run Rust builds under `systemd-run --user --scope -p MemoryMax=6G -p MemorySwapMax=0` with `-j 4`; the UI tests already cap themselves at two browsers.

## Components

The UI uses shadcn on Radix (`apps/desktop/components.json`). Add components from the same Radix registry; do not mix in Base UI.
