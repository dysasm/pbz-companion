export interface CategoryColorTheme {
  /** Vivid rim/accent hex used on missing pins, legend dots, and active category bars */
  accent: string;
  /** Deep dark-tinted medallion fill so white in-game ink icons stay razor-sharp */
  fill: string;
  /** Soft label text color for hover tooltips */
  label: string;
}

const DEFAULT_THEME: CategoryColorTheme = {
  accent: '#d9b96a',
  fill: '#1e1a12',
  label: '#f2e2b6',
};

export const CATEGORY_COLORS: Record<string, CategoryColorTheme> = {
  bell: {
    accent: '#d9b96a',
    fill: '#1c1810',
    label: '#f5e4b8',
  },
  weapon: {
    accent: '#e05a47', // Cinnabar crimson (matches Infernal Rouge)
    fill: '#261112',
    label: '#ffb3a7',
  },
  accessory: {
    accent: '#52b88a', // Imperial jade
    fill: '#10221b',
    label: '#9de5c3',
  },
  challenge: {
    accent: '#a97ee8', // Amethyst plum (Banyan / Lóng Pillar / Scarecrow)
    fill: '#1d1429',
    label: '#d4bbfa',
  },
  amber: {
    accent: '#e8a838', // Molten amber
    fill: '#261c0c',
    label: '#f9d58b',
  },
  blackstone: {
    accent: '#68aad8', // Cold steel azure
    fill: '#101d28',
    label: '#add7f5',
  },
  flower: {
    accent: '#4cc9d6', // Spirit cyan (matches glowing blue Memory Flowers)
    fill: '#0e2226',
    label: '#9ee8f0',
  },
  key: {
    accent: '#cf8b50', // Burnished bronze
    fill: '#241810',
    label: '#f0c298',
  },
  treasure: {
    accent: '#b8a06b', // Warm ochre
    fill: '#1f1b13',
    label: '#e5d4ad',
  },
};

export function getCategoryColor(catId: string): CategoryColorTheme {
  return CATEGORY_COLORS[catId] ?? DEFAULT_THEME;
}
