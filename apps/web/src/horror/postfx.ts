import * as THREE from 'three';
import type { HorrorVisualPreset } from '@cozy/game-data';

const POST_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Dual-mode horror post-processing shader (Section 11.1):
 * - PS1 mode: Bayer 4x4 ordered dithering, 5-bit color quantization, low-res pixelation, crisp cold gloom
 * - Realistic Dark mode: smooth filmic tone curve, crisp shadow contrast, subtle vignette & film grain
 * - Shared horror tension effects: proximity chromatic aberration, heartbeat vignette pulse, jumpscare flash/dark fade
 */
const POST_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uTime;
uniform float uPs1Mode;          // 1.0 = PS1 retro, 0.0 = Realistic dark
uniform float uTension;          // 0..1 proximity / chase stress
uniform float uBlackout;         // 0..1 blackout darkening
uniform float uFlash;            // 0..1 jumpscare sting (darkened if reducedFlashing)
uniform float uReducedFlashing;  // 1.0 = replace strobe with dark vignette
uniform float uWhiteFade;        // 0..1 dawn escape whiteout
uniform float uRedSurge;         // 0..1 Floor 3 Blood-Red Surge crimson wash
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float bayer4(vec2 fragCoord) {
  int x = int(mod(fragCoord.x, 4.0));
  int y = int(mod(fragCoord.y, 4.0));
  int idx = y * 4 + x;
  if (idx == 0) return 0.0 / 16.0;
  if (idx == 1) return 8.0 / 16.0;
  if (idx == 2) return 2.0 / 16.0;
  if (idx == 3) return 10.0 / 16.0;
  if (idx == 4) return 12.0 / 16.0;
  if (idx == 5) return 4.0 / 16.0;
  if (idx == 6) return 14.0 / 16.0;
  if (idx == 7) return 6.0 / 16.0;
  if (idx == 8) return 3.0 / 16.0;
  if (idx == 9) return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

vec3 acesFilmic(vec3 x) {
  float a = 2.51;
  float b = 0.03;
  float c = 2.43;
  float d = 0.59;
  float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;

  // Proximity chromatic aberration (ultra-clean at rest for razor-sharp visuals; ramps during chase/jumpscare)
  float ca = (0.00025 + uTension * 0.0052 + uFlash * 0.0085) * (1.0 - uReducedFlashing * 0.65);
  vec2 dir = uv - vec2(0.5);
  vec3 col;
  col.r = texture2D(tDiffuse, uv + dir * ca).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - dir * ca).b;

  // Smooth HDR ACES filmic highlight rolloff + calibrated shadow detail curve in Realistic mode
  if (uPs1Mode < 0.5) {
    col = acesFilmic(max(col, vec3(0.0)) * 1.12);
    col = pow(col, vec3(0.86));
  }

  // Cold psychological horror color grade (slight teal-slate shadows, desaturated midtones)
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(luma) * vec3(0.88, 0.95, 1.04), 0.22);

  // Subtle film grain (removes any residual 8-bit backbuffer banding in dark gradients)
  float grain = (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) * (0.026 + uTension * 0.032);
  col += grain;

  // PS1 mode: Bayer 4x4 ordered dithering + 24-level color quantization
  if (uPs1Mode > 0.5) {
    float d = (bayer4(gl_FragCoord.xy * 0.5) - 0.5) / 22.0;
    col = floor(clamp(col + d, 0.0, 1.0) * 24.0 + 0.5) / 24.0;
  }

  // Deep atmospheric vignette pulsing subtly with tension
  float dist = length(dir * vec2(1.15, 1.0));
  float vigStrength = 0.68 + uTension * 0.28 + uBlackout * 0.35;
  float vig = smoothstep(0.95, 0.24, dist * (0.88 + vigStrength * 0.36));
  col *= mix(0.24, 1.0, vig);

  // Tension crimson edge pulse when being chased
  if (uTension > 0.45) {
    float pulse = (0.5 + 0.5 * sin(uTime * 8.5)) * (uTension - 0.45);
    col += vec3(0.22, 0.02, 0.03) * pulse * smoothstep(0.35, 0.85, dist);
  }

  // Floor 3 Blood-Red Surge crimson atmosphere wash ("Đèn Đỏ Máu")
  if (uRedSurge > 0.001) {
    float wave = uReducedFlashing > 0.5 ? 0.72 : (0.68 + 0.32 * sin(uTime * 5.2));
    float s = clamp(uRedSurge * wave, 0.0, 1.0);
    col = mix(col, vec3(luma * 1.18 + 0.08, luma * 0.16, luma * 0.14), s * 0.56);
    col += vec3(0.32, 0.02, 0.03) * s * smoothstep(0.28, 0.88, dist);
  }

  // Jumpscare flash: deep crimson shock tint so ghost faces remain razor-sharp (zero blinding white washout!)
  if (uFlash > 0.001) {
    if (uReducedFlashing > 0.5) {
      col *= (1.0 - uFlash * 0.45);
    } else {
      col = mix(col, vec3(0.42, 0.04, 0.06), uFlash * 0.24);
    }
  }

  // Dawn escape white fadeout
  if (uWhiteFade > 0.001) {
    col = mix(col, vec3(0.97, 0.96, 0.92), clamp(uWhiteFade, 0.0, 1.0));
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/**
 * Lightweight single-pass WebGLRenderTarget post-processing pipeline supporting
 * runtime switching between `ps1` (low-res nearest + Bayer dither + color crush)
 * and `realistic` (high-res linear + soft shadows + filmic dark grade).
 */
export class HorrorPostFx {
  private readonly renderer: THREE.WebGLRenderer;
  private renderTarget: THREE.WebGLRenderTarget;
  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;

  private preset: HorrorVisualPreset = 'realistic';
  private adaptiveMult = 1.0;
  private viewportW = 1280;
  private viewportH = 720;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, preset: HorrorVisualPreset) {
    this.renderer = renderer;
    this.preset = preset;
    this.viewportW = Math.max(1, width);
    this.viewportH = Math.max(1, height);

    this.renderTarget = this.createTarget();

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new THREE.ShaderMaterial({
      vertexShader: POST_VERTEX,
      fragmentShader: POST_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uResolution: { value: new THREE.Vector2(this.viewportW, this.viewportH) },
        uTime: { value: 0 },
        uPs1Mode: { value: preset === 'ps1' ? 1 : 0 },
        uTension: { value: 0 },
        uBlackout: { value: 0 },
        uFlash: { value: 0 },
        uReducedFlashing: { value: 0 },
        uWhiteFade: { value: 0 },
        uRedSurge: { value: 0 },
      },
    });
    const geo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(geo, this.material);
    this.postScene.add(this.quad);
  }

  private createTarget(): THREE.WebGLRenderTarget {
    const isPs1 = this.preset === 'ps1';
    const dpr = isPs1 ? 1 : this.renderer.getPixelRatio();
    const scale = isPs1 ? 0.34 : 1.0 * this.adaptiveMult;
    const tw = Math.max(240, Math.round(this.viewportW * dpr * scale));
    const th = Math.max(160, Math.round(this.viewportH * dpr * scale));
    const filter = isPs1 ? THREE.NearestFilter : THREE.LinearFilter;
    return new THREE.WebGLRenderTarget(tw, th, {
      minFilter: filter,
      magFilter: filter,
      format: THREE.RGBAFormat,
      type: isPs1 ? THREE.UnsignedByteType : THREE.HalfFloatType,
      depthBuffer: true,
      samples: isPs1 ? 0 : 4,
    });
  }

  public setAdaptiveScale(mult: number): void {
    const clamped = Math.max(0.68, Math.min(1.0, mult));
    if (Math.abs(clamped - this.adaptiveMult) < 0.04) return;
    this.adaptiveMult = clamped;
    if (this.preset === 'realistic') {
      this.rebuildTarget();
    }
  }

  public compile(): void {
    this.renderer.compile(this.postScene, this.postCamera);
  }

  public setPreset(preset: HorrorVisualPreset): void {
    if (this.preset === preset) return;
    this.preset = preset;
    this.material.uniforms.uPs1Mode!.value = preset === 'ps1' ? 1 : 0;
    this.rebuildTarget();
  }

  public resize(width: number, height: number): void {
    this.viewportW = Math.max(1, width);
    this.viewportH = Math.max(1, height);
    (this.material.uniforms.uResolution!.value as THREE.Vector2).set(this.viewportW, this.viewportH);
    this.rebuildTarget();
  }

  private rebuildTarget(): void {
    const prev = this.renderTarget;
    this.renderTarget = this.createTarget();
    this.material.uniforms.tDiffuse!.value = this.renderTarget.texture;
    prev.dispose();
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    params: {
      timeSec: number;
      tension: number;
      blackout: number;
      flash: number;
      reducedFlashing: boolean;
      whiteFade: number;
      redSurge?: number;
      overlay?: { scene: THREE.Scene; camera: THREE.Camera } | null;
    },
  ): void {
    this.material.uniforms.uTime!.value = params.timeSec;
    this.material.uniforms.uTension!.value = params.tension;
    this.material.uniforms.uBlackout!.value = params.blackout;
    this.material.uniforms.uFlash!.value = params.flash;
    this.material.uniforms.uReducedFlashing!.value = params.reducedFlashing ? 1 : 0;
    this.material.uniforms.uWhiteFade!.value = params.whiteFade;
    this.material.uniforms.uRedSurge!.value = params.redSurge ?? 0;

    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);

    // Render first-person 3D phone viewmodel directly onto native-DPR backbuffer for razor-sharp Vietnamese text
    if (params.overlay) {
      const prevAutoClear = this.renderer.autoClear;
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(params.overlay.scene, params.overlay.camera);
      this.renderer.autoClear = prevAutoClear;
    }
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
