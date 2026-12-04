# PBZ Companion — Phantom Blade Zero

A local, offline desktop companion and save editor for **Phantom Blade Zero**, built with **Tauri 2**, **Rust**, **React 19**, **Tailwind CSS v4**, and **shadcn/ui**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/map-completion-dark.png">
  <img alt="PBZ Companion map-first workspace showing Weeping Creek Valley completion progress and interactive map pins" src="docs/images/map-completion-light.png">
</picture>

## Features

- **Native PBZS v3 Save Engine (`crates/core`)**: Decrypts AES-256-GCM containers and decompresses Oodle Kraken slots natively in pure Rust (`unsafe_code = "forbid"`). Edits are staged in memory with exact multi-step undo (`Ctrl+Z`) and written back using lossless JSON-text patching + Oodle stored blocks (`0xCC 0x06`), preserving every untouched slot byte-for-byte.
- **Automatic Save Discovery**: Scans your Phantom Blade Zero Steam `SaveGames` folder (live saves, user copies, and rolling `1RealTime` / `2Hourly` / `3Daily` backups) and picks the most recent slot automatically.
- **Interactive World Map**: Pan and zoom across all 8 region ink paintings (including Normal / Winter toggle for Crimson Forest) with exact anchor-mesh positions, real in-game ink icons, layer toggles, keyboard controls, and click-to-inspect markers.
- **Exact Map Completion**: Mirrors the game's `MapItemCompletion.js` rules across Bells, Weapons & Phantom Edges, Accessories & Medicine, Challenge Areas (Human-Faced Banyan, Lóng Pillar, Scarecrow), Sha-Chi Amber, Blackstone, and Memory Flowers—with search and one-click single or region-wide fixes.
- **Story Chronicle & Points of No Return**: 3-Act chapter timeline of all 7 points of no return (`passed` / `ahead`) and every missable quest step (`done` / `ready` / `still possible` / `missed`), progress counters, and one-click story-flag and reward fixes.
- **Quest Log**: All 63 quests read directly from `Narrative.NarrativeSavedQuests` with search, branch history, map pins, task tag counters, and region/start-time sorting.
- **Typed Save Editor with Bulk Editing**:
  - **Overview & Resources**: Edit Dust, Spirit Shadow, Remaining Days, Difficulty, and Nightmare unlock.
  - **Weapons & Phantom Edges**: Edit levels, toggle Snap Soul, unlock missing blades, or multi-select cards for single-undo bulk updates.
  - **Accessories & Medicine**: Edit levels, max charges, unlock missing gear, or bulk-edit selected cards.
  - **Inventory**: Search and edit quantities across all catalog and save-only items, with multi-select batch quantity edits.
  - **Story Flags & Raw JSON**: Add/remove `EventPipeline.GlobalTags` and inspect any top-level save section.
- **Safe Writes**: Never writes until you press **Save** (`Ctrl+S`), refuses to overwrite if the save changed on disk since opening, verifies every slot after re-sealing, and creates a fresh timestamped `.bak` copy before every write.

<table>
  <tr>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/map-chronicle-dark.png">
        <img alt="Story Chronicle with Act timeline, points of no return, and missable quest steps" src="docs/images/map-chronicle-light.png">
      </picture>
      <p align="center">Story Chronicle</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/map-quests-dark.png">
        <img alt="Quest Log with search, status filters, and map pin links" src="docs/images/map-quests-light.png">
      </picture>
      <p align="center">Quest Log</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-overview-dark.png">
        <img alt="Overview & Resources editor with region progress, Dust, Spirit Shadow, Days Left, and difficulty" src="docs/images/editor-overview-light.png">
      </picture>
      <p align="center">Overview &amp; Resources</p>
    </td>
  </tr>
  <tr>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-weapons-dark.png">
        <img alt="Weapons & Phantom Edges editor with level steppers, Snap Soul toggles, and multi-select bulk actions" src="docs/images/editor-weapons-light.png">
      </picture>
      <p align="center">Weapons &amp; Phantom Edges</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-gear-dark.png">
        <img alt="Accessories & Medicine editor with level and max-charges steppers and bulk actions" src="docs/images/editor-gear-light.png">
      </picture>
      <p align="center">Accessories &amp; Medicine</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-inventory-dark.png">
        <img alt="Inventory editor with subcategory filter, search, and batch quantity editing" src="docs/images/editor-inventory-light.png">
      </picture>
      <p align="center">Inventory</p>
    </td>
  </tr>
  <tr>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-raw-dark.png">
        <img alt="Story Flags (GlobalTags) and read-only Slot JSON section inspector" src="docs/images/editor-raw-light.png">
      </picture>
      <p align="center">Flags &amp; Raw JSON</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-settings-dark.png">
        <img alt="Settings screen for dark/light theme, game install folder, density, and internal IDs" src="docs/images/editor-settings-light.png">
      </picture>
      <p align="center">Settings</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/map-completion-dark.png">
        <img alt="Interactive Region Map with completion breakdown and missing collectible markers" src="docs/images/map-completion-light.png">
      </picture>
      <p align="center">Interactive Region Map</p>
    </td>
  </tr>
</table>

Screenshots are generated automatically from a deterministic synthetic save via `pnpm readme:images`.

## Development

### Requirements

- Node.js 24+ and pnpm 12+ (or `mise install`)
- Rust 1.99+ (with `cargo` and `clippy`)
- Tauri v2 prerequisites for your platform (WebView2 on Windows)

### Commands

```bash
pnpm install
pnpm desktop        # launch Tauri dev window
pnpm desktop:build  # build Windows NSIS installer, MSI, and binary
pnpm desktop:win    # cross-build Windows binary from WSL/Linux (embeds UI)
pnpm preview:ui     # preview UI in a browser against the synthetic save
pnpm test:ui        # run Playwright browser UI & layout regression tests
pnpm readme:images  # regenerate light & dark README screenshots from synthetic save
pnpm check          # Biome lint, TypeScript, unit tests, UI tests, build, cargo fmt/clippy/test
```

### Testing against a real save

```bash
PBZ_SAVE="C:\Program Files (x86)\Steam\steamapps\common\PBZ\ProjectPBZ\Saved\SaveGames\Steam\<id>\PBZSaveGame.sav" \
  cargo test -p pbz-core --test roundtrip -- --ignored --nocapture
```

The test copies the save to a temporary folder first and never touches your original file.

## Repository Layout

| Path                     | Purpose                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `crates/core`            | Pure Rust PBZS crypto/Oodle engine, lossless JSON patcher, save discovery, backups, game rules, and typed mutations. |
| `apps/desktop/src-tauri` | Tauri 2 async commands, persistent settings, lock-free close guard, and window lifecycle.                            |
| `apps/desktop/src`       | React 19 + TypeScript + Tailwind v4 + shadcn/ui frontend and Zustand store.                                          |
| `apps/desktop/test/ui`   | Vitest + Playwright browser UI suite, layout invariant checks, regressions, and README screenshot generator.         |
