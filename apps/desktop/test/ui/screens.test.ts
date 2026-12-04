import { beforeAll, describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import type { EditorTab, PanelTab } from '@/lib/store';
import { comparePixels, openEditor, openMapPanel, problems, settle, startApp, viewport } from './harness';
import { layoutProblems } from './layout';

type ScreenTarget = { name: string; kind: 'map'; tab: PanelTab } | { name: string; kind: 'editor'; tab: EditorTab };

const SCREENS: ScreenTarget[] = [
  { name: 'map-completion', kind: 'map', tab: 'completion' },
  { name: 'map-chronicle', kind: 'map', tab: 'chronicle' },
  { name: 'map-quests', kind: 'map', tab: 'quests' },
  { name: 'map-layers', kind: 'map', tab: 'layers' },
  { name: 'editor-overview', kind: 'editor', tab: 'overview' },
  { name: 'editor-weapons', kind: 'editor', tab: 'weapons' },
  { name: 'editor-gear', kind: 'editor', tab: 'gear' },
  { name: 'editor-inventory', kind: 'editor', tab: 'inventory' },
  { name: 'editor-raw', kind: 'editor', tab: 'raw' },
  { name: 'editor-settings', kind: 'editor', tab: 'settings' },
];

describe('all screens (dark mode)', () => {
  beforeAll(async () => {
    await startApp({ theme: 'dark', mode: 'map', panelTab: 'completion' });
  });

  for (const [label, width, height] of [
    ['1280', 1280, 800],
    ['1920', 1920, 1080],
  ] as const) {
    describe(`at ${width}×${height}`, () => {
      beforeAll(async () => {
        await viewport(width, height);
      });

      for (const screen of SCREENS) {
        test(`${screen.name} (${label})`, async () => {
          const beforeProblems = problems.length;
          if (screen.kind === 'map') {
            await openMapPanel(screen.tab);
          } else {
            await openEditor(screen.tab);
          }
          await settle();

          expect(layoutProblems(), `layout problems on ${screen.name} (${label})`).toEqual([]);
          expect(problems.slice(beforeProblems), `console/toast problems on ${screen.name} (${label})`).toEqual([]);

          if (comparePixels) {
            await expect(page.elementLocator(document.body)).toMatchScreenshot(`${screen.name}-${label}`);
          }
        });
      }
    });
  }
});
