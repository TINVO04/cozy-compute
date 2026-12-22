import { POOP_STATES, POOP_STATE_BY_ID, POOP_URGE_MAX, poopUrgeProgress } from '@cozy/game-data';
import { useUi } from '../../lib/store';
import './poop-meter.css';

/**
 * Task 34 — "Thanh Mắc Ỉa" HUD gauge.
 *
 * A cute, slightly rude little meter that fills as the player walks (≈350 px / 12 m per point)
 * and changes face, colour and quip across the four stages. Read-only by design: it reports the
 * store, it never fakes an interaction.
 */
export function PoopMeter() {
  const urge = useUi((s) => s.poopUrge);
  const state = useUi((s) => s.poopState);
  const soiled = useUi((s) => s.isSoiled);
  const reducedMotion = useUi((s) => s.reducedMotion);
  const def = POOP_STATE_BY_ID[state];
  const progress = Math.round(poopUrgeProgress(urge) * 100);
  const level = POOP_STATES.findIndex((s) => s.id === state) + 1;
  const quip = soiled ? 'Ra quần rồi! Mau tìm chỗ tắm đi…' : def.quip;
  return (
    <div
      className={`poop-meter poop-${state}${soiled ? ' is-soiled' : ''}${reducedMotion ? ' is-calm' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={`Thanh mắc ỉa: ${def.label}, ${Math.round(urge)} trên ${POOP_URGE_MAX}${soiled ? ', đang bị ra quần' : ''}`}
      title={quip}
    >
      <div className="poop-face" aria-hidden="true">
        {soiled ? '💩' : def.face}
      </div>
      <div className="poop-content">
        <div className="poop-head">
          <strong>{def.label}</strong>
          <span className="poop-count">
            {Math.round(urge)}/{POOP_URGE_MAX}
          </span>
        </div>
        <div
          className="poop-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={POOP_URGE_MAX}
          aria-valuenow={Math.round(urge)}
          aria-valuetext={`${def.label} — ${progress}%`}
        >
          <div className="poop-fill" style={{ width: `${progress}%` }} />
          {POOP_STATES.slice(1).map((s) => (
            <span key={s.id} className="poop-tick" style={{ left: `${s.min}%` }} aria-hidden="true" />
          ))}
        </div>
        <div className="poop-foot">
          <span className="poop-dots" aria-hidden="true">
            {POOP_STATES.map((s, i) => (
              <span key={s.id} className={i + 1 <= level ? 'is-on' : ''} title={s.label}>
                {s.face}
              </span>
            ))}
          </span>
          <small className="poop-quip">{quip}</small>
        </div>
      </div>
    </div>
  );
}
