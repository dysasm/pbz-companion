import { beforeAll, describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import type { EditorTab, PanelTab } from '@/lib/store';
import { comparePixels, openEditor, openMapPanel, problems, settle, startApp, viewport } from './harness';
import { layoutProblems } from './layout';

type ScreenTarget = { name: string; kind: 'map'; tab: PanelTab } | { name: string; kind: 'editor'; tab: EditorTab };

const LIGHT_SCREENS: ScreenTarget[] = [
  { name: 'map-completion', kind: 'map', tab: 'completion' },
  { name: 'map-chronicle', kind: 'map', tab: 'chronicle' },
  { name: 'editor-overview', kind: 'editor', tab: 'overview' },
  { name: 'editor-weapons', kind: 'editor', tab: 'weapons' },
  { name: 'editor-settings', kind: 'editor', tab: 'settings' },
];

describe('light mode screens (1280×800)', () => {
  beforeAll(async () => {
    await startApp({ theme: 'light', mode: 'map', panelTab: 'completion' });
    await viewport(1280, 800);
  });

  for (const screen of LIGHT_SCREENS) {
    test(`${screen.name} (light)`, async () => {
      const beforeProblems = problems.length;
      if (screen.kind === 'map') {
        await openMapPanel(screen.tab);
      } else {
        await openEditor(screen.tab);
      }
      await settle();

      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(layoutProblems(), `layout problems on ${screen.name} (light)`).toEqual([]);
      expect(problems.slice(beforeProblems), `console/toast problems on ${screen.name} (light)`).toEqual([]);

      if (comparePixels) {
        await expect(page.elementLocator(document.body)).toMatchScreenshot(`${screen.name}-light`);
      }
    });
  }
});
