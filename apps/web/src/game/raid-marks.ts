import type { CaveSnapshot, RaidMark } from '@cozy/game-data';
import type Phaser from 'phaser';

type Spot = { x: number; y: number };
/** Where a guardian comes down into its hall. */
const MIDDLE = { x: 604, y: 408 };
const GOLD = 0xfacc15;
const GREEN = 0x4ade80;
const RED = 0xf43f5e;

/** What the guardian of the world does because they are many: marks that go with somebody, and the ward with its pillars. */
export class RaidMarks {
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly over: Phaser.GameObjects.Graphics;
  private readonly words = new Map<number, Phaser.GameObjects.Text>();
  private drew = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly at: (sid: string) => Spot | undefined,
  ) {
    this.floor = scene.add.graphics().setDepth(1);
    this.over = scene.add.graphics().setDepth(930);
  }

  update(state: CaveSnapshot, time: number, now: number, reduced: boolean) {
    const { raid } = state;
    const { floor, over } = this;
    if (this.drew) {
      floor.clear();
      over.clear();
    }
    this.drew = Boolean(raid);
    const marks = raid?.marks ?? [];
    for (const [id, text] of this.words)
      if (!marks.some((m) => m.id === id)) {
        text.destroy();
        this.words.delete(id);
      }
    if (!raid) return;
    const beat = reduced ? 0.5 : 0.5 + Math.sin(time / 260) * 0.5;
    if (raid.phase === 'soon') {
      // Where it will come down: rings that draw together.
      const { x, y } = MIDDLE;
      floor.fillStyle(0x1e1b4b, 0.35).fillEllipse(x, y, 230, 138);
      floor.lineStyle(3, 0xf87171, 0.5 + beat * 0.4).strokeEllipse(x, y, 230, 138);
      floor.lineStyle(2, 0xfca5a5, 0.5).strokeEllipse(x, y, 230 - 70 * beat, 138 - 42 * beat);
      return;
    }
    const boss = state.enemies.find((e) => e.isBoss && e.hp > 0);
    if (raid.ward && boss) this.drawWard(boss, raid.ward, now, beat);
    for (const m of marks) this.drawMark(m, now, time, reduced);
  }

  private drawWard(
    boss: Spot,
    ward: NonNullable<NonNullable<CaveSnapshot['raid']>['ward']>,
    now: number,
    beat: number,
  ) {
    const { over, floor } = this;
    const y = boss.y - 46;
    for (const p of ward.pillars) {
      over.lineStyle(9, 0xa78bfa, 0.22 + beat * 0.14).lineBetween(p.x, p.y - 34, boss.x, y);
      over.lineStyle(3, 0xede9fe, 0.75).lineBetween(p.x, p.y - 34, boss.x, y);
      floor.lineStyle(4, 0xa78bfa, 0.9).strokeEllipse(p.x, p.y, 92 + beat * 10, 54 + beat * 6);
    }
    over.fillStyle(0x8b5cf6, 0.16).fillEllipse(boss.x, y, 176, 172);
    over.lineStyle(4, 0xc4b5fd, 0.9).strokeEllipse(boss.x, y, 176, 172);
    // How long it still holds.
    const left = Math.max(0, Math.min(1, (ward.until - now) / (ward.until - ward.from)));
    over
      .lineStyle(5, 0xfde047, 1)
      .beginPath()
      .arc(boss.x, y - 104, 13, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2)
      .strokePath();
  }

  private drawMark(m: RaidMark, now: number, time: number, reduced: boolean) {
    const { x, y } = this.at(m.sid) ?? m;
    const share = Math.max(0, Math.min(1, (now - m.from) / (m.at - m.from)));
    const gather = m.kind === 'gather';
    const enough = gather && (m.inside ?? 0) >= (m.needs ?? 1);
    const color = !gather ? RED : enough ? GREEN : GOLD;
    const { floor } = this;
    floor.fillStyle(color, 0.16).fillCircle(x, y, m.r);
    floor.fillStyle(color, 0.2).fillCircle(x, y, m.r * share);
    floor.lineStyle(5, color, 1).strokeCircle(x, y, m.r);
    floor.lineStyle(2, 0xffffff, 0.75).strokeCircle(x, y, m.r - 5);
    // Arrows: inwards for "come here", outwards for "keep away".
    const slide = reduced ? 0.5 : (time / 700) % 1;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const far = gather ? m.r + 34 - slide * 24 : m.r + 6 + slide * 24;
      const [cx, cy] = [x + Math.cos(a) * far, y + Math.sin(a) * far];
      const tip = gather ? a + Math.PI : a;
      const at = (turn: number, r: number) =>
        [cx + Math.cos(tip + turn) * r, cy + Math.sin(tip + turn) * r] as const;
      const [p, q, s] = [at(0, 14), at(2.3, 14), at(-2.3, 14)];
      floor.fillStyle(0x1f1029, 0.85).fillTriangle(...at(0, 19), ...at(2.3, 19), ...at(-2.3, 19));
      floor.fillStyle(color, 1).fillTriangle(...p, ...q, ...s);
    }
    this.over
      .lineStyle(6, 0x1f1029, 0.85)
      .strokeCircle(x, y - 92, 16)
      .lineStyle(5, color, 1)
      .beginPath()
      .arc(x, y - 92, 16, -Math.PI / 2, -Math.PI / 2 + (1 - share) * Math.PI * 2)
      .strokePath();
    const text = gather ? `TỤ LẠI ${m.inside ?? 0}/${m.needs ?? 1}` : 'TRÁNH XA';
    let word = this.words.get(m.id);
    if (!word) {
      word = this.scene.add
        .text(x, y, text, {
          fontFamily: 'Inter, sans-serif',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#1f1029',
          strokeThickness: 5,
          resolution: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(946);
      this.words.set(m.id, word);
    }
    if (word.text !== text) word.setText(text);
    word.setPosition(x, y - 112);
  }

  destroy() {
    this.floor.destroy();
    this.over.destroy();
    for (const text of this.words.values()) text.destroy();
    this.words.clear();
  }
}
