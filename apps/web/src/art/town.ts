import type { TownPropKind } from '@cozy/game-data';
export { BUILDING_ROOF, drawTree, paintBuilding, paintTown } from './town-landscape';

/**
 * High-detail town props:
 * - Fountain: Multi-tiered circular limestone fountain with glistening waterfalls and rippling basin
 * - Event Board: Gabled roof canopy with corkboard, pinned notices, wax seals
 * - Kiosk: Retro-futuristic brass & mahogany arcade terminal with glowing AI core
 * - Bench: Ornate cast-iron scrollwork with curved polished oak slats
 * - Lamp: Victorian wrought-iron carriage streetlamp with warm ambient filament
 */
const WARM_INK = '#3f4338';

export function paintProp(kind: TownPropKind): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;

  if (['planter', 'crate', 'table', 'sign'].includes(kind)) {
    c.width = kind === 'sign' ? 96 : kind === 'table' ? 52 : 40;
    c.height = kind === 'sign' ? 54 : kind === 'table' ? 42 : 34;
    ctx.imageSmoothingEnabled = false;
    const box = (color: string, x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };
    box('rgba(54,64,43,0.2)', 4, c.height - 4, c.width - 8, 4);
    if (kind === 'planter') {
      // Warm terracotta & cedar planter box with beveled molding and lush multi-layer flowers
      box(WARM_INK, 5, 16, 30, 16);
      box('#7a4830', 6, 17, 28, 14); // deep shadow base
      box('#b36c48', 7, 20, 26, 10); // warm terracotta body
      box('#ca845c', 8, 21, 24, 7); // sunlit midtone face
      // Vertical cedar stave grooves & brass corner brackets
      for (const sx of [13, 20, 27]) {
        box('#8a4e32', sx, 20, 1, 10);
      }
      box('#d6aa5e', 7, 28, 3, 2);
      box('#d6aa5e', 30, 28, 3, 2);
      // Beveled overhanging terracotta lip rim
      box(WARM_INK, 4, 15, 32, 5);
      box('#c77b52', 5, 16, 30, 4);
      box('#e5a97e', 6, 16, 28, 2);
      box('#5a3926', 6, 19, 28, 1); // under-rim shadow
      // Lush multi-layer foliage canopy
      box('#2f5934', 6, 10, 28, 7);
      box('#457a44', 7, 8, 26, 8);
      box('#629c56', 9, 6, 22, 7);
      box('#85bd6c', 12, 5, 16, 5);
      // Leafy trailing overhang over front rim
      box('#457a44', 8, 16, 4, 3);
      box('#629c56', 27, 16, 4, 4);
      // Vivid Bien Hoa crimson, marigold & warm cream flower clusters
      const blooms: [number, number, string, string][] = [
        [9, 8, '#dc2626', '#fca5a5'],
        [15, 5, '#f59e0b', '#fef08a'],
        [21, 7, '#e11d48', '#fda4af'],
        [27, 8, '#eab308', '#fef9c3'],
        [12, 12, '#f97316', '#fed7aa'],
        [24, 12, '#dc2626', '#fecaca'],
      ];
      for (const [bx, by, outer, core] of blooms) {
        box(outer, bx, by, 4, 3);
        box(outer, bx + 1, by - 1, 2, 5);
        box(core, bx + 1, by, 2, 2);
      }
    } else if (kind === 'crate') {
      box('#79563c', 4, 10, 29, 22);
      box('#b99463', 5, 11, 27, 19);
      for (let y = 14; y < 30; y += 6) box('#8a684a', 5, y, 27, 1);
      box('#d1b282', 6, 12, 3, 18);
      box('#d1b282', 28, 12, 3, 18);
      box('#e8d7ae', 13, 15, 12, 8);
      box('#967c59', 15, 17, 8, 1);
    } else if (kind === 'table') {
      box('#6c5140', 12, 20, 3, 19);
      box('#6c5140', 37, 20, 3, 19);
      box('#7c5f45', 3, 12, 46, 14);
      box('#ccac7b', 4, 11, 44, 11);
      box('#e6cba0', 5, 11, 42, 2);
      box('#ab875b', 25, 13, 1, 9);
      box('#fbedd4', 17, 8, 8, 5);
      box('#6c5140', 19, 8, 4, 2);
      box('#ecce94', 29, 9, 7, 3);
    } else {
      // Modern Urban Highway Direction Sign (Option 2: Modern Cozy Urban Indie)
      box('#1e293b', 46, 15, 4, 37); // Dark steel post
      box('#475569', 47, 15, 2, 37);
      box('#0f172a', 2, 6, 92, 16);
      box('#0284c7', 3, 7, 90, 14); // Cobalt blue reflective panel
      box('#cbd5e1', 3, 7, 90, 1);
      box('#0f172a', 2, 24, 92, 16);
      box('#0284c7', 3, 25, 90, 14);
      box('#cbd5e1', 3, 25, 90, 1);
      ctx.font = '700 8px "Inter Variable", Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('CẦU HÓA AN →', 48, 14.5, 82);
      ctx.fillText('← PHỐ TRUNG TÂM', 48, 32.5, 82);
    }
  } else if (kind === 'fountain') {
    c.width = 76;
    c.height = 76;

    // Soft circular shadow
    ctx.fillStyle = 'rgba(28, 24, 38, 0.28)';
    ctx.beginPath();
    ctx.ellipse(38, 52, 34, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer carved warm limestone basin rim
    ctx.fillStyle = WARM_INK;
    ctx.beginPath();
    ctx.ellipse(38, 48, 33, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#c2b59e';
    ctx.beginPath();
    ctx.ellipse(38, 48, 32, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    // Top carved rim highlight
    ctx.fillStyle = '#ece3d0';
    ctx.beginPath();
    ctx.ellipse(38, 46, 31, 17, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep water pool
    ctx.fillStyle = '#3d95b8';
    ctx.beginPath();
    ctx.ellipse(38, 48, 27, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Water ripple rings
    ctx.strokeStyle = '#9ce6fb';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(38, 48, 20, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(38, 48, 12, 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Center stone pillar pedestal
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(32, 20, 12, 28);
    ctx.fillStyle = '#a89c8a';
    ctx.fillRect(33, 21, 10, 26);
    ctx.fillStyle = '#ebe2d1';
    ctx.fillRect(33, 21, 3, 26);

    // Upper bowl tier
    ctx.fillStyle = WARM_INK;
    ctx.beginPath();
    ctx.ellipse(38, 22, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d9ceb9';
    ctx.beginPath();
    ctx.ellipse(38, 21, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6ab8d9';
    ctx.beginPath();
    ctx.ellipse(38, 21, 13, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Spouting finial & crystal water streams
    ctx.fillStyle = '#f3ede0';
    ctx.fillRect(36, 12, 4, 10);
    ctx.fillStyle = '#b4eeff';
    ctx.fillRect(37, 6, 2, 8); // water jet
    ctx.fillRect(35, 8, 6, 2);
    // Waterfalls falling from upper bowl to basin
    ctx.fillStyle = 'rgba(195, 245, 255, 0.88)';
    ctx.fillRect(24, 24, 2, 22);
    ctx.fillRect(50, 24, 2, 22);
    ctx.fillRect(37, 26, 2, 20);
  } else if (kind === 'board') {
    c.width = 76;
    c.height = 70;
    ctx.imageSmoothingEnabled = false;

    // Ground shadow
    ctx.fillStyle = 'rgba(42, 38, 28, 0.24)';
    ctx.fillRect(8, 62, 12, 4);
    ctx.fillRect(56, 62, 12, 4);

    // Sturdy cedar wooden support posts with brass footings
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(10, 27, 9, 39);
    ctx.fillRect(57, 27, 9, 39);
    ctx.fillStyle = '#633c20';
    ctx.fillRect(11, 28, 7, 37);
    ctx.fillRect(58, 28, 7, 37);
    ctx.fillStyle = '#915c34';
    ctx.fillRect(12, 28, 3, 37);
    ctx.fillRect(59, 28, 3, 37);
    ctx.fillStyle = '#d4a654'; // brass foot plates
    ctx.fillRect(11, 61, 7, 3);
    ctx.fillRect(58, 61, 7, 3);

    // Main notice board frame with warm ink & brass corner studs
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(3, 10, 70, 46);
    ctx.fillStyle = '#7d4d2a';
    ctx.fillRect(4, 11, 68, 44);
    ctx.fillStyle = '#a66b3d';
    ctx.fillRect(4, 11, 68, 2);
    ctx.fillStyle = '#d9b060';
    ctx.fillRect(5, 12, 2, 2);
    ctx.fillRect(69, 12, 2, 2);
    ctx.fillRect(5, 52, 2, 2);
    ctx.fillRect(69, 52, 2, 2);

    // Warm textured corkboard backing
    ctx.fillStyle = '#ebd7ad';
    ctx.fillRect(7, 14, 62, 38);
    ctx.fillStyle = '#dcc492';
    for (let x = 8; x < 68; x += 4) {
      for (let y = 15; y < 51; y += 4) {
        if ((x + y) % 3 === 0) ctx.fillRect(x, y, 1, 1);
      }
    }

    // Gabled terracotta shingle canopy roof over the board with eave shadow
    ctx.fillStyle = 'rgba(42, 30, 20, 0.28)';
    ctx.fillRect(4, 13, 68, 2);
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(0, 4, 76, 9);
    ctx.fillStyle = '#a8472e'; // terracotta rooflet
    ctx.fillRect(1, 5, 74, 7);
    ctx.fillStyle = '#de7452';
    ctx.fillRect(1, 5, 74, 2);
    for (let sx = 4; sx < 72; sx += 6) {
      ctx.fillStyle = '#7f2f1d';
      ctx.fillRect(sx, 7, 1, 5);
    }

    // Colorful pinned flyers and notices
    // 1. Parchment quest flyer (left)
    ctx.fillStyle = '#fdfaf0';
    ctx.fillRect(9, 17, 24, 18);
    ctx.fillStyle = '#5c4d3c';
    ctx.fillRect(11, 20, 16, 2);
    ctx.fillRect(11, 24, 20, 1);
    ctx.fillRect(11, 27, 18, 1);
    ctx.fillRect(11, 30, 12, 1);
    // Red wax seal
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(25, 28, 5, 5);

    // 2. Event poster (right)
    ctx.fillStyle = '#fce5cd';
    ctx.fillRect(37, 16, 28, 16);
    ctx.fillStyle = '#e06666';
    ctx.fillRect(39, 19, 12, 2);
    ctx.fillRect(39, 23, 24, 2);
    // Brass star pin
    ctx.fillStyle = '#eab308';
    ctx.fillRect(49, 15, 4, 3);

    // 3. Mini note & photo (bottom)
    ctx.fillStyle = '#d9ead3';
    ctx.fillRect(14, 38, 20, 12);
    ctx.fillStyle = '#fff2cc';
    ctx.fillRect(38, 35, 14, 14);
    ctx.fillStyle = '#6fa8dc';
    ctx.fillRect(40, 37, 10, 8); // photo of town

    // Push pins (brass & crimson)
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(20, 16, 2, 2);
    ctx.fillStyle = '#d4a654';
    ctx.fillRect(23, 37, 2, 2);
  } else if (kind === 'kiosk') {
    c.width = 80;
    c.height = 76;
    ctx.imageSmoothingEnabled = false;

    // Contact shadow
    ctx.fillStyle = 'rgba(42, 38, 28, 0.28)';
    ctx.fillRect(6, 68, 68, 8);

    // Cozy warm walnut-mahogany & antique brass arcade housing
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(6, 10, 68, 62);
    ctx.fillStyle = '#3b2e4d'; // warm plum-indigo housing
    ctx.fillRect(7, 11, 66, 60);

    // Polished mahogany wooden side pillars with brass trim bands
    ctx.fillStyle = '#6e3a1d';
    ctx.fillRect(7, 11, 7, 60);
    ctx.fillRect(66, 11, 7, 60);
    ctx.fillStyle = '#9c5a32';
    ctx.fillRect(8, 11, 3, 60);
    ctx.fillRect(67, 11, 3, 60);
    ctx.fillStyle = '#d4a654';
    ctx.fillRect(7, 50, 7, 2);
    ctx.fillRect(66, 50, 7, 2);

    // Brass-bezeled Glowing CRT Display Screen
    ctx.fillStyle = '#b8893c';
    ctx.fillRect(14, 17, 52, 34);
    ctx.fillStyle = '#14242b';
    ctx.fillRect(15, 18, 50, 32);
    ctx.fillStyle = '#1b3d47';
    ctx.fillRect(16, 19, 48, 30);

    // Crisp teal-cyan readouts & warm golden star spark
    ctx.fillStyle = '#48e5f5';
    ctx.fillRect(20, 23, 14, 2);
    ctx.fillRect(20, 28, 38, 2);
    ctx.fillRect(20, 33, 26, 2);
    ctx.fillRect(20, 38, 40, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(17, 20, 4, 26); // subtle glass glint
    // Golden reward spark icon
    ctx.fillStyle = '#f5c542';
    ctx.fillRect(48, 22, 6, 6);
    ctx.fillStyle = '#fff3b0';
    ctx.fillRect(49, 23, 2, 2);

    // Lower control deck with brass coin slot & jewel buttons
    ctx.fillStyle = '#2d213d';
    ctx.fillRect(14, 53, 52, 18);
    ctx.fillStyle = '#b8893c';
    ctx.fillRect(14, 52, 52, 1);
    ctx.fillStyle = '#f5c542';
    ctx.fillRect(18, 59, 8, 3); // brass coin slot
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(36, 58, 4, 4); // green button
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(44, 58, 4, 4); // crimson button
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(52, 58, 4, 4); // sky button

    // Warm gilded brass marquee top header
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(2, 2, 76, 13);
    ctx.fillStyle = '#e5b545';
    ctx.fillRect(3, 3, 74, 11);
    ctx.fillStyle = '#fef3b8';
    ctx.fillRect(3, 3, 74, 2); // gold sheen
    ctx.fillStyle = '#b57c24';
    ctx.fillRect(3, 13, 74, 1);
    // Crisp pixel star accents flanking title
    for (const sx of [7, 71]) {
      ctx.fillStyle = '#9c5412';
      ctx.fillRect(sx, 7, 2, 3);
      ctx.fillRect(sx - 1, 8, 4, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, 8, 2, 1);
    }
    ctx.fillStyle = WARM_INK;
    ctx.font = '800 8px "Inter Variable", Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ĐỔI THƯỞNG', 40, 8.8, 56);
  } else if (kind === 'bench') {
    c.width = 52;
    c.height = 26;

    // Contact shadow
    ctx.fillStyle = 'rgba(28, 24, 38, 0.22)';
    ctx.fillRect(4, 21, 44, 4);

    // Ornate cast-iron curved legs & armrests
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(5, 10, 3, 13);
    ctx.fillRect(44, 10, 3, 13);
    ctx.fillRect(3, 8, 7, 3); // left armrest
    ctx.fillRect(42, 8, 7, 3); // right armrest

    // Polished warm oak wood slats (backrest)
    ctx.fillStyle = '#9e6236';
    ctx.fillRect(4, 2, 44, 5);
    ctx.fillStyle = '#ba7846';
    ctx.fillRect(4, 2, 44, 2); // wood sheen
    ctx.fillStyle = '#693c1b';
    ctx.fillRect(4, 6, 44, 1);

    ctx.fillStyle = '#9e6236';
    ctx.fillRect(4, 8, 44, 5);
    ctx.fillStyle = '#ba7846';
    ctx.fillRect(4, 8, 44, 2);
    ctx.fillStyle = '#693c1b';
    ctx.fillRect(4, 12, 44, 1);

    // Bench seat slats
    ctx.fillStyle = '#9e6236';
    ctx.fillRect(4, 14, 44, 5);
    ctx.fillStyle = '#ba7846';
    ctx.fillRect(4, 14, 44, 2);
    ctx.fillStyle = '#542f13';
    ctx.fillRect(4, 18, 44, 1);
  } else {
    // Ornate Biên Hòa Heritage Cast-Iron Streetlamp with Curved Bracket & Warm Beveled Glass
    c.width = 24;
    c.height = 64;
    ctx.imageSmoothingEnabled = false;

    // Ground contact shadow
    ctx.fillStyle = 'rgba(42, 38, 28, 0.24)';
    ctx.fillRect(5, 60, 14, 3);

    // Stepped fluted cast-iron pedestal base with antique bronze collar
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(7, 54, 10, 8);
    ctx.fillStyle = '#50574c';
    ctx.fillRect(8, 55, 8, 6);
    ctx.fillStyle = '#737d6e';
    ctx.fillRect(9, 55, 3, 6);
    ctx.fillStyle = '#c49849'; // antique brass ring collar
    ctx.fillRect(8, 53, 8, 2);

    // Tapered fluted iron lamp post
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(10, 18, 4, 36);
    ctx.fillStyle = '#545c50';
    ctx.fillRect(11, 18, 2, 36);
    ctx.fillStyle = '#7b8575';
    ctx.fillRect(11, 20, 1, 32);

    // Ornate curved wrought-iron scrollwork arms supporting lantern carriage
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(6, 19, 12, 2);
    ctx.fillRect(5, 17, 2, 3);
    ctx.fillRect(17, 17, 2, 3);
    ctx.fillRect(8, 21, 2, 3);
    ctx.fillRect(14, 21, 2, 3);
    ctx.fillStyle = '#c49849';
    ctx.fillRect(10, 17, 4, 2); // brass neck collar

    // Soft warm golden glow rim behind lantern panes
    ctx.fillStyle = 'rgba(254, 215, 110, 0.28)';
    ctx.beginPath();
    ctx.arc(12, 11, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 244, 180, 0.34)';
    ctx.beginPath();
    ctx.arc(12, 11, 8, 0, Math.PI * 2);
    ctx.fill();

    // Beveled hexagonal carriage lantern housing
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(6, 5, 12, 12);
    ctx.fillRect(5, 6, 14, 10);

    // Warm beveled amber glass panes + central iron mullion + bright core filament
    ctx.fillStyle = '#fcd34d';
    ctx.fillRect(6, 6, 12, 10);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(7, 7, 10, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(10, 9, 4, 4); // warm glowing filament
    // Fine vertical glass pane ribs & brass bottom cradle
    ctx.fillStyle = '#806438';
    ctx.fillRect(9, 6, 1, 10);
    ctx.fillRect(14, 6, 1, 10);
    ctx.fillStyle = '#d4a654';
    ctx.fillRect(6, 15, 12, 1);

    // Stepped pagoda-inspired heritage cap & finial spike (cleanly inside y >= 0)
    ctx.fillStyle = WARM_INK;
    ctx.fillRect(4, 4, 16, 2);
    ctx.fillRect(7, 2, 10, 2);
    ctx.fillRect(11, 0, 2, 3);
    ctx.fillStyle = '#c49849';
    ctx.fillRect(11, 0, 2, 1); // gold finial tip
    ctx.fillStyle = '#6e7868';
    ctx.fillRect(6, 4, 12, 1);
  }

  return c;
}

export { APT_TILE, paintApartment } from './apartment';
