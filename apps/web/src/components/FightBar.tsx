import { SECRET_COOLDOWN_MS, swordStyle, weaponFamily } from '@cozy/game-data';
import { Flame, Hand, Sword, Swords, X, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useUi } from '../lib/store';
import { strikeButton, strikeNow } from '../game/scenes';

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

/** What can be done with the guard up: small keys with a picture each. What they are called is a pointer's rest away. */
export function FightBar({ sword }: { sword?: string | null }) {
  const show = useUi((s) => s.combat && !s.panel && !s.activity && !s.activeDialogue);
  // The cave and the martial hall bring their own buttons.
  const elsewhere = useUi((s) => s.room.kind === 'cave' || s.room.kind === 'martial');
  const wait = useSecretWait();
  if (!show || elsewhere) return null;
  const style = swordStyle(sword);
  const bow = weaponFamily(sword) === 'bow';
  const actions: { key: string; name: string; icon: LucideIcon; run?: () => void; wait?: number }[] = [
    { key: 'J', name: bow ? 'Bắn, giữ để kéo căng' : 'Đánh', icon: style ? Sword : Hand },
    { key: 'K', name: 'Đòn mạnh', icon: Swords, run: () => strikeNow('heavy') },
  ];
  if (style?.secret)
    actions.push({
      key: 'L',
      name: `Bí kíp ${style.secret.name}`,
      icon: Flame,
      run: () => strikeNow('secret'),
      wait,
    });
  actions.push({ key: 'X', name: 'Thôi thủ thế', icon: X, run: () => useUi.getState().setCombat(false) });
  return (
    <div className="fight-bar" role="toolbar" aria-label={style?.name ?? 'Quyền cước'}>
      {actions.map(({ key, name, icon: Icon, run, wait: left }) => (
        // Pressing must not take the focus, or the next Enter would strike instead of opening the chat.
        <button
          key={key}
          type="button"
          aria-label={left ? `${name}, còn ${left} giây` : name}
          aria-keyshortcuts={key}
          data-key={key}
          disabled={Boolean(left)}
          onMouseDown={(e) => e.preventDefault()}
          {...(run ? { onClick: run } : strikeButton)}
        >
          {left ? (
            <>
              <i
                aria-hidden="true"
                style={{ transform: `scaleY(${Math.min(1, (left * 1000) / SECRET_COOLDOWN_MS)})` }}
              />
              <b className="tabular" aria-hidden="true">
                {left}
              </b>
            </>
          ) : (
            <Icon size={19} aria-hidden="true" />
          )}
          <kbd aria-hidden="true">{key}</kbd>
          <span aria-hidden="true">{name}</span>
        </button>
      ))}
    </div>
  );
}
