import * as THREE from 'three';
import { ASCENT_MAP_BOXES, ASCENT_WIDTH, ASCENT_DEPTH } from '@cozy/game-data';

export function buildHarbor(scene: THREE.Scene, lowQuality: boolean) {
  const objects = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const bays = new Map<THREE.BufferGeometry, THREE.Object3D[]>();
  const block = new THREE.BoxGeometry();
  const lamp = new THREE.SphereGeometry(0.5, 10, 7);
  const barrel = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  const ink = 0x233b46,
    ochre = 0xe38b42,
    porcelain = 0xffebc8,
    teal = 0x237c80,
    clay = 0xb44328;
  function piece(
    geometry: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rz = 0,
    rx = 0,
  ) {
    const obj = new THREE.Object3D();
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.set(rx, 0, rz);
    obj.userData.color = color;
    obj.updateMatrix();
    if (!bays.has(geometry)) bays.set(geometry, []);
    bays.get(geometry)!.push(obj);
  }
  function canvas(w: number, h: number) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.getContext('2d')!;
  }
  const plane = new THREE.PlaneGeometry();
  function paint(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    angle = 0,
    ground = false,
  ) {
    const tex = new THREE.CanvasTexture(ctx.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = lowQuality ? 1 : 4;
    textures.push(tex);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: ground,
      depthWrite: !ground,
      toneMapped: false,
    });
    const panel = new THREE.Mesh(plane, mat);
    panel.position.set(x, y, z);
    panel.scale.set(w, h, 1);
    if (ground) panel.rotation.x = -Math.PI / 2;
    else panel.rotation.y = angle;
    objects.add(panel);
  }
  // A soft contact layer keeps the architecture grounded even on integrated graphics.
  const floor = canvas(1536, 1280);
  floor.scale(32, 32);
  for (const b of ASCENT_MAP_BOXES) {
    if (b.y1 > 0 || b.buyBarrier || b.modeScope === '1v1_seal') continue;
    const w = b.x2 - b.x1,
      d = b.z2 - b.z1;
    floor.fillStyle = 'rgba(20,31,54,0.08)';
    for (const pad of [0.08, 0.16, 0.32, 0.55]) {
      floor.fillRect(b.x1 - pad, b.z1 - pad, w + pad * 2, d + pad * 2);
    }
    if (lowQuality) {
      const length = Math.min(5, b.y2 * 0.73);
      floor.fillStyle = 'rgba(35,47,87,0.21)';
      floor.beginPath();
      floor.moveTo(b.x1, b.z1);
      floor.lineTo(b.x2, b.z1);
      floor.lineTo(b.x2 + length, b.z1 + length * 0.35);
      floor.lineTo(b.x2 + length, b.z2 + length * 0.35);
      floor.lineTo(b.x1 + length, b.z2 + length * 0.35);
      floor.lineTo(b.x1, b.z2);
      floor.fill();
    }
  }
  for (const x of [7, 24, 40.7]) {
    floor.strokeStyle = x === 7 ? '#bf4c28' : x === 24 ? '#fcf1ce' : '#19747b';
    floor.lineWidth = 0.09;
    for (const z of [29.5, 30.1, 30.7, 33.4, 34]) {
      floor.beginPath();
      floor.moveTo(x - 0.46, z);
      floor.lineTo(x, z - 0.24);
      floor.lineTo(x + 0.46, z);
      floor.stroke();
    }
  }
  paint(floor, ASCENT_WIDTH / 2, 0.009, ASCENT_DEPTH / 2, ASCENT_WIDTH, ASCENT_DEPTH, 0, true);

  function sign(text: string, x: number, y: number, z: number, w: number, bg: string, angle = 0) {
    const ctx = canvas(768, 144);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 768, 144);
    ctx.strokeStyle = '#ffedbb';
    ctx.lineWidth = 4;
    ctx.strokeRect(9, 9, 750, 126);
    ctx.fillStyle = '#fff2cc';
    ctx.font = '900 76px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(text, 384, 100, 654);
    for (const i of [37, 731]) {
      ctx.save();
      ctx.translate(i, 72);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-9, -9, 18, 18);
      ctx.restore();
    }
    paint(ctx, x, y, z, w, (w * 144) / 768, angle);
  }
  function shop(x: number, z: number, w: number, accent: number, label: string) {
    const color = accent === teal ? '#135463' : '#9b3925';
    piece(block, ink, x, 1.6, z, w, 3.2, 0.07);
    for (let i = 0; i < 12; i++) {
      const u = x + w * ((i + 0.5) / 12 - 0.5);
      piece(block, i % 3 === 0 ? ink : accent, u, 1.43, z + 0.055, w / 12 - 0.02, 2.82, 0.05);
      piece(block, i % 2 ? porcelain : accent, u, 3.12, z + 0.52, w / 12, 0.09, 1.18, 0, 0.32);
      piece(block, i % 2 ? porcelain : accent, u, 2.83, z + 1.06, w / 12, 0.24, 0.06);
    }
    piece(block, ink, x, 3.91, z, w + 0.18, 1.32, 0.17);
    sign(label, x, 3.91, z + 0.1, w, color);
    for (let i = -1; i <= 1; i++) {
      const u = x + i * w * 0.31;
      piece(block, ink, u, 5.35, z, 0.98, 1.45, 0.18);
      for (const dx of [-0.2, 0.2]) piece(block, 0x8db2b2, u + dx, 5.35, z + 0.1, 0.34, 1.24, 0.05);
      piece(block, porcelain, u, 4.62, z, 1.22, 0.12, 0.42);
      piece(block, ochre, u, 0.35, z + 0.1, 0.15, 0.15, 0.08, Math.PI / 4);
    }
  }
  shop(13.55, 23.23, 6.9, clay, 'GỐM  •  TÂN VẠN');
  shop(34.31, 23.23, 6.65, teal, 'KHO  •  ĐỒNG NAI');
  shop(6, 1.03, 6.7, clay, 'XƯỞNG ĐẤT');
  shop(30, 1.03, 7, teal, 'BẾN SÔNG');
  sign('A    SITE A', 7, 5.08, 23.46, 4.9, '#9b3925');
  sign('B    SITE B', 40.7, 5.08, 23.46, 4.9, '#135463');
  sign('CHỢ CYBERNET FPS', 24, 4.73, 24.48, 5.4, '#1e4052');
  sign('A   /   SITE A', 15.83, 4.42, 26.95, 3.2, '#9b3925', Math.PI / 2);
  sign('B   /   SITE B', 32.47, 4.42, 28.05, 3.2, '#135463', -Math.PI / 2);

  for (const [start, end, z] of [
    [1, 14.5, 28.9],
    [15.8, 32.5, 26],
    [33.8, 47, 26],
  ] as const) {
    for (let i = 0; i < 16; i++) {
      const step = (end - start) / 16,
        x = start + (i + 0.5) * step;
      const height = (j: number) => 6.48 - 0.64 * Math.sin((j * Math.PI) / 16);
      const rise = height(i + 1) - height(i);
      const y = (height(i) + height(i + 1)) / 2;
      piece(block, ink, x, y, z, Math.hypot(step, rise) + 0.02, 0.026, 0.026, Math.atan2(rise, step));
      if (i % 2 || (start > 1 && i >= 6 && i <= 10)) continue;
      piece(lamp, i % 4 ? 0xffb644 : 0xff5934, x, y - 0.39, z, 0.52, 0.62, 0.52);
      piece(block, ink, x, y - 0.08, z, 0.21, 0.16, 0.21);
      piece(block, clay, x, y - 0.81, z, 0.065, 0.28, 0.065);
      piece(barrel, ochre, x, y - 0.68, z, 0.24, 0.09, 0.24);
    }
  }
  // Riverfront skyline: striped kilns, water tanks and the gantry over the dock.
  for (const x of [4, 12, 20, 34, 43, 52]) {
    const h = 10 + (x % 7);
    piece(block, x % 3 ? 0xad8271 : 0x69939c, x, h / 2, -7, 7, h, 9);
    for (let j = 0; j < 4; j++) piece(block, ink, x - 2.4 + j * 1.55, h - 2, -2.44, 1.2, 1.65, 0.15);
    piece(block, ink, x, h, -7, 7.55, 0.32, 9.55);
    piece(barrel, 0x779199, x, h + 1.5, -7, 3.2, 3, 3.2);
    for (const y of [0.2, 1.5, 2.8]) piece(barrel, ink, x, h + y, -7, 3.32, 0.13, 3.32);
  }
  for (const x of [3, 6, 12]) {
    const h = 17 + x * 0.5;
    piece(barrel, clay, x, h / 2, -1, 1.6, h, 1.6);
    for (const y of [0.4, 2.4, 4.4]) piece(barrel, porcelain, x, h - y, -1, 1.64, 0.8, 1.64);
  }
  for (const x of [36, 44]) {
    piece(block, ochre, x, 11, -1, 1, 22, 2);
    piece(block, ink, x, 19, -1, 1.15, 1.5, 2.2);
  }
  for (const y of [21, 23]) piece(block, ochre, 38, y, -1, 24, 0.48, 2);
  for (let i = 0; i < 12; i++)
    piece(block, ochre, 27 + i * 2, 22, -1, 2.84, 0.27, 1.6, i % 2 ? 0.785 : -0.785);
  for (const x of [29, 30]) piece(block, ink, x, 18.7, -1, 0.08, 4.6, 0.1);
  piece(block, teal, 29.5, 16.4, -1, 2.4, 0.65, 1.6);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.84 });
  const batches: THREE.InstancedMesh[] = [];
  for (const [geo, items] of bays) {
    const mesh = new THREE.InstancedMesh(geo, material, items.length);
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.matrix);
      mesh.setColorAt(i, new THREE.Color(it.userData.color));
    });
    mesh.castShadow = mesh.receiveShadow = !lowQuality;
    batches.push(mesh);
    objects.add(mesh);
  }
  scene.add(objects);
  return () => {
    scene.remove(objects);
    for (const batch of batches) batch.dispose();
    for (const g of [plane, block, lamp, barrel]) g.dispose();
    objects.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material.dispose();
    });
    for (const tex of textures) tex.dispose();
  };
}
