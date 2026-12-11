/**
 * High-Craft 2x HD Cozy Illustrated Orchard Trees (4 distinct Vietnamese species x 4 stages),
 * Organic Textured Plot Beds (14 frames), and Crisp Cozy Farm Icons (20 icons).
 */

const INK = '#3f2c1f';
const SHADOW = 'rgba(42, 54, 34, 0.24)';

// =============================================================================
// 1. ORCHARD FRUIT TREES (4 rows x 4 cols, 192x224 per frame -> 768x896)
//    Row 0: tree_mango (Xoài Cát Hòa Lộc — spreading canopy, sunset golden mangoes)
//    Row 1: tree_orange (Cam Sành — cheerful round citrus crown, glowing oranges)
//    Row 2: tree_pomelo (Bưởi Tân Triều Biên Hòa — stately dome, big jade pomelos)
//    Row 3: tree_durian (Sầu Riêng — tall noble tiered boughs, hanging spiky durians)
// =============================================================================
function drawOrchardTreeFrame(species, stageCol) {
  // Stage 0: Sapling with wooden stake
  if (stageCol === 0) {
    const tint =
      species === 'tree_durian'
        ? '#4d7c0f'
        : species === 'tree_pomelo'
          ? '#16a34a'
          : species === 'tree_orange'
            ? '#65a30d'
            : '#84cc16';
    return `
      <ellipse cx="96" cy="198" rx="28" ry="8" fill="${SHADOW}"/>
      <!-- Wooden bamboo support stake + twine -->
      <rect x="82" y="138" width="6" height="60" rx="2.5" fill="#b7844c" stroke="${INK}" stroke-width="2"/>
      <path d="M 96 196 Q 94 170 96 144" stroke="#855834" stroke-width="7" stroke-linecap="round" fill="none"/>
      <path d="M 82 162 L 100 162" stroke="#d4a373" stroke-width="3" stroke-linecap="round"/>
      <!-- Young sprout canopy -->
      <circle cx="84" cy="134" r="17" fill="#3f6212" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="108" cy="134" r="17" fill="#3f6212" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="96" cy="122" r="22" fill="${tint}" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="91" cy="116" rx="11" ry="7" fill="#bef264" opacity="0.65"/>`;
  }

  const isGrowing = stageCol === 1;
  const isBlossom = stageCol === 2;
  const isFruit = stageCol === 3;
  const s = isGrowing ? 0.78 : 1.0;

  let trunk = '';
  let canopy = '';
  let blossoms = '';
  let fruits = '';

  if (species === 'tree_mango') {
    trunk = `
      <path d="M 85 198 C 87 174, 88 154, 86 132 L 106 132 C 104 154, 106 176, 110 198 C 102 203, 90 203, 85 198 Z" fill="url(#barkWarm)" stroke="${INK}" stroke-width="3"/>
      <path d="M 93 188 Q 95 164 93 142" stroke="#6b4423" stroke-width="2.5" stroke-linecap="round" opacity="0.5"/>`;
    canopy = `
      <!-- Broad lush spreading Mango canopy -->
      <ellipse cx="56" cy="118" rx="34" ry="28" fill="url(#mangoDeep)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="136" cy="118" rx="34" ry="28" fill="url(#mangoDeep)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="96" cy="120" rx="52" ry="34" fill="url(#mangoMid)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="66" cy="92" rx="34" ry="27" fill="url(#mangoMid)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="126" cy="92" rx="34" ry="27" fill="url(#mangoMid)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="96" cy="70" rx="44" ry="32" fill="url(#mangoHi)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="86" cy="58" rx="26" ry="14" fill="#d9f99d" opacity="0.45"/>`;
    if (isBlossom) {
      blossoms = [
        [62, 86],
        [96, 56],
        [128, 86],
        [76, 114],
        [118, 114],
        [46, 118],
        [144, 118],
      ]
        .map(
          ([x, y]) =>
            `<circle cx="${x}" cy="${y}" r="6" fill="#fef3c7" stroke="${INK}" stroke-width="1.6"/>
             <circle cx="${x + 5}" cy="${y - 4}" r="4.5" fill="#fde68a" stroke="${INK}" stroke-width="1.4"/>`,
        )
        .join('');
    }
    if (isFruit) {
      fruits = [
        [54, 118, -14],
        [78, 92, 10],
        [106, 72, -8],
        [130, 96, 16],
        [142, 122, 12],
        [94, 124, -6],
        [68, 134, 8],
      ]
        .map(
          ([x, y, rot]) => `
        <g transform="translate(${x}, ${y}) rotate(${rot})">
          <path d="M 0 -10 L 0 -16" stroke="#4d7c0f" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M -8 -6 C -11 4, -5 14, 2 14 C 10 13, 12 2, 7 -7 C 4 -11, -5 -11, -8 -6 Z" fill="url(#mangoFruit)" stroke="${INK}" stroke-width="2.2"/>
          <ellipse cx="-2" cy="-3" rx="3" ry="5" transform="rotate(-15 -2 -3)" fill="#fef9c3" opacity="0.65"/>
        </g>`,
        )
        .join('');
    }
  } else if (species === 'tree_orange') {
    trunk = `
      <path d="M 88 198 C 90 176, 90 156, 89 134 L 104 134 C 103 156, 104 176, 107 198 C 100 202, 92 202, 88 198 Z" fill="url(#barkWarm)" stroke="${INK}" stroke-width="3"/>`;
    canopy = `
      <!-- Cheerful compact rounded Orange citrus crown -->
      <circle cx="64" cy="112" r="31" fill="url(#citrusDeep)" stroke="${INK}" stroke-width="3"/>
      <circle cx="128" cy="112" r="31" fill="url(#citrusDeep)" stroke="${INK}" stroke-width="3"/>
      <circle cx="96" cy="96" r="46" fill="url(#citrusMid)" stroke="${INK}" stroke-width="3"/>
      <circle cx="76" cy="78" r="28" fill="url(#citrusHi)" stroke="${INK}" stroke-width="2.6"/>
      <circle cx="116" cy="78" r="28" fill="url(#citrusHi)" stroke="${INK}" stroke-width="2.6"/>
      <ellipse cx="92" cy="64" rx="28" ry="15" fill="#bef264" opacity="0.5"/>`;
    if (isBlossom) {
      blossoms = [
        [66, 84],
        [96, 62],
        [124, 84],
        [78, 114],
        [114, 114],
        [96, 94],
      ]
        .map(
          ([x, y]) =>
            `<circle cx="${x}" cy="${y}" r="6.2" fill="#ffffff" stroke="${INK}" stroke-width="1.6"/>
             <circle cx="${x}" cy="${y}" r="2.4" fill="#facc15"/>`,
        )
        .join('');
    }
    if (isFruit) {
      fruits = [
        [62, 112],
        [82, 86],
        [112, 82],
        [130, 110],
        [98, 116],
        [74, 130],
        [118, 128],
        [96, 66],
      ]
        .map(
          ([x, y]) => `
        <circle cx="${x}" cy="${y}" r="10.5" fill="url(#orangeFruit)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="${x - 3.2}" cy="${y - 3.4}" r="3" fill="#fef3c7" opacity="0.75"/>
        <path d="M ${x} ${y - 10} Q ${x + 5} ${y - 15} ${x + 8} ${y - 11} Q ${x + 4} ${y - 9} ${x} ${y - 10} Z" fill="#4d7c0f" stroke="${INK}" stroke-width="1.3"/>`,
        )
        .join('');
    }
  } else if (species === 'tree_pomelo') {
    trunk = `
      <path d="M 82 198 C 86 174, 87 152, 84 128 L 108 128 C 106 152, 108 174, 114 198 C 103 204, 89 204, 82 198 Z" fill="url(#barkDark)" stroke="${INK}" stroke-width="3"/>
      <path d="M 88 144 Q 72 132 62 124 M 104 144 Q 120 132 130 124" stroke="#6b4423" stroke-width="7" stroke-linecap="round" fill="none"/>`;
    canopy = `
      <!-- Stately broad jade-green Biên Hòa Bưởi Tân Triều dome -->
      <ellipse cx="52" cy="116" rx="34" ry="26" fill="url(#pomeloDeep)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="140" cy="116" rx="34" ry="26" fill="url(#pomeloDeep)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="96" cy="114" rx="58" ry="34" fill="url(#pomeloMid)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="96" cy="78" rx="52" ry="36" fill="url(#pomeloHi)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="86" cy="62" rx="30" ry="15" fill="#86efac" opacity="0.48"/>`;
    if (isBlossom) {
      blossoms = [
        [60, 86],
        [96, 58],
        [132, 86],
        [76, 116],
        [118, 116],
      ]
        .map(
          ([x, y]) =>
            `<circle cx="${x}" cy="${y}" r="7.5" fill="#fffbeb" stroke="${INK}" stroke-width="1.8"/>
             <circle cx="${x}" cy="${y}" r="3" fill="#fbbf24"/>`,
        )
        .join('');
    }
    if (isFruit) {
      fruits = [
        [56, 116],
        [82, 92],
        [116, 92],
        [138, 118],
        [98, 126],
        [72, 134],
      ]
        .map(
          ([x, y]) => `
        <path d="M ${x} ${y - 14} C ${x - 7} ${y - 12}, ${x - 13} ${y - 2}, ${x - 12} ${y + 6} C ${x - 11} ${y + 14}, ${x + 11} ${y + 14}, ${x + 12} ${y + 6} C ${x + 13} ${y - 2}, ${x + 7} ${y - 12}, ${x} ${y - 14} Z" fill="url(#pomeloFruit)" stroke="${INK}" stroke-width="2.3"/>
        <ellipse cx="${x - 4}" cy="${y - 2}" rx="3.2" ry="5" fill="#ecfccb" opacity="0.72"/>`,
        )
        .join('');
    }
  } else {
    // tree_durian — Tall majestic tropical tree with tiered spreading boughs & unmistakable spiky durians!
    trunk = `
      <path d="M 80 200 C 86 172, 86 142, 85 112 L 107 112 C 106 142, 108 172, 114 200 C 102 205, 88 205, 80 200 Z" fill="url(#barkDark)" stroke="${INK}" stroke-width="3.2"/>
      <!-- Sturdy horizontal boughs where durians hang! -->
      <path d="M 88 134 Q 64 134 46 128 M 104 134 Q 128 134 146 128" stroke="#5c3a21" stroke-width="9" stroke-linecap="round" fill="none"/>
      <path d="M 88 134 Q 64 134 46 128 M 104 134 Q 128 134 146 128" stroke="#855834" stroke-width="5" stroke-linecap="round" fill="none"/>`;
    canopy = `
      <!-- Tall tiered majestic Durian crown -->
      <ellipse cx="48" cy="112" rx="34" ry="22" fill="url(#durianDeep)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="144" cy="112" rx="34" ry="22" fill="url(#durianDeep)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="96" cy="108" rx="56" ry="28" fill="url(#durianMid)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="64" cy="80" rx="34" ry="24" fill="url(#durianMid)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="128" cy="80" rx="34" ry="24" fill="url(#durianMid)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="96" cy="54" rx="42" ry="28" fill="url(#durianHi)" stroke="${INK}" stroke-width="3"/>
      <ellipse cx="90" cy="44" rx="24" ry="12" fill="#bef264" opacity="0.4"/>`;
    if (isBlossom) {
      blossoms = [
        [56, 134],
        [74, 136],
        [118, 136],
        [136, 134],
      ]
        .map(
          ([x, y]) =>
            `<path d="M ${x} ${y - 6} L ${x} ${y + 3}" stroke="#78350f" stroke-width="2"/>
             <circle cx="${x - 4}" cy="${y + 5}" r="4.5" fill="#fef3c7" stroke="${INK}" stroke-width="1.4"/>
             <circle cx="${x + 4}" cy="${y + 5}" r="4.5" fill="#fde68a" stroke="${INK}" stroke-width="1.4"/>`,
        )
        .join('');
    }
    if (isFruit) {
      const spikyDurian = (x, y) => {
        const spikes = [];
        for (let a = 0; a < 10; a++) {
          const rad = (a * Math.PI * 2) / 10;
          const x1 = x + Math.cos(rad) * 11;
          const y1 = y + Math.sin(rad) * 13;
          const x2 = x + Math.cos(rad) * 15.5;
          const y2 = y + Math.sin(rad) * 17.5;
          spikes.push(
            `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`,
          );
          spikes.push(
            `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#d9f99d" stroke-width="1.5" stroke-linecap="round"/>`,
          );
        }
        return `
          <line x1="${x}" y1="${y - 20}" x2="${x}" y2="${y - 12}" stroke="#6b4423" stroke-width="3" stroke-linecap="round"/>
          ${spikes.join('')}
          <ellipse cx="${x}" cy="${y}" rx="11.5" ry="13.5" fill="url(#durianFruit)" stroke="${INK}" stroke-width="2.2"/>
          <ellipse cx="${x - 3}" cy="${y - 4}" rx="3" ry="5" fill="#fef08a" opacity="0.5"/>`;
      };
      fruits = `${spikyDurian(56, 144)}${spikyDurian(136, 144)}${spikyDurian(78, 114)}${spikyDurian(118, 114)}${spikyDurian(96, 84)}`;
    }
  }

  return `
    <ellipse cx="96" cy="200" rx="${Math.round(52 * s)}" ry="${Math.round(14 * s)}" fill="${SHADOW}"/>
    <g transform="translate(96, 200) scale(${s}) translate(-96, -200)">
      ${trunk}
      ${canopy}
      ${blossoms}
      ${fruits}
    </g>`;
}

export function buildOrchardTreesSvg() {
  const fw = 192;
  const fh = 224;
  const speciesList = ['tree_mango', 'tree_orange', 'tree_pomelo', 'tree_durian'];
  const defs = `
    <linearGradient id="barkWarm" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#a47148"/>
      <stop offset="50%" stop-color="#8b5a34"/>
      <stop offset="100%" stop-color="#694022"/>
    </linearGradient>
    <linearGradient id="barkDark" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#8d5e3a"/>
      <stop offset="55%" stop-color="#6f4627"/>
      <stop offset="100%" stop-color="#52321a"/>
    </linearGradient>
    <linearGradient id="mangoHi" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#a3e635"/><stop offset="100%" stop-color="#4d7c0f"/></linearGradient>
    <linearGradient id="mangoMid" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#65a30d"/><stop offset="100%" stop-color="#166534"/></linearGradient>
    <linearGradient id="mangoDeep" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#3f6212"/><stop offset="100%" stop-color="#14532d"/></linearGradient>
    <linearGradient id="citrusHi" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#84cc16"/><stop offset="100%" stop-color="#22c55e"/></linearGradient>
    <linearGradient id="citrusMid" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#22c55e"/><stop offset="100%" stop-color="#15803d"/></linearGradient>
    <linearGradient id="citrusDeep" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#15803d"/><stop offset="100%" stop-color="#14532d"/></linearGradient>
    <linearGradient id="pomeloHi" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4ade80"/><stop offset="100%" stop-color="#15803d"/></linearGradient>
    <linearGradient id="pomeloMid" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#16a34a"/><stop offset="100%" stop-color="#166534"/></linearGradient>
    <linearGradient id="pomeloDeep" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#166534"/><stop offset="100%" stop-color="#064e3b"/></linearGradient>
    <linearGradient id="durianHi" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#84cc16"/><stop offset="100%" stop-color="#3f6212"/></linearGradient>
    <linearGradient id="durianMid" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4d7c0f"/><stop offset="100%" stop-color="#1e4620"/></linearGradient>
    <linearGradient id="durianDeep" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#365314"/><stop offset="100%" stop-color="#143318"/></linearGradient>
    <linearGradient id="mangoFruit" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fb7185"/><stop offset="45%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient>
    <radialGradient id="orangeFruit" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#fed7aa"/><stop offset="45%" stop-color="#fb923c"/><stop offset="100%" stop-color="#ea580c"/></radialGradient>
    <radialGradient id="pomeloFruit" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#ecfccb"/><stop offset="50%" stop-color="#a3e635"/><stop offset="100%" stop-color="#65a30d"/></radialGradient>
    <radialGradient id="durianFruit" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#a3e635"/><stop offset="100%" stop-color="#65a30d"/></radialGradient>`;

  const chunks = [];
  for (let r = 0; r < speciesList.length; r++) {
    for (let c = 0; c < 4; c++) {
      chunks.push(
        `<g transform="translate(${c * fw}, ${r * fh})">${drawOrchardTreeFrame(speciesList[r], c)}</g>`,
      );
    }
  }
  const width = fw * 4;
  const height = fh * 4;
  return {
    width,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="geometricPrecision"><defs>${defs}</defs>${chunks.join('\n')}</svg>`,
  };
}

// =============================================================================
// 2. PLOT BEDS (1 row x 14 frames, 112x96 per frame -> 1568x96)
//    0..2 locked_0..2, 3 untilled, 4 tilled_dry, 5 tilled_wet,
//    6 greenhouse_dry, 7 greenhouse_wet, 8 fert_bio, 9 fert_worm, 10 fert_golden,
//    11 valley_locked, 12 valley_dry, 13 valley_wet
// =============================================================================
function drawBedFurrows(
  baseGrad,
  ridgeCol,
  grooveCol,
  moistSheen = false,
  frameCol = '#a67b4d',
  cornerCol = '#7c5330',
) {
  const rows = [24, 42, 60, 76];
  return `
    <rect x="4" y="4" width="104" height="88" rx="10" fill="${frameCol}" stroke="${INK}" stroke-width="2.6"/>
    <rect x="9" y="9" width="94" height="78" rx="7" fill="${baseGrad}" stroke="${cornerCol}" stroke-width="1.8"/>
    <!-- Corner timber pegs -->
    <circle cx="10" cy="10" r="2.8" fill="${cornerCol}" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="102" cy="10" r="2.8" fill="${cornerCol}" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="10" cy="86" r="2.8" fill="${cornerCol}" stroke="${INK}" stroke-width="1.2"/>
    <circle cx="102" cy="86" r="2.8" fill="${cornerCol}" stroke="${INK}" stroke-width="1.2"/>
    <!-- Hand-tilled organic soil furrows -->
    ${rows
      .map(
        (y, i) => `
      <path d="M 16 ${y} Q 38 ${y - 2.5} 56 ${y} Q 76 ${y + 2.5} 96 ${y}" stroke="${grooveCol}" stroke-width="7.5" stroke-linecap="round" fill="none"/>
      <path d="M 16 ${y - 2.5} Q 38 ${y - 5} 56 ${y - 2.5} Q 76 ${y} 96 ${y - 2.5}" stroke="${ridgeCol}" stroke-width="3.2" stroke-linecap="round" fill="none"/>
      ${
        moistSheen
          ? `<path d="M ${26 + i * 14} ${y - 2} Q ${36 + i * 14} ${y - 3.5} ${46 + i * 14} ${y - 2}" stroke="#bae6fd" stroke-width="2.2" stroke-linecap="round" fill="none" opacity="0.65"/>`
          : `<circle cx="${26 + i * 18}" cy="${y + 1}" r="1.8" fill="${ridgeCol}" opacity="0.7"/>`
      }`,
      )
      .join('')}`;
}

export function buildPlotBedsSvg() {
  const fw = 112;
  const fh = 96;
  const defs = `
    <linearGradient id="soilDry" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#c69362"/><stop offset="100%" stop-color="#9e6d42"/></linearGradient>
    <linearGradient id="soilWet" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#764e32"/><stop offset="100%" stop-color="#4e311d"/></linearGradient>
    <linearGradient id="soilValleyDry" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#b47e54"/><stop offset="100%" stop-color="#8b5a36"/></linearGradient>
    <linearGradient id="soilValleyWet" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#603c26"/><stop offset="100%" stop-color="#3e2416"/></linearGradient>
    <linearGradient id="meadowGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#9cc66f"/><stop offset="100%" stop-color="#78a653"/></linearGradient>`;

  const frames = [];
  // 0..2: Locked overgrown meadow plots with clover, daisies, little stake
  for (let i = 0; i < 3; i++) {
    frames.push(`
      <rect x="5" y="5" width="102" height="86" rx="10" fill="url(#meadowGrad)" stroke="#537a3a" stroke-width="2.4" stroke-dasharray="6 4"/>
      <path d="M 24 34 Q 28 24 32 34 M 66 58 Q 70 48 74 58 M 36 68 Q 40 58 44 68" stroke="#4d7c0f" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      ${
        i >= 1
          ? `<circle cx="34" cy="38" r="5" fill="#fffbeb" stroke="${INK}" stroke-width="1.3"/><circle cx="34" cy="38" r="2" fill="#facc15"/>`
          : ''
      }
      ${
        i === 2
          ? `<circle cx="76" cy="34" r="4.5" fill="#fbcfe8" stroke="${INK}" stroke-width="1.3"/><circle cx="76" cy="34" r="1.8" fill="#facc15"/>`
          : ''
      }
      <!-- Tiny wooden survey stake -->
      <rect x="82" y="58" width="9" height="22" rx="2" fill="#a47148" stroke="${INK}" stroke-width="1.8"/>
      <line x1="82" y1="64" x2="91" y2="64" stroke="#facc15" stroke-width="2.6"/>`);
  }
  // 3: Unlocked untilled grassy soil bed (ready for Hoe [2]!)
  frames.push(`
    <rect x="4" y="4" width="104" height="88" rx="10" fill="#c29561" stroke="${INK}" stroke-width="2.6"/>
    <rect x="9" y="9" width="94" height="78" rx="7" fill="url(#meadowGrad)" stroke="#6c8f43" stroke-width="1.8"/>
    <path d="M 28 40 Q 32 30 36 40 M 56 54 Q 60 44 64 54 M 78 34 Q 82 24 86 34 M 40 72 Q 44 62 48 72" stroke="#4d7c0f" stroke-width="2.8" stroke-linecap="round" fill="none"/>
    <circle cx="72" cy="68" r="3" fill="#b48352" opacity="0.5"/>
    <circle cx="34" cy="56" r="2.5" fill="#b48352" opacity="0.5"/>`);
  // 4: Tilled dry
  frames.push(drawBedFurrows('url(#soilDry)', '#dca974', '#815532', false));
  // 5: Tilled wet
  frames.push(drawBedFurrows('url(#soilWet)', '#946542', '#3a2214', true));
  // 6: Greenhouse dry (cream stone raised bed)
  frames.push(drawBedFurrows('url(#soilDry)', '#dca974', '#815532', false, '#e7dec8', '#b8ab8e'));
  // 7: Greenhouse wet
  frames.push(drawBedFurrows('url(#soilWet)', '#946542', '#3a2214', true, '#e7dec8', '#b8ab8e'));
  // 8: fert_bio overlay (sparkling emerald humus droplets)
  frames.push(`
    ${[
      [26, 28],
      [78, 24],
      [48, 46],
      [84, 62],
      [30, 70],
      [62, 74],
    ]
      .map(
        ([x, y]) =>
          `<circle cx="${x}" cy="${y}" r="4.2" fill="#84cc16" stroke="${INK}" stroke-width="1.4"/><circle cx="${x - 1}" cy="${y - 1.2}" r="1.4" fill="#ecfccb"/>`,
      )
      .join('')}`);
  // 9: fert_worm overlay (rich rose-vermicompost granules)
  frames.push(`
    ${[
      [28, 30],
      [76, 26],
      [50, 48],
      [82, 66],
      [32, 72],
      [64, 72],
    ]
      .map(
        ([x, y]) =>
          `<ellipse cx="${x}" cy="${y}" rx="5" ry="3.2" fill="#fb7185" stroke="${INK}" stroke-width="1.4"/><circle cx="${x - 1}" cy="${y - 0.8}" r="1.3" fill="#ffe4e6"/>`,
      )
      .join('')}`);
  // 10: fert_golden overlay (shimmering gold-dust stars)
  frames.push(`
    ${[
      [26, 28],
      [80, 26],
      [54, 44],
      [84, 66],
      [28, 68],
      [60, 74],
    ]
      .map(
        ([x, y]) =>
          `<path d="M ${x} ${y - 6} L ${x + 1.8} ${y - 1.8} L ${x + 6} ${y} L ${x + 1.8} ${y + 1.8} L ${x} ${y + 6} L ${x - 1.8} ${y + 1.8} L ${x - 6} ${y} L ${x - 1.8} ${y - 1.8} Z" fill="#fef08a" stroke="#d97706" stroke-width="1.2"/>`,
      )
      .join('')}`);
  // 11: valley_locked (lavender wildflower terrace)
  frames.push(`
    <rect x="5" y="5" width="102" height="86" rx="10" fill="url(#meadowGrad)" stroke="#6d597a" stroke-width="2.4" stroke-dasharray="6 4"/>
    <circle cx="32" cy="34" r="5" fill="#e9d5ff" stroke="${INK}" stroke-width="1.3"/><circle cx="32" cy="34" r="2" fill="#a855f7"/>
    <circle cx="72" cy="40" r="5" fill="#fbcfe8" stroke="${INK}" stroke-width="1.3"/><circle cx="72" cy="40" r="2" fill="#facc15"/>
    <circle cx="48" cy="66" r="4.5" fill="#fffbeb" stroke="${INK}" stroke-width="1.3"/>
    <rect x="82" y="58" width="9" height="22" rx="2" fill="#a47148" stroke="${INK}" stroke-width="1.8"/>`);
  // 12: valley_dry
  frames.push(drawBedFurrows('url(#soilValleyDry)', '#d09b6c', '#74482a', false, '#d8c3a5', '#8e6b4f'));
  // 13: valley_wet
  frames.push(drawBedFurrows('url(#soilValleyWet)', '#83563a', '#2e1a0f', true, '#d8c3a5', '#8e6b4f'));

  const chunks = frames.map((f, idx) => `<g transform="translate(${idx * fw}, 0)">${f}</g>`).join('\n');
  const width = fw * frames.length;
  return {
    width,
    height: fh,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${fh}" viewBox="0 0 ${width} ${fh}" shape-rendering="geometricPrecision"><defs>${defs}</defs>${chunks}</svg>`,
  };
}

// =============================================================================
// 3. FARM ICONS ATLAS (1 row x 20 frames, 64x64 per frame -> 1280x64)
//    0 egg, 1 duck_egg, 2 milk, 3 goat_milk, 4 wool, 5 truffle, 6 honey,
//    7 royal_honey, 8 fruit, 9 artisan_done, 10 order_ready, 11 hungry,
//    12 heart, 13 water_drop, 14 golden_star, 15 lock, 16 tractor,
//    17 helper_work, 18 surge_coin, 19 valley_portal
// =============================================================================
function bubbleBase(bg = '#fffbeb', border = '#b45309') {
  return `
    <circle cx="32" cy="30" r="23" fill="${bg}" stroke="${INK}" stroke-width="3"/>
    <circle cx="32" cy="30" r="19.5" fill="none" stroke="${border}" stroke-width="1.5" opacity="0.45"/>
    <polygon points="26,51 32,60 38,51" fill="${bg}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
    <rect x="27" y="48" width="10" height="5" fill="${bg}"/>`;
}

export function buildFarmIconsAtlasSvg() {
  const fw = 64;
  const fh = 64;
  const icons = [
    // 0: egg
    `${bubbleBase('#fffbeb', '#d97706')}
     <path d="M 32 15 C 24 16, 20 28, 22 36 C 24 43, 40 43, 42 36 C 44 28, 40 16, 32 15 Z" fill="#fef3c7" stroke="${INK}" stroke-width="2.4"/>
     <ellipse cx="28" cy="24" rx="2.6" ry="4.5" transform="rotate(-15 28 24)" fill="#ffffff"/>`,
    // 1: duck_egg
    `${bubbleBase('#ecfeff', '#0891b2')}
     <path d="M 32 15 C 24 16, 20 28, 22 36 C 24 43, 40 43, 42 36 C 44 28, 40 16, 32 15 Z" fill="#a5f3fc" stroke="${INK}" stroke-width="2.4"/>
     <ellipse cx="28" cy="24" rx="2.6" ry="4.5" transform="rotate(-15 28 24)" fill="#ffffff"/>`,
    // 2: milk bottle
    `${bubbleBase('#f8fafc', '#2563eb')}
     <path d="M 27 16 L 37 16 L 37 22 L 41 27 L 41 43 C 41 45, 23 45, 23 43 L 23 27 L 27 22 Z" fill="#ffffff" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
     <rect x="26" y="13" width="12" height="4.5" rx="2" fill="#3b82f6" stroke="${INK}" stroke-width="1.8"/>
     <rect x="25" y="29" width="14" height="7" fill="#93c5fd"/>`,
    // 3: goat_milk jug
    `${bubbleBase('#fefce8', '#ca8a04')}
     <path d="M 27 16 L 37 16 L 36 22 L 42 29 L 40 43 L 24 43 L 22 29 L 28 22 Z" fill="#fef9c3" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
     <path d="M 39 24 C 46 24, 46 35, 40 36" stroke="${INK}" stroke-width="2.5" fill="none"/>`,
    // 4: wool ball
    `${bubbleBase('#fdf4ff', '#9333ea')}
     <circle cx="32" cy="30" r="14" fill="#fffdf7" stroke="${INK}" stroke-width="2.4"/>
     <path d="M 21 27 Q 32 21 43 27 M 22 35 Q 32 29 42 35 M 29 17 Q 36 30 28 43" stroke="#d8b4fe" stroke-width="2.2" fill="none"/>`,
    // 5: truffle
    `${bubbleBase('#fef3c7', '#78350f')}
     <path d="M 22 34 C 20 22, 30 16, 38 19 C 45 22, 46 35, 38 41 C 30 44, 23 41, 22 34 Z" fill="#5c4033" stroke="${INK}" stroke-width="2.4"/>
     <circle cx="29" cy="26" r="2.2" fill="#8b654c"/><circle cx="37" cy="31" r="2.5" fill="#8b654c"/><circle cx="31" cy="36" r="2" fill="#8b654c"/>`,
    // 6: honey jar
    `${bubbleBase('#fffbeb', '#d97706')}
     <rect x="22" y="22" width="20" height="21" rx="6" fill="#f59e0b" stroke="${INK}" stroke-width="2.4"/>
     <rect x="24" y="16" width="16" height="6" rx="2" fill="#fde68a" stroke="${INK}" stroke-width="2"/>
     <ellipse cx="28" cy="30" rx="2.4" ry="5" fill="#fef08a" opacity="0.7"/>`,
    // 7: royal_honey
    `${bubbleBase('#fef9c3', '#ca8a04')}
     <rect x="22" y="23" width="20" height="20" rx="6" fill="#facc15" stroke="${INK}" stroke-width="2.4"/>
     <polygon points="23,21 26,13 32,18 38,13 41,21" fill="#f59e0b" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
     <circle cx="32" cy="33" r="4" fill="#fef9c3"/>`,
    // 8: orchard fruit
    `${bubbleBase('#fff7ed', '#ea580c')}
     <circle cx="32" cy="32" r="12" fill="#fb923c" stroke="${INK}" stroke-width="2.4"/>
     <path d="M 32 20 Q 37 13 42 17 Q 37 21 32 20 Z" fill="#4ade80" stroke="${INK}" stroke-width="1.6"/>
     <circle cx="28" cy="28" r="3" fill="#ffedd5" opacity="0.7"/>`,
    // 9: artisan_done
    `${bubbleBase('#fef3c7', '#b45309')}
     <path d="M 20 38 C 19 25, 25 20, 32 20 C 39 20, 45 25, 44 38 Z" fill="#f59e0b" stroke="${INK}" stroke-width="2.4"/>
     <path d="M 25 27 L 28 33 M 32 25 L 34 33 M 38 27 L 39 33" stroke="#fef3c7" stroke-width="2.2" stroke-linecap="round"/>`,
    // 10: order_ready
    `${bubbleBase('#fffbeb', '#d97706')}
     <rect x="22" y="17" width="20" height="26" rx="3" fill="#fef3c7" stroke="${INK}" stroke-width="2.2"/>
     <path d="M 26 24 L 38 24 M 26 30 L 38 30 M 26 36 L 33 36" stroke="#92400e" stroke-width="2.2" stroke-linecap="round"/>
     <circle cx="38" cy="38" r="5" fill="#dc2626" stroke="${INK}" stroke-width="1.6"/>`,
    // 11: hungry (golden hay / food need!)
    `${bubbleBase('#fef2f2', '#ef4444')}
     <rect x="19" y="22" width="26" height="17" rx="4" fill="#facc15" stroke="${INK}" stroke-width="2.4"/>
     <line x1="27" y1="22" x2="27" y2="39" stroke="#dc2626" stroke-width="2.6"/>
     <line x1="37" y1="22" x2="37" y2="39" stroke="#dc2626" stroke-width="2.6"/>`,
    // 12: heart
    `<path d="M 32 52 C 12 38, 10 18, 22 14 C 28 12, 32 18, 32 21 C 32 18, 36 12, 42 14 C 54 18, 52 38, 32 52 Z" fill="#fb7185" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
     <ellipse cx="23" cy="23" rx="3.5" ry="5.5" transform="rotate(-25 23 23)" fill="#ffe4e6" opacity="0.8"/>`,
    // 13: water_drop
    `<path d="M 32 10 C 46 28, 48 44, 32 52 C 16 44, 18 28, 32 10 Z" fill="#38bdf8" stroke="${INK}" stroke-width="3"/>
     <ellipse cx="26" cy="33" rx="3.2" ry="6" transform="rotate(-18 26 33)" fill="#e0f2fe" opacity="0.85"/>`,
    // 14: golden_star
    `<polygon points="32,8 39,23 55,25 43,36 46,52 32,44 18,52 21,36 9,25 25,23" fill="#facc15" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
     <polygon points="32,16 36,25 45,26 38,33 40,42 32,37 24,42 26,33 19,26 28,25" fill="#fef9c3" opacity="0.7"/>`,
    // 15: lock
    `<path d="M 22 28 L 22 21 C 22 14, 42 14, 42 21 L 42 28" stroke="${INK}" stroke-width="4.5" fill="none"/>
     <rect x="17" y="27" width="30" height="24" rx="5" fill="#fbbf24" stroke="${INK}" stroke-width="2.8"/>
     <circle cx="32" cy="38" r="3.6" fill="${INK}"/><rect x="30.5" y="39" width="3" height="6" fill="${INK}"/>`,
    // 16: tractor
    `${bubbleBase('#fef2f2', '#dc2626')}
     <rect x="20" y="24" width="22" height="12" rx="3" fill="#dc2626" stroke="${INK}" stroke-width="2"/>
     <rect x="22" y="17" width="11" height="9" rx="2" fill="#bae6fd" stroke="${INK}" stroke-width="1.8"/>
     <circle cx="25" cy="38" r="6" fill="#334155" stroke="${INK}" stroke-width="2"/><circle cx="25" cy="38" r="2.2" fill="#facc15"/>
     <circle cx="39" cy="39" r="4.5" fill="#334155" stroke="${INK}" stroke-width="2"/>`,
    // 17: helper_work (Vietnamese conical hat + sparkle)
    `${bubbleBase('#f0fdf4', '#16a34a')}
     <polygon points="32,16 16,38 48,38" fill="#fde68a" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
     <path d="M 22 30 L 42 30" stroke="#dc2626" stroke-width="2.4"/>`,
    // 18: surge_coin
    `<circle cx="32" cy="32" r="22" fill="#facc15" stroke="${INK}" stroke-width="3"/>
     <circle cx="32" cy="32" r="16" fill="#fde047" stroke="#ca8a04" stroke-width="2"/>
     <path d="M 32 21 L 32 43 M 24 29 L 32 21 L 40 29" stroke="#92400e" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
    // 19: valley_portal
    `<circle cx="32" cy="32" r="22" fill="#a855f7" stroke="${INK}" stroke-width="3"/>
     <circle cx="32" cy="32" r="15" fill="#38bdf8" stroke="#e9d5ff" stroke-width="2.5"/>
     <circle cx="32" cy="32" r="7" fill="#fef08a"/>`,
  ];

  const chunks = icons.map((ic, idx) => `<g transform="translate(${idx * fw}, 0)">${ic}</g>`).join('\n');
  const width = fw * icons.length;
  return {
    width,
    height: fh,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${fh}" viewBox="0 0 ${width} ${fh}" shape-rendering="geometricPrecision">${chunks}</svg>`,
  };
}
