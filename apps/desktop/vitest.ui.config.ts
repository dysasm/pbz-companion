import { playwright } from '@vitest/browser-playwright';
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

// Linux and Windows render fonts differently, so committed pixel baselines are Linux-only.
const comparePixels = process.platform === 'linux';

export default mergeConfig(
  viteConfig({ mode: 'test', command: 'serve' }),
  defineConfig({
    test: {
      name: 'ui',
      include: ['test/ui/**/*.test.ts'],
      globalSetup: ['test/ui/global-setup.ts'],
      maxWorkers: 2,
      testTimeout: 30_000,
      env: {
        PBZ_COMPARE_PIXELS: comparePixels ? '1' : '',
        PBZ_README_IMAGES: process.env.PBZ_README_IMAGES ?? '',
      },
      browser: {
        enabled: true,
        headless: true,
        provider: playwright({ contextOptions: { reducedMotion: 'reduce', deviceScaleFactor: 1 } }),
        instances: [{ browser: 'chromium' }],
        viewport: { width: 1280, height: 800 },
        screenshotFailures: false,
        expect: {
          toMatchScreenshot: {
            comparatorName: 'pixelmatch',
            comparatorOptions: { threshold: 0.2, allowedMismatchedPixelRatio: 0.002 },
          },
        },
      },
    },
  }),
);
