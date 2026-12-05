import { beforeAll, describe, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { SCREENS, comparePixels, openScreen, problems, startApp, viewport } from './harness';
import { layoutProblems } from './layout';

describe('every screen (light, 1280×800)', () => {
  beforeAll(async () => {
    await startApp({ theme: 'light' });
    await viewport(1280, 800);
  });

  for (const screen of SCREENS) {
    test(`${screen.name} (light)`, async () => {
      const before = problems.length;
      await openScreen(screen);

      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(layoutProblems(), `layout problems on ${screen.name}`).toEqual([]);
      expect(problems.slice(before), `console or toast problems on ${screen.name}`).toEqual([]);
      if (comparePixels) {
        await expect(page.elementLocator(document.body)).toMatchScreenshot(`${screen.name}-light`);
      }
    });
  }
});
