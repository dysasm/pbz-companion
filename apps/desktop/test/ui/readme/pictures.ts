// Captures 1440×900 light & dark screenshots for README.md from the synthetic save.
// Run `pnpm readme:images` from the repository root; files land in `docs/images/<name>-<theme>.png`.
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import type { EditorTab, PanelTab } from '@/lib/store';
import { openEditor, openMapPanel, settle, startApp, viewport } from '../harness';

type PictureSpec = { name: string; kind: 'map'; tab: PanelTab } | { name: string; kind: 'editor'; tab: EditorTab };

export const PICTURES: PictureSpec[] = [
  { name: 'map-completion', kind: 'map', tab: 'completion' },
  { name: 'map-chronicle', kind: 'map', tab: 'chronicle' },
  { name: 'map-quests', kind: 'map', tab: 'quests' },
  { name: 'editor-overview', kind: 'editor', tab: 'overview' },
  { name: 'editor-weapons', kind: 'editor', tab: 'weapons' },
  { name: 'editor-gear', kind: 'editor', tab: 'gear' },
  { name: 'editor-inventory', kind: 'editor', tab: 'inventory' },
  { name: 'editor-raw', kind: 'editor', tab: 'raw' },
  { name: 'editor-settings', kind: 'editor', tab: 'settings' },
];

export function pictures(theme: 'light' | 'dark'): void {
  test.skipIf(!import.meta.env.PBZ_README_IMAGES)(`README pictures (${theme})`, async () => {
    const { useApp } = await startApp({ theme, mode: 'map', panelTab: 'completion', realVersion: true });
    await viewport(1440, 900);

    const shoot = async (name: string) => {
      await settle();
      await page.screenshot({ path: `../../../../../docs/images/${name}-${theme}.png`, element: document.body });
    };

    for (const pic of PICTURES) {
      if (pic.kind === 'map') {
        await openMapPanel(pic.tab);
      } else {
        await openEditor(pic.tab);
        if (pic.tab === 'raw') {
          const btn = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
            b.textContent?.includes('PBZGameSystem'),
          );
          btn?.click();
          await settle();
        }
      }
      await shoot(pic.name);
    }

    // Leave on default view
    useApp.getState().setWorkspaceMode('map');
    expect(true).toBe(true);
  });
}
