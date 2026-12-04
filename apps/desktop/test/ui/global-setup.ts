// Builds the synthetic save fixture once per change to `crates/core` or `Cargo.lock`.
// Cached under `target/ui-fixture/` so repeated UI test runs start immediately.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const output = join(root, 'target', 'ui-fixture');

function walkFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? walkFiles(path) : [path];
  });
}

function inputsHash(): string {
  const hash = createHash('sha256');
  for (const path of [...walkFiles(join(root, 'crates', 'core')), join(root, 'Cargo.lock')].sort()) {
    hash.update(relative(root, path));
    hash.update(readFileSync(path));
  }
  return hash.digest('hex');
}

export default function setup(): void {
  const stamp = join(output, 'stamp');
  const hash = inputsHash();
  const recording = join(output, 'synthetic.json');
  if (!existsSync(recording) || !existsSync(stamp) || readFileSync(stamp, 'utf8') !== hash) {
    rmSync(output, { recursive: true, force: true });
    mkdirSync(output, { recursive: true });
    execFileSync('cargo', ['run', '-q', '-p', 'pbz-core', '-j', '4', '--example', 'preview_fixture', '--', recording], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    writeFileSync(stamp, hash);
  }
  process.env.PBZ_PREVIEW_FIXTURE = output;
}
