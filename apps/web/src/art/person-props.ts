import { normalizeRodId, normalizeSwordId, SWORDS, weaponFamily } from '@cozy/game-data';
import * as THREE from 'three';
import { buildArm, isDrawn, type Arm3D } from './arms';
import BLOWS from './blows.json';
import { buildSword, pole, solid } from './blades';
import { adornPlace, buildAdorn, type AdornPlace } from './adorn';
import { OUTER, type PersonProp } from './person-prop-key';
import { lineRing, rodLook } from './rods';

/** Things a person carries. Every one points up along +y with its grip at the origin, in metres. */
export class Sword extends THREE.Group {
  readonly root: THREE.Object3D;
  readonly tip: THREE.Object3D;
  /** What goes into the left hand: the second blade, the shield, the bow. */
  readonly off: THREE.Group | null;
  /** Ends of the second blade, when there is one. */
  readonly offRoot: THREE.Object3D | null;
  readonly offTip: THREE.Object3D | null;
  private readonly draw: Arm3D['draw'];
  private readonly arm: Arm3D | null;
  private readonly thing: THREE.Object3D;
  /** Whether an arrow lies on the string in the picture `work` was last asked for. */
  nocked = false;
  constructor(id: string, held: boolean) {
    super();
    const config = SWORDS[normalizeSwordId(id)] ?? SWORDS.sword_training!;
    const arm = buildArm(config, held);
    const { thing, root, tip } = arm ? { ...arm, thing: arm.main } : buildSword(config, held);
    this.add(thing);
    this.root = root;
    this.tip = tip;
    this.off = arm?.off ?? null;
    this.offRoot = arm?.offRoot ?? null;
    this.offTip = arm?.offTip ?? null;
    this.draw = arm?.draw;
    this.arm = arm;
    this.thing = thing;
  }

  /** Whether a chain or a lash hangs from it, which has to be let swing between two pictures. */
  get swings(): boolean {
    return Boolean(this.arm?.rope);
  }

  /**
   * Lets `seconds` go by for what hangs from it, `t` seconds into a clip that is `long`; without them it hangs still.
   */
  sway(clip: string, t: number, long: number, seconds?: number): void {
    const rope = this.arm?.rope;
    if (!rope) return;
    const hand = this.root.getWorldPosition(new THREE.Vector3());
    if (seconds === undefined) return rope.hang(hand);
    const hits = (BLOWS as Record<string, { hits: number[] }>)[clip]?.hits ?? [];
    // The strike that is coming, or the one that has just been.
    const next = hits.find((hit) => t < hit + AFTER) ?? hits.at(-1);
    const since = next === undefined ? null : t - next;
    rope.step(hand, seconds, {
      since,
      calm: hits.length ? Math.max(0, Math.min(1, (t - hits.at(-1)! - AFTER) / 0.2)) : 0,
      along: new THREE.Vector3(0, 1, 0).applyQuaternion(this.getWorldQuaternion(new THREE.Quaternion())),
      flow: /_run$/.test(clip) ? 3.4 : /_walk$/.test(clip) ? 1.4 : 0,
      phase: (t / long) * Math.PI * 2,
    });
  }

  /** Whatever moves of itself: a bow's string follows the hand that pulls it. */
  work(clip: string, u: number): void {
    // What has been thrown is out of the hand until it is caught again.
    if (this.arm?.away) this.thing.visible = !this.arm.away(clip, u);
    if (this.arm?.rope) this.arm.lay!(this.arm.rope.at.map((p) => this.thing.worldToLocal(p.clone())));
    if (!this.draw || !this.off) return;
    this.nocked = isDrawn(clip, u);
    this.draw(this.nocked ? this.off.worldToLocal(this.getWorldPosition(new THREE.Vector3())) : null);
  }
}

/** How long a strike goes on pulling at what hangs from the hand, in seconds. */
const AFTER = 0.16;

/** Length of the drawn rod from the grip. */
const ROD_LENGTH = 1.55;
/** Telescoped for the road, so it clears doorways. */
const SLUNG_LENGTH = 1.12;
/** The stiff part in the hands, and how many pieces the bending part is made of. */
const BUTT = 0.24;
const JOINTS = 8;

/** A rod that bends towards whatever pulls on it, with a reel that turns. */
export class Rod extends THREE.Group {
  /** The very end, where the line leaves. */
  readonly tip = new THREE.Object3D();
  private readonly joints: THREE.Group[] = [];
  private readonly reel = new THREE.Group();

  constructor(id: string, long: number) {
    super();
    const look = rodLook(normalizeRodId(id));
    const bands = solid(look.bands, 0.15 + look.glow);
    for (const part of look.grip()) this.add(part);
    const step = (long - BUTT) / JOINTS;
    const [r0, r1] = look.thick;
    const thick = (k: number) => r0 + (r1 - r0) * (k / JOINTS);
    let on: THREE.Group | null = null;
    for (let k = 0; k < JOINTS; k++) {
      const joint = new THREE.Group();
      joint.position.y = k ? step : BUTT;
      const color = look.shaft[Math.round((k / (JOINTS - 1)) * (look.shaft.length - 1))]!;
      // A little overlap hides the seam on the outside of the curve.
      joint.add(pole(thick(k), thick(k + 1), step + 0.008, 0, solid(color, look.glow)));
      if (k % 2 === 0) joint.add(pole(thick(k) + 0.006, thick(k) + 0.006, 0.026, 0, bands));
      else if (look.rings) joint.add(lineRing(look.rings, thick(k), 0.036 - 0.003 * k));
      for (const part of look.trim?.(k, step) ?? []) joint.add(part);
      (on ?? this).add(joint);
      this.joints.push(joint);
      on = joint;
    }
    this.tip.position.y = step;
    for (const part of look.end?.() ?? []) this.tip.add(part);
    this.joints.at(-1)!.add(this.tip);
    for (const part of look.reel()) this.reel.add(part);
    this.reel.position.set(0, 0.09, -0.078);
    this.add(pole(0.012, 0.012, 0.05, 0.065, bands).translateZ(-0.03), this.reel);
  }

  /** Bends by `amount` radians in all towards `pull`, a direction in the rod's own space. */
  bend(pull: THREE.Vector3, amount: number): void {
    const axis = new THREE.Vector3(0, 1, 0).cross(pull);
    if (axis.lengthSq() < 1e-6) return;
    axis.normalize();
    // The thin end gives way first.
    const total = (JOINTS * (JOINTS + 1)) / 2;
    this.joints.forEach((joint, k) => joint.quaternion.setFromAxisAngle(axis, (amount * (k + 1)) / total));
  }

  /** Turns the reel's handle; `turns` counts whole rounds. */
  crank(turns: number): void {
    this.reel.rotation.x = turns * Math.PI * 2;
  }
}

/** Where the shaft of a paddle goes over the side of the boat, from the lower hand. */
const OVER_THE_SIDE = -0.14;

/**
 * A wooden paddle, held where the lower hand goes; the blade hangs below. It is drawn in two parts, since the side of the
 * boat lies between them: what the hands have, and `outer`, what is over the side.
 */
function paddle(outer: boolean, twin: boolean): THREE.Group {
  const group = new THREE.Group();
  if (twin) {
    // The kayak's: a blue shaft with a dark blade at either end, set across each other.
    const shaft = solid('#5ab2f0');
    const blade = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), solid('#2a3347', 0.05));
    blade.scale.set(0.95, 1.9, 0.24);
    blade.position.y = outer ? -0.7 : 1.2;
    if (!outer) blade.rotation.y = Math.PI / 3;
    group.add(
      outer
        ? pole(0.018, 0.018, 0.6 + OVER_THE_SIDE, -0.6, shaft)
        : pole(0.018, 0.018, 1.08 - OVER_THE_SIDE, OVER_THE_SIDE, shaft),
      blade,
    );
    return group;
  }
  const wood = solid('#c98d4a');
  if (!outer) {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 8), solid('#8a5528'));
    top.rotation.z = Math.PI / 2;
    top.position.y = 0.48;
    group.add(pole(0.019, 0.018, 0.48 - OVER_THE_SIDE, OVER_THE_SIDE, wood), top);
    return group;
  }
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), solid('#e0a860', 0.05));
  leaf.scale.set(0.95, 2.5, 0.22);
  leaf.position.y = -0.72;
  group.add(
    pole(0.018, 0.017, 0.62 + OVER_THE_SIDE, -0.62, wood),
    leaf,
    pole(0.022, 0.022, 0.05, -0.5, solid('#c8452f')),
  );
  return group;
}

export const buildProp = (p: PersonProp): THREE.Group =>
  p.kind === 'worn'
    ? buildAdorn(p.id)
    : p.kind === 'paddle'
      ? paddle(p.id.endsWith(OUTER), p.id.startsWith('twin'))
      : p.kind === 'rod'
        ? new Rod(p.id, p.held ? ROD_LENGTH : SLUNG_LENGTH)
        : new Sword(p.id, p.held);
/** Which of a person's fastenings a thing goes to. */
export const placeOf = (p: PersonProp): 'hand' | 'back' | 'spine' | 'sling' | AdornPlace =>
  p.held
    ? 'hand'
    : p.kind === 'worn'
      ? adornPlace(p.id)
      : p.kind === 'rod'
        ? 'sling'
        : weaponFamily(p.id) === 'sword'
          ? 'back'
          : 'spine';

export function disposeProp(thing: THREE.Object3D): void {
  if (thing instanceof Sword && thing.off) disposeProp(thing.off);
  for (const picture of (thing.userData.pictures as THREE.Texture[] | undefined) ?? []) picture.dispose();
  thing.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  });
}
