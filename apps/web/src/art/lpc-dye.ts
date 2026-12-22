/** Dye maths for LPC sheets. Kept free of the DOM so tools and tests can run the real thing. */
export type Rgb = readonly [number, number, number];

export function hexToRgb(hex: string): [number, number, number] {
  const v = hex.replace('#', '');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

/**
 * Painted shadows are not "the same colour, darker": skin turns warm and hair turns cool. Each stop
 * scales the chosen colour per channel, then lifts it towards white for the highlight.
 */
const STOPS: Record<'skin' | 'hair', readonly { at: number; scale: Rgb; lift: number }[]> = {
  skin: [
    { at: 0, scale: [0.24, 0.13, 0.17], lift: 0 },
    { at: 0.3, scale: [0.74, 0.5, 0.5], lift: 0 },
    { at: 0.58, scale: [0.93, 0.78, 0.74], lift: 0 },
    { at: 0.82, scale: [1, 0.97, 0.95], lift: 0.06 },
    { at: 1, scale: [1, 1, 1], lift: 0.5 },
  ],
  hair: [
    { at: 0, scale: [0.24, 0.18, 0.28], lift: 0 },
    { at: 0.3, scale: [0.52, 0.46, 0.6], lift: 0.01 },
    { at: 0.58, scale: [0.82, 0.76, 0.86], lift: 0.02 },
    { at: 0.82, scale: [1.06, 1.02, 1], lift: 0.08 },
    { at: 1, scale: [1.1, 1.08, 1.04], lift: 0.42 },
  ],
};

/** Colour of brightness `t` (0 ink … 1 highlight) for a chosen skin or hair colour. */
export function heroRamp(t: number, hex: string, kind: 'skin' | 'hair'): [number, number, number] {
  const base = hexToRgb(hex);
  // Dark hair keeps its depth: the darker the dye, the less its highlight washes out.
  const shine = 0.45 + (0.55 * Math.max(...base)) / 255;
  const stops = STOPS[kind];
  const upper = Math.max(
    1,
    stops.findIndex((s) => s.at >= t),
  );
  const a = stops[upper - 1]!;
  const b = stops[upper]!;
  const k = Math.max(0, Math.min(1, (t - a.at) / (b.at - a.at)));
  const channel = (i: 0 | 1 | 2) => {
    const tone = (s: typeof a) => {
      const c = Math.min(255, base[i] * s.scale[i]);
      return c + (255 - c) * s.lift * shine;
    };
    return Math.round(tone(a) + (tone(b) - tone(a)) * k);
  };
  return [channel(0), channel(1), channel(2)];
}

/**
 * How a sheet takes colour.
 * - `cloth`: brightness × colour, the original dye.
 * - `hair`: the same, but the pack's hair ramp stops at half brightness, so it is stretched to full
 *   first. Without that a blonde swatch came out brown and every other colour nearly black.
 * - `hero-*`: painted ramps for the 3D character. `grey` sheets are drawn for them (coloured pixels
 *   such as eyes stay untouched); `body` and `packHair` read brightness off ordinary pack art.
 */
export type DyeMode =
  'none' | 'cloth' | 'hair' | 'hero-grey-skin' | 'hero-grey-hair' | 'hero-body' | 'hero-pack-hair';

/** Darkest and brightest luminance of the pack's skin and hair ramps. */
const PACK_SKIN = { ink: 32, light: 239 };
const PACK_HAIR = { ink: 24, light: 131 };

export function dyePixels(data: Uint8ClampedArray, hex: string, mode: DyeMode = 'cloth'): void {
  if (mode === 'none') return;
  const rgb = hexToRgb(hex);
  const ramps = new Map<number, [number, number, number]>();
  const ramp = (level: number, kind: 'skin' | 'hair') => {
    const key = Math.round(Math.max(0, Math.min(1, level)) * 255);
    let color = ramps.get(key);
    if (!color) ramps.set(key, (color = heroRamp(key / 255, hex, kind)));
    return color;
  };
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const luminance = (r + g + b) / 3;
    let color: Rgb;
    if (mode === 'hero-grey-skin' || mode === 'hero-grey-hair') {
      if (r !== g || g !== b) continue;
      color = ramp(luminance / 255, mode === 'hero-grey-skin' ? 'skin' : 'hair');
    } else if (mode === 'hero-body') {
      color = ramp((luminance - PACK_SKIN.ink) / (PACK_SKIN.light - PACK_SKIN.ink), 'skin');
    } else if (mode === 'hero-pack-hair') {
      color = ramp((luminance - PACK_HAIR.ink) / (PACK_HAIR.light - PACK_HAIR.ink), 'hair');
    } else {
      // Ink outlines stay, but only when they really are neutral: the darkest step of the pack's
      // orange hair ramp is a deep RED as dark as ink, and skipping it left red speckles.
      if (luminance < 48 && Math.max(r, g, b) - Math.min(r, g, b) < 32) continue;
      const value = Math.min(1, luminance / (mode === 'hair' ? PACK_HAIR.light + 9 : 255));
      color = [Math.round(rgb[0] * value), Math.round(rgb[1] * value), Math.round(rgb[2] * value)];
    }
    data[i] = color[0];
    data[i + 1] = color[1];
    data[i + 2] = color[2];
  }
}
