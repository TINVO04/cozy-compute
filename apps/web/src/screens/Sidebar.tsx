import { useQuery } from '@tanstack/react-query';
import { Check, Compass, MessageCircle, Radio, Send, Sparkles, UserPlus, Users, X } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { net } from '../game/net';
import { api, type Friend, type Me } from '../lib/api';
import { formatCooldownVi, jitteredPollInterval, useCooldownRemaining } from '../lib/cooldown';
import { qk } from '../lib/queries';
import { sanitizeDisplayText } from '../lib/sanitize';
import { useUi } from '../lib/store';
import { EmptyState, ErrorState, IconButton, Progress } from '../ui/primitives';

export function Sidebar({
  me,
  mobileOpen = false,
  onCloseMobile,
}: {
  me: Me;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const [tab, setTab] = useState<'chat' | 'friends'>('chat');

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {mobileOpen && onCloseMobile ? (
        <div className="sidebar-backdrop" aria-hidden="true" onClick={onCloseMobile} />
      ) : null}
      <aside className={`sidebar ${mobileOpen ? 'sidebar--open' : ''}`} aria-label="Xã hội">
        {onCloseMobile ? (
          <div className="sidebar-mobile-head">
            <strong>Cộng đồng Biên Hòa</strong>
            <IconButton label="Đóng bảng cộng đồng" onClick={onCloseMobile}>
              <X size={18} />
            </IconButton>
          </div>
        ) : null}
        {!me.onboarding.completed ? <Onboarding me={me} /> : null}
        <div className="side-tabs">
          <div className="tabs" role="tablist" aria-label="Kênh xã hội">
            <button
              type="button"
              role="tab"
              className="tab side-tab"
              aria-selected={tab === 'chat'}
              onClick={() => setTab('chat')}
            >
              <MessageCircle size={14} aria-hidden="true" />
              <span>Trò chuyện</span>
            </button>
            <button
              type="button"
              role="tab"
              className="tab side-tab"
              aria-selected={tab === 'friends'}
              onClick={() => setTab('friends')}
            >
              <Users size={14} aria-hidden="true" />
              <span>Bạn bè</span>
            </button>
          </div>
        </div>
        <div className="side-section">{tab === 'chat' ? <Chat /> : <FriendsList />}</div>
      </aside>
    </>
  );
}

function Onboarding({ me }: { me: Me }) {
  const done = me.onboarding.steps.filter((s) => s.done).length;
  const total = me.onboarding.steps.length;
  return (
    <section className="onboarding" aria-label="Nhiệm vụ tân thủ">
      <h3>
        <span className="onboarding-title">
          <Compass size={15} className="onboarding-title-icon" aria-hidden="true" />
          Nhiệm vụ tân thủ
        </span>
        <span className="pill pill-primary tabular">
          {done}/{total}
        </span>
      </h3>
      <div className="onboarding-progress">
        <Progress value={done} max={total} />
      </div>
      <ul className="checklist">
        {me.onboarding.steps.map((s) => (
          <li key={s.id} className={s.done ? 'done' : ''}>
            <span className="check" aria-hidden="true">
              {s.done ? <Check size={12} strokeWidth={3} /> : null}
            </span>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>
      <div className="onboarding-reward-pill">
        <Sparkles size={13} className="onboarding-reward-icon" aria-hidden="true" />
        <span>
          Hoàn thành nhận <strong className="tabular">{me.onboarding.reward.coin} Xu</strong> &amp;{' '}
          <strong className="tabular">{me.onboarding.reward.fame} Danh tiếng</strong>
        </span>
      </div>
    </section>
  );
}

const CHAT_SEND_COOLDOWN_MS = 800;
const CHAT_DUPLICATE_WINDOW_MS = 3000;

const ChatLog = memo(function ChatLog() {
  const chat = useUi((s) => s.chat);
  const roomLabel = useUi((s) => s.room.label);
  const inspect = useUi((s) => s.inspect);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  return (
    <div className="chat-log" ref={log} aria-live="polite" aria-label={`Trò chuyện tại ${roomLabel}`}>
      {chat.length === 0 ? (
        <div className="chat-empty">
          <Radio size={26} className="chat-empty-icon" aria-hidden="true" />
          <p className="chat-empty-copy">
            Kênh trò chuyện đang yên tĩnh. Nhấn <span className="kbd">Enter</span> để gửi lời chào — người
            chơi ở gần sẽ nhìn thấy bong bóng trò chuyện trên đầu bạn.
          </p>
        </div>
      ) : (
        chat.map((c) => (
          <div key={c.id} className="chat-line">
            <div className="chat-line-header">
              <button type="button" className="chat-sender" onClick={() => inspect(c.userId)}>
                {sanitizeDisplayText(c.name, { maxLen: 32 }) || 'Cư dân'}
              </button>
              <time>{new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
            </div>
            <div className="chat-text">{sanitizeDisplayText(c.text, { maxLen: 140 })}</div>
          </div>
        ))
      )}
    </div>
  );
});

function ChatComposer() {
  const connection = useUi((s) => s.connection);
  const [text, setText] = useState('');
  const [localHint, setLocalHint] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSendRef = useRef<{ at: number; text: string }>({ at: 0, text: '' });
  const muteCooldown = useCooldownRemaining('ws:chat');
  const online = connection === 'online';
  const muted = muteCooldown.remainingSec > 0;
  return (
    <>
      {muted ? (
        <div
          className="callout callout-warn"
          role="status"
          aria-live="polite"
          style={{ margin: '0 10px 6px', padding: '6px 10px', fontSize: 12 }}
        >
          <span>
            Tạm hạn chế trò chuyện — thử lại sau{' '}
            <strong className="tabular">{formatCooldownVi(muteCooldown.remainingSec)}</strong>.
          </span>
        </div>
      ) : localHint ? (
        <div
          className="callout callout-info"
          role="status"
          aria-live="polite"
          style={{ margin: '0 10px 6px', padding: '6px 10px', fontSize: 12 }}
        >
          {localHint}
        </div>
      ) : null}
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!online || muted) return;
          const cleaned = sanitizeDisplayText(text, { maxLen: 140 });
          if (!cleaned) {
            inputRef.current?.blur();
            return;
          }
          const now = Date.now();
          if (now - lastSendRef.current.at < CHAT_SEND_COOLDOWN_MS) {
            setLocalHint('Bạn nhắn hơi nhanh, vui lòng chậm lại một chút nhé.');
            return;
          }
          if (
            cleaned.toLowerCase() === lastSendRef.current.text &&
            now - lastSendRef.current.at < CHAT_DUPLICATE_WINDOW_MS
          ) {
            setLocalHint('Tin nhắn giống hệt vừa gửi — hãy nhập nội dung khác.');
            return;
          }
          lastSendRef.current = { at: now, text: cleaned.toLowerCase() };
          setLocalHint(null);
          net.send('chat', { text: cleaned });
          setText('');
          inputRef.current?.blur();
          if (
            document.activeElement instanceof HTMLElement &&
            e.currentTarget.contains(document.activeElement)
          ) {
            document.activeElement.blur();
          }
        }}
      >
        <input
          ref={inputRef}
          id="chat-input"
          className="input"
          placeholder={
            !online
              ? 'Đang kết nối lại…'
              : muted
                ? `Tạm khóa chat (${muteCooldown.remainingSec}s)…`
                : 'Nhắn điều gì đó… (Enter)'
          }
          value={text}
          maxLength={140}
          disabled={!online || muted}
          onChange={(e) => {
            setText(e.target.value);
            if (localHint) setLocalHint(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
          }}
          aria-label="Nội dung trò chuyện"
        />
        <button
          type="submit"
          className="btn btn-primary chat-send-btn"
          aria-label="Gửi tin nhắn"
          disabled={!online || muted || !text.trim()}
        >
          <Send size={16} />
        </button>
      </form>
    </>
  );
}

function Chat() {
  return (
    <>
      <ChatLog />
      <ChatComposer />
    </>
  );
}

function FriendsList() {
  const friends = useQuery({
    queryKey: qk.friends,
    queryFn: () => api<Friend[]>('/friends'),
    refetchInterval: jitteredPollInterval(20_000),
  });
  const inspect = useUi((s) => s.inspect);
  if (friends.isPending) return <div className="skeleton side-skeleton" />;
  if (friends.isError) return <ErrorState error={friends.error} onRetry={() => void friends.refetch()} />;
  if (!friends.data.length)
    return (
      <EmptyState
        icon={<UserPlus size={22} />}
        title="Chưa có bạn bè"
        body="Nhấp vào bất kỳ người chơi nào trong thị trấn hoặc trong khung trò chuyện để xem hồ sơ và kết bạn."
      />
    );
  const sorted = [...friends.data].sort((a, b) => Number(b.online) - Number(a.online));
  return (
    <div className="friends-list">
      {sorted.map((f) => (
        <button key={f.id} type="button" className="friend-row" onClick={() => inspect(f.id)}>
          <span
            className={`presence ${f.online ? 'on' : ''}`}
            aria-label={f.online ? 'Đang trực tuyến' : 'Ngoại tuyến'}
          />
          <span className="friend-info">
            <span className="friend-name">{f.displayName}</span>
            <span className="friend-meta">
              {f.online ? (f.location ?? 'Đang online') : 'Ngoại tuyến'}
              {f.mutual ? ' · Bạn chung' : ''}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
