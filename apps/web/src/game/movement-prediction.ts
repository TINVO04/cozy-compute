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
    // Keep client elapsed clock monotonically synced when low-RTT (< 50ms) server ticks outpace frame accumulation.
    if (snapshot.seq === this.predictedSeq) {
      if (consumed > this.predictedElapsedMs) this.predictedElapsedMs = consumed;
    } else if (snapshot.seq > this.predictedSeq) {
      this.predictedSeq = snapshot.seq;
      this.predictedElapsedMs = consumed;
    }
    let writeIdx = 0;
    for (let i = 0; i < this.samples.length; i++) {
      const sample = this.samples[i]!;
      if (sample.seq > snapshot.seq || (sample.seq === snapshot.seq && sample.endMs > consumed)) {
        this.samples[writeIdx++] = sample;
      }
    }
    this.samples.length = writeIdx;
    let position = { x: snapshot.x, y: snapshot.y };
    for (let i = 0; i < writeIdx; i++) {
      const sample = this.samples[i]!;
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
  const movedX = display.x + stepX;
  const movedY = display.y + stepY;
  const errX = after.x - movedX;
  const errY = after.y - movedY;
  const errDist = Math.hypot(errX, errY);
  if (errDist > 48) return { x: after.x, y: after.y };
  const stepDist = Math.hypot(stepX, stepY);
  // Ignore tiny sub-pixel float32/quantization jitter while actively moving so velocity never oscillates.
  const isMoving = stepDist > 1e-4;
  if (isMoving && errDist < 0.45) return { x: movedX, y: movedY };
  const blend = 1 - Math.exp((-12 * Math.max(0, Math.min(dtMs, 250))) / 1000);
  let corrX = errX * blend;
  let corrY = errY * blend;
  // Prevent small phase errors (< 6px) from ever reversing travel direction while actively moving.
  if (isMoving && errDist < 6) {
    const dirX = stepX / stepDist;
    const dirY = stepY / stepDist;
    const corrAlong = corrX * dirX + corrY * dirY;
    const minCorrAlong = -stepDist * 0.85;
    if (corrAlong < minCorrAlong) {
      const adjust = minCorrAlong - corrAlong;
      corrX += dirX * adjust;
      corrY += dirY * adjust;
    }
  }
  return { x: movedX + corrX, y: movedY + corrY };
}

/**
 * Client-side token bucket pacing outbound `input` packets well below the server's
 * `ws.move` anti-spam limit (`capacity: 45, refillPerSec: 30`). Normal keyboard / click
 * turns consume from a 10-token burst with 0ms delay, while continuous high-refresh
 * mobile joystick swirls stay capped at <= 18 msgs/sec so they can never trip rate limits.
 * Stopping (`x=0, y=0`) always flushes immediately so releasing controls never feels slippery.
 */
export class InputSendPacer {
  private tokens: number;
  private lastRefillAt: number;

  constructor(
    private readonly capacity = 10,
    private readonly refillPerSec = 18,
    nowMs = 0,
  ) {
    this.tokens = capacity;
    this.lastRefillAt = nowMs;
  }

  reset(nowMs = 0): void {
    this.tokens = this.capacity;
    this.lastRefillAt = nowMs;
  }

  tryConsume(nowMs: number, isStop: boolean): boolean {
    if (nowMs > this.lastRefillAt) {
      const elapsedSec = Math.min(2, (nowMs - this.lastRefillAt) / 1000);
      this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillPerSec);
      this.lastRefillAt = nowMs;
    } else if (nowMs < this.lastRefillAt) {
      this.lastRefillAt = nowMs;
    }

    if (isStop) {
      this.tokens = Math.max(-1, this.tokens - 1);
      return true;
    }
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }
}
