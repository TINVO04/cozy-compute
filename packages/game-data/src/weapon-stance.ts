/** Which picture effect goes with a blow. */
export type SwingFxKind = 'arc' | 'crescent' | 'impact' | 'burst' | 'spin';

/** A blow links to the one before it only inside this window. */
export const COMBO_WINDOW_MS = 1100;

/** Counts blows 0, 1, 2 and round again; a pause starts the chain over. */
export class ComboChain {
  private step = 0;
  private lastMs = Number.NEGATIVE_INFINITY;

  constructor(private readonly windowMs: number = COMBO_WINDOW_MS) {}

  /** Which hit comes next if the chain goes on; 0 when it starts over. */
  get next(): number {
    return this.step;
  }

  /** Index of the next hit, out of `length`, for a press at `nowMs`. */
  push(nowMs: number, length = 3): number {
    const hit = nowMs - this.lastMs <= this.windowMs ? this.step % length : 0;
    this.step = (hit + 1) % length;
    this.lastMs = nowMs;
    return hit;
  }

  reset() {
    this.step = 0;
    this.lastMs = Number.NEGATIVE_INFINITY;
  }
}
