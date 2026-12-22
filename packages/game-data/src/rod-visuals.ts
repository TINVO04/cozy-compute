/**
 * Single source of truth for fishing-rod colors shared by every renderer
 * (chibi canvas, LPC avatar, Phaser player overlays). All values are CSS hex
 * strings; use `hexToRgbNumber` when a Phaser API needs 0xRRGGBB numbers and
 * `hexToRgba` when canvas shadow/gradient APIs need rgba() strings.
 */

export interface RodVisualColors {
  id: string;
  /** Rod shaft color. */
  body: string;
  /** Accent line / thread wrap color. */
  accent: string;
  /** Reel disc color. */
  reel: string;
  /** Glow color for enchanted rods, or null for plain rods. */
  glow: string | null;
}

export const ROD_VISUAL_COLORS: readonly RodVisualColors[] = [
  {
    id: 'rod_twig',
    body: '#854d0e',
    accent: '#65a30d',
    reel: '#713f12',
    glow: null,
  },
  {
    id: 'rod_wooden',
    body: '#b45309',
    accent: '#d97706',
    reel: '#451a03',
    glow: null,
  },
  {
    id: 'rod_fiberglass',
    body: '#0284c7',
    accent: '#38bdf8',
    reel: '#e2e8f0',
    glow: '#38bdf8',
  },
  {
    id: 'rod_pro_carbon',
    body: '#1e293b',
    accent: '#ef4444',
    reel: '#f59e0b',
    glow: '#a855f7',
  },
  {
    id: 'rod_golden_legend',
    body: '#f59e0b',
    accent: '#fef08a',
    reel: '#fbbf24',
    glow: '#f59e0b',
  },
  {
    id: 'rod_abyssal',
    body: '#581c87',
    accent: '#06b6d4',
    reel: '#7c3aed',
    glow: '#8b5cf6',
  },
  {
    id: 'rod_divine_radiance',
    body: '#e2e8f0',
    accent: '#fde68a',
    reel: '#38bdf8',
    glow: '#fde68a',
  },
  {
    id: 'rod_eternal_cosmos',
    body: '#581c87',
    accent: '#e879f9',
    reel: '#f59e0b',
    glow: '#e879f9',
  },
] as const;

const ROD_VISUALS_BY_ID: ReadonlyMap<string, RodVisualColors> = new Map(
  ROD_VISUAL_COLORS.map((rod) => [rod.id, rod]),
);

/** Resolves a rod id to its visual palette, falling back to rod_twig. */
export function getRodVisualColors(rodId: string): RodVisualColors {
  return ROD_VISUALS_BY_ID.get(rodId) ?? ROD_VISUALS_BY_ID.get('rod_twig')!;
}

/** Parses '#RRGGBB' into a 0xRRGGBB number for Phaser color APIs. */
export function hexToRgbNumber(hex: string): number {
  return Number.parseInt(hex.replace(/^#/, ''), 16);
}

/** Parses '#RRGGBB' into an 'rgba(r, g, b, alpha)' string for canvas APIs. */
export function hexToRgba(hex: string, alpha: number): string {
  const n = hexToRgbNumber(hex);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
