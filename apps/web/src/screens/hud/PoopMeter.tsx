import { POOP_STATE_BY_ID, POOP_STATES, POOP_URGE_MAX } from '@cozy/game-data';
import { useEffect, useRef } from 'react';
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
  const def = POOP_STATE_BY_ID[state];
  const squat = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (fuse !== null) play('error');
  }, [fuse]);

  const label = fuse !== null ? 'Sắp nổ tung!' : squatting ? 'Đang giải quyết…' : def.label;
  const quip =
    fuse !== null
      ? 'Ngồi xuống ngay, không là văng khắp nơi!'
      : squatting
        ? 'Đứng dậy lúc này là ra quần đó.'
        : soiled
          ? 'Ra quần rồi! Đi tắm mới hết vết bẩn.'
          : def.quip;
  return (
    <>
      <section
        className={`poop-meter poop-${state}${soiled ? ' is-soiled' : ''}${calm ? ' is-calm' : ''}`}
        aria-label="Bụng dạ"
      >
        <div className="poop-face" aria-hidden="true">
          {fuse ?? (soiled ? '💩' : def.face)}
        </div>
        <div className="poop-content">
          <div className="poop-head">
            <strong role="status">{label}</strong>
            <span>{urge}%</span>
          </div>
          <div
            className="poop-track"
            role="progressbar"
            aria-label="Độ mắc"
            aria-valuemin={0}
            aria-valuemax={POOP_URGE_MAX}
            aria-valuenow={urge}
            aria-valuetext={`${def.label}, ${urge}%`}
          >
            <i style={{ width: `${urge}%` }} />
            {POOP_STATES.slice(1).map((s) => (
              <b key={s.id} style={{ left: `${s.min}%` }} />
            ))}
          </div>
          <p>{quip}</p>
        </div>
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
