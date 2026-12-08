import {
  CAVE_BLOCKERS,
  CAVE_HEIGHT,
  CAVE_WIDTH,
  MARTIAL_DASH_DISTANCE,
  MARTIAL_DASH_MS,
  MARTIAL_SKILLS,
  getCaveWeapon,
  isWalkable,
  martialDashHits,
  martialHits,
  type CaveEnemy,
  type CaveWeapon,
  type MartialEffect,
  type MartialSkillId,
  type Rect,
} from '@cozy/game-data';

type Position = { x: number; y: number; dir: number; connected: boolean };
type Cast = MartialEffect & { at: number };

export interface CaveCombatStartOpts {
  cooldownMult?: number;
  enemies?: readonly CaveEnemy[];
  onStepStart?: (now: number) => void;
}

export interface CaveCombatUpdateOpts {
  blockers?: Rect[];
  energyRegenMult?: number;
  onStepDash?: (from: { x: number; y: number }, to: { x: number; y: number }, now: number) => void;
}

/** Reuses the dojo skill definitions; only the authoritative room can supply ownership or targets. */
export class CaveCombat {
  learned: MartialSkillId[] = ['slash'];
  energy = 100;
  cooldowns: Partial<Record<MartialSkillId, number>> = {};
  guardUntil = 0;
  private cast: Cast | null = null;
  private dash: {
    cast: Cast;
    from: { x: number; y: number };
    to: { x: number; y: number };
    elapsed: number;
    hit: Set<string>;
  } | null = null;

  constructor(private emit: (e: MartialEffect) => void) {}

  get busy() {
    return !!this.cast || !!this.dash;
  }

  get casting() {
    return this.cast?.skill ?? this.dash?.cast.skill ?? null;
  }

  isGuarding(now: number): boolean {
    return now < this.guardUntil;
  }

  cancel() {
    this.cast = null;
    this.dash = null;
    this.guardUntil = 0;
  }

  /** Cancels an active skill windup or dash (e.g., reactive Shift dodge) without stripping Guard shield. */
  cancelCast() {
    this.cast = null;
    this.dash = null;
  }

  private resolveAimAngle(
    move: (typeof MARTIAL_SKILLS)[number],
    p: Position,
    enemies?: readonly CaveEnemy[],
  ): number {
    const baseAngle = [Math.PI / 2, Math.PI, 0, -Math.PI / 2][p.dir] ?? 0;
    if (
      !enemies ||
      enemies.length === 0 ||
      move.range <= 0 ||
      move.id === 'spin' ||
      move.id === 'guard' ||
      move.id === 'step' ||
      move.id === 'heal'
    ) {
      return baseAngle;
    }
    const maxRange = move.id === 'rain' ? Math.max(move.range, 180) : move.range;
    let bestAngle: number | null = null;
    let bestDist = Infinity;
    for (const enemy of enemies) {
      if (enemy.hp <= 0) continue;
      const dx = enemy.x - p.x;
      const dy = enemy.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRange || dist < 1e-3) continue;
      const angle = Math.atan2(dy, dx);
      const diff = Math.atan2(Math.sin(angle - baseAngle), Math.cos(angle - baseAngle));
      // Target nearest living enemy inside the player's facing hemisphere (plus subtle diagonal tolerance)
      if (Math.abs(diff) <= Math.PI / 2 + 0.25 && dist < bestDist) {
        bestDist = dist;
        bestAngle = angle;
      }
    }
    return bestAngle ?? baseAngle;
  }

  start(id: string, p: Position, sid: string, now: number, opts?: CaveCombatStartOpts) {
    const move = MARTIAL_SKILLS.find((s) => s.id === id);
    if (
      !p.connected ||
      !move ||
      !this.learned.includes(move.id) ||
      this.busy ||
      this.energy < move.energy ||
      now < (this.cooldowns[move.id] ?? 0)
    ) {
      return false;
    }
    const cdMult = opts?.cooldownMult ?? 1;
    this.energy -= move.energy;
    this.cooldowns[move.id] = now + Math.round(move.cooldown * cdMult);
    const angle = this.resolveAimAngle(move, p, opts?.enemies);
    const effect: Cast = {
      skill: move.id,
      sid,
      phase: 'windup',
      x: p.x,
      y: p.y,
      angle,
      at: now + move.windup,
    };
    if (move.id === 'guard') {
      this.guardUntil = now + 1000;
      this.emit({ ...effect, phase: 'cast' });
    } else {
      this.cast = effect;
      if (move.id === 'step') {
        opts?.onStepStart?.(now);
      }
      this.emit(effect);
    }
    return true;
  }

  update(
    p: Position,
    enemies: CaveEnemy[],
    weapon: CaveWeapon,
    now: number,
    dt: number,
    hit: (e: CaveEnemy, n: number) => void,
    heal: (n: number) => number,
    opts?: CaveCombatUpdateOpts,
  ) {
    if (!p.connected) {
      this.cancel();
      return;
    }
    const regenMult = opts?.energyRegenMult ?? 1;
    const blockers = opts?.blockers ?? CAVE_BLOCKERS;
    this.energy = Math.min(100, this.energy + (12 * regenMult * Math.min(dt, 100)) / 1000);
    const weaponDamage = getCaveWeapon(weapon).damage;
    const damage = (id: MartialSkillId) =>
      Math.round(weaponDamage * MARTIAL_SKILLS.find((s) => s.id === id)!.damage);

    if (this.dash) {
      const d = this.dash;
      const from = { x: p.x, y: p.y };
      d.elapsed += Math.min(dt, 100);
      const t = Math.min(1, d.elapsed / MARTIAL_DASH_MS);
      p.x = Math.round((d.from.x + (d.to.x - d.from.x) * t) * 10) / 10;
      p.y = Math.round((d.from.y + (d.to.y - d.from.y) * t) * 10) / 10;
      if (d.cast.skill === 'wave') {
        for (const enemy of enemies) {
          if (enemy.hp > 0 && !d.hit.has(enemy.id) && martialDashHits(from, p, enemy)) {
            d.hit.add(enemy.id);
            hit(enemy, damage('wave'));
            this.emit({
              skill: 'wave',
              sid: d.cast.sid,
              sessionId: d.cast.sid,
              phase: 'hit',
              x: enemy.x,
              y: enemy.y,
              angle: d.cast.angle,
            });
          }
        }
      }
      if (t >= 1) {
        this.emit({ ...d.cast, x: p.x, y: p.y, phase: 'cast' });
        this.dash = null;
      }
    }

    if (!this.cast || now < this.cast.at) return;
    const cast = this.cast;
    this.cast = null;

    if (cast.skill === 'wave' || cast.skill === 'step') {
      const from = { x: p.x, y: p.y };
      let to = { ...from };
      for (let distance = 2; distance <= MARTIAL_DASH_DISTANCE; distance += 2) {
        const x = from.x + Math.cos(cast.angle) * distance;
        const y = from.y + Math.sin(cast.angle) * distance;
        if (x < 74 || x > CAVE_WIDTH - 74 || y < 102 || y > CAVE_HEIGHT - 76 || !isWalkable(x, y, blockers)) {
          break;
        }
        to = { x, y };
      }
      this.dash = { cast, from, to, elapsed: 0, hit: new Set() };
      if (cast.skill === 'step') {
        opts?.onStepDash?.(from, to, now);
      }
      this.emit({ ...cast, ...from, phase: 'dash', endX: to.x, endY: to.y, duration: MARTIAL_DASH_MS });
      return;
    }

    if (cast.skill === 'heal') {
      this.emit({ ...cast, phase: 'cast', amount: heal(24) });
      return;
    }

    this.emit({ ...cast, phase: 'cast' });
    let hitCount = 0;
    for (const enemy of enemies) {
      if (enemy.hp > 0 && martialHits(cast.skill, cast, enemy, cast.angle)) {
        hitCount++;
        hit(enemy, damage(cast.skill));
        this.emit({
          skill: cast.skill,
          sid: cast.sid,
          sessionId: cast.sid,
          phase: 'hit',
          x: enemy.x,
          y: enemy.y,
          angle: cast.angle,
        });
        // Spin (Liên hoa kiếm) gently pushes non-boss enemies outward by 28px safely clamped to walkable bounds.
        if (cast.skill === 'spin' && !enemy.isBoss && enemy.hp > 0) {
          const dx = enemy.x - p.x;
          const dy = enemy.y - p.y;
          const dist = Math.hypot(dx, dy);
          const pushAngle = dist > 0.01 ? Math.atan2(dy, dx) : cast.angle;
          let px = enemy.x;
          let py = enemy.y;
          for (let step = 2; step <= 28; step += 2) {
            const nx = enemy.x + Math.cos(pushAngle) * step;
            const ny = enemy.y + Math.sin(pushAngle) * step;
            if (
              nx < 74 ||
              nx > CAVE_WIDTH - 74 ||
              ny < 102 ||
              ny > CAVE_HEIGHT - 76 ||
              !isWalkable(nx, ny, blockers)
            ) {
              break;
            }
            px = Math.round(nx * 10) / 10;
            py = Math.round(ny * 10) / 10;
          }
          enemy.x = px;
          enemy.y = py;
        }
      }
    }
    // Slash (Trảm phong) restores +5 energy when striking >= 1 enemy.
    if (cast.skill === 'slash' && hitCount > 0) {
      this.energy = Math.min(100, this.energy + 5);
    }
  }
}
