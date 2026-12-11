/**
 * High-Craft 2x HD Cozy Illustrated 14-Crop Growth Atlas (6 stages x 14 crops).
 * Frame size: 112x120 px (2x HD of 56x60 logical world display size).
 * Sheet size: 672x1680 px.
 */

const INK = '#3f2c1f';
const SHADOW = 'rgba(42, 54, 34, 0.24)';

const CROP_ORDER = [
  'crop_rice',
  'crop_corn',
  'crop_watermelon',
  'crop_tomato',
  'crop_chili',
  'crop_carrot',
  'crop_sunflower',
  'crop_strawberry',
  'crop_golden_lotus',
  'crop_jasmine',
  'crop_lavender',
  'crop_oolong_tea',
  'crop_robusta_coffee',
  'crop_velvet_rose',
];

const SEED_ACCENT = {
  crop_rice: '#facc15',
  crop_corn: '#fbbf24',
  crop_watermelon: '#4ade80',
  crop_tomato: '#f87171',
  crop_chili: '#ef4444',
  crop_carrot: '#fb923c',
  crop_sunflower: '#fde047',
  crop_strawberry: '#fb7185',
  crop_golden_lotus: '#fcd34d',
  crop_jasmine: '#fffbeb',
  crop_lavender: '#c084fc',
  crop_oolong_tea: '#86efac',
  crop_robusta_coffee: '#dc2626',
  crop_velvet_rose: '#e11d48',
};

function sparkleStar(x, y, r, color = '#fef08a') {
  return `<path d="M ${x} ${y - r} Q ${x + r * 0.22} ${y - r * 0.22} ${x + r} ${y} Q ${x + r * 0.22} ${y + r * 0.22} ${x} ${y + r} Q ${x - r * 0.22} ${y + r * 0.22} ${x - r} ${y} Q ${x - r * 0.22} ${y - r * 0.22} ${x} ${y - r} Z" fill="${color}" stroke="#d97706" stroke-width="1"/>`;
}

function goldenAura() {
  return `
    <ellipse cx="56" cy="70" rx="38" ry="32" fill="url(#goldGlow)" opacity="0.65"/>
    ${sparkleStar(24, 36, 7.5)}
    ${sparkleStar(88, 40, 6.5)}
    ${sparkleStar(56, 20, 8.5, '#ffffff')}
    ${sparkleStar(78, 86, 5.5)}`;
}

function drawSeedStage(cropId) {
  const accent = SEED_ACCENT[cropId] ?? '#86efac';
  const mounds = [
    [34, 92],
    [56, 86],
    [78, 92],
    [45, 99],
    [68, 99],
  ];
  return `
    <ellipse cx="56" cy="96" rx="34" ry="12" fill="${SHADOW}"/>
    ${mounds
      .map(
        ([x, y], i) => `
      <ellipse cx="${x}" cy="${y + 2}" rx="9.5" ry="4.8" fill="#7c5338" stroke="${INK}" stroke-width="1.8"/>
      <ellipse cx="${x}" cy="${y + 1}" rx="6.5" ry="2.6" fill="#9a6c49"/>
      <ellipse cx="${x}" cy="${y - 1.5}" rx="3.4" ry="2.4" fill="${accent}" stroke="${INK}" stroke-width="1.4"/>
      ${
        i % 2 === 1
          ? `<path d="M ${x} ${y - 3} Q ${x - 4} ${y - 9} ${x - 7} ${y - 7} Q ${x - 3} ${y - 4} ${x} ${y - 3} Z" fill="#84cc16" stroke="${INK}" stroke-width="1.3"/>
             <path d="M ${x} ${y - 3} Q ${x + 4} ${y - 10} ${x + 7} ${y - 7} Q ${x + 3} ${y - 4} ${x} ${y - 3} Z" fill="#a3e635" stroke="${INK}" stroke-width="1.3"/>`
          : ''
      }`,
      )
      .join('')}`;
}

function drawSproutStage(cropId) {
  if (cropId === 'crop_golden_lotus') {
    return `
      <ellipse cx="56" cy="94" rx="32" ry="12" fill="${SHADOW}"/>
      <path d="M 28 91 C 28 79, 52 78, 56 88 L 46 92 L 56 94 C 50 102, 28 100, 28 91 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
      <path d="M 84 91 C 84 80, 62 79, 58 88 L 68 91 L 58 94 C 63 102, 84 100, 84 91 Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="2.2"/>
      <path d="M 56 88 C 52 78, 52 67, 56 62 C 60 67, 60 78, 56 88 Z" fill="#fef08a" stroke="${INK}" stroke-width="2"/>`;
  }
  if (cropId === 'crop_rice' || cropId === 'crop_corn' || cropId === 'crop_lavender') {
    const blades = [
      [36, 94, -10, -28],
      [48, 96, -5, -34],
      [58, 95, 4, -36],
      [70, 94, 11, -30],
    ];
    return `
      <ellipse cx="56" cy="96" rx="28" ry="9" fill="${SHADOW}"/>
      ${blades
        .map(
          ([x, y, dx, dy]) => `
        <path d="M ${x - 3} ${y} Q ${x + dx * 0.4} ${y + dy * 0.55} ${x + dx} ${y + dy} Q ${x + dx * 0.7 + 4} ${y + dy * 0.5} ${x + 3} ${y} Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
        )
        .join('')}`;
  }
  const shoots = [
    [40, 94, 0.85],
    [60, 90, 1.05],
    [74, 96, 0.8],
  ];
  return `
    <ellipse cx="56" cy="96" rx="30" ry="10" fill="${SHADOW}"/>
    ${shoots
      .map(
        ([x, y, s]) => `
      <g transform="translate(${x}, ${y}) scale(${s})">
        <path d="M 0 2 Q -1 -12 0 -20" stroke="#4d7c0f" stroke-width="3.2" stroke-linecap="round" fill="none"/>
        <path d="M 0 -17 C -10 -26, -18 -20, -14 -12 C -10 -7, -2 -10, 0 -17 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2"/>
        <path d="M 0 -18 C 10 -28, 19 -21, 14 -13 C 10 -8, 2 -11, 0 -18 Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="2"/>
      </g>`,
      )
      .join('')}`;
}

function drawWitheredStage(cropId) {
  const tall =
    cropId === 'crop_corn' ||
    cropId === 'crop_sunflower' ||
    cropId === 'crop_rice' ||
    cropId === 'crop_tomato';
  return `
    <ellipse cx="56" cy="97" rx="28" ry="8" fill="${SHADOW}"/>
    ${
      tall
        ? `<path d="M 42 96 Q 36 72 26 58 M 56 97 Q 58 68 72 50 M 68 96 Q 76 76 86 68" stroke="#78573a" stroke-width="4" stroke-linecap="round" fill="none"/>
           <path d="M 26 58 Q 16 64 22 72 Q 30 68 26 58 Z M 72 50 Q 82 54 78 64 Q 68 62 72 50 Z" fill="#a88054" stroke="${INK}" stroke-width="1.8"/>`
        : `<path d="M 30 94 C 24 84, 34 74, 44 79 C 48 68, 64 68, 68 79 C 78 74, 88 84, 82 94 C 74 100, 38 100, 30 94 Z" fill="#9c7a52" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>
           <path d="M 40 86 Q 34 78 28 84 M 56 80 Q 56 72 60 76 M 72 86 Q 78 78 84 84" stroke="#6b4e31" stroke-width="2.4" stroke-linecap="round" fill="none"/>`
    }`;
}

// Detailed blooming & mature botanical renderers for each of the 14 crops
function drawCropBotanical(cropId, stage) {
  const isMature = stage === 'mature' || stage === 'mature_golden';
  const isGold = stage === 'mature_golden';
  const goldFx = isGold ? goldenAura() : '';

  switch (cropId) {
    case 'crop_rice': {
      const stalkPositions = [32, 44, 56, 68, 80];
      const grainFill = isGold ? '#fef08a' : isMature ? '#f59e0b' : '#bef264';
      const grainHi = isGold ? '#ffffff' : isMature ? '#fde047' : '#ecfccb';
      return `${goldFx}
        <ellipse cx="56" cy="99" rx="36" ry="10" fill="${SHADOW}"/>
        <!-- Lush emerald paddy blade clump at base -->
        <path d="M 26 98 Q 18 76 24 62 Q 32 78 38 98 Z M 86 98 Q 94 76 88 62 Q 80 78 74 98 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="1.8"/>
        ${stalkPositions
          .map((x, idx) => {
            const lean = (idx - 2) * 6;
            const h = isMature ? 62 : 48;
            const topX = x + lean;
            const topY = 98 - h;
            const dir = idx < 2 ? -1 : 1;
            const droopX = topX + dir * 13;
            const droopY = topY + (isMature ? 22 : 12);
            const midX = (topX + droopX) / 2 + dir * 3;
            const midY = topY - 4;
            return `
              <path d="M ${x} 99 Q ${x + lean * 0.35} ${98 - h * 0.55} ${topX} ${topY}" stroke="#4d7c0f" stroke-width="3.4" stroke-linecap="round" fill="none"/>
              <path d="M ${topX} ${topY} Q ${midX} ${midY} ${droopX} ${droopY}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" fill="none"/>
              ${
                isMature
                  ? [0.22, 0.48, 0.74, 0.96]
                      .map((t) => {
                        const gx = (1 - t) * (1 - t) * topX + 2 * (1 - t) * t * midX + t * t * droopX;
                        const gy = (1 - t) * (1 - t) * topY + 2 * (1 - t) * t * midY + t * t * droopY;
                        return `<ellipse cx="${gx.toFixed(1)}" cy="${gy.toFixed(1)}" rx="4.2" ry="5.6" transform="rotate(${dir * 24} ${gx.toFixed(1)} ${gy.toFixed(1)})" fill="${t > 0.6 ? grainHi : grainFill}" stroke="${INK}" stroke-width="1.6"/>`;
                      })
                      .join('')
                  : `<ellipse cx="${midX.toFixed(1)}" cy="${(midY + 5).toFixed(1)}" rx="4" ry="7" transform="rotate(${dir * 20} ${midX.toFixed(1)} ${(midY + 5).toFixed(1)})" fill="#a3e635" stroke="${INK}" stroke-width="1.6"/>`
              }`;
          })
          .join('')}`;
    }

    case 'crop_corn': {
      const cobFill = isGold ? '#fef08a' : '#facc15';
      return `${goldFx}
        <ellipse cx="56" cy="100" rx="32" ry="10" fill="${SHADOW}"/>
        <!-- Two sturdy lush cornstalks -->
        ${[42, 70]
          .map((x, i) => {
            const topY = isMature ? 24 : 38;
            return `
              <!-- Arching broad corn leaves -->
              <path d="M ${x} 84 C ${x - 24} 78, ${x - 28} 62, ${x - 16} 56 C ${x - 10} 64, ${x - 4} 72, ${x} 76 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2"/>
              <path d="M ${x} 74 C ${x + 24} 66, ${x + 28} 52, ${x + 16} 46 C ${x + 10} 54, ${x + 4} 62, ${x} 66 Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="2"/>
              <!-- Main stalk -->
              <rect x="${x - 4}" y="${topY}" width="8" height="${100 - topY}" rx="3.5" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
              <!-- Golden tassel crown -->
              <path d="M ${x} ${topY} L ${x - 7} ${topY - 9} M ${x} ${topY} L ${x} ${topY - 12} M ${x} ${topY} L ${x + 7} ${topY - 9}" stroke="#eab308" stroke-width="2.4" stroke-linecap="round"/>
              ${
                isMature
                  ? `<!-- Plump golden corn cob peeking out of husk -->
                     <g transform="translate(${x + (i === 0 ? -9 : 9)}, 62) rotate(${i === 0 ? -24 : 24})">
                       <ellipse cx="0" cy="-2" rx="7.5" ry="14" fill="${cobFill}" stroke="${INK}" stroke-width="2"/>
                       <path d="M -4 -10 L 4 -10 M -5 -4 L 5 -4 M -5 2 L 5 2 M 0 -13 L 0 8" stroke="#d97706" stroke-width="1.3" opacity="0.7"/>
                       <path d="M -8 2 Q -9 14 0 15 Q 9 14 8 2 Q 3 10 0 8 Q -3 10 -8 2 Z" fill="#65a30d" stroke="${INK}" stroke-width="1.8"/>
                     </g>`
                  : ''
              }`;
          })
          .join('')}`;
    }

    case 'crop_watermelon': {
      const melonFill = isGold ? 'url(#melonGold)' : 'url(#melonGreen)';
      const stripeCol = isGold ? '#b45309' : '#14532d';
      return `${goldFx}
        <ellipse cx="56" cy="96" rx="40" ry="12" fill="${SHADOW}"/>
        <!-- Trailing curled melon vines & lobed leaves -->
        <path d="M 18 90 Q 34 74 56 84 Q 78 72 94 88" stroke="#4d7c0f" stroke-width="4" stroke-linecap="round" fill="none"/>
        <path d="M 24 88 C 14 78, 22 64, 34 70 C 40 74, 38 88, 24 88 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2"/>
        <path d="M 88 88 C 98 78, 90 64, 78 70 C 72 74, 74 88, 88 88 Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="2"/>
        <path d="M 56 76 C 46 60, 66 58, 66 74 Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="2"/>
        ${
          isMature
            ? `<!-- Two plump striped watermelons -->
               <g transform="translate(41, 82)">
                 <ellipse cx="0" cy="0" rx="19" ry="16" fill="${melonFill}" stroke="${INK}" stroke-width="2.4"/>
                 <path d="M -9 -14 Q -13 0 -8 14 M 0 -16 Q -2 0 0 16 M 9 -14 Q 12 0 8 14" stroke="${stripeCol}" stroke-width="3" fill="none" stroke-linecap="round"/>
                 <ellipse cx="-6" cy="-7" rx="5" ry="2.6" transform="rotate(-25 -6 -7)" fill="#ffffff" opacity="0.38"/>
               </g>
               <g transform="translate(72, 85)">
                 <ellipse cx="0" cy="0" rx="16.5" ry="14" fill="${melonFill}" stroke="${INK}" stroke-width="2.4"/>
                 <path d="M -7 -12 Q -10 0 -6 12 M 1 -14 Q -1 0 1 14 M 8 -12 Q 10 0 7 12" stroke="${stripeCol}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
                 <ellipse cx="-5" cy="-6" rx="4.2" ry="2.2" transform="rotate(-25 -5 -6)" fill="#ffffff" opacity="0.38"/>
               </g>`
            : `<!-- Small growing baby melon + sunny yellow flower -->
               <circle cx="56" cy="84" r="11" fill="url(#melonGreen)" stroke="${INK}" stroke-width="2.2"/>
               <circle cx="38" cy="76" r="5" fill="#fde047" stroke="${INK}" stroke-width="1.6"/>
               <circle cx="74" cy="78" r="4.5" fill="#fde047" stroke="${INK}" stroke-width="1.6"/>`
        }`;
    }

    case 'crop_tomato': {
      const fruitFill = isGold ? '#fbbf24' : '#ef4444';
      const fruitHi = isGold ? '#fef9c3' : '#fca5a5';
      return `${goldFx}
        <ellipse cx="56" cy="99" rx="33" ry="10" fill="${SHADOW}"/>
        <!-- Warm bamboo garden stake -->
        <rect x="52" y="26" width="8" height="74" rx="3" fill="#c28e53" stroke="${INK}" stroke-width="2"/>
        <line x1="52" y1="44" x2="60" y2="44" stroke="${INK}" stroke-width="1.6"/>
        <line x1="52" y1="68" x2="60" y2="68" stroke="${INK}" stroke-width="1.6"/>
        <!-- Lush layered tomato bush foliage -->
        <circle cx="38" cy="74" r="17" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="74" cy="74" r="17" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="56" r="21" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="44" cy="64" r="15" fill="url(#leafBright)" stroke="${INK}" stroke-width="2"/>
        <circle cx="68" cy="64" r="15" fill="url(#leafBright)" stroke="${INK}" stroke-width="2"/>
        ${
          isMature
            ? [
                [40, 62],
                [66, 56],
                [53, 74],
                [73, 76],
                [38, 82],
              ]
                .map(
                  ([tx, ty]) => `
                <circle cx="${tx}" cy="${ty}" r="8.2" fill="${fruitFill}" stroke="${INK}" stroke-width="2"/>
                <circle cx="${tx - 2.6}" cy="${ty - 2.8}" r="2.4" fill="${fruitHi}"/>
                <path d="M ${tx - 4} ${ty - 7} L ${tx} ${ty - 5} L ${tx + 4} ${ty - 7}" stroke="#15803d" stroke-width="2" stroke-linecap="round" fill="none"/>`,
                )
                .join('')
            : [
                [42, 60],
                [68, 58],
                [56, 72],
              ]
                .map(
                  ([fx, fy]) =>
                    `<circle cx="${fx}" cy="${fy}" r="4.2" fill="#fef08a" stroke="${INK}" stroke-width="1.5"/>`,
                )
                .join('')
        }`;
    }

    case 'crop_chili': {
      const podFill = isGold ? '#f59e0b' : '#dc2626';
      const podHi = isGold ? '#fef08a' : '#fb7185';
      return `${goldFx}
        <ellipse cx="56" cy="98" rx="31" ry="9.5" fill="${SHADOW}"/>
        <!-- Branching compact chili shrub -->
        <circle cx="38" cy="76" r="16" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="74" cy="76" r="16" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="66" r="22" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="50" cy="60" r="14" fill="url(#leafBright)"/>
        ${
          isMature
            ? [
                [36, 70, -20],
                [50, 56, 8],
                [66, 58, 22],
                [75, 73, 18],
                [48, 78, -12],
                [63, 80, 14],
              ]
                .map(
                  ([px, py, rot]) => `
                <g transform="translate(${px}, ${py}) rotate(${rot})">
                  <path d="M -3 -5 C 4 -5, 6 4, 1 13 C -2 10, -5 2, -3 -5 Z" fill="${podFill}" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/>
                  <path d="M -1 -2 Q 1 3 0 7" stroke="${podHi}" stroke-width="1.6" stroke-linecap="round" fill="none"/>
                  <path d="M -2 -5 Q 0 -9 3 -7" stroke="#15803d" stroke-width="2" stroke-linecap="round" fill="none"/>
                </g>`,
                )
                .join('')
            : [
                [44, 62],
                [66, 62],
                [56, 72],
              ]
                .map(
                  ([fx, fy]) =>
                    `<circle cx="${fx}" cy="${fy}" r="4" fill="#ffffff" stroke="${INK}" stroke-width="1.4"/>`,
                )
                .join('')
        }`;
    }

    case 'crop_carrot': {
      const rootFill = isGold ? '#facc15' : '#f97316';
      const rootHi = isGold ? '#fef9c3' : '#fdba74';
      const roots = [34, 56, 78];
      return `${goldFx}
        <ellipse cx="56" cy="98" rx="36" ry="10" fill="${SHADOW}"/>
        ${roots
          .map(
            (x, i) => `
          <g transform="translate(${x}, ${i === 1 ? 82 : 86})">
            <!-- Lush feathery carrot fern fronds -->
            <path d="M 0 0 C -14 -14, -18 -28, -8 -36 C -2 -26, -1 -14, 0 0 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="1.9"/>
            <path d="M 0 0 C -4 -18, 0 -36, 4 -42 C 9 -30, 6 -14, 0 0 Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="1.9"/>
            <path d="M 0 0 C 12 -14, 18 -26, 10 -34 C 4 -24, 2 -12, 0 0 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="1.9"/>
            ${
              isMature
                ? `<!-- Plump bright-orange carrot shoulder peeking cleanly from soil! -->
                   <path d="M -10 0 C -10 -5, 10 -5, 10 0 C 9 8, 5 15, 0 17 C -5 15, -9 8, -10 0 Z" fill="${rootFill}" stroke="${INK}" stroke-width="2.1"/>
                   <path d="M -4 2 Q -3 7 -1 11" stroke="${rootHi}" stroke-width="2" stroke-linecap="round" fill="none"/>
                   <path d="M -5 6 L 2 6 M -3 11 L 3 11" stroke="#c2410c" stroke-width="1.4" stroke-linecap="round"/>`
                : `<ellipse cx="0" cy="4" rx="7" ry="4" fill="#fb923c" stroke="${INK}" stroke-width="1.8"/>`
            }
          </g>`,
          )
          .join('')}`;
    }

    case 'crop_sunflower': {
      const petals = (cx, cy, rOuter, rInner) => {
        const out = [];
        for (let a = 0; a < 12; a++) {
          const deg = a * 30;
          out.push(
            `<ellipse cx="${cx}" cy="${cy - rOuter * 0.72}" rx="${rOuter * 0.25}" ry="${rOuter * 0.48}" transform="rotate(${deg} ${cx} ${cy})" fill="${a % 2 === 0 ? '#facc15' : '#fbbf24'}" stroke="${INK}" stroke-width="1.6"/>`,
          );
        }
        out.push(
          `<circle cx="${cx}" cy="${cy}" r="${rInner}" fill="#78350f" stroke="${INK}" stroke-width="2.2"/>`,
        );
        out.push(`<circle cx="${cx}" cy="${cy}" r="${rInner * 0.68}" fill="#92400e"/>`);
        out.push(`<circle cx="${cx - 3}" cy="${cy - 3}" r="2" fill="#f59e0b" opacity="0.7"/>`);
        return out.join('');
      };
      return `${goldFx}
        <ellipse cx="56" cy="100" rx="30" ry="9" fill="${SHADOW}"/>
        <!-- Sturdy leafy stems -->
        <path d="M 46 99 Q 42 74 44 48" stroke="#3f6212" stroke-width="6" stroke-linecap="round" fill="none"/>
        <path d="M 66 99 Q 72 78 72 58" stroke="#4d7c0f" stroke-width="5.5" stroke-linecap="round" fill="none"/>
        <path d="M 44 82 C 26 76, 24 62, 38 66 C 44 68, 46 76, 44 82 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2"/>
        <path d="M 68 86 C 84 80, 88 68, 74 70 C 68 72, 66 80, 68 86 Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="2"/>
        ${
          isMature
            ? `${petals(72, 54, 18, 8.5)}${petals(44, 42, 23, 11)}`
            : `<circle cx="44" cy="48" r="10" fill="#65a30d" stroke="${INK}" stroke-width="2"/>
               <circle cx="44" cy="48" r="5" fill="#fde047"/>
               <circle cx="72" cy="60" r="8.5" fill="#65a30d" stroke="${INK}" stroke-width="2"/>
               <circle cx="72" cy="60" r="4" fill="#fde047"/>`
        }`;
    }

    case 'crop_strawberry': {
      const berryFill = isGold ? '#f59e0b' : '#e11d48';
      const berryHi = isGold ? '#fef08a' : '#fda4af';
      return `${goldFx}
        <ellipse cx="56" cy="96" rx="36" ry="11" fill="${SHADOW}"/>
        <!-- Scalloped lush strawberry leaf mound -->
        <circle cx="34" cy="82" r="15" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="78" cy="82" r="15" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="46" cy="70" r="16" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="66" cy="70" r="16" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="76" r="17" fill="url(#leafBright)" stroke="${INK}" stroke-width="2"/>
        <!-- Tiny white strawberry blossoms -->
        ${[
          [38, 66],
          [72, 66],
          [56, 58],
        ]
          .map(
            ([bx, by]) => `
          <circle cx="${bx}" cy="${by}" r="5.2" fill="#ffffff" stroke="${INK}" stroke-width="1.5"/>
          <circle cx="${bx}" cy="${by}" r="2.2" fill="#facc15"/>`,
          )
          .join('')}
        ${
          isMature
            ? [
                [35, 84],
                [52, 86],
                [70, 84],
                [61, 74],
                [44, 75],
              ]
                .map(
                  ([sx, sy]) => `
                <path d="M ${sx - 6.5} ${sy - 4} C ${sx - 7} ${sy + 4}, ${sx - 2} ${sy + 9}, ${sx} ${sy + 10} C ${sx + 2} ${sy + 9}, ${sx + 7} ${sy + 4}, ${sx + 6.5} ${sy - 4} C ${sx + 3} ${sy - 6}, ${sx - 3} ${sy - 6}, ${sx - 6.5} ${sy - 4} Z" fill="${berryFill}" stroke="${INK}" stroke-width="1.9"/>
                <circle cx="${sx - 2}" cy="${sy}" r="1.1" fill="${berryHi}"/>
                <circle cx="${sx + 2}" cy="${sy + 2}" r="1.1" fill="${berryHi}"/>
                <circle cx="${sx}" cy="${sy + 5}" r="1.1" fill="${berryHi}"/>
                <path d="M ${sx - 4} ${sy - 5} L ${sx} ${sy - 2} L ${sx + 4} ${sy - 5}" stroke="#15803d" stroke-width="2" stroke-linecap="round" fill="none"/>`,
                )
                .join('')
            : ''
        }`;
    }

    case 'crop_golden_lotus': {
      const petalOuter = isGold ? '#fef08a' : '#fbcfe8';
      const petalInner = isGold ? '#facc15' : '#fde047';
      return `${goldFx}
        <ellipse cx="56" cy="94" rx="38" ry="13" fill="${SHADOW}"/>
        <!-- Broad undulating Vietnamese lotus lily pads -->
        <path d="M 18 89 C 18 73, 52 72, 56 85 L 44 89 L 56 93 C 48 105, 18 103, 18 89 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
        <path d="M 94 89 C 94 73, 60 72, 56 85 L 68 89 L 56 93 C 64 105, 94 103, 94 89 Z" fill="url(#leafBright)" stroke="${INK}" stroke-width="2.2"/>
        ${
          isMature
            ? `<!-- Radiant multi-layered Golden-Pink Lotus Blossom -->
               <path d="M 56 84 C 30 82, 24 62, 34 52 C 42 58, 48 70, 56 84 Z" fill="${petalOuter}" stroke="${INK}" stroke-width="2"/>
               <path d="M 56 84 C 82 82, 88 62, 78 52 C 70 58, 64 70, 56 84 Z" fill="${petalOuter}" stroke="${INK}" stroke-width="2"/>
               <path d="M 56 84 C 36 74, 34 46, 46 38 C 52 48, 54 66, 56 84 Z" fill="${petalInner}" stroke="${INK}" stroke-width="2"/>
               <path d="M 56 84 C 76 74, 78 46, 66 38 C 60 48, 58 66, 56 84 Z" fill="${petalInner}" stroke="${INK}" stroke-width="2"/>
               <path d="M 56 84 C 46 68, 47 40, 56 30 C 65 40, 66 68, 56 84 Z" fill="#fef9c3" stroke="${INK}" stroke-width="2.2"/>
               <circle cx="56" cy="64" r="6" fill="#f59e0b" stroke="${INK}" stroke-width="1.6"/>`
            : `<path d="M 56 86 C 46 72, 46 52, 56 44 C 66 52, 66 72, 56 86 Z" fill="#fde68a" stroke="${INK}" stroke-width="2.2"/>`
        }`;
    }

    case 'crop_jasmine': {
      const starFlower = (cx, cy, r) => `
        <g transform="translate(${cx}, ${cy})">
          ${[0, 72, 144, 216, 288]
            .map(
              (a) =>
                `<ellipse cx="0" cy="${-r * 0.6}" rx="${r * 0.34}" ry="${r * 0.6}" transform="rotate(${a})" fill="${isGold ? '#fef08a' : '#fffdf7'}" stroke="${INK}" stroke-width="1.4"/>`,
            )
            .join('')}
          <circle cx="0" cy="0" r="${r * 0.3}" fill="#facc15"/>
        </g>`;
      return `${goldFx}
        <ellipse cx="56" cy="96" rx="36" ry="11" fill="${SHADOW}"/>
        <circle cx="35" cy="78" r="17" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="77" cy="78" r="17" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="66" r="22" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="74" r="18" fill="url(#leafBright)"/>
        ${
          isMature
            ? `${starFlower(38, 68, 8.5)}${starFlower(56, 54, 9.5)}${starFlower(74, 68, 8.5)}${starFlower(48, 80, 8)}${starFlower(66, 80, 8)}`
            : `${starFlower(46, 66, 6.5)}${starFlower(66, 68, 6.5)}`
        }`;
    }

    case 'crop_lavender': {
      const spikeCol = isGold ? '#facc15' : '#8b5cf6';
      const spikeHi = isGold ? '#fef9c3' : '#ddd6fe';
      const spikes = [
        [32, 92, -10, 44],
        [42, 94, -5, 34],
        [52, 95, -1, 28],
        [62, 95, 2, 30],
        [72, 94, 6, 36],
        [80, 92, 10, 46],
      ];
      return `${goldFx}
        <ellipse cx="56" cy="97" rx="34" ry="10" fill="${SHADOW}"/>
        <!-- Silvery-sage foliage base -->
        <ellipse cx="56" cy="90" rx="28" ry="11" fill="#6b8e78" stroke="${INK}" stroke-width="2"/>
        ${spikes
          .map(
            ([x, y, dx, topY]) => `
          <path d="M ${x} ${y} Q ${x + dx * 0.4} ${(y + topY) / 2} ${x + dx} ${topY}" stroke="#4d7c0f" stroke-width="2.8" stroke-linecap="round" fill="none"/>
          ${
            isMature
              ? [0, 7, 14, 21]
                  .map(
                    (off, bi) => `
                  <ellipse cx="${x + dx * (1 - off / 40)}" cy="${topY + off}" rx="${4.5 + bi * 0.5}" ry="4.4" fill="${bi % 2 === 0 ? spikeHi : spikeCol}" stroke="${INK}" stroke-width="1.5"/>`,
                  )
                  .join('')
              : `<ellipse cx="${x + dx}" cy="${topY + 6}" rx="4.2" ry="6.5" fill="${spikeCol}" stroke="${INK}" stroke-width="1.5"/>`
          }`,
          )
          .join('')}`;
    }

    case 'crop_oolong_tea': {
      const budCol = isGold ? '#fef08a' : '#bef264';
      return `${goldFx}
        <ellipse cx="56" cy="96" rx="38" ry="11" fill="${SHADOW}"/>
        <!-- Sculpted terraced highland tea shrub -->
        <path d="M 20 86 C 18 66, 34 52, 56 50 C 78 52, 94 66, 92 86 C 84 98, 28 98, 20 86 Z" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.4"/>
        <path d="M 26 78 C 28 60, 40 50, 56 48 C 72 50, 84 60, 86 78 C 76 86, 36 86, 26 78 Z" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2"/>
        <ellipse cx="56" cy="60" rx="24" ry="12" fill="url(#leafBright)"/>
        <!-- Tender bright-lime tea buds on canopy crown -->
        ${(isMature
          ? [
              [34, 62],
              [46, 52],
              [58, 48],
              [70, 53],
              [80, 63],
              [44, 68],
              [66, 68],
            ]
          : [
              [48, 56],
              [64, 56],
            ]
        )
          .map(
            ([bx, by]) => `
          <path d="M ${bx} ${by + 4} Q ${bx - 5} ${by - 4} ${bx - 7} ${by - 7} Q ${bx - 1} ${by - 5} ${bx} ${by + 2} Z" fill="${budCol}" stroke="${INK}" stroke-width="1.4"/>
          <path d="M ${bx} ${by + 4} Q ${bx + 5} ${by - 5} ${bx + 7} ${by - 8} Q ${bx + 1} ${by - 5} ${bx} ${by + 2} Z" fill="#ecfccb" stroke="${INK}" stroke-width="1.4"/>`,
          )
          .join('')}`;
    }

    case 'crop_robusta_coffee': {
      const cherryFill = isGold ? '#f59e0b' : '#be123c';
      const cherryHi = isGold ? '#fef08a' : '#fda4af';
      return `${goldFx}
        <ellipse cx="56" cy="99" rx="30" ry="9" fill="${SHADOW}"/>
        <!-- Woody coffee trunk -->
        <rect x="51" y="74" width="10" height="24" rx="4" fill="#7c4f2b" stroke="${INK}" stroke-width="2"/>
        <!-- Glossy dark-green tropical coffee canopy -->
        <circle cx="36" cy="64" r="18" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="76" cy="64" r="18" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="48" r="23" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="60" r="19" fill="url(#leafBright)"/>
        ${
          isMature
            ? [
                [38, 58],
                [44, 64],
                [56, 44],
                [63, 49],
                [72, 60],
                [66, 67],
                [50, 70],
                [57, 73],
              ]
                .map(
                  ([cx, cy]) => `
                <circle cx="${cx}" cy="${cy}" r="5.2" fill="${cherryFill}" stroke="${INK}" stroke-width="1.7"/>
                <circle cx="${cx - 1.6}" cy="${cy - 1.6}" r="1.5" fill="${cherryHi}"/>`,
                )
                .join('')
            : [
                [44, 56],
                [66, 56],
                [56, 44],
              ]
                .map(
                  ([fx, fy]) =>
                    `<circle cx="${fx}" cy="${fy}" r="4.2" fill="#ffffff" stroke="${INK}" stroke-width="1.4"/>`,
                )
                .join('')
        }`;
    }

    case 'crop_velvet_rose':
    default: {
      const roseOuter = isGold ? '#f59e0b' : '#be123c';
      const roseMid = isGold ? '#facc15' : '#e11d48';
      const roseInner = isGold ? '#fef9c3' : '#fb7185';
      const rose = (cx, cy, r) => `
        <g transform="translate(${cx}, ${cy})">
          <circle cx="0" cy="0" r="${r}" fill="${roseOuter}" stroke="${INK}" stroke-width="2"/>
          <circle cx="0" cy="-0.5" r="${r * 0.72}" fill="${roseMid}" stroke="${INK}" stroke-width="1.4"/>
          <path d="M ${-r * 0.42} 0 C ${-r * 0.35} ${-r * 0.45}, ${r * 0.4} ${-r * 0.42}, ${r * 0.35} ${r * 0.15} C ${r * 0.2} ${r * 0.4}, ${-r * 0.2} ${r * 0.32}, 0 0" stroke="${roseInner}" stroke-width="2.2" stroke-linecap="round" fill="none"/>
        </g>`;
      return `${goldFx}
        <ellipse cx="56" cy="97" rx="34" ry="10" fill="${SHADOW}"/>
        <circle cx="36" cy="78" r="17" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="76" cy="78" r="17" fill="url(#leafDeep)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="64" r="23" fill="url(#leafEmerald)" stroke="${INK}" stroke-width="2.2"/>
        <circle cx="56" cy="74" r="17" fill="url(#leafBright)"/>
        ${
          isMature
            ? `${rose(39, 66, 10.5)}${rose(73, 66, 10.5)}${rose(56, 50, 12.5)}${rose(56, 76, 10.5)}`
            : `${rose(46, 62, 6.5)}${rose(66, 64, 6.5)}`
        }`;
    }
  }
}

export function buildCropsAtlasSvg() {
  const fw = 112;
  const fh = 120;
  const stages = ['seed', 'sprout', 'blooming', 'mature', 'mature_golden', 'withered'];
  const defs = `
    <linearGradient id="leafBright" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#a3e635"/>
      <stop offset="100%" stop-color="#4d7c0f"/>
    </linearGradient>
    <linearGradient id="leafEmerald" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#65a30d"/>
      <stop offset="100%" stop-color="#166534"/>
    </linearGradient>
    <linearGradient id="leafDeep" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#3f6212"/>
      <stop offset="100%" stop-color="#14532d"/>
    </linearGradient>
    <radialGradient id="melonGreen" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#86efac"/>
      <stop offset="55%" stop-color="#22c55e"/>
      <stop offset="100%" stop-color="#15803d"/>
    </radialGradient>
    <radialGradient id="melonGold" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#fef9c3"/>
      <stop offset="55%" stop-color="#facc15"/>
      <stop offset="100%" stop-color="#ca8a04"/>
    </radialGradient>
    <radialGradient id="goldGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
    </radialGradient>`;

  const chunks = [];
  for (let r = 0; r < CROP_ORDER.length; r++) {
    const cropId = CROP_ORDER[r];
    for (let c = 0; c < stages.length; c++) {
      const stage = stages[c];
      let inner = '';
      if (stage === 'seed') inner = drawSeedStage(cropId);
      else if (stage === 'sprout') inner = drawSproutStage(cropId);
      else if (stage === 'withered') inner = drawWitheredStage(cropId);
      else inner = drawCropBotanical(cropId, stage);
      chunks.push(`<g transform="translate(${c * fw}, ${r * fh})">${inner}</g>`);
    }
  }
  const width = fw * stages.length;
  const height = fh * CROP_ORDER.length;
  return {
    width,
    height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="geometricPrecision"><defs>${defs}</defs>${chunks.join('\n')}</svg>`,
  };
}
