import { POOP_STATE_BY_ID, POOP_URGE_MAX } from '@cozy/game-data';
import { useEffect, useRef, useState } from 'react';
import { activeWorldScene } from '../../game/scenes';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import './poop-meter.css';

/**
 * How full the belly is, what to do about it, and the count-down once it is full. Walking fills it; a toilet, or
 * squatting on the spot, empties it.
 */
export function PoopMeter() {
  const urge = Math.round(useUi((s) => s.poopUrge));
  const state = useUi((s) => s.poopState);
  const soiled = useUi((s) => s.isSoiled);
  const squatting = useUi((s) => s.poopChannelStartedAt) !== null;
  const fuse = useUi((s) => s.poopFuse);
  const calm = useUi((s) => s.reducedMotion);
  const stinkUntil = useUi((s) => s.stinkUntil);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (stinkUntil === null) return;
    setNow(Date.now());
    const every = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(every);
  }, [stinkUntil]);
  const stink = stinkUntil === null ? null : Math.max(1, Math.ceil((stinkUntil - now) / 1000));
  const def = POOP_STATE_BY_ID[state];
  const squat = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (fuse !== null) play('error');
  }, [fuse]);

  // Nothing to say while all is well; then one short line about what to do.
  const word =
    fuse !== null
      ? 'Sắp nổ! Ngồi xuống ngay'
      : squatting
        ? 'Đang giải quyết, đừng đứng dậy'
        : stink
          ? 'Bốc mùi, đi chậm một nửa'
          : soiled
            ? 'Dơ quần, vào WC rửa'
            : state === 'normal'
              ? null
              : `${def.label}, tìm WC đi`;
  return (
    <>
      <section
        className={`poop-meter poop-${state}${soiled ? ' is-soiled' : ''}${stink ? ' is-stinky' : ''}${calm ? ' is-calm' : ''}`}
        aria-label="Đầy bụng"
      >
        <div className="poop-head">
          <span className="poop-face" aria-hidden="true">
            {stink ? '🪰' : '💩'}
          </span>
          <strong>Đầy bụng</strong>
          <div
            className="poop-track"
            role="progressbar"
            aria-label="Đầy bụng"
            aria-valuemin={0}
            aria-valuemax={POOP_URGE_MAX}
            aria-valuenow={urge}
            aria-valuetext={`${def.label}, ${urge}%`}
          >
            <i style={{ width: `${urge}%` }} />
          </div>
          <span className="poop-share">{stink && fuse === null ? `${stink} giây` : `${urge}%`}</span>
        </div>
        <p role="status">{word}</p>
        {state !== 'normal' && !squatting ? (
          <button
            ref={squat}
            type="button"
            className="poop-squat"
            onClick={() => {
              activeWorldScene?.squat();
              // The keys go back to walking.
              squat.current?.blur();
            }}
          >
            Giải quyết tại chỗ <kbd>P</kbd>
          </button>
        ) : null}
      </section>
      {fuse !== null ? (
        <div className={`poop-alarm${calm ? ' is-calm' : ''}`} role="alert">
          <span key={fuse}>{fuse}</span>
        </div>
      ) : null}
    </>
  );
}
