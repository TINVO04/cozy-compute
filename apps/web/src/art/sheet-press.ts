import type * as THREE from 'three';

/** Moments pressed side by side before they are fetched from the graphics card together. */
const ACROSS = 3;
const DOWN = 2;
export const MOMENTS = ACROSS * DOWN;

/** The line round the figure, one dot wide. */
const EDGE = [42, 30, 48] as const;
/** Colours are rounded to this step, so shading falls into flat patches like the rest of the town. */
const TONE = 12;

/**
 * Averages `k` by `k` dots into one and takes the opacity back out of its colours. What is left is pixel art: a dot is
 * there or not, its colour is one of a few, and empty dots beside the figure become its outline.
 */
const PRESS = `
precision highp float;
uniform sampler2D drawn;
uniform int k;
uniform ivec2 corner;
uniform ivec2 size;
out vec4 dot_;
vec4 at(ivec2 p) {
  vec4 sum = vec4(0.0);
  for (int y = 0; y < k; y++)
    for (int x = 0; x < k; x++) sum += texelFetch(drawn, p * k + ivec2(x, y), 0);
  return sum;
}
bool solid(vec4 sum) { return sum.a * 255.0 >= ${110 - 0.5} * float(k * k); }
bool beside(ivec2 p, ivec2 step_) {
  ivec2 q = p + step_;
  // Never out of this picture into the next.
  return q.x >= 0 && q.y >= 0 && q.x / size.x == p.x / size.x && q.y / size.y == p.y / size.y && solid(at(q));
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) - corner;
  vec4 sum = at(p);
  if (solid(sum)) {
    vec3 strong = (floor(sum.rgb / sum.a * 255.0 + 0.5) - 128.0) * 1.1 + 130.0;
    dot_ = vec4(clamp(floor(strong / ${TONE}.0 + 0.5) * ${TONE}.0 / 255.0, 0.0, 1.0), 1.0);
  } else if (beside(p, ivec2(1, 0)) || beside(p, ivec2(-1, 0)) || beside(p, ivec2(0, 1)) || beside(p, ivec2(0, -1)))
    dot_ = vec4(vec3(${EDGE.join('.0, ')}.0) / 255.0, 1.0);
  else dot_ = vec4(0.0);
}`;

/** The part of a picture anything was drawn in, top row first. */
export interface Piece {
  x: number;
  y: number;
  w: number;
  h: number;
  dots: Uint32Array;
}

/**
 * Takes facing `dir` of moment `m` out of what came back from the card, bottom row first, and turns it the right way up.
 * Null when nothing was drawn.
 */
export function pick(back: Uint32Array, m: number, dir: number, w: number, h: number): Piece | null {
  const wide = ACROSS * 2 * w;
  const left = (m % ACROSS) * 2 * w + (dir % 2) * w;
  const top = (Math.floor(m / ACROSS) * 2 * h + (dir < 2 ? h : 0) + h - 1) * wide + left;
  let [x0, x1, y0, y1] = [w, -1, h, -1];
  for (let y = 0; y < h; y++) {
    const row = top - y * wide;
    let a = 0;
    while (a < w && !back[row + a]) a++;
    if (a === w) continue;
    let b = w - 1;
    while (b > x1 && !back[row + b]) b--;
    if (a < x0) x0 = a;
    if (b > x1) x1 = b;
    if (y < y0) y0 = y;
    y1 = y;
  }
  if (x1 < 0) return null;
  const piece = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  const dots = new Uint32Array(piece.w * piece.h);
  for (let y = 0; y < piece.h; y++) {
    const from = top - (y0 + y) * wide + x0;
    dots.set(back.subarray(from, from + piece.w), y * piece.w);
  }
  return { ...piece, dots };
}

/** Turns fine drawings into pixel art on the graphics card, several at a time, so the page only fetches finished dots. */
export class SheetPress {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly material: THREE.RawShaderMaterial;
  private drawn: THREE.FramebufferTexture | null = null;
  private tray: THREE.WebGLRenderTarget | null = null;
  private spare: Uint8Array | null = null;
  private w = 0;
  private h = 0;

  constructor(
    private readonly T: typeof THREE,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.material = new T.RawShaderMaterial({
      glslVersion: T.GLSL3,
      vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: PRESS,
      uniforms: {
        drawn: { value: null },
        k: { value: 1 },
        corner: { value: new T.Vector2() },
        size: { value: new T.Vector2() },
      },
      blending: T.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    const cover = new T.Mesh(new T.PlaneGeometry(2, 2), this.material);
    cover.frustumCulled = false;
    this.scene = new T.Scene();
    this.scene.add(cover);
    this.camera = new T.Camera();
  }

  /** Gets ready for pictures of `w` by `h` dots, drawn `k` times as fine. */
  set(w: number, h: number, k: number): void {
    const { T } = this;
    if (this.w === w && this.h === h && this.material.uniforms.k!.value === k) return;
    [this.w, this.h] = [w, h];
    this.drawn?.dispose();
    this.tray?.dispose();
    this.drawn = new T.FramebufferTexture(2 * w * k, 2 * h * k);
    this.tray = new T.WebGLRenderTarget(ACROSS * 2 * w, DOWN * 2 * h, {
      depthBuffer: false,
      magFilter: T.NearestFilter,
      minFilter: T.NearestFilter,
    });
    this.tray.scissorTest = true;
    this.material.uniforms.k!.value = k;
    (this.material.uniforms.size!.value as THREE.Vector2).set(w, h);
    this.material.uniforms.drawn!.value = this.drawn;
  }

  /** Shrinks the four facings on the canvas into place `m` of the tray. */
  take(m: number): void {
    const [w, h, tray] = [2 * this.w, 2 * this.h, this.tray!];
    const [x, y] = [(m % ACROSS) * w, Math.floor(m / ACROSS) * h];
    this.renderer.copyFramebufferToTexture(this.drawn!);
    tray.viewport.set(x, y, w, h);
    tray.scissor.set(x, y, w, h);
    (this.material.uniforms.corner!.value as THREE.Vector2).set(x, y);
    this.renderer.setRenderTarget(tray);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
  }

  /** Fetches the tray. Give the dots back with `reuse` when done with them. */
  async fetch(): Promise<Uint32Array> {
    const tray = this.tray!;
    const size = tray.width * tray.height * 4;
    // Used again and again: megabytes for every handful of pictures would keep the browser cleaning up.
    const into = this.spare?.length === size ? this.spare : new Uint8Array(size);
    this.spare = null;
    await this.renderer.readRenderTargetPixelsAsync(tray, 0, 0, tray.width, tray.height, into);
    if (this.renderer.getContext().isContextLost()) throw new Error('the graphics card let go');
    return new Uint32Array(into.buffer);
  }

  reuse(dots: Uint32Array): void {
    this.spare = new Uint8Array(dots.buffer as ArrayBuffer);
  }
}
