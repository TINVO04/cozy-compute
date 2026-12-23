import { SECRET_COOLDOWN_MS, swordStyle } from '@cozy/game-data';
import { useEffect, useState } from 'react';
import { useUi } from '../lib/store';
import { strikeNow } from '../game/scenes';

/** Whole seconds until the secret technique is ready, ticking while it is not. */
export function useSecretWait(): number {
  const readyAt = useUi((s) => s.secretReadyAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (readyAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= readyAt) window.clearInterval(timer);
    }, 200);
    return () => window.clearInterval(timer);
  }, [readyAt]);
  return Math.max(0, Math.ceil((readyAt - now) / 1000));
}

/** What can be done with the guard up, each on a button that also names its key. */
export function FightBar({ sword }: { sword?: string | null }) {
  const show = useUi((s) => s.combat && !s.panel && !s.activity && !s.activeDialogue);
  // The cave and the martial hall bring their own buttons.
  const elsewhere = useUi((s) => s.room.kind === 'cave' || s.room.kind === 'martial');
  const wait = useSecretWait();
  if (!show || elsewhere) return null;
  const style = swordStyle(sword);
  const actions: [key: string, label: string, title: string, run: () => void, wait?: number][] = [
    ['J', 'Đánh', 'Đánh (J, hoặc bấm và giữ chuột trái)', () => strikeNow('light')],
    ['K', 'Đòn mạnh', 'Đòn mạnh (K)', () => strikeNow('heavy')],
    ...(style?.secret
      ? ([['L', style.secret.name, 'Bí kíp (L)', () => strikeNow('secret'), wait]] as [
          string,
          string,
          string,
          () => void,
          number,
        ][])
      : []),
    ['X', 'Thôi', 'Thôi thủ thế (X)', () => useUi.getState().setCombat(false)],
  ];
  return (
    <div className="fight-bar" role="toolbar" aria-label={style?.name ?? 'Quyền cước'}>
      {actions.map(([key, label, title, run, left]) => (
        // Pressing must not take the focus, or the next Enter would strike instead of opening the chat.
        <button
          key={key}
          type="button"
          title={title}
          className={key === 'L' ? 'fight-secret' : undefined}
          disabled={Boolean(left)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={run}
        >
          {left ? (
            <i
              aria-hidden="true"
              style={{ transform: `scaleX(${Math.min(1, (left * 1000) / SECRET_COOLDOWN_MS)})` }}
            />
          ) : null}
          <span className="kbd" aria-hidden="true">
            {key}
          </span>
          <span>{label}</span>
          {left ? <span className="tabular">{left}s</span> : null}
        </button>
      ))}
    </div>
  );
}
