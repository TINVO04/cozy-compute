import { useUi } from '../lib/store';
import { strikeNow } from '../game/scenes';

/** What can be done with the guard up, each on a button that also names its key. */
export function FightBar() {
  const show = useUi((s) => s.combat && !s.panel && !s.activity && !s.activeDialogue);
  // The cave and the martial hall bring their own buttons.
  const elsewhere = useUi((s) => s.room.kind === 'cave' || s.room.kind === 'martial');
  if (!show || elsewhere) return null;
  const actions = [
    ['J', 'Đánh', 'Đánh (J, hoặc bấm và giữ chuột trái)', () => strikeNow('light')],
    ['K', 'Đòn mạnh', 'Đòn mạnh (K)', () => strikeNow('heavy')],
    ['X', 'Thôi', 'Thôi thủ thế (X)', () => useUi.getState().setCombat(false)],
  ] as const;
  return (
    <div className="fight-bar" role="toolbar" aria-label="Thủ thế">
      {actions.map(([key, label, title, run]) => (
        // Pressing must not take the focus, or the next Enter would strike instead of opening the chat.
        <button key={key} type="button" title={title} onMouseDown={(e) => e.preventDefault()} onClick={run}>
          <span className="kbd" aria-hidden="true">
            {key}
          </span>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
