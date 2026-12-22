/**
 * Universal LPC colour ramps, transcribed from the pinned upstream pack
 * (Universal-LPC-Spritesheet-Character-Generator, palette_definitions cloth_ulpc.json —
 * the same repo that produces the shipped spritesheets, so ramps match the pixels 1:1).
 *
 * Each palette is an ordered shadow → highlight ramp: the renderer maps an item's
 * source ramp onto one of these to recolour it while keeping the original shading;
 * UI swatches use the brightest step (last entry).
 *
 * Upstream art licensing: OGA-BY 3.0 / CC-BY-SA 3.0 / GPL 3.0 — see CREDITS.csv in the
 * pack (Universal LPC Spritesheet Character Generator contributors, opengameart.org).
 */

export interface UlpcPalette {
  name: string;
  /** Ordered shadow → highlight ramp (upstream files ship 6 steps). */
  hex: readonly string[];
}

/** Cloth ramps for dyeable garments (the 24-colour dye popup). Neutrals come first. */
export const ULPC_CLOTH: readonly UlpcPalette[] = [
  {
    name: 'white',
    hex: ['#281820', '#4d4a5d', '#958080', '#c4b59f', '#e5e6c7', '#ffffff'],
  },
  {
    name: 'gray',
    hex: ['#0e0e18', '#201e2b', '#373340', '#585561', '#797580', '#a2a0a4'],
  },
  {
    name: 'black',
    hex: ['#000000', '#101414', '#1c2222', '#22282a', '#2a3034', '#4a5057'],
  },
  {
    name: 'charcoal',
    hex: ['#000000', '#130d14', '#1c2222', '#2a3034', '#4a5057', '#6e7675'],
  },
  {
    name: 'slate',
    hex: ['#1d131e', '#31313e', '#4a5057', '#818b8b', '#b3afa1', '#e5e6c7'],
  },
  {
    name: 'bluegray',
    hex: ['#11150b', '#0b2b28', '#2e403a', '#315b49', '#557e85', '#79979d'],
  },
  {
    name: 'brown',
    hex: ['#1d131e', '#411e05', '#4b2b13', '#62351c', '#744b30', '#996b4a'],
  },
  {
    name: 'leather',
    hex: ['#2b1c1d', '#311210', '#4b2b13', '#704325', '#75502d', '#9a6f37'],
  },
  {
    name: 'walnut',
    hex: ['#1d0f0e', '#3e2613', '#62351c', '#744b30', '#996b4a', '#a17c50'],
  },
  {
    name: 'tan',
    hex: ['#3e2613', '#684415', '#986a20', '#b78c41', '#b7996a', '#cfc587'],
  },
  {
    name: 'red',
    hex: ['#1d131e', '#400b1f', '#651117', '#82171c', '#ab1e1e', '#cd2429'],
  },
  {
    name: 'maroon',
    hex: ['#1d131e', '#400b1f', '#551c22', '#682121', '#832121', '#ae424a'],
  },
  {
    name: 'rose',
    hex: ['#1d131e', '#301723', '#562323', '#77372b', '#8a3d28', '#b05f3c'],
  },
  {
    name: 'pink',
    hex: ['#1d131e', '#54242e', '#6c3536', '#ae424a', '#c36072', '#e08080'],
  },
  {
    name: 'orange',
    hex: ['#301723', '#5f1d1b', '#9c3f23', '#d75b1a', '#ef7e19', '#ffa749'],
  },
  {
    name: 'yellow',
    hex: ['#301723', '#5f2f25', '#ba5b23', '#d99431', '#f3c03f', '#ffe360'],
  },
  {
    name: 'green',
    hex: ['#101820', '#192832', '#0b5c2f', '#214437', '#2f8136', '#64a42c'],
  },
  {
    name: 'forest',
    hex: ['#09131d', '#07391d', '#0b1f25', '#0b2b28', '#134507', '#1b5502'],
  },
  {
    name: 'teal',
    hex: ['#180716', '#1b2b47', '#0e4e72', '#156c99', '#0098b2', '#00cfdf'],
  },
  {
    name: 'sky',
    hex: ['#1a0d18', '#313148', '#586b90', '#9fbbcb', '#c6eefd', '#ffffff'],
  },
  {
    name: 'blue',
    hex: ['#180716', '#281e41', '#322d6a', '#3c49ad', '#466ac9', '#61a0ef'],
  },
  {
    name: 'navy',
    hex: ['#180716', '#20102b', '#281e41', '#322d6a', '#3c49ad', '#466ac9'],
  },
  {
    name: 'purple',
    hex: ['#180716', '#13112d', '#261044', '#411357', '#621e78', '#813089'],
  },
  {
    name: 'lavender',
    hex: ['#13112d', '#2b225a', '#402e82', '#7141b2', '#a966dd', '#d085ed'],
  },
];

/** Hair ramps matching the pack's pre-rendered hair colour variants. */
export const ULPC_HAIR: readonly UlpcPalette[] = [
  {
    name: 'orange',
    hex: ['#260d14', '#6a1108', '#a42600', '#bf4000', '#e55600', '#ff8a00'],
  },
  {
    name: 'ash',
    hex: ['#2d061b', '#642442', '#935065', '#c18f8a', '#eddf95', '#fff1c1'],
  },
  {
    name: 'platinum',
    hex: ['#1c0e06', '#7d5d5d', '#a87d52', '#c0ab81', '#eddf95', '#f6f6f3'],
  },
  {
    name: 'white',
    hex: ['#1d1d21', '#484e57', '#8b9498', '#b8bbbc', '#d8dcdc', '#ffffff'],
  },
  {
    name: 'gray',
    hex: ['#0e0e0e', '#292929', '#4b4b4b', '#777777', '#aaaaaa', '#d9d9d9'],
  },
  {
    name: 'blonde',
    hex: ['#331313', '#552b15', '#ac5d1f', '#e09e2b', '#fccf56', '#ffe67d'],
  },
  {
    name: 'sandy',
    hex: ['#1c0e06', '#633e2c', '#99622d', '#bf9d5a', '#eddc7e', '#f6f6c2'],
  },
  {
    name: 'strawberry',
    hex: ['#300700', '#6a2800', '#9c5900', '#cca000', '#faf080', '#f6f6c2'],
  },
  {
    name: 'gold',
    hex: ['#5c0d00', '#902900', '#e47100', '#ffa913', '#ffe453', '#eefe7e'],
  },
  {
    name: 'ginger',
    hex: ['#300500', '#6a1a00', '#9c3b01', '#cc6901', '#faa301', '#ffe01e'],
  },
  {
    name: 'carrot',
    hex: ['#5a1500', '#8a2000', '#ac2800', '#ec673e', '#f68764', '#ffb39c'],
  },
  {
    name: 'redhead',
    hex: ['#260d14', '#3e111a', '#73171e', '#9e1f1f', '#c7341b', '#e74716'],
  },
  {
    name: 'red',
    hex: ['#300000', '#870000', '#a40712', '#cb0000', '#e21414', '#f1583a'],
  },
  {
    name: 'light_brown',
    hex: ['#1a0e04', '#301b07', '#60350f', '#7d4513', '#ae682a', '#c88d58'],
  },
  {
    name: 'chestnut',
    hex: ['#200c0d', '#3a130e', '#63200b', '#81310a', '#b6550e', '#d28102'],
  },
  {
    name: 'dark_brown',
    hex: ['#050100', '#160701', '#290e02', '#421603', '#5f1f04', '#792806'],
  },
  {
    name: 'dark_gray',
    hex: ['#000000', '#0e0e0e', '#1b1b1b', '#3b3b3b', '#7c7c7c', '#c1c1c1'],
  },
  {
    name: 'black',
    hex: ['#000000', '#080a0a', '#101414', '#1c2222', '#31313e', '#4a5057'],
  },
  {
    name: 'raven',
    hex: ['#010107', '#040b18', '#061421', '#071f2a', '#0d384d', '#1a5369'],
  },
  {
    name: 'rose',
    hex: ['#30051f', '#6a1e4b', '#9c4373', '#cc789d', '#fabbc6', '#fae1e5'],
  },
  {
    name: 'pink',
    hex: ['#330410', '#71043a', '#b60a68', '#e941aa', '#e976c4', '#ea95d5'],
  },
  {
    name: 'purple',
    hex: ['#13112d', '#2b225a', '#402e82', '#7141b2', '#a966dd', '#d085ed'],
  },
  {
    name: 'violet',
    hex: ['#1e032e', '#30035c', '#380392', '#3c07d8', '#5662f3', '#5792f2'],
  },
  {
    name: 'navy',
    hex: ['#180716', '#20102b', '#281e41', '#322d6a', '#3c49ad', '#466ac9'],
  },
  {
    name: 'blue',
    hex: ['#000027', '#00005e', '#000091', '#0041b4', '#0074cb', '#1e85ef'],
  },
  {
    name: 'green',
    hex: ['#000400', '#001400', '#002d00', '#005000', '#007c00', '#00a700'],
  },
];

/** Metal ramps for armour and trinkets. */
export const ULPC_METAL: readonly UlpcPalette[] = [
  {
    name: 'ceramic',
    hex: ['#181009', '#32251a', '#594435', '#7d604d', '#ba9069', '#fbe3b0'],
  },
  {
    name: 'brass',
    hex: ['#1a1213', '#61482c', '#836332', '#af8a35', '#fdd082', '#fdf5cc'],
  },
  {
    name: 'copper',
    hex: ['#691503', '#7b2008', '#973c23', '#9d5427', '#ec855c', '#ffc95a'],
  },
  {
    name: 'bronze',
    hex: ['#4f2313', '#6d4a00', '#966600', '#bf8200', '#e7a820', '#fbe3b0'],
  },
  {
    name: 'iron',
    hex: ['#000000', '#1b192b', '#29253a', '#343043', '#484152', '#726b7e'],
  },
  {
    name: 'steel',
    hex: ['#1d131e', '#4d4a5d', '#726b7e', '#867e7f', '#c4b59f', '#ffffff'],
  },
  {
    name: 'silver',
    hex: ['#1d131e', '#31313e', '#4a5057', '#818b8b', '#d6e1d3', '#ffffff'],
  },
  {
    name: 'gold',
    hex: ['#2e2533', '#6d4a00', '#966600', '#dc6f35', '#ffc95a', '#ffff61'],
  },
];

/** Convenience: dye-popup swatch colour (brightest ramp step) per cloth colour name. */
export const ULPC_CLOTH_SWATCH: Record<string, string> = Object.fromEntries(
  ULPC_CLOTH.map((p) => [p.name, p.hex[p.hex.length - 1] as string]),
);
