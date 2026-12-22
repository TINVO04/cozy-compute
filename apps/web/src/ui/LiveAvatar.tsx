import type { Appearance } from '@cozy/game-data';
import { useEffect, useRef } from 'react';
import { createMirror, mirrorKey, type Mirror } from '../game/mirror';

/** The street avatar, live, inside a panel (see `game/mirror.ts`). */
export function LiveAvatar({
  appearance,
  dir = 0,
  width,
  height,
  label,
}: {
  appearance: Appearance;
  /** 0 front, 1 left, 2 right, 3 back. */
  dir?: number;
  width: number;
  height: number;
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mirror = useRef<Mirror | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const created = createMirror(host.current, width, height);
    mirror.current = created;
    return () => {
      mirror.current = null;
      created.destroy();
    };
  }, [width, height]);

  const key = mirrorKey(appearance);
  useEffect(() => {
    mirror.current?.show(appearance, dir);
    // `key` reduces the appearance to everything that changes a pixel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, dir, width, height]);

  return (
    <div
      ref={host}
      role="img"
      aria-label={label}
      style={{ width, height, flex: '0 0 auto', lineHeight: 0 }}
    />
  );
}
