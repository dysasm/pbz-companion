#!/usr/bin/env bash
# Builds the Windows app from WSL or Linux with cargo-xwin, serving the
# embedded UI (never the dev server's URL), and prints the exe's path.
#
#   pnpm desktop:win            debug build
#   pnpm desktop:win --release  release build
#
# Needs cargo-xwin and LLVM (llvm-ar, clang-cl) on PATH; the newest
# /usr/lib/llvm-*/bin is added when present. Memory is capped where systemd-run
# exists, since a Rust build can exhaust a small VM.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
profile=debug
cargo_args=()
if [[ ${1:-} == --release ]]; then
	profile=release
	cargo_args+=(--release)
fi

llvm=$(find /usr/lib -maxdepth 1 -name 'llvm-*' -type d 2>/dev/null | sort -V | tail -n 1)
if [[ -n $llvm ]]; then
	PATH="$llvm/bin:$PATH"
	export PATH
fi

cap=()
if command -v systemd-run >/dev/null; then
	cap=(systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=0 --setenv=PATH="$PATH")
fi

cd "$root/apps/desktop"
NODE_OPTIONS=--max-old-space-size=3072 "${cap[@]}" pnpm build
cd "$root"
# The UI is embedded at compile time; touching the crate makes cargo pick up a new dist.
touch apps/desktop/src-tauri/src/lib.rs
"${cap[@]}" cargo xwin build -p pbz-desktop --bin pbz-companion --target x86_64-pc-windows-msvc -j 4 \
	--features tauri/custom-protocol "${cargo_args[@]}"
echo "$root/target/x86_64-pc-windows-msvc/$profile/pbz-companion.exe"
