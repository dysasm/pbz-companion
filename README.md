# PBZ Companion — Phantom Blade Zero

A local, offline desktop companion and save editor for **Phantom Blade Zero**, built with **Tauri 2**, **Rust**, **React 19**, **Tailwind CSS v4**, and **shadcn/ui**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/map-completion-dark.png">
  <img alt="Region Map of Weeping Creek Valley with completion progress, ink-painted map markers, and the map legend" src="docs/images/map-completion-light.png">
</picture>

## Features

- **Four workspaces**: a **Dashboard** for the active slot, an interactive **Region Map**, the **Story Chronicle** (a story timeline and the quest log), and a typed **Save Editor**, with a `Ctrl+K` search palette that jumps to any region, collectible, quest, or missable.
- **Native PBZS v3 save engine (`crates/core`)**: decrypts AES-256-GCM containers and decompresses Oodle Kraken slots in pure Rust (`unsafe_code = "forbid"`). Edits stage in memory with exact multi-step undo (`Ctrl+Z`) and are written back with lossless JSON-text patching and Oodle stored blocks (`0xCC 0x06`), so every untouched slot stays byte-for-byte identical.
- **Automatic save discovery**: scans the Steam `SaveGames` folder (live saves, user copies, and the rolling `1RealTime` / `2Hourly` / `3Daily` backups) and opens the most recent slot.
- **Interactive Region Map**: pan and zoom all 8 ink-painted regions (with the Normal / Winter Crimson Forest), exact marker positions, the game's own ink icons, layer toggles, and keyboard controls (`+` `-` `0`, `F` to frame what's missing, `[` `]` to change region).
- **Exact map completion**: mirrors the game's `MapItemCompletion.js` rules for Bells, Weapons and Phantom Edges, Accessories and Medicine, Challenge Areas, Sha-Chi Amber, Blackstone, and Memory Flowers, with one-click fixes for a single collectible or a whole region.
- **Story timeline**: all 6 points of no return in story order, centred on where your save is. What you passed folds into one card that keeps every missed item and its one-click fix in view; the next point of no return opens as a checklist of what is still open before it, each item linked to its quest and map pin; the ending comes last, with its deciding flags and the route you are on. World milestones show how far the journey has come.
- **Quest log**: all 63 quests from `Narrative.NarrativeSavedQuests`, with search, branch history, map pins, and region or start-time ordering.
- **Typed save editor with bulk edits**: Dust, Spirit Shadow, Remaining Days, difficulty, and Nightmare unlock; weapon levels and Snap Soul; accessory levels and medicine charges; inventory quantities; story flags and raw JSON. Multi-select cards (Shift-click for ranges) apply bulk edits as a single undo step.
- **Safe writes**: nothing is written until you press **Save** (`Ctrl+S`); a save that changed on disk since opening is never overwritten, every slot is verified after re-sealing, and a timestamped `.bak` copy is made before each write.
- **Light and dark themes** that follow the system or your choice.

<table>
  <tr>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
        <img alt="Dashboard with save slot summary, missed story items, region atlas progress, and editable resources" src="docs/images/dashboard-light.png">
      </picture>
      <p align="center">Dashboard</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/chronicle-timeline-dark.png">
        <img alt="Story timeline with passed points of no return folded behind you, the next one open as a checklist, and the ending last" src="docs/images/chronicle-timeline-light.png">
      </picture>
      <p align="center">Story Timeline</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/chronicle-quests-dark.png">
        <img alt="Quest log with category filters, chronological order, and the selected quest's steps and related missables" src="docs/images/chronicle-quests-light.png">
      </picture>
      <p align="center">Quest Log</p>
    </td>
  </tr>
  <tr>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/map-quests-dark.png">
        <img alt="Region Map with the quest drawer, quest search, and status filters" src="docs/images/map-quests-light.png">
      </picture>
      <p align="center">Quests on the Map</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-weapons-dark.png">
        <img alt="Weapons and Phantom Edges editor with level steppers, Snap Soul toggles, and multi-select" src="docs/images/editor-weapons-light.png">
      </picture>
      <p align="center">Weapons &amp; Phantom Edges</p>
    </td>
    <td width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-inventory-dark.png">
        <img alt="Inventory editor with search, subcategory filter, and batch quantity editing" src="docs/images/editor-inventory-light.png">
      </picture>
      <p align="center">Inventory</p>
    </td>
  </tr>
</table>

The screenshots come from a deterministic synthetic save (`pnpm readme:images`).

## Development

### Requirements

- Node.js 24+ and pnpm 12+ (managed by `mise.toml`)
- Rust 1.100.1+ (with `cargo`, `rustfmt`, and `clippy`)
- Tauri v2 prerequisites for your platform (WebView2 on Windows, WebKitGTK 4.1 on Linux)

### Commands

```bash
pnpm install
pnpm desktop        # launch Tauri dev window
pnpm desktop:win    # cross-build Windows pbz-companion.exe from WSL/Linux
pnpm desktop:build  # build Windows NSIS installer, MSI, and binary
pnpm preview:ui     # run the UI in a browser against the synthetic save
pnpm test:ui        # browser UI tests: layout checks, screenshots, regressions
pnpm readme:images  # regenerate the README screenshots
pnpm check          # Biome, TypeScript, unit and UI tests, Vite build, cargo fmt/clippy/test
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
| `apps/desktop/src-tauri` | Tauri 2 commands, persistent settings, close guard, and window lifecycle.                                            |
| `apps/desktop/src`       | React 19 + TypeScript + Tailwind v4 + shadcn/ui frontend and Zustand store.                                          |
| `apps/desktop/test/ui`   | Vitest + Playwright browser tests, layout checks, screenshots, regressions, and the README screenshot generator.     |
