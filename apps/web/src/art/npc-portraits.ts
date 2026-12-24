import type { NpcMood, NpcPortraitProp, NpcPortraitSpec, NpcSceneBg } from '../data/npc-registry';

const portraitCache = new Map<string, string>();

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const nr = clamp(r * factor);
  const ng = clamp(g * factor);
  const nb = clamp(b * factor);
  return `#${((1 << 24) | (nr << 16) | (ng << 8) | nb).toString(16).slice(1)}`;
}

function px(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function fillEllipsePixels(
  ctx: CanvasRenderingContext2D,
  color: string,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
) {
  ctx.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const t = Math.abs(dy) / (ry + 0.45);
    const halfW = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t * 0.9)));
    ctx.fillRect(Math.round(cx - halfW), Math.round(cy + dy), halfW * 2, 1);
  }
}

export interface NpcPortraitRenderOpts {
  talking?: boolean;
  blinking?: boolean;
}

/**
 * Renders a studio-grade 96x96 Stardew Valley / Fields of Mistria 16-bit pixel-art
 * character bust portrait with themed miniature scenic backgrounds, 5 moods,
 * talking mouth animation, blinking frames, and signature props.
 */
export function renderNpcCanvasPortrait(
  spec: NpcPortraitSpec,
  mood: NpcMood = 'neutral',
  opts?: NpcPortraitRenderOpts,
): string {
  const talking = Boolean(opts?.talking);
  const blinking = Boolean(opts?.blinking);
  const key = JSON.stringify([spec, mood, talking ? 1 : 0, blinking ? 1 : 0]);
  const cached = portraitCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return '';
  }

  const W = 96;
  const H = 96;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const INK = '#3a2216';
  const INK_SOFT = '#593424';

  // 1. Scenic Stardew Backdrop
  drawSceneBackdrop(ctx, spec.sceneBg, spec.bgColor, W, H);

  if (spec.archetype === 'robot') {
    drawRobotPortrait(ctx, spec, mood, talking, blinking, INK);
    const url = canvas.toDataURL('image/png');
    portraitCache.set(key, url);
    return url;
  }
  if (spec.archetype === 'scarecrow') {
    drawScarecrowPortrait(ctx, spec, mood, talking, blinking, INK);
    const url = canvas.toDataURL('image/png');
    portraitCache.set(key, url);
    return url;
  }

  const skin = spec.skin;
  const skinShadow = shadeHex(skin, 0.85);
  const skinDeep = shadeHex(skin, 0.74);
  const skinHighlight = shadeHex(skin, 1.09);
  const hair = spec.hairColor;
  const hairDark = shadeHex(hair, 0.7);
  const hairLight = shadeHex(hair, 1.26);
  const shirt = spec.shirtColor;
  const shirtDark = shadeHex(shirt, 0.76);
  const shirtLight = shadeHex(shirt, 1.15);

  // 2. Back hair layer (behind ears & shoulders)
  if (spec.hairStyle === 'long') {
    px(ctx, INK, 23, 27, 50, 52);
    px(ctx, hairDark, 25, 29, 46, 48);
    px(ctx, hair, 27, 30, 42, 42);
    px(ctx, hairLight, 29, 34, 4, 24);
    px(ctx, hairLight, 63, 34, 4, 24);
  } else if (spec.hairStyle === 'bob') {
    px(ctx, INK, 24, 27, 48, 36);
    px(ctx, hairDark, 26, 29, 44, 33);
    px(ctx, hair, 28, 30, 40, 29);
  } else if (spec.hairStyle === 'ponytail') {
    px(ctx, INK, 61, 31, 14, 34);
    px(ctx, hairDark, 62, 32, 12, 32);
    px(ctx, hair, 63, 33, 9, 28);
    px(ctx, spec.accentColor, 60, 32, 5, 5);
  }

  // 3. Shoulders, Torso & Clothing (3/4 curved silhouette facing slightly left)
  px(ctx, INK, 19, 68, 58, 4);
  px(ctx, INK, 17, 71, 62, 5);
  px(ctx, INK, 16, 74, 64, 22);
  px(ctx, shirt, 20, 70, 56, 4);
  px(ctx, shirt, 18, 73, 60, 23);
  px(ctx, shirtLight, 21, 72, 23, 18);
  px(ctx, shirtDark, 56, 72, 20, 24);
  // Shoulder seam folds
  px(ctx, shirtDark, 24, 79, 2, 17);
  px(ctx, shirtDark, 66, 79, 2, 17);

  // Crisp inner collar & tie/accent
  px(ctx, '#f8fafc', 37, 68, 22, 8);
  px(ctx, '#cbd5e1', 39, 73, 18, 3);
  px(ctx, spec.accentColor, 44, 74, 8, 22);
  px(ctx, shadeHex(spec.accentColor, 0.8), 46, 76, 4, 20);

  if (spec.apronColor) {
    const apronDark = shadeHex(spec.apronColor, 0.78);
    px(ctx, INK, 27, 73, 42, 23);
    px(ctx, spec.apronColor, 28, 74, 40, 22);
    px(ctx, apronDark, 31, 74, 4, 22);
    px(ctx, apronDark, 61, 74, 4, 22);
    px(ctx, shadeHex(spec.apronColor, 1.12), 39, 82, 18, 12);
  }

  if (spec.scarfColor) {
    px(ctx, INK, 30, 65, 36, 11);
    px(ctx, spec.scarfColor, 32, 66, 32, 9);
    px(ctx, shadeHex(spec.scarfColor, 1.2), 35, 68, 18, 3);
    px(ctx, shadeHex(spec.scarfColor, 0.78), 38, 74, 10, 8);
  }

  // 4. Neck & Collarbone shading
  px(ctx, INK, 39, 58, 18, 13);
  px(ctx, skinShadow, 41, 59, 14, 11);
  px(ctx, skinDeep, 41, 59, 14, 4);
  px(ctx, skin, 43, 64, 10, 6);

  // 5. Ears
  px(ctx, INK, 27, 39, 6, 12);
  px(ctx, skinShadow, 28, 40, 4, 10);
  px(ctx, skinDeep, 29, 43, 2, 5);
  px(ctx, INK, 63, 39, 6, 12);
  px(ctx, skin, 63, 40, 4, 10);
  px(ctx, skinShadow, 64, 43, 2, 5);

  // 6. Head Contour & Warm Anime-Pixel Shading
  fillEllipsePixels(ctx, INK, 48, 42, 19, 21);
  fillEllipsePixels(ctx, skin, 48, 42, 17, 19);
  // Subtle right-side shadow & chin soft shadow
  px(ctx, skinShadow, 58, 34, 6, 20);
  px(ctx, skinShadow, 36, 57, 24, 3);
  px(ctx, skinHighlight, 34, 34, 11, 8);
  px(ctx, skinHighlight, 35, 45, 5, 4);

  // Rosy Stardew cheeks
  const blush = mood === 'happy' || mood === 'excited' ? '#f38c82' : '#eba89d';
  px(ctx, blush, 32, 47, 6, 3);
  px(ctx, blush, 56, 47, 6, 3);

  // 7. Expressive Eyes (Blinking / Mood-reactive)
  if (mood === 'sleepy' || blinking) {
    px(ctx, INK, 35, 43, 7, 2);
    px(ctx, INK, 52, 43, 7, 2);
    px(ctx, skinShadow, 36, 41, 5, 1);
    px(ctx, skinShadow, 53, 41, 5, 1);
  } else if (mood === 'happy') {
    // Joyful ^ ^ curved eyes
    px(ctx, INK, 35, 41, 7, 2);
    px(ctx, INK, 33, 42, 3, 2);
    px(ctx, INK, 41, 42, 3, 2);
    px(ctx, INK, 52, 41, 7, 2);
    px(ctx, INK, 50, 42, 3, 2);
    px(ctx, INK, 58, 42, 3, 2);
    px(ctx, hairDark, 34, 36, 8, 2);
    px(ctx, hairDark, 52, 36, 8, 2);
  } else {
    const eyeY = mood === 'thinking' ? 40 : 39;
    const pupilDx = mood === 'thinking' ? 0 : 1;
    // Sclera
    px(ctx, '#ffffff', 34, eyeY, 8, 8);
    px(ctx, '#ffffff', 52, eyeY, 8, 8);
    // Upper lash
    px(ctx, INK, 33, eyeY - 1, 9, 2);
    px(ctx, INK, 52, eyeY - 1, 9, 2);
    // Iris & pupil
    const irisColor = '#3f2a22';
    px(ctx, irisColor, 35 + pupilDx, eyeY + 1, 5, 6);
    px(ctx, irisColor, 53 + pupilDx, eyeY + 1, 5, 6);
    px(ctx, INK, 36 + pupilDx, eyeY + 2, 3, 4);
    px(ctx, INK, 54 + pupilDx, eyeY + 2, 3, 4);
    // Crisp white specular sparkle
    px(ctx, '#ffffff', 35 + pupilDx, eyeY + 1, 2, 2);
    px(ctx, '#ffffff', 53 + pupilDx, eyeY + 1, 2, 2);
    if (mood === 'excited') {
      px(ctx, '#fef08a', 38 + pupilDx, eyeY + 5, 2, 2);
      px(ctx, '#fef08a', 56 + pupilDx, eyeY + 5, 2, 2);
    }
    // Eyebrows
    px(ctx, hairDark, 34, eyeY - 4, 8, 2);
    px(ctx, hairDark, 52, mood === 'thinking' ? eyeY - 6 : eyeY - 4, 8, 2);
  }

  // 8. Nose & Animated Mouth
  px(ctx, skinShadow, 44, 46, 3, 4);
  px(ctx, skinDeep, 45, 49, 2, 1);

  if (talking) {
    // Open lively mouth while typewriter is speaking
    px(ctx, INK, 41, 52, 10, 5);
    px(ctx, '#993b3b', 42, 53, 8, 3);
    px(ctx, '#f8fafc', 43, 53, 6, 1);
  } else if (mood === 'happy' || mood === 'excited') {
    px(ctx, INK_SOFT, 41, 52, 11, 3);
    px(ctx, '#f8fafc', 42, 52, 9, 2);
    px(ctx, '#d97777', 43, 54, 7, 1);
  } else if (mood === 'thinking') {
    px(ctx, INK_SOFT, 43, 54, 7, 2);
  } else if (mood === 'sleepy') {
    px(ctx, INK_SOFT, 44, 53, 4, 3);
  } else {
    px(ctx, '#a64d47', 42, 53, 9, 2);
    px(ctx, skinShadow, 44, 55, 5, 1);
  }

  // 9. Beard / Mustache
  if (spec.beard) {
    px(ctx, hairDark, 35, 52, 24, 10);
    px(ctx, hair, 37, 51, 20, 8);
    px(ctx, hairLight, 40, 54, 8, 3);
    if (!talking) {
      px(ctx, '#a64d47', 42, 53, 9, 2);
    }
  }

  // 10. Glasses
  if (spec.glasses) {
    px(ctx, '#334155', 32, 37, 12, 11);
    px(ctx, '#334155', 50, 37, 12, 11);
    px(ctx, '#334155', 44, 41, 6, 2);
    px(ctx, 'rgba(186, 230, 253, 0.34)', 33, 38, 10, 9);
    px(ctx, 'rgba(186, 230, 253, 0.34)', 51, 38, 10, 9);
    px(ctx, '#ffffff', 34, 39, 3, 2);
    px(ctx, '#ffffff', 52, 39, 3, 2);
  }

  // 11. Front Hair Layer & Tapered Locks
  px(ctx, INK, 30, 19, 36, 4);
  px(ctx, INK, 28, 22, 40, 13);
  px(ctx, hair, 31, 21, 34, 4);
  px(ctx, hair, 30, 23, 36, 11);
  px(ctx, hairLight, 34, 22, 18, 4);
  if (spec.hairStyle === 'spiky') {
    px(ctx, hair, 27, 18, 8, 10);
    px(ctx, hair, 37, 15, 9, 10);
    px(ctx, hair, 49, 16, 9, 10);
    px(ctx, hair, 60, 19, 8, 10);
  } else if (spec.hairStyle === 'parted') {
    px(ctx, hairDark, 44, 21, 3, 10);
    px(ctx, hair, 29, 27, 8, 11);
    px(ctx, hair, 59, 27, 8, 11);
  } else if (spec.hairStyle === 'bun') {
    px(ctx, INK, 37, 10, 22, 12);
    px(ctx, hair, 39, 11, 18, 10);
    px(ctx, hairLight, 41, 12, 8, 3);
    px(ctx, spec.accentColor, 39, 18, 18, 3);
  } else if (spec.hairStyle === 'slick') {
    px(ctx, hairLight, 33, 21, 24, 5);
    px(ctx, hairDark, 56, 24, 10, 12);
  } else {
    px(ctx, hair, 29, 27, 6, 10);
    px(ctx, hair, 61, 27, 6, 10);
  }

  // 12. Esports Headset
  if (spec.headset) {
    px(ctx, '#0f172a', 25, 22, 5, 24);
    px(ctx, '#0f172a', 66, 22, 5, 24);
    px(ctx, '#0f172a', 28, 16, 40, 5);
    px(ctx, spec.accentColor, 24, 36, 6, 12);
    px(ctx, spec.accentColor, 66, 36, 6, 12);
    px(ctx, '#38bdf8', 25, 47, 14, 3);
  }

  // 13. Hats & Headwear
  drawHat(ctx, spec.hat ?? 'none', spec.accentColor, INK);

  // 14. Signature Prop (corner / shoulder detail)
  drawProp(ctx, spec.prop ?? 'none', spec.accentColor, INK);

  // Mood Indicators (Sleepy Zzz / Excited Sparkle)
  if (mood === 'sleepy') {
    px(ctx, '#475569', 74, 14, 7, 2);
    px(ctx, '#475569', 77, 16, 3, 2);
    px(ctx, '#475569', 75, 18, 3, 2);
    px(ctx, '#475569', 74, 20, 7, 2);
  } else if (mood === 'excited') {
    px(ctx, '#fde047', 12, 16, 2, 8);
    px(ctx, '#fde047', 9, 19, 8, 2);
    px(ctx, '#fde047', 80, 18, 2, 6);
    px(ctx, '#fde047', 78, 20, 6, 2);
  }

  const url = canvas.toDataURL('image/png');
  portraitCache.set(key, url);
  return url;
}

function drawSceneBackdrop(
  ctx: CanvasRenderingContext2D,
  sceneBg: NpcSceneBg,
  bgColor: string,
  W: number,
  H: number,
) {
  const top = shadeHex(bgColor, 1.06);
  const bot = shadeHex(bgColor, 0.84);
  px(ctx, top, 0, 0, W, 34);
  px(ctx, bgColor, 0, 34, W, 32);
  px(ctx, bot, 0, 66, W, 30);

  if (sceneBg === 'river' || sceneBg === 'harbor') {
    // Distant river waves & warm lantern reflection
    px(ctx, '#38bdf8', 0, 64, W, 32);
    px(ctx, '#0284c7', 0, 74, W, 22);
    px(ctx, '#bae6fd', 8, 70, 16, 2);
    px(ctx, '#bae6fd', 68, 76, 18, 2);
    px(ctx, '#fde68a', 76, 14, 8, 10); // hanging dock lantern
    px(ctx, '#f59e0b', 78, 16, 4, 6);
  } else if (sceneBg === 'forge') {
    // Dark stone arch & glowing orange forge embers
    px(ctx, '#1e1618', 0, 0, W, 42);
    px(ctx, '#ea580c', 6, 62, 14, 12);
    px(ctx, '#fbbf24', 10, 66, 6, 6);
    px(ctx, '#f97316', 78, 22, 3, 3);
    px(ctx, '#fde047', 14, 28, 2, 2);
  } else if (sceneBg === 'mystic') {
    // Violet curtains, a string of charms and a few stars
    px(ctx, '#3b2260', 0, 0, 14, 90);
    px(ctx, '#3b2260', 82, 0, 14, 90);
    px(ctx, '#58348c', 4, 0, 4, 90);
    px(ctx, '#58348c', 87, 0, 4, 90);
    px(ctx, '#f3cf7a', 14, 10, 68, 1);
    for (const x of [22, 36, 58, 72]) px(ctx, '#c084fc', x, 11, 3, 6);
    px(ctx, '#fff3c9', 20, 30, 2, 2);
    px(ctx, '#fff3c9', 75, 38, 2, 2);
  } else if (sceneBg === 'cyber') {
    // Neon esports monitors bokeh
    px(ctx, '#0f172a', 0, 0, W, 62);
    px(ctx, '#0284c7', 6, 18, 16, 12);
    px(ctx, '#38bdf8', 8, 20, 12, 8);
    px(ctx, '#7c3aed', 74, 24, 16, 12);
    px(ctx, '#c084fc', 76, 26, 12, 8);
  } else if (sceneBg === 'dojo') {
    // Bamboo stalks & warm paper screen
    px(ctx, '#65a30d', 8, 12, 4, 60);
    px(ctx, '#84cc16', 14, 18, 3, 54);
    px(ctx, '#b45309', 82, 0, 8, H);
  } else if (sceneBg === 'kitchen') {
    // Hanging warm red lantern & Indochine tile wall
    px(ctx, '#b91c1c', 10, 10, 10, 12);
    px(ctx, '#f59e0b', 12, 12, 6, 8);
    px(ctx, '#fef3c7', 74, 24, 14, 22);
  } else if (sceneBg === 'farm' || sceneBg === 'campus' || sceneBg === 'street') {
    // Sunlit green canopy accents
    px(ctx, '#86efac', 4, 8, 18, 12);
    px(ctx, '#4ade80', 76, 12, 16, 14);
    px(ctx, '#fde047', 12, 14, 3, 3);
  } else if (sceneBg === 'bida') {
    // Emerald tournament lamp halo
    px(ctx, '#065f46', 0, 0, W, 28);
    px(ctx, '#fde68a', 40, 6, 16, 5);
  } else {
    // Cozy warm interior wall trim & bokeh
    px(ctx, shadeHex(bgColor, 1.14), 10, 14, 12, 14);
    px(ctx, shadeHex(bgColor, 1.14), 74, 16, 12, 14);
  }
}

function drawHat(
  ctx: CanvasRenderingContext2D,
  hat: NonNullable<NpcPortraitSpec['hat']>,
  accent: string,
  INK: string,
) {
  if (hat === 'none') return;
  if (hat === 'conical') {
    px(ctx, INK, 14, 21, 68, 6);
    px(ctx, '#e8ca7a', 17, 21, 62, 4);
    px(ctx, INK, 24, 15, 48, 7);
    px(ctx, '#f2d98e', 27, 15, 42, 5);
    px(ctx, INK, 36, 9, 24, 7);
    px(ctx, '#f7e6ad', 38, 10, 20, 5);
    px(ctx, '#c9973b', 20, 23, 56, 2);
  } else if (hat === 'straw') {
    px(ctx, INK, 15, 22, 66, 6);
    px(ctx, '#eab308', 17, 23, 62, 4);
    px(ctx, INK, 28, 12, 40, 12);
    px(ctx, '#fde047', 30, 13, 36, 9);
    px(ctx, '#b45309', 30, 20, 36, 3);
  } else if (hat === 'chef') {
    px(ctx, INK, 28, 6, 40, 21);
    px(ctx, '#ffffff', 30, 7, 36, 19);
    px(ctx, '#e2e8f0', 33, 9, 4, 11);
    px(ctx, '#e2e8f0', 46, 9, 4, 11);
    px(ctx, '#e2e8f0', 58, 9, 4, 11);
    px(ctx, '#cbd5e1', 30, 22, 36, 4);
  } else if (hat === 'cap') {
    px(ctx, INK, 27, 15, 42, 12);
    px(ctx, accent, 29, 16, 38, 10);
    px(ctx, INK, 18, 22, 24, 5);
    px(ctx, shadeHex(accent, 0.78), 19, 23, 22, 3);
  } else if (hat === 'beret') {
    px(ctx, INK, 25, 13, 42, 14);
    px(ctx, accent, 27, 14, 38, 11);
    px(ctx, shadeHex(accent, 1.18), 31, 16, 22, 4);
  } else if (hat === 'headband') {
    px(ctx, INK, 28, 22, 40, 6);
    px(ctx, accent, 30, 23, 36, 4);
  } else if (hat === 'helmet') {
    px(ctx, INK, 26, 13, 44, 15);
    px(ctx, accent, 28, 14, 40, 13);
    px(ctx, '#38bdf8', 29, 22, 20, 5);
  } else if (hat === 'crown') {
    px(ctx, INK, 30, 9, 36, 15);
    px(ctx, '#fbbf24', 32, 10, 32, 12);
    px(ctx, '#fef08a', 32, 10, 6, 5);
    px(ctx, '#fef08a', 45, 9, 6, 6);
    px(ctx, '#fef08a', 58, 10, 6, 5);
    px(ctx, '#dc2626', 46, 16, 4, 4);
  } else if (hat === 'topknot') {
    px(ctx, INK, 39, 9, 18, 12);
    px(ctx, '#dfb670', 36, 15, 24, 4);
  }
}

function drawProp(ctx: CanvasRenderingContext2D, prop: NpcPortraitProp, accent: string, INK: string) {
  if (prop === 'none') return;
  if (prop === 'rod') {
    px(ctx, '#78350f', 10, 52, 4, 44);
    px(ctx, '#f59e0b', 9, 62, 6, 4);
  } else if (prop === 'ladle') {
    px(ctx, '#94a3b8', 11, 58, 3, 36);
    px(ctx, '#cbd5e1', 8, 56, 9, 6);
  } else if (prop === 'sword_hilt') {
    px(ctx, '#334155', 74, 44, 4, 34);
    px(ctx, '#e0c18c', 69, 60, 14, 4);
  } else if (prop === 'forge_sparks') {
    px(ctx, '#f97316', 10, 74, 4, 4);
    px(ctx, '#fde047', 16, 60, 3, 3);
    px(ctx, '#fb923c', 82, 56, 3, 3);
  } else if (prop === 'crystal_ball') {
    px(ctx, '#8a5a24', 7, 86, 16, 6);
    px(ctx, '#7e3fa8', 8, 70, 14, 16);
    px(ctx, '#c084fc', 10, 72, 10, 11);
    px(ctx, '#f3e8ff', 11, 73, 4, 4);
  } else if (prop === 'khan_ran') {
    // Checkered Southern Vietnamese khăn rằn pattern on scarf
    for (let sx = 34; sx < 62; sx += 4) {
      px(ctx, '#292524', sx, 68, 2, 5);
      px(ctx, '#f8fafc', sx + 2, 68, 2, 5);
    }
  } else if (prop === 'lanyard') {
    px(ctx, '#f8fafc', 37, 74, 3, 18);
    px(ctx, accent, 55, 74, 3, 18);
    px(ctx, '#e2e8f0', 35, 86, 8, 9);
  } else if (prop === 'tie_pin') {
    px(ctx, '#fbbf24', 56, 78, 4, 4);
  } else if (prop === 'coffee_mug') {
    px(ctx, INK, 8, 76, 12, 14);
    px(ctx, '#f8fafc', 9, 77, 10, 12);
    px(ctx, '#78350f', 10, 78, 8, 3);
  } else if (prop === 'lotus' || prop === 'flowers') {
    px(ctx, '#22c55e', 11, 74, 3, 18);
    px(ctx, '#f472b6', 8, 66, 9, 8);
    px(ctx, '#fde047', 11, 68, 3, 4);
  } else if (prop === 'tea' || prop === 'honey_jar') {
    px(ctx, INK, 8, 76, 12, 14);
    px(ctx, '#f59e0b', 9, 78, 10, 11);
    px(ctx, '#fef3c7', 10, 75, 8, 3);
  } else if (prop === 'wrench') {
    px(ctx, '#94a3b8', 10, 58, 4, 32);
    px(ctx, '#cbd5e1', 8, 54, 8, 6);
  } else if (prop === 'watering_can') {
    px(ctx, '#38bdf8', 7, 74, 14, 14);
    px(ctx, '#0284c7', 10, 70, 8, 4);
  } else if (prop === 'banh_mi' || prop === 'corn' || prop === 'fruit' || prop === 'ice_cream') {
    px(ctx, '#f59e0b', 9, 72, 10, 16);
    px(ctx, '#fde68a', 11, 74, 6, 12);
  } else if (prop === 'cue_chalk') {
    px(ctx, '#0284c7', 10, 78, 8, 8);
    px(ctx, '#38bdf8', 11, 79, 6, 5);
  } else if (prop === 'blueprint' || prop === 'tape') {
    px(ctx, '#fef08a', 8, 74, 12, 14);
    px(ctx, '#0284c7', 10, 77, 8, 8);
  }
}

function drawRobotPortrait(
  ctx: CanvasRenderingContext2D,
  spec: NpcPortraitSpec,
  mood: NpcMood,
  talking: boolean,
  blinking: boolean,
  INK: string,
) {
  px(ctx, INK, 20, 68, 56, 28);
  px(ctx, spec.shirtColor, 22, 70, 52, 26);
  px(ctx, spec.accentColor, 38, 76, 20, 12);
  px(ctx, INK, 46, 8, 4, 14);
  px(ctx, '#38bdf8', 44, 5, 8, 6);
  px(ctx, INK, 24, 21, 48, 42);
  px(ctx, '#e2e8f0', 26, 23, 44, 38);
  px(ctx, '#cbd5e1', 56, 25, 12, 34);
  px(ctx, '#0f172a', 30, 30, 36, 22);
  const eyeColor = mood === 'happy' || mood === 'excited' ? '#4ade80' : '#38bdf8';
  if (blinking) {
    px(ctx, eyeColor, 35, 39, 7, 2);
    px(ctx, eyeColor, 54, 39, 7, 2);
  } else if (mood === 'happy') {
    px(ctx, eyeColor, 35, 37, 7, 3);
    px(ctx, eyeColor, 54, 37, 7, 3);
  } else {
    px(ctx, eyeColor, 35, 35, 7, 7);
    px(ctx, eyeColor, 54, 35, 7, 7);
  }
  px(ctx, eyeColor, 40, talking ? 45 : 46, 16, talking ? 4 : 2);
}

function drawScarecrowPortrait(
  ctx: CanvasRenderingContext2D,
  spec: NpcPortraitSpec,
  mood: NpcMood,
  talking: boolean,
  blinking: boolean,
  INK: string,
) {
  px(ctx, INK, 19, 68, 58, 28);
  px(ctx, spec.shirtColor, 21, 70, 54, 26);
  px(ctx, '#eab308', 27, 68, 42, 6);
  px(ctx, INK, 30, 26, 36, 36);
  px(ctx, '#d97706', 32, 28, 32, 32);
  px(ctx, '#f59e0b', 34, 30, 20, 20);
  const led = mood === 'happy' || mood === 'excited' ? '#4ade80' : '#38bdf8';
  px(ctx, '#0f172a', 36, 38, 8, 8);
  px(ctx, '#0f172a', 52, 38, 8, 8);
  if (!blinking) {
    px(ctx, led, 38, 40, 4, 4);
    px(ctx, led, 54, 40, 4, 4);
  }
  px(ctx, INK, 39, 51, 18, talking ? 4 : 2);
  drawHat(ctx, 'straw', spec.accentColor, INK);
}
