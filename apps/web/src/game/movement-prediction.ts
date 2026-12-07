import { stepMovement, type MoveInput } from '@cozy/game-data';

type Position = { x: number; y: number };
type World = Parameters<typeof stepMovement>[3];
type Sample = { seq: number; input: MoveInput; dtMs: number; endMs: number };

/** Logical position is separate from the displayed avatar, so smoothing never feeds collision prediction. */
export class MovementPrediction {
  position: Position;
  private samples: Sample[] = [];
  private acknowledgedSeq = 0;
  private predictedSeq = -1;
  private predictedElapsedMs = 0;

  constructor(position: Position) {
    this.position = { ...position };
  }

  predict(seq: number, input: MoveInput, dtMs: number, world: World) {
    const elapsed = Number.isFinite(dtMs) ? Math.max(0, Math.min(250, dtMs)) : 0;
    this.position = stepMovement(this.position, input, elapsed / 1000, world);
    if (seq !== this.predictedSeq) {
      this.predictedSeq = seq;
      this.predictedElapsedMs = 0;
    }
    this.predictedElapsedMs += elapsed;
    this.samples.push({ seq, input: { ...input }, dtMs: elapsed, endMs: this.predictedElapsedMs });
    // Bounded history when the connection stalls; the next snapshot remains authoritative.
    if (this.samples.length > 600) this.samples.shift();
    return this.position;
  }

  reconcile(snapshot: Position & { seq: number; inputElapsedMs: number }, world: World) {
    if (snapshot.seq < this.acknowledgedSeq) return;
    this.acknowledgedSeq = snapshot.seq;
    const consumed = Math.max(0, snapshot.inputElapsedMs || 0);
    this.samples = this.samples.filter(
      (sample) => sample.seq > snapshot.seq || (sample.seq === snapshot.seq && sample.endMs > consumed),
    );
    let position = { x: snapshot.x, y: snapshot.y };
    for (const sample of this.samples) {
      const remaining =
        sample.seq === snapshot.seq ? Math.min(sample.dtMs, sample.endMs - consumed) : sample.dtMs;
      position = stepMovement(position, sample.input, remaining / 1000, world);
    }
    this.position = position;
  }
}

export function smoothMovement(display: Position, before: Position, after: Position, dtMs: number): Position {
  const stepX = after.x - before.x;
  const stepY = after.y - before.y;
  const moved = { x: display.x + stepX, y: display.y + stepY };
  const errX = after.x - moved.x;
  const errY = after.y - moved.y;
  const errDist = Math.hypot(errX, errY);
  if (errDist > 48) return { ...after };
  // Ignore tiny sub-pixel float32/quantization jitter while actively moving so velocity never oscillates.
  const isMoving = Math.abs(stepX) > 1e-4 || Math.abs(stepY) > 1e-4;
  if (isMoving && errDist < 0.35) return moved;
  const blend = 1 - Math.exp((-12 * Math.max(0, Math.min(dtMs, 250))) / 1000);
  return { x: moved.x + errX * blend, y: moved.y + errY * blend };
}
