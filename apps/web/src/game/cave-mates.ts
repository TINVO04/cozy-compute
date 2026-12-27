import type Phaser from 'phaser';
import type { CaveSnapshot } from '@cozy/game-data';

interface Mark {
  text: Phaser.GameObjects.Text;
}
type Spot = { x: number; y: number };

/** How near one has to kneel, as the room counts it. */
const NEAR = 72;

/** Over whoever has fallen: a call for help, and how far whoever kneels beside them has got. */
export class CaveMates {
  private readonly ring: Phaser.GameObjects.Graphics;
  private readonly marks = new Map<string, Mark>();
  private drew = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly at: (sid: string | null) => Spot | undefined,
  ) {
    this.ring = scene.add.graphics().setDepth(3);
  }

  update(state: CaveSnapshot, time: number, reduced: boolean) {
    const fallen = [
      ...(state.mates ?? []).filter((m) => m.hp <= 0 && !m.away).map((m) => ({ ...m, own: false })),
      ...(state.mates?.length && state.hp <= 0 && !state.raid
        ? [{ sid: 'self', name: '', helped: state.helped ?? 0, own: true }]
        : []),
    ];
    if (this.drew || fallen.length) this.ring.clear();
    this.drew = fallen.length > 0;
    for (const [sid, mark] of this.marks)
      if (!fallen.some((f) => f.sid === sid)) {
        mark.text.destroy();
        this.marks.delete(sid);
      }
    for (const f of fallen) {
      const spot = this.at(f.own ? null : f.sid);
      if (!spot) continue;
      const beat = reduced ? 0.8 : 0.6 + Math.sin(time / 180) * 0.3;
      this.ring
        .fillStyle(0x4ade80, 0.08)
        .fillEllipse(spot.x, spot.y, NEAR * 2, NEAR * 1.2)
        .lineStyle(2, 0x4ade80, beat)
        .strokeEllipse(spot.x, spot.y, NEAR * 2, NEAR * 1.2);
      if (f.helped > 0)
        this.ring
          .lineStyle(5, 0xfde047, 0.95)
          .beginPath()
          .arc(spot.x, spot.y - 74, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, f.helped))
          .strokePath();
      const words = f.own
        ? f.helped > 0
          ? 'Đang được cứu'
          : 'Chờ đồng đội'
        : f.helped > 0
          ? 'Đang cứu'
          : 'Đứng cạnh để cứu';
      let mark = this.marks.get(f.sid);
      if (!mark) {
        mark = {
          text: this.scene.add
            .text(spot.x, spot.y, words, {
              fontFamily: 'Inter, sans-serif',
              fontSize: '11px',
              fontStyle: 'bold',
              color: '#052e16',
              backgroundColor: '#bbf7d0',
              padding: { x: 6, y: 3 },
              resolution: 2,
            })
            .setOrigin(0.5, 0)
            .setDepth(945),
        };
        this.marks.set(f.sid, mark);
      }
      if (mark.text.text !== words) mark.text.setText(words);
      mark.text.setPosition(spot.x, spot.y + 12);
    }
  }

  destroy() {
    this.ring.destroy();
    for (const { text } of this.marks.values()) text.destroy();
    this.marks.clear();
  }
}
