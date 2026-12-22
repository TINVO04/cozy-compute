/**
 * One coordinate system for everything that floats around a character.
 *
 * Effects used to store SCREEN offsets, so each facing needed its own mirrored numbers and the
 * wardrobe, the street and the shop drifted apart. A point is now stored once, relative to the
 * character's own body, and projected for whichever way they face.
 */
export interface BodyPoint {
  /** Towards the character's own right hand (negative = left hand). */
  side: number;
  /** Towards where the character is looking (negative = behind the back). */
  front: number;
  /** Screen-space height, negative = up. Facing never changes it. */
  y: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  /** Positive = nearer the camera than the body, so it must be drawn over the sprite. */
  depth: number;
}

/** Facing order of every sheet in the game: 0 down (to camera), 1 left, 2 right, 3 up. */
export function projectBodyPoint(p: BodyPoint, dir: number): ProjectedPoint {
  switch (dir) {
    case 1:
      return { x: -p.front || 0, y: p.y, depth: -p.side || 0 };
    case 2:
      return { x: p.front, y: p.y, depth: p.side };
    case 3:
      return { x: p.side, y: p.y, depth: -p.front || 0 };
    default:
      return { x: -p.side || 0, y: p.y, depth: p.front };
  }
}

/** A point on a ring around the body; `angle` 0 is straight ahead, growing towards the right hand. */
export function ringPoint(radius: number, angle: number, y: number): BodyPoint {
  return { side: Math.sin(angle) * radius, front: Math.cos(angle) * radius, y };
}
