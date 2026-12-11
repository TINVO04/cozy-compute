import * as THREE from 'three';
import type { HorrorFloor, HorrorSnapshot } from '@cozy/game-data';

export interface PhoneViewModelUpdate {
  dtSec: number;
  nowMs: number;
  visible: boolean;
  phoneOpen: boolean;
  flashlightOn: boolean;
  batteryRatio: number;
  moving: boolean;
  sprinting: boolean;
  crouching: boolean;
  reducedMotion: boolean;
  scareInterference: number;
  flickerFactor: number; // 0..1 synced with HorrorFlashlight beam
  floor: HorrorFloor;
  snapshot: HorrorSnapshot | null;
  unreadCount: number;
  latestNotifTitle: string | null;
  latestNotifPreview: string | null;
  lastNotifAtMs: number;
  customBrand?: {
    clockText?: string;
    carrierText?: string;
    floorSubtitle?: string;
    inboxHeader?: string;
    progressLabel?: string;
  };
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function createFlashHaloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 253, 245, 0.95)');
    grad.addColorStop(0.22, 'rgba(219, 234, 254, 0.58)');
    grad.addColorStop(0.55, 'rgba(147, 197, 253, 0.16)');
    grad.addColorStop(1, 'rgba(147, 197, 253, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const FLOOR_SHORT_LABELS: Record<number, string> = {
  1: 'TẦNG 1 · SẢNH SIED',
  2: 'TẦNG 2 · PHÒNG HỌC',
  3: 'TẦNG 3 · MÁY CHỦ',
  4: 'SÂN THƯỢNG',
};

function fitTextEllipsis(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const clean = text.trim();
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  const words = clean.split(/\s+/);
  if (words.length > 1) {
    let acc = '';
    for (const w of words) {
      const next = acc ? `${acc} ${w}` : w;
      if (ctx.measureText(`${next}…`).width > maxWidth) break;
      acc = next;
    }
    if (acc.length > 0) return `${acc}…`;
  }
  let s = clean;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

function wrapTextWords(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const next = current ? `${current} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !current) {
      current = next;
    } else {
      if (lines.length === maxLines - 1) {
        const remaining = [current, ...words.slice(i)].join(' ');
        lines.push(fitTextEllipsis(ctx, remaining, maxWidth));
        return lines;
      }
      lines.push(current);
      current = w;
    }
  }
  if (current) {
    lines.push(lines.length === maxLines - 1 ? fitTextEllipsis(ctx, current, maxWidth) : current);
  }
  return lines.slice(0, maxLines);
}

/**
 * First-person 3D Handheld Smartphone ViewModel ("Điện thoại VietProDev").
 * Rendered in a dedicated depth-cleared overlay scene inside `HorrorPostFx` so it NEVER clips
 * into walls, doors, or furniture while receiving the exact horror post-processing & color grade.
 * - Sleek brushed-titanium rounded smartphone held in a sculpted articulated right hand.
 * - Live 512x1024 OLED lockscreen displaying battery %, signal, Flashlight LED status, unread
 *   messages, incoming SMS / Uncle Ba call alerts, and Floor 3 Compass warning countdown!
 * - Rear triple-camera bump + true-tone LED Flash synced 1:1 with `HorrorFlashlight`.
 * - Smooth spring transitions for Idle, Flashlight Aim, Notification Peek/Buzz, Thumb-Tap, and Raise-to-Open.
 */
export class HorrorPhoneViewModel {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private readonly rigRoot: THREE.Group;
  private readonly handGroup: THREE.Group;
  private readonly phoneGroup: THREE.Group;
  private readonly thumbPivot: THREE.Group;

  private readonly screenCanvas: HTMLCanvasElement;
  private readonly screenCtx: CanvasRenderingContext2D | null;
  private readonly screenTex: THREE.CanvasTexture;
  private readonly screenMat: THREE.MeshBasicMaterial;
  private readonly screenGlowLight: THREE.PointLight;
  private readonly rearLedMat: THREE.MeshStandardMaterial;
  private readonly rearHaloSprite: THREE.Sprite;
  private readonly rearHaloMat: THREE.SpriteMaterial;
  private readonly rearHaloTex: THREE.CanvasTexture;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  private swayPhase = 0;
  private thumbTap = 0;
  private lastFlashlightOn = false;
  private lastScreenDrawMs = 0;
  private lastScreenKey = '';

  // Smooth spring pose channels
  private curPos = new THREE.Vector3(0.21, -0.22, -0.35);
  private curRot = new THREE.Euler(0.24, -0.24, 0.1);
  private openBlend = 0;

  constructor(aspect: number) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, Math.max(0.5, aspect), 0.015, 4);

    // Calibrated moody viewmodel lighting (warm natural skin tone + crisp titanium edge highlights)
    const hemi = new THREE.HemisphereLight(0xf2dfd0, 0x161d2b, 0.62);
    const keyLight = new THREE.DirectionalLight(0xffe8d2, 0.56);
    keyLight.position.set(-0.55, 0.95, 0.75);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.24);
    rimLight.position.set(0.7, 0.35, -0.5);
    this.scene.add(hemi, keyLight, rimLight);
    this.disposables.push(hemi, keyLight, rimLight);

    this.rigRoot = new THREE.Group();
    this.rigRoot.position.copy(this.curPos);
    this.rigRoot.rotation.copy(this.curRot);
    this.scene.add(this.rigRoot);

    this.phoneGroup = new THREE.Group();
    this.rigRoot.add(this.phoneGroup);

    // --- 1. Sculpted Brushed-Titanium Smartphone Chassis (7.6cm x 15.6cm x 0.9cm) ---
    const phoneW = 0.076;
    const phoneH = 0.156;
    const phoneD = 0.0085;
    const chassisShape = makeRoundedRectShape(phoneW, phoneH, 0.0115);
    const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
      depth: phoneD,
      bevelEnabled: true,
      bevelThickness: 0.0014,
      bevelSize: 0.0012,
      bevelSegments: 3,
      curveSegments: 14,
    });
    chassisGeo.translate(0, 0, -phoneD / 2);

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.84,
      roughness: 0.26,
    });
    const chassisMesh = new THREE.Mesh(chassisGeo, chassisMat);
    this.phoneGroup.add(chassisMesh);
    this.disposables.push(chassisGeo, chassisMat);

    // Polished titanium metallic side trim + power/volume buttons
    const buttonMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.92,
      roughness: 0.18,
    });
    const powerGeo = new THREE.BoxGeometry(0.0024, 0.019, 0.0034);
    const powerBtn = new THREE.Mesh(powerGeo, buttonMat);
    powerBtn.position.set(phoneW / 2 + 0.0016, 0.018, 0);
    const volGeo = new THREE.BoxGeometry(0.0022, 0.013, 0.0032);
    const volUp = new THREE.Mesh(volGeo, buttonMat);
    volUp.position.set(-phoneW / 2 - 0.0015, 0.03, 0);
    const volDn = new THREE.Mesh(volGeo, buttonMat);
    volDn.position.set(-phoneW / 2 - 0.0015, 0.012, 0);
    this.phoneGroup.add(powerBtn, volUp, volDn);
    this.disposables.push(buttonMat, powerGeo, volGeo);

    // --- 2. Live 512x1024 OLED Front Screen (+Z face, facing player eyes!) ---
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 512;
    this.screenCanvas.height = 1024;
    this.screenCtx = this.screenCanvas.getContext('2d');
    this.screenTex = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex.anisotropy = 4;

    // Dark bezel plate behind screen
    const bezelShape = makeRoundedRectShape(phoneW - 0.003, phoneH - 0.003, 0.0102);
    const bezelGeo = new THREE.ShapeGeometry(bezelShape, 14);
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x050810,
      roughness: 0.12,
      metalness: 0.25,
    });
    const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
    bezelMesh.position.z = phoneD / 2 + 0.0015;
    this.phoneGroup.add(bezelMesh);
    this.disposables.push(bezelGeo, bezelMat);

    const screenGeo = new THREE.PlaneGeometry(phoneW - 0.0085, phoneH - 0.01);
    this.screenMat = new THREE.MeshBasicMaterial({
      map: this.screenTex,
      toneMapped: false,
    });
    const screenMesh = new THREE.Mesh(screenGeo, this.screenMat);
    screenMesh.position.z = phoneD / 2 + 0.0019;
    this.phoneGroup.add(screenMesh);
    this.disposables.push(screenGeo, this.screenMat, this.screenTex);

    // Soft screen glow illuminating the player's thumb & fingers subtly without turning skin cyan
    this.screenGlowLight = new THREE.PointLight(0xbae6fd, 0.2, 0.42, 2.0);
    this.screenGlowLight.position.set(0, 0.01, 0.085);
    this.phoneGroup.add(this.screenGlowLight);
    this.disposables.push(this.screenGlowLight);

    // --- 3. Frosted Rear Glass, Triple-Camera Island & Glowing LED Flash (-Z face) ---
    const camBumpShape = makeRoundedRectShape(0.031, 0.031, 0.006);
    const camBumpGeo = new THREE.ExtrudeGeometry(camBumpShape, {
      depth: 0.0032,
      bevelEnabled: true,
      bevelThickness: 0.0008,
      bevelSize: 0.0008,
      bevelSegments: 2,
    });
    const camBumpMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.72,
      roughness: 0.22,
    });
    const camBump = new THREE.Mesh(camBumpGeo, camBumpMat);
    camBump.position.set(-0.016, 0.052, -phoneD / 2 - 0.0042);
    this.phoneGroup.add(camBump);
    this.disposables.push(camBumpGeo, camBumpMat);

    const lensRingGeo = new THREE.CylinderGeometry(0.0056, 0.0058, 0.0026, 16);
    lensRingGeo.rotateX(Math.PI / 2);
    const lensRingMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.9,
      roughness: 0.2,
    });
    const lensGlassGeo = new THREE.CircleGeometry(0.0044, 14);
    const lensGlassMat = new THREE.MeshStandardMaterial({
      color: 0x081329,
      metalness: 0.95,
      roughness: 0.08,
    });
    const lensOffsets: Array<[number, number]> = [
      [-0.023, 0.059],
      [-0.023, 0.045],
      [-0.009, 0.052],
    ];
    for (const [lx, ly] of lensOffsets) {
      const ring = new THREE.Mesh(lensRingGeo, lensRingMat);
      ring.position.set(lx, ly, -phoneD / 2 - 0.0054);
      const glass = new THREE.Mesh(lensGlassGeo, lensGlassMat);
      glass.rotation.y = Math.PI;
      glass.position.set(lx, ly, -phoneD / 2 - 0.0068);
      this.phoneGroup.add(ring, glass);
    }
    this.disposables.push(lensRingGeo, lensRingMat, lensGlassGeo, lensGlassMat);

    // True-Tone Rear LED Camera Flashlight Module!
    const ledGeo = new THREE.CircleGeometry(0.0036, 16);
    this.rearLedMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xfff8e6,
      emissiveIntensity: 0,
      roughness: 0.15,
    });
    const rearLed = new THREE.Mesh(ledGeo, this.rearLedMat);
    rearLed.rotation.y = Math.PI;
    rearLed.position.set(-0.009, 0.062, -phoneD / 2 - 0.0055);
    this.phoneGroup.add(rearLed);
    this.disposables.push(ledGeo, this.rearLedMat);

    // Subtle soft glow halo peeking above the phone's top-left rear LED when flashlight is ON!
    this.rearHaloTex = createFlashHaloTexture();
    this.rearHaloMat = new THREE.SpriteMaterial({
      map: this.rearHaloTex,
      color: 0xeef6ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rearHaloSprite = new THREE.Sprite(this.rearHaloMat);
    this.rearHaloSprite.position.set(-0.009, 0.072, -phoneD / 2 - 0.016);
    this.rearHaloSprite.scale.set(0.085, 0.085, 1);
    this.phoneGroup.add(this.rearHaloSprite);
    this.disposables.push(this.rearHaloTex, this.rearHaloMat);

    // --- 4. Sculpted First-Person Right Hand & Dark Night-Shift Cuff ---
    this.handGroup = new THREE.Group();
    this.rigRoot.add(this.handGroup);

    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd49672,
      roughness: 0.78,
      metalness: 0.01,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.disposables.push(skinMat, cuffMat);

    // Palm cradling back-right of phone
    const palmGeo = new THREE.BoxGeometry(0.068, 0.076, 0.028);
    const palm = new THREE.Mesh(palmGeo, skinMat);
    palm.position.set(0.016, -0.056, -0.02);
    palm.rotation.set(0.14, -0.08, -0.18);
    this.handGroup.add(palm);

    // Wrist & Forearm receding off bottom-right
    const wristGeo = new THREE.CylinderGeometry(0.027, 0.031, 0.14, 14);
    const wrist = new THREE.Mesh(wristGeo, skinMat);
    wrist.position.set(0.045, -0.135, 0.018);
    wrist.rotation.set(0.55, 0.06, 0.34);
    this.handGroup.add(wrist);

    const sleeveGeo = new THREE.CylinderGeometry(0.035, 0.042, 0.22, 14);
    const sleeve = new THREE.Mesh(sleeveGeo, cuffMat);
    sleeve.position.set(0.095, -0.225, 0.085);
    sleeve.rotation.set(0.62, 0.06, 0.38);
    this.handGroup.add(sleeve);

    // 4 wrapped fingers gripping the left bezel cleanly
    const fingerGeo = new THREE.CapsuleGeometry(0.0082, 0.022, 6, 10);
    const fingerYs = [0.004, -0.017, -0.037, -0.056];
    for (let i = 0; i < fingerYs.length; i++) {
      const f = new THREE.Mesh(fingerGeo, skinMat);
      const y = fingerYs[i]!;
      const scale = i === 3 ? 0.84 : i === 0 ? 0.94 : 1.0;
      f.scale.set(scale, scale, scale);
      f.rotation.z = Math.PI / 2 - 0.14;
      f.rotation.y = 0.24;
      f.position.set(-phoneW / 2 - 0.004, y, -0.001 + (i === 0 ? 0.0015 : 0));
      this.handGroup.add(f);
    }

    // Articulated right thumb resting near lower-right edge (animates inward on flashlight toggle!)
    this.thumbPivot = new THREE.Group();
    this.thumbPivot.position.set(phoneW / 2 + 0.004, -0.048, 0.005);
    const thumbGeo = new THREE.CapsuleGeometry(0.0096, 0.028, 6, 10);
    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.position.set(-0.004, 0.017, 0.006);
    thumb.rotation.set(-0.18, 0.12, 0.44);
    this.thumbPivot.add(thumb);
    this.handGroup.add(this.thumbPivot);

    this.disposables.push(palmGeo, wristGeo, sleeveGeo, fingerGeo, thumbGeo);

    this.redrawScreen({
      nowMs: 0,
      flashlightOn: true,
      batteryRatio: 1,
      scareInterference: 0,
      floor: 1,
      snapshot: null,
      unreadCount: 1,
      latestNotifTitle: 'Quản lý VietProDev',
      latestNotifPreview: 'Lệnh trực ca đêm · Kiểm tra Server Tầng 3',
    });
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.5, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  public isVisible(): boolean {
    return this.rigRoot.visible;
  }

  public update(params: PhoneViewModelUpdate): void {
    const {
      dtSec,
      nowMs,
      visible,
      phoneOpen,
      flashlightOn,
      batteryRatio,
      moving,
      sprinting,
      crouching,
      reducedMotion,
      scareInterference,
      flickerFactor,
      floor,
      snapshot,
      unreadCount,
      latestNotifTitle,
      latestNotifPreview,
      lastNotifAtMs,
      customBrand,
    } = params;

    if (flashlightOn !== this.lastFlashlightOn) {
      this.lastFlashlightOn = flashlightOn;
      this.thumbTap = 1.0;
    }

    const openTarget = phoneOpen ? 1 : 0;
    this.openBlend += (openTarget - this.openBlend) * Math.min(1, dtSec * 14);

    // Hide cleanly when full-screen interactive Phone OS is open (zero double-phone!) or during cutscenes/briefing
    this.rigRoot.visible = visible && this.openBlend < 0.88;
    if (!this.rigRoot.visible) return;

    const uncleCall = Boolean(snapshot?.progress.uncleCallActive);
    const compassUrgent =
      floor === 3 &&
      Boolean(
        snapshot?.compass &&
        (snapshot.compass.state === 'WARNING' ||
          snapshot.compass.state === 'HUNTING' ||
          snapshot.compass.state === 'POUNDING'),
      );
    const notifAgeMs = nowMs - lastNotifAtMs;
    const recentBuzz = notifAgeMs >= 0 && notifAgeMs < 1_400;
    const alertPeek = uncleCall || compassUrgent || (notifAgeMs >= 0 && notifAgeMs < 4_200);

    // Target 3D hand pose:
    // - Flashlight ON / Alert Peek: held naturally in clear lower-right so full OLED lockscreen & rear LED shine
    // - Idle (flashlight OFF): lowered subtly into bottom-right peripheral view
    // - Opening transition: lifts upward toward center smoothly into the full Phone OS overlay
    let tx = 0.21;
    let ty = -0.215;
    let tz = -0.355;
    let rx = 0.22;
    let ry = -0.24;
    let rz = 0.08;

    if (alertPeek) {
      tx = 0.168;
      ty = -0.068;
      tz = -0.33;
      rx = 0.06;
      ry = -0.25;
      rz = 0.02;
    } else if (flashlightOn) {
      tx = 0.2;
      ty = -0.128;
      tz = -0.36;
      rx = 0.11;
      ry = -0.21;
      rz = 0.04;
    }

    if (crouching) {
      ty -= 0.016;
      rz += 0.04;
    }
    if (sprinting) {
      tx += 0.018;
      ty -= 0.028;
      rx -= 0.14;
      rz -= 0.12;
    }

    // Smooth transition toward center when opening Phone OS
    if (this.openBlend > 0.01) {
      tx = THREE.MathUtils.lerp(tx, 0.01, this.openBlend);
      ty = THREE.MathUtils.lerp(ty, -0.02, this.openBlend);
      tz = THREE.MathUtils.lerp(tz, -0.24, this.openBlend);
      rx = THREE.MathUtils.lerp(rx, 0.0, this.openBlend);
      ry = THREE.MathUtils.lerp(ry, 0.0, this.openBlend);
      rz = THREE.MathUtils.lerp(rz, 0.0, this.openBlend);
    }

    // Natural walk / breathing sway
    if (!reducedMotion) {
      this.swayPhase += dtSec * (moving ? (sprinting ? 10.2 : crouching ? 4.8 : 6.4) : 1.35);
    }
    const bobAmp = reducedMotion ? 0 : moving ? (sprinting ? 0.014 : 0.0085) : 0.0022;
    const swayX = Math.sin(this.swayPhase) * bobAmp;
    const swayY = Math.abs(Math.cos(this.swayPhase)) * bobAmp * 0.9;

    // Tactile vibration buzz on incoming call / new alert
    const buzzing = !reducedMotion && (uncleCall || recentBuzz);
    const buzzGate = uncleCall ? Math.sin(nowMs * 0.008) > -0.15 : true;
    const buzzX = buzzing && buzzGate ? Math.sin(nowMs * 0.095) * 0.0024 : 0;
    const buzzZ = buzzing && buzzGate ? Math.cos(nowMs * 0.11) * 0.008 : 0;

    // Thumb tap micro-recoil when toggling phone flashlight [F]
    this.thumbTap = Math.max(0, this.thumbTap - dtSec * 6.5);
    const tapCurve = Math.sin(this.thumbTap * Math.PI);
    this.thumbPivot.rotation.set(0, -tapCurve * 0.28, tapCurve * 0.22);

    const k = Math.min(1, dtSec * 12);
    this.curPos.x += (tx + swayX + buzzX - this.curPos.x) * k;
    this.curPos.y += (ty - swayY - tapCurve * 0.005 - this.curPos.y) * k;
    this.curPos.z += (tz - this.curPos.z) * k;
    this.curRot.x += (rx + tapCurve * 0.035 - this.curRot.x) * k;
    this.curRot.y += (ry - this.curRot.y) * k;
    this.curRot.z += (rz + buzzZ - this.curRot.z) * k;

    this.rigRoot.position.copy(this.curPos);
    this.rigRoot.rotation.copy(this.curRot);

    // Sync Rear LED Flash & glow halo with exact HorrorFlashlight flickerFactor!
    const ledActive = flashlightOn && batteryRatio > 0.001 ? Math.max(0, flickerFactor) : 0;
    this.rearLedMat.emissiveIntensity = ledActive * 3.4;
    this.rearHaloMat.opacity = ledActive * 0.42;
    const haloScale = 0.075 + ledActive * 0.025;
    this.rearHaloSprite.scale.set(haloScale, haloScale, 1);

    // Dynamic OLED front glow tint (subtle, keeping skin natural)
    if (uncleCall) {
      this.screenGlowLight.color.setHex(0x6ee7b7);
      this.screenGlowLight.intensity = 0.28;
    } else if (compassUrgent || snapshot?.progress.redSurgeState === 'ACTIVE') {
      this.screenGlowLight.color.setHex(0xfca5a5);
      this.screenGlowLight.intensity = 0.26;
    } else {
      this.screenGlowLight.color.setHex(0xbae6fd);
      this.screenGlowLight.intensity = flashlightOn || alertPeek ? 0.2 : 0.1;
    }

    // Refresh live OLED CanvasTexture when state changes (or every 200ms during live countdowns/calls)
    const compSec = snapshot?.compass ? (snapshot.compass.countdownMs / 1000).toFixed(1) : '';
    const screenKey = [
      floor,
      flashlightOn ? 1 : 0,
      Math.round(batteryRatio * 100),
      unreadCount,
      uncleCall ? 1 : 0,
      snapshot?.compass?.state ?? '',
      compassUrgent ? compSec : '',
      snapshot?.progress.lettersFound ?? 0,
      scareInterference > 0.25 ? 1 : 0,
      latestNotifTitle ?? '',
      customBrand?.clockText ?? '',
      customBrand?.floorSubtitle ?? '',
      customBrand?.progressLabel ?? '',
    ].join('|');

    if (
      screenKey !== this.lastScreenKey &&
      (nowMs - this.lastScreenDrawMs >= 140 || this.lastScreenDrawMs === 0)
    ) {
      this.lastScreenKey = screenKey;
      this.lastScreenDrawMs = nowMs;
      this.redrawScreen({
        nowMs,
        flashlightOn,
        batteryRatio,
        scareInterference,
        floor,
        snapshot,
        unreadCount,
        latestNotifTitle,
        latestNotifPreview,
        customBrand,
      });
    }
  }

  private redrawScreen(info: {
    nowMs: number;
    flashlightOn: boolean;
    batteryRatio: number;
    scareInterference: number;
    floor: HorrorFloor;
    snapshot: HorrorSnapshot | null;
    unreadCount: number;
    latestNotifTitle: string | null;
    latestNotifPreview: string | null;
    customBrand?: PhoneViewModelUpdate['customBrand'];
  }): void {
    const ctx = this.screenCtx;
    if (!ctx) return;
    const W = this.screenCanvas.width;
    const H = this.screenCanvas.height;

    const { flashlightOn, batteryRatio, scareInterference, floor, snapshot, unreadCount } = info;
    const pct = Math.max(0, Math.min(100, Math.round(batteryRatio * 100)));
    const uncleCall = Boolean(snapshot?.progress.uncleCallActive);
    const compass = snapshot?.compass;
    const compassUrgent =
      floor === 3 &&
      Boolean(
        compass &&
        (compass.state === 'WARNING' || compass.state === 'HUNTING' || compass.state === 'POUNDING'),
      );
    const jammed = scareInterference > 0.25 || snapshot?.progress.redSurgeState === 'ACTIVE';

    // 1. Dark Atmospheric OLED Lockscreen Wallpaper
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    if (uncleCall) {
      bg.addColorStop(0, '#042f2e');
      bg.addColorStop(0.55, '#071b24');
      bg.addColorStop(1, '#020617');
    } else if (compassUrgent || jammed) {
      bg.addColorStop(0, '#3b0712');
      bg.addColorStop(0.5, '#170812');
      bg.addColorStop(1, '#04060d');
    } else {
      bg.addColorStop(0, '#0b1c36');
      bg.addColorStop(0.52, '#071123');
      bg.addColorStop(1, '#030712');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle Dynamic Island Pill at top center
    ctx.fillStyle = '#020409';
    ctx.beginPath();
    ctx.roundRect(W / 2 - 74, 24, 148, 36, 18);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(W / 2 + 44, 42, 7, 0, Math.PI * 2);
    ctx.fill();

    // 2. Status Bar (Time, Carrier/Signal, Battery)
    const clockStr = info.customBrand?.clockText ?? '02:14';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 28px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(clockStr, 28, 44);

    // Battery pill at top-right
    const battColor = pct < 20 ? '#f87171' : flashlightOn ? '#38bdf8' : '#34d399';
    ctx.fillStyle = battColor;
    ctx.textAlign = 'right';
    ctx.font = '700 26px ui-monospace, monospace';
    ctx.fillText(`${pct}%`, W - 28, 44);

    // Signal / Carrier line
    ctx.textAlign = 'center';
    ctx.font = '700 22px ui-monospace, monospace';
    ctx.fillStyle = jammed ? '#f87171' : uncleCall ? '#6ee7b7' : '#7dd3fc';
    ctx.fillText(
      jammed
        ? '⚠ NHIỄU TỪ · TẦN SỐ 13Hz'
        : (info.customBrand?.carrierText ?? (floor === 4 ? '📶 SÓNG SÂN THƯỢNG 4G' : '📶 VIETPRODEV 5G')),
      W / 2,
      102,
    );

    // 3. Large Digital Clock & Floor Subtitle
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 108px Inter, system-ui, sans-serif';
    ctx.fillText(clockStr, W / 2, 206);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 23px Inter, system-ui, sans-serif';
    const rawSubStr = info.customBrand?.floorSubtitle ?? FLOOR_SHORT_LABELS[floor] ?? `TẦNG ${floor}`;
    ctx.fillText(fitTextEllipsis(ctx, rawSubStr, W - 76), W / 2, 274);

    // 4. Phone Flashlight Status Bar (always legible at a glance!)
    ctx.fillStyle = flashlightOn ? 'rgba(14, 165, 233, 0.24)' : 'rgba(30, 41, 59, 0.72)';
    ctx.strokeStyle = flashlightOn ? '#38bdf8' : 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(30, 316, W - 60, 82, 22);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = flashlightOn ? '#e0f2fe' : '#94a3b8';
    ctx.font = '800 28px Inter, system-ui, sans-serif';
    ctx.fillText(flashlightOn ? '🔦 ĐÈN PIN ĐT: BẬT' : '🔦 ĐÈN PIN ĐT: TẮT', 56, 358);
    ctx.textAlign = 'right';
    ctx.fillStyle = flashlightOn ? '#7dd3fc' : '#64748b';
    ctx.font = '700 24px ui-monospace, monospace';
    ctx.fillText('[F]', W - 54, 358);

    // 5. Primary Live Card (Uncle Call / Doppel SMS / Compass Alert / Latest Inbox Notification)
    const cardY = 428;
    const cardH = 382;
    if (uncleCall) {
      ctx.fillStyle = 'rgba(6, 78, 59, 0.85)';
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(30, cardY, W - 60, cardH, 28);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#6ee7b7';
      ctx.font = '800 26px ui-monospace, monospace';
      ctx.fillText('● CUỘC GỌI ĐẾN', W / 2, cardY + 58);

      ctx.fillStyle = '#ecfdf5';
      ctx.font = '800 42px Inter, system-ui, sans-serif';
      ctx.fillText('Chú Ba Thầy Bùa', W / 2, cardY + 122);

      ctx.fillStyle = '#fef3c7';
      ctx.font = '600 28px Inter, system-ui, sans-serif';
      ctx.fillText('“Quay xuống WC Tầng 2', W / 2, cardY + 196);
      ctx.fillText('dán Lá Bùa vào gương!”', W / 2, cardY + 236);

      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.roundRect(74, cardY + 292, W - 148, 64, 32);
      ctx.fill();
      ctx.fillStyle = '#022c22';
      ctx.font = '800 28px Inter, system-ui, sans-serif';
      ctx.fillText('📞 NHẤN [P / TAB] XEM', W / 2, cardY + 324);
    } else if (compassUrgent && compass) {
      ctx.fillStyle = 'rgba(92, 14, 22, 0.9)';
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(30, cardY, W - 60, cardH, 28);
      ctx.fill();
      ctx.stroke();

      const sec = (compass.countdownMs / 1000).toFixed(1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 28px ui-monospace, monospace';
      ctx.fillText('🧭 CẢNH BÁO LA BÀN TẦNG 3', W / 2, cardY + 56);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 84px ui-monospace, monospace';
      ctx.fillText(`${sec}s`, W / 2, cardY + 168);
      ctx.fillStyle = '#fecaca';
      ctx.font = '700 32px Inter, system-ui, sans-serif';
      ctx.fillText(compass.targetRoomLabel ?? 'PHÒNG NGUY HIỂM', W / 2, cardY + 258);
      ctx.fillStyle = '#fde047';
      ctx.font = '700 25px Inter, system-ui, sans-serif';
      ctx.fillText('CHẠY PHÒNG KHÁC & CHỐT [Q]!', W / 2, cardY + 322);
    } else {
      // Standard Notification + Letters & Unread Summary Card
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.strokeStyle = unreadCount > 0 ? 'rgba(56, 189, 248, 0.72)' : 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(30, cardY, W - 60, cardH, 26);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = unreadCount > 0 ? '#38bdf8' : '#94a3b8';
      ctx.font = '800 24px ui-monospace, monospace';
      ctx.fillText(
        unreadCount > 0
          ? `🔴 ${unreadCount} TIN NHẮN MỚI`
          : (info.customBrand?.inboxHeader ?? '💬 HỘP THƯ VIETPRODEV'),
        56,
        cardY + 54,
      );

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 31px Inter, system-ui, sans-serif';
      const titleText = fitTextEllipsis(ctx, info.latestNotifTitle ?? 'Quản lý VietProDev', W - 112);
      ctx.fillText(titleText, 56, cardY + 114);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 25px Inter, system-ui, sans-serif';
      const preview = info.latestNotifPreview ?? 'Kiểm tra phòng Server Tầng 3 và sửa lỗi ca đêm.';
      const previewLines = wrapTextWords(ctx, preview, W - 112, 2);
      if (previewLines[0]) ctx.fillText(previewLines[0], 56, cardY + 174);
      if (previewLines[1]) ctx.fillText(previewLines[1], 56, cardY + 214);

      // Mini progress row inside card
      const letters = snapshot?.progress.lettersFound ?? 0;
      const totalL = snapshot?.progress.lettersTotal ?? 6;
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 24px Inter, system-ui, sans-serif';
      ctx.fillText(
        fitTextEllipsis(
          ctx,
          info.customBrand?.progressLabel ?? `📜 Hồ sơ & Thư: ${letters}/${totalL}`,
          W - 112,
        ),
        56,
        cardY + 306,
      );
    }

    // 6. Bottom Quick-Action Dock Hint
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect(36, 846, W - 72, 114, 28);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 30px Inter, system-ui, sans-serif';
    ctx.fillText('📱 CẦM MÁY LÊN: [P / TAB]', W / 2, 892);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 22px Inter, system-ui, sans-serif';
    ctx.fillText('Tin nhắn · Hồ sơ · La bàn · Pin', W / 2, 932);

    // Home indicator bar
    ctx.fillStyle = 'rgba(248, 250, 252, 0.45)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - 84, H - 30, 168, 9, 5);
    ctx.fill();

    this.screenTex.needsUpdate = true;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
