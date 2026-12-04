// Generic layout checks run on every screen and open portal (menus, dialogs, popovers).
// Each returns a list of offending elements; an empty list means the layout is sound.

export const PORTALS =
  '[data-radix-popper-content-wrapper], [role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"]';

export function roots(): Element[] {
  const app = document.getElementById('app');
  return [...(app ? [app] : []), ...document.querySelectorAll(PORTALS)];
}

function visible(element: Element): boolean {
  if (element.closest('[aria-hidden="true"], .sr-only, [hidden], [data-state="closed"], defs')) return false;
  const style = getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'fixed') return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function describe(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const slot = element.getAttribute('data-slot');
  const label = element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 40) ?? '';
  const classes = typeof element.className === 'string' ? element.className.split(/\s+/).slice(0, 4).join('.') : '';
  return `<${tag}${slot ? ` data-slot=${slot}` : ''}${classes ? ` .${classes}` : ''}> "${label}"`;
}

function optedOut(element: Element, check: string): boolean {
  return element.closest(`[data-layout-ok~="${check}"]`) !== null;
}

function clipper(element: Element, root: Element): Element | null {
  for (let node = element.parentElement; node && node !== root.parentElement; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowX;
    if (overflow !== 'visible') return node;
  }
  return null;
}

/** Elements wider than their nearest non-scrolling horizontal clipping box. */
export function horizontalOverflow(scope: Element[] = roots()): string[] {
  const found: string[] = [];
  for (const root of scope) {
    for (const element of root.querySelectorAll('*')) {
      if (!visible(element) || optedOut(element, 'overflow')) continue;
      // The interactive map canvas intentionally pans/zooms markers inside overflow-hidden.
      if (element.closest('[data-map-stage]')) continue;
      const box = clipper(element, root);
      if (!box) continue;
      const overflow = getComputedStyle(box).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') continue;
      const inner = element.getBoundingClientRect();
      const outer = box.getBoundingClientRect();
      const style = getComputedStyle(box);
      const left = outer.left + Number.parseFloat(style.borderLeftWidth);
      const right = outer.right - Number.parseFloat(style.borderRightWidth);
      if (inner.right > right + 1 || inner.left < left - 1) {
        found.push(
          `${describe(element)} spans ${Math.round(inner.left)}–${Math.round(inner.right)}px but ${describe(box)} shows ${Math.round(left)}–${Math.round(right)}px`,
        );
      }
    }
  }
  return dedupe(found);
}

/** Document sideways scroll means something is wider than the window. */
export function noPageScroll(): string[] {
  const { scrollWidth, clientWidth } = document.documentElement;
  return scrollWidth > clientWidth + 1 ? [`the page is ${scrollWidth}px wide in a ${clientWidth}px window`] : [];
}

/** Elements with an explicit CSS aspect-ratio that got squashed. */
export function collapsed(scope: Element[] = roots()): string[] {
  const found: string[] = [];
  for (const root of scope) {
    for (const element of root.querySelectorAll('*')) {
      if (!visible(element) || optedOut(element, 'aspect')) continue;
      const ratio = getComputedStyle(element).aspectRatio;
      if (!ratio || ratio === 'auto') continue;
      const [width, height = '1'] = ratio.replace('auto', '').trim().split('/');
      const wanted = Number.parseFloat(width ?? '') / Number.parseFloat(height);
      if (!Number.isFinite(wanted) || wanted <= 0) continue;
      const rect = element.getBoundingClientRect();
      const actual = rect.width / rect.height;
      if (Math.abs(actual - wanted) / wanted > 0.05) {
        found.push(`${describe(element)} is ${rect.width.toFixed(0)}×${rect.height.toFixed(0)}, not ${ratio}`);
      }
    }
  }
  return dedupe(found);
}

/** Radix scroll areas whose content clips vertically without scrolling. */
export function stuckScrollAreas(scope: Element[] = roots()): string[] {
  const found: string[] = [];
  for (const root of scope) {
    for (const area of root.querySelectorAll('[data-slot="scroll-area"]')) {
      if (!visible(area)) continue;
      const vp = area.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]');
      if (!vp) continue;
      const content = vp.firstElementChild?.getBoundingClientRect().height ?? 0;
      const shown = area.getBoundingClientRect().height;
      const scrolls = vp.scrollHeight > vp.clientHeight + 1;
      if (content > shown + 1 && !scrolls) {
        found.push(`${describe(area)} shows ${shown.toFixed(0)}px of ${content.toFixed(0)}px and cannot scroll`);
      }
    }
  }
  return dedupe(found);
}

export function layoutProblems(scope?: Element[]): string[] {
  return [...noPageScroll(), ...horizontalOverflow(scope), ...collapsed(scope), ...stuckScrollAreas(scope)];
}

function dedupe(list: string[]): string[] {
  return [...new Set(list)].slice(0, 20);
}
