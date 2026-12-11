/**
 * High-Craft 2x HD Cozy Illustrated Farm Livestock SVG Generators.
 * Cohesive warm sunlit palette matching Cozy Bien Hoa buildings (#3f2c1f chestnut ink, #f4ecd8 sunlit cream).
 * All sprites face RIGHT so Phaser flipX mirrors left-facing movement cleanly.
 */

const INK = '#3f2c1f';
const SHADOW_FILL = 'rgba(46, 62, 42, 0.24)';

function svgWrap(w, h, defs, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="geometricPrecision">
<defs>${defs}</defs>
${body}
</svg>`;
}

// =============================================================================
// 1. CHICKENS (3 rows x 8 cols, 64x64 per frame -> 512x192)
//    Row 0: Rooster (Vietnamese proud rooster)
//    Row 1: Hen (Warm cream & cinnamon hen)
//    Row 2: Chick (Fluffy golden baby chick)
//    Cols: 0-1 idle (breathe), 2-3 peck (head dip), 4-7 walk (bouncy 4-frame stride)
// =============================================================================
function drawChickenFrame(role, col) {
  const isIdle = col <= 1;
  const isPeck = col === 2 || col === 3;
  const isWalk = col >= 4;
  const walkStep = isWalk ? col - 4 : 0;

  const bobY = isIdle ? (col === 1 ? -1.5 : 0) : isWalk ? (walkStep % 2 === 1 ? -2.5 : 0.5) : 1.5;
  const peckAngle = isPeck ? (col === 2 ? 22 : 34) : 0;
  const legL = isWalk ? [-5, -1, 5, 1][walkStep] : 0;
  const legR = isWalk ? [5, 1, -5, -1][walkStep] : 0;
  const liftL = isWalk && walkStep === 1 ? -3 : 0;
  const liftR = isWalk && walkStep === 3 ? -3 : 0;
  const wingFlap = isWalk && walkStep % 2 === 1 ? -6 : isPeck ? 4 : 0;

  if (role === 'chick') {
    const cx = 32;
    const cy = 40 + bobY;
    const peckShiftX = isPeck ? (col === 3 ? 4.5 : 2.5) : 0;
    const peckShiftY = isPeck ? (col === 3 ? 4.5 : 3) : 0;
    return `
      <ellipse cx="32" cy="53" rx="11" ry="3.6" fill="${SHADOW_FILL}"/>
      <!-- Tiny orange legs -->
      <path d="M ${28 + legL * 0.4} 47 L ${27 + legL * 0.5} ${52 + liftL} M ${24 + legL * 0.5} ${52 + liftL} L ${30 + legL * 0.5} ${52 + liftL}" stroke="#d97706" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <path d="M ${35 + legR * 0.4} 47 L ${36 + legR * 0.5} ${52 + liftR} M ${33 + legR * 0.5} ${52 + liftR} L ${39 + legR * 0.5} ${52 + liftR}" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" fill="none"/>
      <g transform="translate(${peckShiftX}, ${peckShiftY}) rotate(${peckAngle * 0.6}, ${cx}, ${cy})">
        <!-- Fluffy golden body -->
        <ellipse cx="${cx}" cy="${cy}" rx="12.5" ry="10.5" fill="url(#chickGrad)" stroke="${INK}" stroke-width="2.2"/>
        <!-- Cute head fluff tuft -->
        <path d="M ${cx + 1} ${cy - 10} Q ${cx + 3} ${cy - 15} ${cx + 6} ${cy - 11.5} Q ${cx + 8} ${cy - 14.5} ${cx + 9} ${cy - 9.5}" fill="#fde047" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
        <!-- Tiny tail puff -->
        <path d="M ${cx - 11} ${cy - 2} Q ${cx - 16} ${cy - 5} ${cx - 13} ${cy + 2}" fill="#facc15" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
        <!-- Little wing -->
        <g transform="rotate(${wingFlap}, ${cx - 2}, ${cy})">
          <path d="M ${cx - 5} ${cy - 1} Q ${cx - 1} ${cy - 4} ${cx + 3} ${cy + 1} Q ${cx - 1} ${cy + 6} ${cx - 6} ${cy + 3} Z" fill="#f59e0b" opacity="0.45" stroke="${INK}" stroke-width="1.6"/>
        </g>
        <!-- Tiny orange beak -->
        <polygon points="${cx + 11.5},${cy - 2} ${cx + 17},${cy} ${cx + 11.5},${cy + 2.5}" fill="#f97316" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>
        <!-- Sparkling eye + rosy cheek -->
        <circle cx="${cx + 7.2}" cy="${cy - 3}" r="2.2" fill="${INK}"/>
        <circle cx="${cx + 7.8}" cy="${cy - 3.8}" r="0.8" fill="#ffffff"/>
        <ellipse cx="${cx + 5.5}" cy="${cy + 0.8}" rx="2.4" ry="1.4" fill="#fb7185" opacity="0.55"/>
        <!-- Grain dot when pecking -->
        ${isPeck && col === 3 ? `<circle cx="${cx + 16}" cy="${cy + 6}" r="1.8" fill="#fbbf24" stroke="${INK}" stroke-width="1"/>` : ''}
      </g>`;
  }

  const isRooster = role === 'rooster';
  const bodyGrad = isRooster ? 'url(#roosterBody)' : 'url(#henBody)';
  const wingFill = isRooster ? '#15803d' : '#d6a271';
  const wingHi = isRooster ? '#34d399' : '#f3d8b6';
  const bx = 30;
  const by = 38 + bobY;

  return `
    <ellipse cx="31" cy="56" rx="16.5" ry="4.8" fill="${SHADOW_FILL}"/>
    <!-- Articulated legs -->
    <g stroke="#d97706" stroke-width="2.6" stroke-linecap="round" fill="none">
      <path d="M ${26 + legL * 0.4} 46 L ${25 + legL} ${54 + liftL} M ${21 + legL} ${55 + liftL} L ${25 + legL} ${54 + liftL} L ${29 + legL} ${55 + liftL}"/>
      <path d="M ${34 + legR * 0.4} 46 L ${35 + legR} ${54 + liftR} M ${31 + legR} ${55 + liftR} L ${35 + legR} ${54 + liftR} L ${39 + legR} ${55 + liftR}" stroke="#f59e0b"/>
    </g>
    <g transform="rotate(${peckAngle}, ${bx + 2}, ${by + 2})">
      ${
        isRooster
          ? `<!-- Cascading emerald rooster tail plumes -->
             <path d="M ${bx - 12} ${by - 3} C ${bx - 24} ${by - 16}, ${bx - 26} ${by - 4}, ${bx - 20} ${by + 2} C ${bx - 16} ${by + 4}, ${bx - 12} ${by + 2}, ${bx - 10} ${by + 1} Z" fill="#0f766e" stroke="${INK}" stroke-width="2"/>
             <path d="M ${bx - 11} ${by - 5} C ${bx - 22} ${by - 22}, ${bx - 16} ${by - 20}, ${bx - 11} ${by - 11} C ${bx - 9} ${by - 7}, ${bx - 9} ${by - 4}, ${bx - 11} ${by - 5} Z" fill="#10b981" stroke="${INK}" stroke-width="2"/>
             <path d="M ${bx - 13} ${by - 1} C ${bx - 25} ${by - 8}, ${bx - 24} ${by + 4}, ${bx - 15} ${by + 5} Z" fill="#065f46" stroke="${INK}" stroke-width="1.8"/>`
          : `<!-- Cozy fan hen tail -->
             <path d="M ${bx - 12} ${by - 2} Q ${bx - 22} ${by - 11} ${bx - 17} ${by - 1} Q ${bx - 23} ${by + 2} ${bx - 14} ${by + 5} Z" fill="#c89566" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`
      }
      <!-- Plump teardrop body -->
      <path d="M ${bx - 14} ${by + 1} C ${bx - 14} ${by - 9}, ${bx - 2} ${by - 11}, ${bx + 8} ${by - 7} C ${bx + 15} ${by - 4}, ${bx + 16} ${by + 6}, ${bx + 7} ${by + 10} C ${bx - 3} ${by + 13}, ${bx - 14} ${by + 10}, ${bx - 14} ${by + 1} Z" fill="${bodyGrad}" stroke="${INK}" stroke-width="2.2"/>
      <!-- Neck & Proud Head -->
      <path d="M ${bx + 5} ${by - 5} C ${bx + 6} ${by - 16}, ${bx + 10} ${by - 21}, ${bx + 16} ${by - 19} C ${bx + 21} ${by - 17}, ${bx + 22} ${by - 9}, ${bx + 16} ${by - 5} C ${bx + 12} ${by - 2}, ${bx + 7} ${by - 2}, ${bx + 5} ${by - 5} Z" fill="${isRooster ? 'url(#roosterNeck)' : 'url(#henHead)'}" stroke="${INK}" stroke-width="2.2"/>
      <!-- Scalloped bright-red comb -->
      <path d="M ${bx + 10} ${by - 19} C ${bx + 9} ${by - 26}, ${bx + 14} ${by - 26}, ${bx + 14.5} ${by - 21} C ${bx + 16} ${by - 26}, ${bx + 20} ${by - 25}, ${bx + 19} ${by - 19} C ${bx + 21} ${by - 22}, ${bx + 23} ${by - 19}, ${bx + 20} ${by - 16} Z" fill="#ef4444" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Cute red wattle -->
      <ellipse cx="${bx + 19.5}" cy="${by - 9}" rx="${isRooster ? 2.6 : 1.9}" ry="${isRooster ? 3.5 : 2.3}" fill="#dc2626" stroke="${INK}" stroke-width="1.5"/>
      <!-- Golden beak -->
      <polygon points="${bx + 20.5},${by - 14.5} ${bx + 27},${by - 12} ${bx + 20.5},${by - 10}" fill="#f59e0b" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Layered wing -->
      <g transform="rotate(${wingFlap}, ${bx - 2}, ${by})">
        <path d="M ${bx - 7} ${by - 2} C ${bx - 2} ${by - 6}, ${bx + 7} ${by - 4}, ${bx + 7} ${by + 2} C ${bx + 6} ${by + 7}, ${bx - 4} ${by + 8}, ${bx - 8} ${by + 3} Z" fill="${wingFill}" stroke="${INK}" stroke-width="1.9"/>
        <path d="M ${bx - 4} ${by + 1} Q ${bx + 1} ${by - 1} ${bx + 4} ${by + 1}" stroke="${wingHi}" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="0.8"/>
      </g>
      <!-- Expressive eye + highlight + blush -->
      <circle cx="${bx + 16.5}" cy="${by - 14}" r="2.2" fill="${INK}"/>
      <circle cx="${bx + 17.2}" cy="${by - 14.8}" r="0.8" fill="#ffffff"/>
      <ellipse cx="${bx + 15.2}" cy="${by - 10.8}" rx="2.3" ry="1.3" fill="#fb7185" opacity="0.45"/>
    </g>`;
}

export function buildChickenSheetSvg() {
  const fw = 64;
  const fh = 64;
  const cols = 8;
  const roles = ['rooster', 'hen', 'chick'];
  const defs = `
    <linearGradient id="roosterBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ea8c55"/>
      <stop offset="55%" stop-color="#c25934"/>
      <stop offset="100%" stop-color="#8b361e"/>
    </linearGradient>
    <linearGradient id="roosterNeck" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fcd34d"/>
      <stop offset="60%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#d97706"/>
    </linearGradient>
    <linearGradient id="henBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fff8ea"/>
      <stop offset="60%" stop-color="#f3dfbf"/>
      <stop offset="100%" stop-color="#d8b589"/>
    </linearGradient>
    <linearGradient id="henHead" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fffcf4"/>
      <stop offset="100%" stop-color="#ebd2ac"/>
    </linearGradient>
    <radialGradient id="chickGrad" cx="42%" cy="32%" r="65%">
      <stop offset="0%" stop-color="#fef9c3"/>
      <stop offset="55%" stop-color="#fde047"/>
      <stop offset="100%" stop-color="#eab308"/>
    </radialGradient>`;
  const chunks = [];
  for (let r = 0; r < roles.length; r++) {
    for (let c = 0; c < cols; c++) {
      chunks.push(`<g transform="translate(${c * fw}, ${r * fh})">${drawChickenFrame(roles[r], c)}</g>`);
    }
  }
  return {
    width: fw * cols,
    height: fh * roles.length,
    svg: svgWrap(fw * cols, fh * roles.length, defs, chunks.join('\n')),
  };
}

// =============================================================================
// 2. DUCKS (2 rows x 4 cols, 64x64 per frame -> 256x128)
//    Row 0: Land (0-1 idle, 2-3 waddle)
//    Row 1: Swim (0-3 foot-free pond swim with sparkling ripples!)
// =============================================================================
function drawDuckFrame(swim, col) {
  const bob = swim ? [0, -1.5, 0, 1.5][col] : col === 1 ? -1.5 : col === 2 ? -2 : col === 3 ? 0.5 : 0;
  const legL = !swim && col >= 2 ? (col === 2 ? -4 : 4) : 0;
  const legR = !swim && col >= 2 ? (col === 2 ? 4 : -4) : 0;
  const rippleR = 17 + (col % 2) * 3;
  const bx = 30;
  const by = (swim ? 40 : 39) + bob;

  return `
    ${
      swim
        ? `<!-- Animated lotus-pond water ripples -->
           <ellipse cx="32" cy="48" rx="${rippleR + 4}" ry="5.5" fill="none" stroke="#bae6fd" stroke-width="2" opacity="0.72"/>
           <ellipse cx="32" cy="48" rx="${rippleR - 2}" ry="3.8" fill="#7dd3fc" opacity="0.35"/>`
        : `<ellipse cx="31" cy="56" rx="15" ry="4.4" fill="${SHADOW_FILL}"/>
           <!-- Sunny webbed feet -->
           <path d="M ${26 + legL} 47 L ${25 + legL} 54 L ${30 + legL} 55 L ${22 + legL} 55 Z" fill="#f97316" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
           <path d="M ${34 + legR} 47 L ${35 + legR} 54 L ${40 + legR} 55 L ${32 + legR} 55 Z" fill="#fb923c" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`
    }
    <!-- Plump snowy duck body -->
    <path d="M ${bx - 15} ${by} C ${bx - 17} ${by - 7}, ${bx - 6} ${by - 10}, ${bx + 7} ${by - 7} C ${bx + 16} ${by - 4}, ${bx + 17} ${by + 6}, ${bx + 7} ${by + 9} C ${bx - 4} ${by + 11}, ${bx - 14} ${by + 8}, ${bx - 15} ${by} Z" fill="url(#duckBody)" stroke="${INK}" stroke-width="2.2"/>
    <!-- Cute upturned tail -->
    <path d="M ${bx - 13} ${by - 2} Q ${bx - 21} ${by - 8} ${bx - 15} ${by + 4}" fill="#e2e8f0" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    <!-- Curved neck & round head -->
    <path d="M ${bx + 6} ${by - 5} C ${bx + 7} ${by - 17}, ${bx + 10} ${by - 22}, ${bx + 16} ${by - 21} C ${bx + 22} ${by - 20}, ${bx + 23} ${by - 11}, ${bx + 17} ${by - 6} Z" fill="url(#duckHead)" stroke="${INK}" stroke-width="2.2"/>
    <!-- Glossy bill -->
    <path d="M ${bx + 20} ${by - 15.5} C ${bx + 26} ${by - 15.5}, ${bx + 29} ${by - 13}, ${bx + 28} ${by - 10.5} C ${bx + 26} ${by - 9.5}, ${bx + 21} ${by - 10.5}, ${bx + 19.5} ${by - 11.5} Z" fill="#fb923c" stroke="${INK}" stroke-width="1.8"/>
    <path d="M ${bx + 22} ${by - 13.5} Q ${bx + 25} ${by - 13.5} ${bx + 26.5} ${by - 12.5}" stroke="#fef3c7" stroke-width="1.2" stroke-linecap="round" fill="none"/>
    <!-- Folded wing -->
    <path d="M ${bx - 8} ${by - 1} C ${bx - 2} ${by - 5}, ${bx + 8} ${by - 3}, ${bx + 6} ${by + 3} C ${bx + 3} ${by + 7}, ${bx - 7} ${by + 6}, ${bx - 8} ${by - 1} Z" fill="#f1f5f9" stroke="${INK}" stroke-width="1.8"/>
    <!-- Expressive eye & blush -->
    <circle cx="${bx + 16.5}" cy="${by - 15.5}" r="2.2" fill="${INK}"/>
    <circle cx="${bx + 17.2}" cy="${by - 16.3}" r="0.8" fill="#ffffff"/>
    <ellipse cx="${bx + 15.5}" cy="${by - 12}" rx="2.4" ry="1.3" fill="#fda4af" opacity="0.55"/>
    ${
      swim
        ? `<!-- Soft water skim line covering bottom -->
           <path d="M ${bx - 16} 47 Q ${bx} 50 ${bx + 16} 47" stroke="#e0f2fe" stroke-width="2.4" stroke-linecap="round" fill="none"/>`
        : ''
    }`;
}

export function buildDuckSheetSvg() {
  const fw = 64;
  const fh = 64;
  const defs = `
    <linearGradient id="duckBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="65%" stop-color="#f8fafc"/>
      <stop offset="100%" stop-color="#cbd5e1"/>
    </linearGradient>
    <linearGradient id="duckHead" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#e2e8f0"/>
    </linearGradient>`;
  const chunks = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      chunks.push(`<g transform="translate(${c * fw}, ${r * fh})">${drawDuckFrame(r === 1, c)}</g>`);
    }
  }
  return { width: fw * 4, height: fh * 2, svg: svgWrap(fw * 4, fh * 2, defs, chunks.join('\n')) };
}

// =============================================================================
// 3. COWS (2 rows x 6 cols, 104x88 per frame -> 624x176)
//    Row 0: Holstein (Cream & Warm Charcoal Patches)
//    Row 1: Golden Jersey (Honey-Caramel & Cream)
//    Cols: 0-1 idle (ear twitch + breathing), 2-5 bouncy 4-frame walk
// =============================================================================
function drawCowFrame(variant, col) {
  const isWalk = col >= 2;
  const step = isWalk ? col - 2 : 0;
  const bob = isWalk ? (step % 2 === 1 ? -2.8 : 0.8) : col === 1 ? -1.4 : 0;
  const tailSwing = col % 2 === 0 ? -6 : 9;
  const earFlick = col === 1 ? -10 : 0;
  const fl = isWalk ? [-4, -1, 4, 1][step] : 0;
  const fr = isWalk ? [4, 1, -4, -1][step] : 0;
  const bl = isWalk ? [3.5, 1, -3.5, -1][step] : 0;
  const br = isWalk ? [-3.5, -1, 3.5, 1][step] : 0;
  const isGold = variant === 'golden';
  const coatGrad = isGold ? 'url(#cowGold)' : 'url(#cowCream)';
  const patchColor = isGold ? '#92400e' : '#3d3540';
  const legColor = isGold ? '#d99b52' : '#f1e7d5';
  const legDark = isGold ? '#b47431' : '#d5c7af';

  const by = 46 + bob;
  return `
    <ellipse cx="50" cy="79" rx="33" ry="7.5" fill="${SHADOW_FILL}"/>
    <!-- Back legs (far side, shaded) -->
    <g stroke="${INK}" stroke-width="2.4" stroke-linejoin="round">
      <rect x="${28 + br}" y="${by + 10}" width="8.5" height="20" rx="3.5" fill="${legDark}"/>
      <rect x="${28 + br}" y="${by + 26}" width="8.5" height="4.5" rx="1.5" fill="#4b3832"/>
      <rect x="${56 + fr}" y="${by + 10}" width="8.5" height="20" rx="3.5" fill="${legDark}"/>
      <rect x="${56 + fr}" y="${by + 26}" width="8.5" height="4.5" rx="1.5" fill="#4b3832"/>
    </g>
    <!-- Swinging tail -->
    <g transform="rotate(${tailSwing}, 18, ${by - 4})">
      <path d="M 18 ${by - 4} Q 9 ${by + 2} 11 ${by + 14}" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" fill="none"/>
      <ellipse cx="11" cy="${by + 16}" rx="3.5" ry="5" fill="${patchColor}" stroke="${INK}" stroke-width="1.8"/>
    </g>
    <!-- Cute pink udder peeking softly -->
    <path d="M 30 ${by + 16} Q 37 ${by + 23} 45 ${by + 16}" fill="#fbcfe8" stroke="${INK}" stroke-width="2"/>
    <!-- Plump rounded cow body -->
    <path d="M 17 ${by + 2} C 16 ${by - 14}, 28 ${by - 20}, 47 ${by - 19} C 64 ${by - 18}, 74 ${by - 11}, 73 ${by + 3} C 72 ${by + 15}, 60 ${by + 19}, 44 ${by + 19} C 26 ${by + 19}, 18 ${by + 14}, 17 ${by + 2} Z" fill="${coatGrad}" stroke="${INK}" stroke-width="2.6"/>
    <!-- Organic cozy patches -->
    <path d="M 27 ${by - 17} C 35 ${by - 18}, 42 ${by - 12}, 40 ${by - 3} C 38 ${by + 4}, 28 ${by + 3}, 25 ${by - 5} C 23 ${by - 11}, 24 ${by - 15}, 27 ${by - 17} Z" fill="${patchColor}" opacity="${isGold ? '0.68' : '0.92'}"/>
    <path d="M 48 ${by + 2} C 55 ${by - 3}, 62 ${by + 1}, 61 ${by + 10} C 59 ${by + 16}, 49 ${by + 15}, 47 ${by + 9} Z" fill="${patchColor}" opacity="${isGold ? '0.6' : '0.9'}"/>
    <!-- Front legs (near side) -->
    <g stroke="${INK}" stroke-width="2.4" stroke-linejoin="round">
      <rect x="${23 + bl}" y="${by + 11}" width="9" height="20" rx="3.8" fill="${legColor}"/>
      <rect x="${23 + bl}" y="${by + 27}" width="9" height="4.5" rx="1.5" fill="#4b3832"/>
      <rect x="${52 + fl}" y="${by + 11}" width="9" height="20" rx="3.8" fill="${legColor}"/>
      <rect x="${52 + fl}" y="${by + 27}" width="9" height="4.5" rx="1.5" fill="#4b3832"/>
    </g>
    <!-- Red collar & golden bell -->
    <path d="M 64 ${by - 8} Q 68 ${by + 4} 65 ${by + 12}" stroke="#dc2626" stroke-width="4" stroke-linecap="round" fill="none"/>
    <circle cx="67" cy="${by + 13}" r="4.2" fill="#facc15" stroke="${INK}" stroke-width="1.8"/>
    <circle cx="66" cy="${by + 12}" r="1.2" fill="#fef9c3"/>
    <!-- Head group -->
    <g transform="translate(0, ${bob * 0.25})">
      <!-- Soft curved cream horns -->
      <path d="M 70 ${by - 20} Q 66 ${by - 29} 72 ${by - 30} Q 75 ${by - 26} 75 ${by - 19} Z" fill="#fef3c7" stroke="${INK}" stroke-width="2"/>
      <path d="M 82 ${by - 20} Q 87 ${by - 29} 81 ${by - 30} Q 78 ${by - 26} 79 ${by - 19} Z" fill="#fef3c7" stroke="${INK}" stroke-width="2"/>
      <!-- Floppy ears -->
      <g transform="rotate(${earFlick}, 66, ${by - 15})">
        <ellipse cx="63" cy="${by - 14}" rx="7" ry="4" transform="rotate(-24 63 ${by - 14})" fill="${coatGrad}" stroke="${INK}" stroke-width="2"/>
        <ellipse cx="63.5" cy="${by - 13.5}" rx="4" ry="2" transform="rotate(-24 63.5 ${by - 13.5})" fill="#fbcfe8"/>
      </g>
      <ellipse cx="89" cy="${by - 14}" rx="6.5" ry="3.8" transform="rotate(24 89 ${by - 14})" fill="${coatGrad}" stroke="${INK}" stroke-width="2"/>
      <!-- Rounded charming cow head -->
      <rect x="65" y="${by - 22}" width="24" height="23" rx="10" fill="${coatGrad}" stroke="${INK}" stroke-width="2.5"/>
      <!-- Forehead patch -->
      <path d="M 67 ${by - 20} C 74 ${by - 22}, 79 ${by - 17}, 76 ${by - 11} C 72 ${by - 10}, 66 ${by - 13}, 67 ${by - 20} Z" fill="${patchColor}" opacity="${isGold ? '0.65' : '0.92'}"/>
      <!-- Rosy plump snout -->
      <rect x="66" y="${by - 7}" width="26" height="14.5" rx="7.2" fill="url(#cowSnout)" stroke="${INK}" stroke-width="2.3"/>
      <!-- Cute nostrils & warm smile -->
      <ellipse cx="74.5" cy="${by - 0.5}" rx="2.1" ry="2.6" fill="#be6b80"/>
      <ellipse cx="84.5" cy="${by - 0.5}" rx="2.1" ry="2.6" fill="#be6b80"/>
      <path d="M 76 ${by + 4} Q 79.5 ${by + 6.5} 83 ${by + 4}" stroke="#9d4c61" stroke-width="1.6" stroke-linecap="round" fill="none"/>
      <!-- Big warm eyes with catchlights -->
      <circle cx="72.5" cy="${by - 12}" r="2.6" fill="${INK}"/>
      <circle cx="73.3" cy="${by - 13}" r="0.95" fill="#ffffff"/>
      <circle cx="84.5" cy="${by - 12}" r="2.6" fill="${INK}"/>
      <circle cx="85.3" cy="${by - 13}" r="0.95" fill="#ffffff"/>
    </g>`;
}

export function buildCowSheetSvg() {
  const fw = 104;
  const fh = 88;
  const defs = `
    <linearGradient id="cowCream" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fffdf7"/>
      <stop offset="70%" stop-color="#f6ebd8"/>
      <stop offset="100%" stop-color="#e3d2b6"/>
    </linearGradient>
    <linearGradient id="cowGold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fde3b2"/>
      <stop offset="60%" stop-color="#e7ad64"/>
      <stop offset="100%" stop-color="#c9853b"/>
    </linearGradient>
    <linearGradient id="cowSnout" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffe4ea"/>
      <stop offset="100%" stop-color="#f7b3c4"/>
    </linearGradient>`;
  const chunks = [];
  const variants = ['holstein', 'golden'];
  for (let r = 0; r < variants.length; r++) {
    for (let c = 0; c < 6; c++) {
      chunks.push(`<g transform="translate(${c * fw}, ${r * fh})">${drawCowFrame(variants[r], c)}</g>`);
    }
  }
  return { width: fw * 6, height: fh * 2, svg: svgWrap(fw * 6, fh * 2, defs, chunks.join('\n')) };
}

// =============================================================================
// 4. PIG (1 row x 6 cols, 88x72 per frame -> 528x72)
// =============================================================================
function drawPigFrame(col) {
  const isWalk = col >= 2;
  const step = isWalk ? col - 2 : 0;
  const bob = isWalk ? (step % 2 === 1 ? -2.4 : 0.6) : col === 1 ? -1.2 : 0;
  const fl = isWalk ? [-3, -0.8, 3, 0.8][step] : 0;
  const fr = isWalk ? [3, 0.8, -3, -0.8][step] : 0;
  const by = 40 + bob;
  const tailCurl = col % 2 === 0 ? 0 : -12;

  return `
    <ellipse cx="44" cy="64" rx="26" ry="6.2" fill="${SHADOW_FILL}"/>
    <!-- Far hooves -->
    <rect x="${29 + fr}" y="${by + 8}" width="7.5" height="15" rx="3" fill="#d9899d" stroke="${INK}" stroke-width="2.1"/>
    <rect x="${49 + fl}" y="${by + 8}" width="7.5" height="15" rx="3" fill="#d9899d" stroke="${INK}" stroke-width="2.1"/>
    <!-- Curly spring tail -->
    <g transform="rotate(${tailCurl}, 17, ${by - 1})">
      <path d="M 18 ${by} C 10 ${by - 4}, 9 ${by - 10}, 14 ${by - 10} C 18 ${by - 10}, 16 ${by - 5}, 12 ${by - 5}" stroke="#e88ba2" stroke-width="3" stroke-linecap="round" fill="none"/>
      <path d="M 18 ${by} C 10 ${by - 4}, 9 ${by - 10}, 14 ${by - 10} C 18 ${by - 10}, 16 ${by - 5}, 12 ${by - 5}" stroke="${INK}" stroke-width="1.3" stroke-linecap="round" fill="none"/>
    </g>
    <!-- Plump rosy chubby pig body -->
    <ellipse cx="42" cy="${by}" rx="25" ry="17.5" fill="url(#pigBody)" stroke="${INK}" stroke-width="2.5"/>
    <!-- Warm Nam Bo saddle patch -->
    <path d="M 27 ${by - 15} C 35 ${by - 18}, 45 ${by - 16}, 46 ${by - 7} C 47 ${by + 1}, 36 ${by + 4}, 29 ${by - 2} C 24 ${by - 6}, 24 ${by - 12}, 27 ${by - 15} Z" fill="#a86454" opacity="0.45"/>
    <!-- Near hooves -->
    <rect x="${24 + fl}" y="${by + 9}" width="8" height="15" rx="3.2" fill="#f7b2c4" stroke="${INK}" stroke-width="2.2"/>
    <rect x="${24 + fl}" y="${by + 20}" width="8" height="4" rx="1.4" fill="#6b424d"/>
    <rect x="${45 + fr}" y="${by + 9}" width="8" height="15" rx="3.2" fill="#f7b2c4" stroke="${INK}" stroke-width="2.2"/>
    <rect x="${45 + fr}" y="${by + 20}" width="8" height="4" rx="1.4" fill="#6b424d"/>
    <!-- Cute floppy ears -->
    <path d="M 55 ${by - 14} C 52 ${by - 24}, 63 ${by - 24}, 64 ${by - 13} Z" fill="#f5a3b8" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>
    <path d="M 64 ${by - 12} C 68 ${by - 22}, 77 ${by - 18}, 72 ${by - 9} Z" fill="#f7b8c9" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>
    <!-- Cheerful pig face -->
    <circle cx="62" cy="${by - 3}" r="14" fill="url(#pigBody)" stroke="${INK}" stroke-width="2.4"/>
    <!-- Upturned rosy snout -->
    <ellipse cx="73" cy="${by + 1}" rx="7.5" ry="6" fill="#f48fa9" stroke="${INK}" stroke-width="2.2"/>
    <ellipse cx="71" cy="${by + 0.5}" rx="1.6" ry="2.2" fill="#883b50"/>
    <ellipse cx="75.5" cy="${by + 0.5}" rx="1.6" ry="2.2" fill="#883b50"/>
    <!-- Sparkling eyes & blush -->
    <circle cx="63.5" cy="${by - 6}" r="2.3" fill="${INK}"/>
    <circle cx="64.2" cy="${by - 6.8}" r="0.85" fill="#ffffff"/>
    <ellipse cx="60" cy="${by - 1.5}" rx="3.2" ry="1.8" fill="#fb7185" opacity="0.45"/>`;
}

export function buildPigSheetSvg() {
  const fw = 88;
  const fh = 72;
  const defs = `
    <linearGradient id="pigBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffe4ec"/>
      <stop offset="55%" stop-color="#f9b5c8"/>
      <stop offset="100%" stop-color="#e38da5"/>
    </linearGradient>`;
  const chunks = [];
  for (let c = 0; c < 6; c++) {
    chunks.push(`<g transform="translate(${c * fw}, 0)">${drawPigFrame(c)}</g>`);
  }
  return { width: fw * 6, height: fh, svg: svgWrap(fw * 6, fh, defs, chunks.join('\n')) };
}

// =============================================================================
// 5. GOAT (1 row x 6 cols, 88x80 per frame -> 528x80)
// =============================================================================
function drawGoatFrame(col) {
  const isWalk = col >= 2;
  const step = isWalk ? col - 2 : 0;
  const bob = isWalk ? (step % 2 === 1 ? -2.8 : 0.6) : col === 1 ? -1.4 : 0;
  const fl = isWalk ? [-3.5, -1, 3.5, 1][step] : 0;
  const fr = isWalk ? [3.5, 1, -3.5, -1][step] : 0;
  const by = 44 + bob;

  return `
    <ellipse cx="44" cy="72" rx="24" ry="5.8" fill="${SHADOW_FILL}"/>
    <!-- Far legs -->
    <rect x="${30 + fr}" y="${by + 8}" width="6.5" height="19" rx="2.8" fill="#cbb79b" stroke="${INK}" stroke-width="2"/>
    <rect x="${49 + fl}" y="${by + 8}" width="6.5" height="19" rx="2.8" fill="#cbb79b" stroke="${INK}" stroke-width="2"/>
    <!-- Cute perky tail -->
    <path d="M 20 ${by - 4} Q 12 ${by - 12} 17 ${by - 14} Q 22 ${by - 11} 23 ${by - 4} Z" fill="#f7eedc" stroke="${INK}" stroke-width="2"/>
    <!-- Nimble cozy highland goat body -->
    <path d="M 20 ${by + 1} C 19 ${by - 12}, 30 ${by - 16}, 45 ${by - 15} C 58 ${by - 14}, 64 ${by - 8}, 63 ${by + 3} C 62 ${by + 13}, 52 ${by + 16}, 40 ${by + 16} C 27 ${by + 16}, 20 ${by + 11}, 20 ${by + 1} Z" fill="url(#goatBody)" stroke="${INK}" stroke-width="2.4"/>
    <!-- Warm taupe saddle & chest fluff -->
    <path d="M 32 ${by - 15} C 42 ${by - 16}, 50 ${by - 10}, 47 ${by - 1} C 43 ${by + 4}, 32 ${by + 2}, 30 ${by - 6} Z" fill="#b79673" opacity="0.55"/>
    <!-- Near legs -->
    <rect x="${26 + fl}" y="${by + 9}" width="7" height="19" rx="3" fill="#f5ead7" stroke="${INK}" stroke-width="2.2"/>
    <rect x="${26 + fl}" y="${by + 24}" width="7" height="4" rx="1.2" fill="#4b3832"/>
    <rect x="${46 + fr}" y="${by + 9}" width="7" height="19" rx="3" fill="#f5ead7" stroke="${INK}" stroke-width="2.2"/>
    <rect x="${46 + fr}" y="${by + 24}" width="7" height="4" rx="1.2" fill="#4b3832"/>
    <!-- Sweeping curved goat horns -->
    <path d="M 59 ${by - 20} C 54 ${by - 31}, 46 ${by - 31}, 48 ${by - 24} C 52 ${by - 25}, 56 ${by - 23}, 58 ${by - 18} Z" fill="#d6c29f" stroke="${INK}" stroke-width="2"/>
    <path d="M 65 ${by - 20} C 62 ${by - 32}, 54 ${by - 33}, 55 ${by - 26} C 59 ${by - 26}, 62 ${by - 23}, 64 ${by - 18} Z" fill="#efe2c8" stroke="${INK}" stroke-width="2"/>
    <!-- Alert ears -->
    <ellipse cx="56" cy="${by - 14}" rx="6.5" ry="3.2" transform="rotate(-22 56 ${by - 14})" fill="#e7d6ba" stroke="${INK}" stroke-width="2"/>
    <!-- Neck & tapered goat head -->
    <path d="M 52 ${by - 5} C 53 ${by - 18}, 59 ${by - 23}, 67 ${by - 21} C 75 ${by - 19}, 79 ${by - 11}, 75 ${by - 5} C 71 ${by - 1}, 60 ${by + 1}, 52 ${by - 5} Z" fill="url(#goatBody)" stroke="${INK}" stroke-width="2.4"/>
    <!-- Cute tufted chin beard -->
    <path d="M 69 ${by - 3} Q 72 ${by + 5} 67 ${by + 7} Q 65 ${by + 2} 64 ${by - 2} Z" fill="#fffaf0" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <!-- Rosy nose, gentle smile & bright eye -->
    <ellipse cx="75.5" cy="${by - 8.5}" rx="2.5" ry="2" fill="#e5989b"/>
    <circle cx="67.5" cy="${by - 14}" r="2.3" fill="${INK}"/>
    <circle cx="68.2" cy="${by - 14.8}" r="0.85" fill="#ffffff"/>
    <ellipse cx="66" cy="${by - 10}" rx="2.4" ry="1.3" fill="#fb7185" opacity="0.4"/>`;
}

export function buildGoatSheetSvg() {
  const fw = 88;
  const fh = 80;
  const defs = `
    <linearGradient id="goatBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fffdf8"/>
      <stop offset="65%" stop-color="#efe3cd"/>
      <stop offset="100%" stop-color="#d4be9a"/>
    </linearGradient>`;
  const chunks = [];
  for (let c = 0; c < 6; c++) {
    chunks.push(`<g transform="translate(${c * fw}, 0)">${drawGoatFrame(c)}</g>`);
  }
  return { width: fw * 6, height: fh, svg: svgWrap(fw * 6, fh, defs, chunks.join('\n')) };
}

// =============================================================================
// 6. SHEEP (2 rows x 6 cols, 88x80 per frame -> 528x160)
//    Row 0: Fluffy Cloud Wool
//    Row 1: Freshly Sheared (adorable rosy-cream body + head wool puff)
// =============================================================================
function drawSheepFrame(sheared, col) {
  const isWalk = col >= 2;
  const step = isWalk ? col - 2 : 0;
  const bob = isWalk ? (step % 2 === 1 ? -2.6 : 0.6) : col === 1 ? -1.4 : 0;
  const fl = isWalk ? [-3, -0.8, 3, 0.8][step] : 0;
  const fr = isWalk ? [3, 0.8, -3, -0.8][step] : 0;
  const by = 44 + bob;

  const cloudPath = `
    M 22 ${by + 5}
    C 14 ${by + 2}, 13 ${by - 10}, 22 ${by - 13}
    C 24 ${by - 22}, 36 ${by - 24}, 42 ${by - 18}
    C 49 ${by - 24}, 61 ${by - 20}, 62 ${by - 11}
    C 69 ${by - 7}, 68 ${by + 6}, 60 ${by + 9}
    C 57 ${by + 17}, 45 ${by + 19}, 39 ${by + 14}
    C 32 ${by + 19}, 21 ${by + 15}, 22 ${by + 5} Z`;

  return `
    <ellipse cx="44" cy="72" rx="${sheared ? 21 : 26}" ry="6" fill="${SHADOW_FILL}"/>
    <!-- Cocoa legs tucked cleanly beneath wool/torso -->
    <rect x="${30 + fr}" y="${by + 8}" width="6.5" height="19" rx="3" fill="#4a4048" stroke="${INK}" stroke-width="2"/>
    <rect x="${48 + fl}" y="${by + 8}" width="6.5" height="19" rx="3" fill="#4a4048" stroke="${INK}" stroke-width="2"/>
    <rect x="${26 + fl}" y="${by + 8}" width="7" height="20" rx="3.2" fill="#5e525c" stroke="${INK}" stroke-width="2.1"/>
    <rect x="${45 + fr}" y="${by + 8}" width="7" height="20" rx="3.2" fill="#5e525c" stroke="${INK}" stroke-width="2.1"/>
    ${
      sheared
        ? `<!-- Cute slender sheared body + little wool puff tail -->
           <circle cx="19" cy="${by - 2}" r="5.5" fill="#fffdf7" stroke="${INK}" stroke-width="2"/>
           <ellipse cx="41" cy="${by + 1}" rx="20" ry="13.5" fill="url(#shearedBody)" stroke="${INK}" stroke-width="2.4"/>`
        : `<!-- Super fluffy multi-scalloped wool cloud! -->
           <path d="${cloudPath}" fill="url(#woolGrad)" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
           <path d="M 27 ${by - 8} Q 34 ${by - 14} 40 ${by - 8} M 44 ${by - 10} Q 52 ${by - 14} 57 ${by - 7}" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity="0.85"/>
           <path d="M 28 ${by + 5} Q 36 ${by + 9} 44 ${by + 5} Q 52 ${by + 9} 58 ${by + 3}" stroke="#dfd3be" stroke-width="2.2" stroke-linecap="round" fill="none" opacity="0.7"/>`
    }
    <!-- Cute cocoa sheep face + floppy ears -->
    <ellipse cx="59" cy="${by - 8}" rx="6" ry="3.2" transform="rotate(-25 59 ${by - 8})" fill="#5e525c" stroke="${INK}" stroke-width="2"/>
    <ellipse cx="77" cy="${by - 8}" rx="5.5" ry="3" transform="rotate(25 77 ${by - 8})" fill="#4a4048" stroke="${INK}" stroke-width="2"/>
    <ellipse cx="68" cy="${by - 4}" rx="10.5" ry="11.5" fill="#5e525c" stroke="${INK}" stroke-width="2.4"/>
    <!-- Adorable forehead wool tuft -->
    <path d="M 60 ${by - 12} C 60 ${by - 19}, 67 ${by - 20}, 69 ${by - 15} C 73 ${by - 19}, 78 ${by - 15}, 75 ${by - 10} C 71 ${by - 8}, 63 ${by - 8}, 60 ${by - 12} Z" fill="#fffdf7" stroke="${INK}" stroke-width="2"/>
    <!-- Cute warm eyes & tiny nose -->
    <circle cx="65.5" cy="${by - 4.5}" r="2.2" fill="#ffffff"/>
    <circle cx="66.2" cy="${by - 4.5}" r="1.2" fill="#1e1b24"/>
    <circle cx="73.2" cy="${by - 4.5}" r="2.2" fill="#ffffff"/>
    <circle cx="73.9" cy="${by - 4.5}" r="1.2" fill="#1e1b24"/>
    <path d="M 68 ${by + 1} Q 70 ${by + 3} 72 ${by + 1}" stroke="#f5d0d8" stroke-width="1.6" stroke-linecap="round" fill="none"/>`;
}

export function buildSheepSheetSvg() {
  const fw = 88;
  const fh = 80;
  const defs = `
    <radialGradient id="woolGrad" cx="40%" cy="30%" r="72%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="65%" stop-color="#faf3e3"/>
      <stop offset="100%" stop-color="#e5d7be"/>
    </radialGradient>
    <linearGradient id="shearedBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fdebd0"/>
      <stop offset="100%" stop-color="#e6c49f"/>
    </linearGradient>`;
  const chunks = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 6; c++) {
      chunks.push(`<g transform="translate(${c * fw}, ${r * fh})">${drawSheepFrame(r === 1, c)}</g>`);
    }
  }
  return { width: fw * 6, height: fh * 2, svg: svgWrap(fw * 6, fh * 2, defs, chunks.join('\n')) };
}

// =============================================================================
// 7. HONEYBEES SWARM (1 row x 4 cols, 64x64 per frame -> 256x64)
// =============================================================================
function drawBeeClusterFrame(col) {
  const wingsUp = col % 2 === 0;
  const dy1 = [0, -3, -1, 2][col];
  const dy2 = [2, 0, -3, -1][col];
  const bee = (cx, cy, s, flip = 1) => `
    <g transform="translate(${cx}, ${cy}) scale(${s * flip}, ${s})">
      <!-- Iridescent translucent wings (visible fluttering on every frame!) -->
      <ellipse cx="-2" cy="${wingsUp ? -10 : -7.5}" rx="7.2" ry="${wingsUp ? 5 : 3.2}" transform="rotate(${wingsUp ? -28 : -12} -2 -9)" fill="#e0f2fe" fill-opacity="0.88" stroke="${INK}" stroke-width="1.6"/>
      <ellipse cx="4" cy="${wingsUp ? -9 : -6.8}" rx="6.2" ry="${wingsUp ? 4.4 : 2.8}" transform="rotate(${wingsUp ? 20 : 8} 4 -8)" fill="#ffffff" fill-opacity="0.9" stroke="${INK}" stroke-width="1.6"/>
      <!-- Plump striped bee body -->
      <ellipse cx="0" cy="0" rx="10" ry="7.5" fill="#facc15" stroke="${INK}" stroke-width="2"/>
      <path d="M -4 -7 L -4 7 M 2 -7.4 L 2 7.4" stroke="${INK}" stroke-width="3"/>
      <circle cx="6.5" cy="-1.2" r="1.5" fill="${INK}"/>
      <circle cx="7" cy="-1.7" r="0.5" fill="#ffffff"/>
      <ellipse cx="5.2" cy="1.8" rx="1.8" ry="1" fill="#fb7185" opacity="0.55"/>
    </g>`;
  return `
    ${bee(24, 24 + dy1, 0.85, 1)}
    ${bee(44, 38 + dy2, 0.72, -1)}
    ${bee(28, 46 - dy1 * 0.7, 0.62, 1)}`;
}

export function buildBeesSheetSvg() {
  const fw = 64;
  const fh = 64;
  const chunks = [];
  for (let c = 0; c < 4; c++) {
    chunks.push(`<g transform="translate(${c * fw}, 0)">${drawBeeClusterFrame(c)}</g>`);
  }
  return { width: fw * 4, height: fh, svg: svgWrap(fw * 4, fh, '', chunks.join('\n')) };
}
