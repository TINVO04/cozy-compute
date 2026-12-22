// Catalogue entries for the 3D heroes. `hero/…` paths are served from apps/web/public/lpc-hero.
const animations = [
  'spellcast',
  'thrust',
  'walk',
  'slash',
  'shoot',
  'hurt',
  'idle',
  'jump',
  'run',
  'sit',
  'emote',
  'climb',
  'combat',
  '1h_slash',
  '1h_backslash',
  '1h_halfslash',
];
const bodies = (dir) => ({ male: `hero/${dir}/male/`, female: `hero/${dir}/female/` });
const entry = (id, name, type, group, z, dir, extra = {}) => ({
  id,
  name,
  type,
  group,
  z,
  z2: null,
  paths: bodies(dir),
  paths2: null,
  animations,
  variants: [],
  palettes: [],
  material: type === 'hair' ? 'hair' : 'body',
  matchBodyColor: type === 'head',
  ...extra,
});

export const HERO_ITEMS = [
  entry('hero/head/head_anime', 'Gương mặt Anime 3D', 'head', 'head', 100, 'head'),
  entry('hero/hair/hair_tousled', 'Tóc tầng 3D', 'hair', 'hair', 120, 'hair/tousled/fg'),
  entry('hero/hair/hair_long', 'Tóc dài suôn 3D', 'hair', 'hair', 120, 'hair/long/fg', {
    z2: 9,
    paths2: bodies('hair/long/bg'),
  }),
  // Finished colours: `dyeModeFor` leaves hero hats undyed.
  entry('hero/hat/hat_non_la', 'Nón Lá Vẽ Tay Sông Phố', 'hat', 'headwear', 130, 'hat/non_la', {
    material: null,
    hairMask: bodies('hat/non_la/mask'),
  }),
];
