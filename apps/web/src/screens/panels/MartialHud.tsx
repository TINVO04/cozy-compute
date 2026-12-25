import { useEffect, useRef, useState } from 'react';
import {
  CAVE_WEAPONS,
  MARTIAL_MASTER,
  MARTIAL_SKILLS,
  caveNear,
  type MartialSnapshot,
} from '@cozy/game-data';
import { net } from '../../game/net';
import { triggerHaptic, useDevice } from '../../lib/device';
import { detectSkillPreset, findSkillByKeyboardEvent, getSuppressedMoveKeys } from '../../lib/skill-keybinds';
import { useUi } from '../../lib/store';
import { SkillKeybindModal } from './SkillKeybindModal';
import './martial.css';

const send = (action: string, extra = {}) => net.send('martial:action', { action, ...extra });
const CHEER_EMOTES = ['thumbs', 'heart', 'wave'] as const;

export function MartialHud() {
  const [state, setState] = useState<MartialSnapshot | null>(null);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [keybindOpen, setKeybindOpen] = useState(false);
  const [cheered, setCheered] = useState(false);
  const panel = useUi((s) => s.panel);
  const activeDialogue = useUi((s) => s.activeDialogue);
  const skillKeybinds = useUi((s) => s.skillKeybinds);
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const lastCheerAtRef = useRef(0);
  const cheerCountRef = useRef(0);
  useEffect(() => {
    const off = net.onRoomMessage<MartialSnapshot>('martial:state', setState);
    const offRoom = net.onRoom((room) => {
      if (room.name === 'martial') send('sync');
    });
    const onOpenMenu = () => setOpen(true);
    window.addEventListener('cozy:open-martial-menu', onOpenMenu);
    return () => {
      off();
      offRoom();
      window.removeEventListener('cozy:open-martial-menu', onOpenMenu);
    };
  }, []);
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (
        el?.matches('input, textarea, select') ||
        el?.isContentEditable ||
        panel ||
        activeDialogue ||
        keybindOpen ||
        e.repeat
      ) {
        return;
      }
      if (open && e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
      if (!open) {
        const skill = findSkillByKeyboardEvent(e, skillKeybinds);
        if (skill) {
          e.preventDefault();
          send('cast', { skill: skill.id });
          return;
        }
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.code === 'KeyH' && !open) {
        e.preventDefault();
        setCollapsed((v) => !v);
      }
      if (open && e.key === 'Tab') {
        const buttons = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
        );
        const first = buttons[0],
          last = buttons.at(-1);
        if (e.shiftKey && el === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && el === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, panel, activeDialogue, keybindOpen, skillKeybinds]);
  const sid = net.room?.sessionId;
  const me = state?.fighters.find((f) => f.sid === sid);
  const match = state?.match;
  const fighting = !!match && (match.a === sid || match.b === sid);
  const invitation = state?.invites.find((i) => i.to === sid);
  const outgoing = state?.invites.find((i) => i.from === sid);
  const pos = net.room?.state?.players?.get(sid);
  const nearMaster = pos && caveNear(pos, MARTIAL_MASTER, 100);
  const name = (id: string) => state?.fighters.find((f) => f.sid === id)?.name ?? 'Võ sĩ';
  const fighterCount = state?.fighters.length ?? 0;
  const spectatorCount = match ? Math.max(0, fighterCount - 2) : fighterCount;
  const preset = detectSkillPreset(skillKeybinds);
  const eIsSkill = MARTIAL_SKILLS.some((s) => skillKeybinds[s.id] === 'E');
  const suppressedMove = getSuppressedMoveKeys(skillKeybinds, 'martial', 0);
  const handleCheer = () => {
    const now = Date.now();
    if (now - lastCheerAtRef.current < 1500) return;
    lastCheerAtRef.current = now;
    const emote = CHEER_EMOTES[cheerCountRef.current % CHEER_EMOTES.length]!;
    cheerCountRef.current += 1;
    net.send('emote', { emote });
    useUi.getState().toast({
      kind: 'info',
      title: '👏 Cổ vũ võ đài!',
      body: match
        ? `Khán đài vang dội cổ vũ cho ${name(match.a)} ⚔ ${name(match.b)}!`
        : 'Khí thế Võ đường Bửu Long dâng cao!',
    });
    setCheered(true);
    window.setTimeout(() => setCheered(false), 1400);
  };
  return (
    <div className="martial-hud">
      <div className="martial-heading">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong>Đại hội Võ thuật</strong>
            {fighterCount > 0 ? (
              <span
                role="status"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  marginTop: 0,
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: 'rgba(94, 234, 212, 0.14)',
                  border: '1px solid rgba(134, 239, 220, 0.42)',
                  color: '#a7f3d0',
                  fontSize: 10,
                  fontWeight: 600,
                  lineHeight: 1.3,
                  whiteSpace: 'nowrap',
                }}
              >
                {match
                  ? `👀 ${spectatorCount} khán giả · ${fighterCount} tại sân`
                  : `👥 ${fighterCount} tại võ đường`}
              </span>
            ) : null}
          </div>
          <span>{match ? name(match.a) + '  ⚔  ' + name(match.b) : 'Võ đường Bửu Long'}</span>
        </div>
        <button
          type="button"
          onClick={handleCheer}
          style={{
            padding: '7px 10px',
            fontSize: 11,
            whiteSpace: 'nowrap',
            borderColor: cheered ? '#f6d78a' : undefined,
            background: cheered ? '#68434e' : undefined,
          }}
        >
          👏 Cổ vũ võ đài!
        </button>
        <button ref={triggerRef} onClick={() => setOpen(true)}>
          {eIsSkill ? 'Võ đường' : 'Võ đường [E]'}
        </button>
        <button onClick={() => void net.goTown('martial')}>
          {fighting ? 'Rời sân (xử thua)' : 'Về thị trấn'}
        </button>
      </div>
      {match && state ? (
        <div className="martial-clock" role="status">
          {state.now < match.startsAt
            ? 'Chuẩn bị · ' + Math.ceil((match.startsAt - state.now) / 1000)
            : 'Còn ' + Math.max(0, Math.ceil((match.endsAt - state.now) / 1000)) + ' giây'}
        </div>
      ) : null}
      {invitation ? (
        <div className="martial-invite" role="status">
          <strong>{name(invitation.from)} mời bạn tỷ thí</strong>
          <button
            onClick={() => {
              send('accept', { target: invitation.from });
              setOpen(false);
            }}
          >
            Nhận lời
          </button>
          <button onClick={() => send('decline')}>Từ chối</button>
        </div>
      ) : null}
      <div className={`martial-hotbar ${collapsed ? 'is-collapsed' : ''}`}>
        <div className="martial-vitals">
          <div className="martial-vitals-info">
            {me ? (
              <>
                <strong>{CAVE_WEAPONS.find((w) => w.id === me.weapon)?.name}</strong>
                <span>
                  Thể lực {me.hp}/100 · Nội lực {Math.floor(me.energy)}/100
                </span>
              </>
            ) : (
              'Đang kết nối võ đường…'
            )}
          </div>
          <div className="martial-vitals-actions">
            {!touchControlsActive ? (
              <button
                type="button"
                className="martial-collapse-btn"
                title="Tùy chỉnh phím dùng chiêu (1–8 / QWERASD)"
                aria-label="Sửa phím chiêu"
                onClick={() => setKeybindOpen(true)}
              >
                Phím: {preset === 'qwerasd' ? 'QWERASD' : preset === 'default' ? '1–8' : 'Tùy chỉnh'} ⚙
              </button>
            ) : null}
            <button
              type="button"
              className="martial-collapse-btn"
              title={collapsed ? 'Hiện danh sách chiêu (H)' : 'Thu gọn danh sách chiêu (H)'}
              aria-label={collapsed ? 'Hiện danh sách chiêu' : 'Thu gọn danh sách chiêu'}
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? 'Hiện chiêu ▴' : 'Thu gọn ▾'}
            </button>
          </div>
        </div>
        <div className="martial-skills">
          {MARTIAL_SKILLS.map((s) => {
            const learned = me?.learned.includes(s.id);
            const remaining = Math.max(0, ((me?.cooldowns[s.id] ?? 0) - (state?.now ?? 0)) / 1000);
            const keyLabel = skillKeybinds[s.id];
            return (
              <button
                key={s.id}
                disabled={
                  !learned ||
                  remaining > 0 ||
                  (me?.energy ?? 0) < s.energy ||
                  (!!match && fighting && (state?.now ?? 0) < match.startsAt)
                }
                title={`[${keyLabel}] ${s.description} ${s.energy} nội lực. Hồi ${s.cooldown / 1000} giây.`}
                onClick={() => {
                  triggerHaptic(16);
                  send('cast', { skill: s.id });
                }}
              >
                <kbd>{keyLabel}</kbd>
                <strong>{s.name}</strong>
                <span>
                  {!learned
                    ? 'Học tại võ sư'
                    : remaining > 0
                      ? remaining.toFixed(1) + 's'
                      : s.energy + ' nội lực'}
                </span>
              </button>
            );
          })}
        </div>
        <small>
          {suppressedMove.size > 0
            ? 'Chuột phải / Mũi tên hướng · Phím chiêu tùy chỉnh · H ẩn/hiện'
            : 'WASD / Chuột phải · Phím chiêu tùy chỉnh · H ẩn/hiện · E võ đường'}
        </small>
      </div>
      <SkillKeybindModal open={keybindOpen} mode="martial" onClose={() => setKeybindOpen(false)} />
      {open ? (
        <div className="martial-backdrop backdrop" onClick={() => setOpen(false)}>
          <div
            ref={menuRef}
            className="martial-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Võ đường Bửu Long"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="martial-menu-title">
              <h2>Võ đường Bửu Long</h2>
              <button
                aria-label="Đóng võ đường"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                Đóng · Esc
              </button>
            </div>
            <p>
              Học võ miễn phí. Mang vũ khí từ cửa Hang Ngọc để giao lưu. Mỗi trận kéo dài tối đa 2 phút; hết
              giờ, người còn nhiều thể lực hơn thắng.
            </p>
            <div className="martial-columns">
              <section>
                <h3>Võ sư truyền dạy</h3>
                <p>
                  {nearMaster
                    ? 'Võ sư đã sẵn sàng truyền chiêu.'
                    : 'Đóng bảng và đi đến võ sư bên trái sân để học.'}
                </p>
                {MARTIAL_SKILLS.map((s) => (
                  <div className="martial-row" key={s.id}>
                    <div>
                      <strong>{s.name}</strong>
                      <small>{s.description}</small>
                    </div>
                    <button
                      disabled={!me || !nearMaster || fighting || me.learned.includes(s.id)}
                      onClick={() => send('learn', { skill: s.id })}
                    >
                      {me?.learned.includes(s.id) ? 'Đã học' : 'Học chiêu'}
                    </button>
                  </div>
                ))}
                <p>Đến mộc nhân bên phải sân, hướng vũ khí vào mộc nhân rồi nhấn 1–8 để luyện tập.</p>
              </section>
              <section>
                <h3>Giao lưu tỷ thí</h3>
                {fighting ? <button onClick={() => send('forfeit')}>Xin thua trận này</button> : null}
                {outgoing ? (
                  <p>
                    Đã mời {name(outgoing.to)}. Chờ nhận lời…{' '}
                    <button onClick={() => send('decline')}>Hủy lời mời</button>
                  </p>
                ) : null}
                {state?.fighters
                  .filter((f) => f.sid !== sid)
                  .map((f) => (
                    <div className="martial-row" key={f.sid}>
                      <div>
                        <strong>{f.name}</strong>
                        <small>{CAVE_WEAPONS.find((w) => w.id === f.weapon)?.name}</small>
                      </div>
                      <button
                        disabled={!!match || !!outgoing}
                        onClick={() => send('invite', { target: f.sid })}
                      >
                        Mời tỷ thí
                      </button>
                    </div>
                  ))}
                {state && state.fighters.length < 2 ? (
                  <p>
                    Chưa có đối thủ ở đây. Bạn có thể học chiêu và luyện mộc nhân trong lúc chờ bạn bè đến.
                  </p>
                ) : null}
                <h3>Võ lâm bảng · toàn server</h3>
                <p>Hạng đầu là đương kim vô địch. Cùng một cặp chỉ tính điểm một trận mỗi 10 phút.</p>
                {state?.rankings.length ? (
                  <ol className="martial-ranks tabular">
                    {state.rankings.map((r) => (
                      <li key={r.userId}>
                        <strong>{r.name}</strong>
                        <span>
                          {r.rating} Elo · {r.wins} thắng
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p>Trận thắng đầu tiên sẽ mở bảng xếp hạng.</p>
                )}
                {state?.result ? <p role="status">{state.result}</p> : null}
              </section>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
