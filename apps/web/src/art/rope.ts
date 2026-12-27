import * as THREE from 'three';

/**
 * A chain or a lash that hangs from the hand and follows it by its own weight. It lives in the space the person stands in,
 * facing +z with the feet at the origin; the pictures of a sheet are taken one after the other, so it can be let swing between
 * them.
 */
export interface RopeMake {
  /** How many pieces, and how long all of them are together, in metres. */
  pieces: number;
  long: number;
  /** How heavy the end is: the chain of a flail is pulled straight by its ball. Below one it is a lash, all of it light. */
  heavy: number;
  /** How thick the end is, which keeps it off the ground and the body. */
  keeps: number;
}
/** What goes on while it swings. */
export interface Sway {
  /** Seconds since the strike, less than nothing before it; null when nobody strikes. */
  since: number | null;
  /** How far it has been brought to rest after the last strike, 0 to 1. */
  calm: number;
  /** Where the handle points. */
  along: THREE.Vector3;
  /** How fast ground and air go by, in metres a second. */
  flow: number;
  /** How far a step has got, in radians. */
  phase: number;
}
const G = 9.8;
/** Wide enough for body and clothes. */
const TRUNK = 0.17;
/** So long before the strike the crack leaves the hand; it gets to the end of the lash as it lands. */
const CRACK = 0.075;
const unit = (v: number) => Math.max(0, Math.min(1, v));

export class Rope {
  readonly at: THREE.Vector3[];
  private readonly was: THREE.Vector3[];
  private readonly piece: number;

  constructor(private readonly make: RopeMake) {
    this.piece = make.long / make.pieces;
    this.at = Array.from({ length: make.pieces + 1 }, (_, i) => new THREE.Vector3(0, -i * this.piece, 0));
    this.was = this.at.map((p) => p.clone());
  }

  /** Where piece `i` lies when all is still: straight down, and what is too long for that behind on the ground, in bends. */
  private rest(hand: THREE.Vector3, i: number): THREE.Vector3 {
    const down = i * this.piece;
    const lies = Math.max(0, down - (hand.y - this.make.keeps));
    return new THREE.Vector3(
      hand.x -
        0.42 * lies -
        0.09 * Math.sin(Math.min(1, down / hand.y) * Math.PI) +
        0.06 * Math.sin(lies * 9),
      hand.y - down + lies,
      hand.z - 0.78 * lies - 0.16 * Math.min(1, down / hand.y),
    );
  }

  /** Hangs still from `hand`. */
  hang(hand: THREE.Vector3): void {
    this.at.forEach((p, i) => p.copy(this.rest(hand, i)));
    this.was.forEach((p, i) => p.copy(this.at[i]!));
  }

  /** How strongly the strike holds piece `i` in one line with the hand: at the handle first, at the very end as it lands. */
  private pull(i: number, since: number | null): number {
    if (since === null) return 0;
    if (this.make.heavy > 1) return 0.42 * unit(since < 0 ? 1 + since / 0.09 : 1 - since / 0.16);
    const k = i / (this.at.length - 1);
    return since < 0.07
      ? unit((since + CRACK * (1 - k)) / 0.012 + 1) * 0.92
      : 0.5 * unit(1 - (since - 0.07) / 0.03);
  }

  /** Lets `seconds` go by with the end in `hand`. */
  step(hand: THREE.Vector3, seconds: number, { since, calm, along, flow, phase }: Sway): void {
    const { heavy, keeps } = this.make;
    const lash = heavy <= 1;
    const n = this.at.length;
    const out = lash
      ? new THREE.Vector3(along.x, along.y * 0.35, along.z)
      : new THREE.Vector3(hand.x, 0, hand.z);
    if (out.lengthSq() < 1e-4) out.set(0, 0, 1);
    out.normalize();
    const line = new THREE.Vector3();
    for (let i = 1; i < n; i++) {
      const [p, q] = [this.at[i]!, this.was[i]!];
      const lies = p.y <= keeps + 1e-3;
      const drag =
        (i === n - 1 && !lash ? 1 - 0.03 / heavy : 0.965) * (1 - 0.2 * calm) * (lies && !flow ? 0.6 : 1);
      const go = p.clone().sub(q).multiplyScalar(drag);
      if (flow) {
        // Air and ground take it along, backwards.
        const hold = 1 - Math.exp(-seconds * (lies ? 14 : lash ? 5 : 0.8));
        go.z += (-flow * seconds - go.z) * hold;
        if (lash) {
          const wave = (0.05 * flow * seconds * i) / n;
          go.x += wave * Math.sin(phase - i * 0.55);
          go.y += wave * 0.8 * Math.sin(phase * 2 - i * 0.6);
        }
      }
      go.y -= G * seconds * seconds;
      q.copy(p);
      p.add(go);
      if (calm > 0) p.lerp(this.rest(hand, i), (lash ? 0.3 : 0.4) * calm);
      const pull = this.pull(i, since);
      if (pull > 0) {
        line.copy(hand).addScaledVector(out, i * this.piece);
        if (!lash) line.y -= 0.12 * (i / n) * this.make.long;
        p.lerp(line, pull);
      }
    }
    for (let round = 0; round < 14; round++) {
      this.at[0]!.copy(hand);
      for (let i = 1; i < n; i++) {
        const [a, b] = [this.at[i - 1]!, this.at[i]!];
        const way = b.clone().sub(a);
        const over = way.length() - this.piece;
        way.normalize();
        // The hand does not give way, and the heavy end hardly.
        const share = i === 1 ? 0 : i === n - 1 ? heavy / (1 + heavy) : 0.5;
        a.addScaledVector(way, over * share);
        b.addScaledVector(way, -over * (1 - share));
      }
      for (let i = 1; i < n; i++) {
        const p = this.at[i]!;
        p.y = Math.max(p.y, keeps);
        const far = Math.hypot(p.x, p.z);
        if (far < TRUNK + keeps && p.y < 1.35) {
          const k = (TRUNK + keeps) / Math.max(far, 1e-3);
          p.x = far < 1e-3 ? -(TRUNK + keeps) : p.x * k;
          p.z *= k;
        }
      }
    }
    this.at[0]!.copy(hand);
  }
}
