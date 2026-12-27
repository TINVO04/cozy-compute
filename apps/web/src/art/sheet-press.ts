import type * as THREE from 'three';

/** Moments pressed side by side before they are fetched from the graphics card together. */
const ACROSS = 3;
const DOWN = 2;
/** Large close-ups use one moment per read, not a six-frame target wider than 4096px. */
export const momentsPerTray = (w: number, h: number) => (w > 600 || h > 800 ? 1 : ACROSS * DOWN);
/** Fine dots drawn for each dot of a sheet, along each side. The shader below counts on two. */
export const FINE = 2;

/** The line round the figure, one dot wide. */
const EDGE = [42, 30, 48] as const;
/** How much of a dot a cut must take before it is a line, and how dark that line is beside its own colours. */
const CUT = 0.42;
const FOLD = 0.68;
/** Dots with at least this much opacity all over are the inside of a wide cut. Only the figure has those. */
const DEEP = 0.045;
/** Colours are rounded to this step, so shading falls into flat patches like the rest of the town. */
const TONE = 12;

/**
 * Averages two by two dots into one and takes the opacity back out of its colours. What is left is pixel art: a dot is
 * there or not, its colour is one of a few, and empty dots beside the figure become its outline. Lines inside the
 * figure arrive as cuts, nearly as empty as the air around it, so they never muddy the colours beside them; a cut with
 * figure on both sides is a fold, and takes a dark shade of what it runs through. No line is ever drawn on another.
 */
const PRESS = `
precision highp float;
uniform sampler2D drawn;
uniform ivec2 corner;
uniform ivec2 size;
uniform bool wardrobe;
out vec4 dot_;
// The card itself averages the two by two fine dots round a corner.
vec4 at(ivec2 p) { return textureLod(drawn, vec2(p * 2 + 1) / vec2(textureSize(drawn, 0)), 0.0); }
bool solid(vec4 there) { return there.a >= ${1 - CUT}; }
bool deep(ivec2 p, vec4 there) {
  if (there.a < ${DEEP}) return false;
  for (int i = 0; i < 4; i++) if (texelFetch(drawn, p * 2 + ivec2(i % 2, i / 2), 0).a < ${DEEP}) return false;
  return true;
}
vec4 toned(vec3 c) {
  vec3 strong = (floor(c * 255.0 + 0.5) - 128.0) * 1.1 + 130.0;
  return vec4(clamp(floor(strong / ${TONE}.0 + 0.5) * ${TONE}.0 / 255.0, 0.0, 1.0), 1.0);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) - corner;
  if (wardrobe) {
    // MSAA has already resolved this pixel. Keep coverage and the original
    // shades; ImageData expects straight colour, including on translucent edges.
    vec4 rgba = texelFetch(drawn, p, 0);
    dot_ = rgba.a > 0.0 ? vec4(rgba.rgb / rgba.a, rgba.a) : vec4(0.0);
    return;
  }
  vec4 mine = at(p);
  if (solid(mine)) {
    dot_ = toned(mine.rgb / mine.a);
    return;
  }
  bool inside = deep(p, mine);
  bool near = false;
  bool taken[25];
  vec4 around = vec4(0.0);
  for (int i = 0; i < 25; i++) {
    ivec2 step_ = ivec2(i % 5, i / 5) - 2;
    ivec2 q = p + step_;
    // Never out of this picture into the next.
    bool here = q.x >= 0 && q.y >= 0 && q.x / size.x == p.x / size.x && q.y / size.y == p.y / size.y;
    vec4 there = here ? at(q) : vec4(0.0);
    taken[i] = solid(there);
    if (taken[i]) {
      float far = float(step_.x * step_.x + step_.y * step_.y);
      around += vec4(there.rgb / there.a, 1.0) / (far * far);
      near = near || far < 1.5;
    } else taken[i] = here && deep(q, there);
  }
  // A gap too narrow for three dots by three without touching the figure is a fold, not the outside.
  bool narrow = true;
  for (int w = 0; w < 9; w++) {
    bool any_ = false;
    for (int i = 0; i < 9; i++) any_ = any_ || taken[(w / 3 + i / 3) * 5 + w % 3 + i % 3];
    narrow = narrow && any_;
  }
  if ((narrow || inside) && around.a > 0.0) dot_ = toned(around.rgb / around.a * ${FOLD});
  else dot_ = near || inside ? vec4(vec3(${EDGE.join('.0, ')}.0) / 255.0, 1.0) : vec4(0.0);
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
  const wide = (momentsPerTray(w, h) === 1 ? 1 : ACROSS) * 2 * w;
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
        wardrobe: { value: false },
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

  /** Builds the shader beside the game. */
  warm(): Promise<unknown> {
    return this.renderer.compileAsync(this.scene, this.camera);
  }

  /** Pixel art is supersampled; the wardrobe pass uses the renderer's native MSAA. */
  set(w: number, h: number, wardrobe: boolean): void {
    const { T } = this;
    if (this.w === w && this.h === h && this.material.uniforms.wardrobe!.value === wardrobe) return;
    this.material.uniforms.wardrobe!.value = wardrobe;
    [this.w, this.h] = [w, h];
    this.drawn?.dispose();
    this.tray?.dispose();
    const fine = wardrobe ? 1 : FINE;
    this.drawn = new T.FramebufferTexture(2 * w * fine, 2 * h * fine);
    this.drawn.minFilter = this.drawn.magFilter = T.LinearFilter;
    const single = momentsPerTray(w, h) === 1;
    this.tray = new T.WebGLRenderTarget((single ? 1 : ACROSS) * 2 * w, (single ? 1 : DOWN) * 2 * h, {
      depthBuffer: false,
      magFilter: T.NearestFilter,
      minFilter: T.NearestFilter,
    });
    this.tray.scissorTest = true;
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
