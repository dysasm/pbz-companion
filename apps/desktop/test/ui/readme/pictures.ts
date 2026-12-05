// Captures 1440×900 light and dark screenshots for README.md from the synthetic save.
// Run `pnpm readme:images` from the repository root; files land in `docs/images/<name>-<theme>.png`.
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { type Screen, openScreen, parkPointer, startApp, viewport } from '../harness';

export const PICTURES: Screen[] = [
  { name: 'dashboard', kind: 'dashboard' },
  { name: 'map-completion', kind: 'map', tab: 'completion' },
  { name: 'map-quests', kind: 'map', tab: 'quests' },
  { name: 'chronicle-endings', kind: 'chronicle', tab: 'endings' },
  { name: 'chronicle-missables', kind: 'chronicle', tab: 'missables' },
  { name: 'editor-weapons', kind: 'editor', tab: 'weapons' },
  { name: 'editor-inventory', kind: 'editor', tab: 'inventory' },
];

export function pictures(theme: 'light' | 'dark'): void {
  test.skipIf(!import.meta.env.PBZ_README_IMAGES)(`README pictures (${theme})`, async () => {
    await startApp({ theme, realVersion: true });
    await viewport(1440, 900);

    for (const picture of PICTURES) {
      await openScreen(picture);
      await parkPointer();
      await page.screenshot({
        path: `../../../../../docs/images/${picture.name}-${theme}.png`,
        element: document.body,
      });
    }
    expect(PICTURES.length).toBeGreaterThan(0);
  });
}
