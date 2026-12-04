// Boots the real React app inside Chromium against the synthetic save fixture
// and records console errors/warnings, uncaught page errors, and Sonner error toasts.
import { vi } from 'vitest';
import { page } from 'vitest/browser';
import type { EditorTab, PanelTab, WorkspaceMode } from '@/lib/store';
import type { ThemePreference } from '@/lib/types';
import { type PreviewFixture, installPreviewBackend } from '@/preview-backend';

export interface StartOptions {
  theme?: ThemePreference;
  mode?: WorkspaceMode;
  panelTab?: PanelTab;
  editorTab?: EditorTab;
  /** Start with no save loaded. */
  empty?: boolean;
  /**
   * Show the real app version. Screenshot tests keep this false (0.0.0) so
   * version bumps never break baseline screenshots.
   */
  realVersion?: boolean;
}

export const problems: string[] = [];

const IGNORED = [/Download the React DevTools/];

let watching = false;

function watchConsole(): void {
  if (watching) return;
  watching = true;
  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      const text = args.map((arg) => (arg instanceof Error ? (arg.stack ?? arg.message) : String(arg))).join(' ');
      if (!IGNORED.some((pattern) => pattern.test(text))) problems.push(`console.${level}: ${text}`);
      original(...args);
    };
  }
  window.addEventListener('error', (event) => problems.push(`pageerror: ${event.message}`));
  window.addEventListener('unhandledrejection', (event) =>
    problems.push(`unhandledrejection: ${String(event.reason?.stack ?? event.reason)}`),
  );
  const seen = new WeakSet<Element>();
  new MutationObserver(() => {
    for (const toast of document.querySelectorAll('[data-sonner-toast][data-type="error"]')) {
      if (seen.has(toast)) continue;
      seen.add(toast);
      problems.push(`error toast: ${toast.textContent?.trim()}`);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

export async function startApp({
  theme = 'dark',
  mode = 'map',
  panelTab = 'completion',
  editorTab = 'overview',
  empty = false,
  realVersion = false,
}: StartOptions = {}) {
  watchConsole();
  const style = document.createElement('style');
  style.textContent =
    '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;caret-color:transparent!important}';
  document.head.append(style);
  if (!document.getElementById('root')) {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
  }
  const response = await fetch('/__preview/fixture.json?name=synthetic');
  if (!response.ok) throw new Error(`Synthetic fixture failed to load (${response.status})`);
  const fixture: PreviewFixture = await response.json();
  if (!realVersion) {
    fixture.appInfo.version = '0.0.0';
  }
  // Keep deterministic local override folder across machines for Settings screenshots.
  fixture.appInfo.assets.assetsDir = 'C:\\Users\\Player\\AppData\\Roaming\\io.github.dysasm.pbz-companion\\game-assets';

  installPreviewBackend({
    fixture,
    settings: { theme },
    empty,
  });

  await import('@/main');
  const { useApp } = await import('@/lib/store');
  await until(
    () => useApp.getState().booted && (empty || (useApp.getState().save !== null && useApp.getState().world !== null)),
    'the app to boot and load the synthetic save',
  );
  useApp.getState().setPanelTab(panelTab);
  if (mode === 'editor') {
    useApp.getState().setEditorTab(editorTab);
  } else {
    useApp.getState().setWorkspaceMode('map');
  }
  await settle();
  return { useApp };
}

export async function openMapPanel(tab: PanelTab): Promise<void> {
  const { useApp } = await import('@/lib/store');
  useApp.getState().setWorkspaceMode('map');
  useApp.getState().setPanelTab(tab);
  await settle();
}

export async function openEditor(tab: EditorTab): Promise<void> {
  const { useApp } = await import('@/lib/store');
  useApp.getState().setEditorTab(tab);
  await settle();
}

export async function settle(): Promise<void> {
  const { useApp } = await import('@/lib/store');
  await until(() => {
    const state = useApp.getState();
    return state.pending === null && !state.loading && document.querySelector('[data-slot="spinner"]') === null;
  }, 'the screen to settle');
  await document.fonts.ready;
  await Promise.all(
    [...document.images].filter((img) => !img.complete).map((img) => img.decode().catch(() => undefined)),
  );
  await frames(2);
}

export async function until(done: () => boolean, what: string): Promise<void> {
  await vi.waitFor(
    () => {
      if (!done()) throw new Error(`timed out waiting for ${what}`);
    },
    { timeout: 15_000, interval: 25 },
  );
}

export function frames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });
}

export async function viewport(width: number, height: number): Promise<void> {
  await page.viewport(width, height);
  await settle();
}

export const comparePixels = import.meta.env.PBZ_COMPARE_PIXELS === '1' || process.env.PBZ_COMPARE_PIXELS === '1';
