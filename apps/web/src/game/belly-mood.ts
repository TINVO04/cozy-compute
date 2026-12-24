import type Phaser from 'phaser';

/** What the belly does to the look of somebody: about to go off, reeking after it, or standing next to that. */
export type Mood = 'urgent' | 'stinky' | 'grossed';

/** Faces of each mood with the moment, in milliseconds, from which each one shows. */
const FACES: Record<Mood, readonly (readonly [from: number, face: string])[]> = {
  urgent: [
    [0, '😣'],
    [2000, '😖'],
    [4000, '🥵'],
  ],
  stinky: [
    [0, '😵'],
    [4000, '😭'],
    [13000, '😅'],
  ],
  grossed: [
    [0, '🤢'],
    [1600, '😷'],
  ],
};
const PAPER: Record<Mood, number> = { urgent: 0xffe3d6, stinky: 0xeef7c8, grossed: 0xffffff };
/** People nearby pull their faces in turn for as long as it smells. */
const GROSSED_TURN_MS = 3200;

export function moodFace(mood: Mood, elapsedMs: number): string {
  const t = mood === 'grossed' ? elapsedMs % GROSSED_TURN_MS : elapsedMs;
  return FACES[mood].filter(([from]) => t >= from).at(-1)?.[1] ?? FACES[mood][0]![1];
}

/** The face over the head, and the fumes and flies around whoever has just gone off. */
export class BellyMood {
  private readonly balloon: Phaser.GameObjects.Container;
  private readonly paper: Phaser.GameObjects.Graphics;
  private readonly face: Phaser.GameObjects.Text;
  private readonly air: Phaser.GameObjects.Graphics;
  private mood: Mood | null = null;
  private since = 0;

  constructor(scene: Phaser.Scene, body: Phaser.GameObjects.Container) {
    this.paper = scene.add.graphics();
    this.face = scene.add
      .text(0, -20, '', { fontSize: '17px', resolution: 2, padding: { x: 3, y: 5 } })
      .setOrigin(0.5);
    this.balloon = scene.add.container(0, 0, [this.paper, this.face]);
    this.air = scene.add.graphics();
    body.add([this.air, this.balloon]);
  }

  show(mood: Mood | null, time: number): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.since = time;
    this.air.clear();
    this.balloon.setVisible(mood !== null);
    if (!mood) return;
    this.paper.clear();
    for (const [color, grow] of [
      [0x4a2b10, 1.5],
      [PAPER[mood], 0],
    ] as const) {
      this.paper.fillStyle(color, 1);
      this.paper.fillTriangle(-5 - grow, -8, 5 + grow, -8, 0, -1 + grow);
      this.paper.fillRoundedRect(-14 - grow, -33 - grow, 28 + grow * 2, 26 + grow * 2, 9);
    }
  }

  /** `y` is where the tail points; `hidden` leaves the place to what the person is saying. */
  update(time: number, y: number, feet: number, calm: boolean, hidden: boolean): void {
    const mood = this.mood;
    if (!mood) return;
    const t = time - this.since;
    const face = moodFace(mood, t);
    if (this.face.text !== face) this.face.setText(face);
    const shake = mood === 'urgent' && !calm ? Math.min(2.2, 0.5 + t / 2600) : 0;
    const bob = mood === 'urgent' || calm ? 0 : Math.sin(time / 260) * 1.2;
    this.balloon.setVisible(!hidden).setPosition(Math.sin(time / 21) * shake, y + bob);
    if (mood !== 'stinky') return;
    this.air.clear();
    const clock = calm ? 700 : time;
    for (let i = 0; i < 4; i++) {
      // Wavy lines that rise from the feet and thin out over the head.
      const up = (clock / 1900 + i / 4) % 1;
      const x = [-19, 17, -8, 24][i]!;
      const base = feet - 8 - up * 56;
      this.air.lineStyle(2.5, i % 2 ? 0x9bbf3b : 0x7d9a2a, 0.85 * Math.sin(up * Math.PI));
      this.air.beginPath();
      for (let k = 0; k <= 8; k++) {
        const py = base - k * 2.4;
        const px = x + Math.sin(k * 0.9 + clock / 240 + i) * 3;
        if (k === 0) this.air.moveTo(px, py);
        else this.air.lineTo(px, py);
      }
      this.air.strokePath();
    }
    for (let i = 0; i < 5; i++) {
      const a = clock / (330 + i * 45) + i * 1.9;
      const fx = Math.cos(a) * (18 + i * 2.5) + Math.sin(clock / 90 + i) * 2;
      const fy = feet - 46 + Math.sin(a * 1.6) * 24;
      const wing = Math.floor(clock / 60 + i) % 2 ? 1.6 : 0.4;
      this.air.fillStyle(0xe8f1ff, 0.85);
      this.air.fillEllipse(fx - 1.6, fy - wing - 0.8, 2.6, 1.7);
      this.air.fillEllipse(fx + 1.6, fy - wing - 0.8, 2.6, 1.7);
      this.air.fillStyle(0x23201c, 1);
      this.air.fillCircle(fx, fy, 1.25);
    }
  }
}
