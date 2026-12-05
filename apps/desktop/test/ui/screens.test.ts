import { beforeAll, describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { SCREENS, comparePixels, openScreen, problems, startApp, viewport } from './harness';
import { layoutProblems } from './layout';

describe('every screen (dark)', () => {
  beforeAll(async () => {
    await startApp({ theme: 'dark' });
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
          const before = problems.length;
          await openScreen(screen);

          expect(layoutProblems(), `layout problems on ${screen.name}`).toEqual([]);
          expect(problems.slice(before), `console or toast problems on ${screen.name}`).toEqual([]);
          if (comparePixels) {
            await expect(page.elementLocator(document.body)).toMatchScreenshot(`${screen.name}-${label}`);
          }
        });
      }
    });
  }
});
