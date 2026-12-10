import * as THREE from 'three';
import { HORROR_CONFIG } from '@cozy/game-data';

const TMP_FWD = new THREE.Vector3();
const TMP_RIGHT = new THREE.Vector3();
const TMP_UP = new THREE.Vector3();

/**
 * Camera-mounted handheld flashlight (Section 7.2 & 11.2).
 * - Sole dynamic shadow-casting SpotLight in the scene for crisp horror shadows at 60 FPS.
 * - Includes soft ambient bounce PointLight right ahead of the beam so dark surfaces remain legible.
 * - Authentic low-battery flicker below 15%, softened when `reducedFlashing` is enabled.
 */
export class HorrorFlashlight {
  public readonly spotLight: THREE.SpotLight;
  public readonly target: THREE.Object3D;
  public readonly fillLight: THREE.PointLight;

  private swayTime = 0;
  private flickerPhase = 0;
  private smoothedIntensity = 0;

  constructor(scene: THREE.Scene) {
    this.spotLight = new THREE.SpotLight(0xeef5ff, 0, 22, Math.PI / 3.7, 0.8, 1.45);
    this.spotLight.castShadow = true;
    this.spotLight.shadow.mapSize.width = 512;
    this.spotLight.shadow.mapSize.height = 512;
    this.spotLight.shadow.camera.near = 0.22;
    this.spotLight.shadow.camera.far = 16;
    this.spotLight.shadow.bias = -0.0005;
    this.spotLight.shadow.normalBias = 0.02;

    this.target = new THREE.Object3D();
    this.spotLight.target = this.target;

    this.fillLight = new THREE.PointLight(0xb2ccf0, 0, 7.6, 1.55);

    scene.add(this.spotLight);
    scene.add(this.target);
    scene.add(this.fillLight);
  }

  public setShadowEnabled(enabled: boolean): void {
    this.spotLight.castShadow = enabled;
  }

  /** Normalized live brightness factor (0..1) so the 3D phone's rear LED flash stays synced 1:1 with the beam! */
  public getLiveFlickerFactor(): number {
    return Math.max(0, Math.min(1, this.smoothedIntensity / 8.8));
  }

  public update(params: {
    camera: THREE.PerspectiveCamera;
    dtSec: number;
    hasFlashlight: boolean;
    on: boolean;
    batteryRatio: number;
    moving: boolean;
    sprinting: boolean;
    reducedFlashing: boolean;
    scareInterference: number; // 0..1 when monster is very close
  }): void {
    const {
      camera,
      dtSec,
      hasFlashlight,
      on,
      batteryRatio,
      moving,
      sprinting,
      reducedFlashing,
      scareInterference,
    } = params;

    const active = hasFlashlight && on && batteryRatio > 0.001;
    let targetSpot = 0;
    let targetFill = 0;

    if (active) {
      let mult = 1.0;
      if (batteryRatio < HORROR_CONFIG.flashlight.lowThreshold) {
        const lowRatio = Math.max(0.15, batteryRatio / HORROR_CONFIG.flashlight.lowThreshold);
        this.flickerPhase += dtSec * (reducedFlashing ? 4.5 : 22);
        const wave = Math.sin(this.flickerPhase * 2.7) * Math.cos(this.flickerPhase * 5.1);
        if (reducedFlashing) {
          mult = lowRatio * (0.72 + 0.25 * wave);
        } else {
          mult = wave < -0.58 ? 0.08 : lowRatio * (0.75 + 0.25 * wave);
        }
      }
      if (scareInterference > 0.05 && !reducedFlashing) {
        this.flickerPhase += dtSec * 30;
        if (Math.sin(this.flickerPhase * 7.3) > 1 - scareInterference * 0.65) {
          mult *= 0.22;
        }
      }
      targetSpot = 8.8 * mult;
      targetFill = 0.92 * mult;
    }

    const lerpRate = Math.min(1, dtSec * 18);
    this.smoothedIntensity += (targetSpot - this.smoothedIntensity) * lerpRate;
    this.spotLight.intensity = this.smoothedIntensity;
    this.fillLight.intensity += (targetFill - this.fillLight.intensity) * lerpRate;

    // Slight natural handheld offset (bottom-right of eye) + subtle bob sway
    if (moving) {
      this.swayTime += dtSec * (sprinting ? 10.5 : 6.2);
    } else {
      this.swayTime += dtSec * 1.1;
    }
    const swayX = Math.sin(this.swayTime) * (moving ? 0.022 : 0.004);
    const swayY = Math.abs(Math.cos(this.swayTime)) * (moving ? 0.018 : 0.003);

    const camPos = camera.position;
    TMP_FWD.set(0, 0, -1).applyQuaternion(camera.quaternion);
    TMP_RIGHT.set(1, 0, 0).applyQuaternion(camera.quaternion);
    TMP_UP.set(0, 1, 0).applyQuaternion(camera.quaternion);

    this.spotLight.position
      .copy(camPos)
      .addScaledVector(TMP_RIGHT, 0.14 + swayX)
      .addScaledVector(TMP_UP, -0.11 - swayY)
      .addScaledVector(TMP_FWD, 0.08);

    this.target.position
      .copy(camPos)
      .addScaledVector(TMP_FWD, 10)
      .addScaledVector(TMP_RIGHT, swayX * 4)
      .addScaledVector(TMP_UP, -swayY * 3);

    this.fillLight.position.copy(camPos).addScaledVector(TMP_FWD, 0.45);
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.spotLight);
    scene.remove(this.target);
    scene.remove(this.fillLight);
    this.spotLight.shadow.map?.dispose();
    this.spotLight.dispose();
    this.fillLight.dispose();
  }
}
