import type { CavePartyView, CaveSnapshot } from '@cozy/game-data';
import { DoorOpen, HeartPulse, Users, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { net } from '../../game/net';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { SdvShopBtn } from './SdvShopShell';

/** Who goes down together: whoever of the party is about, and how to get to them. */
export function CaveParty({ state, connected }: { state: CaveSnapshot; connected: boolean }) {
  const [party, setParty] = useState<CavePartyView | null>(null);
  const [going, setGoing] = useState(false);
  const me = useUi((s) => s.myUserId);
  const guest = state.mates !== undefined && !state.host;
  const away = Boolean(party && me && party.host !== me);
  useEffect(() => {
    if (!connected) return;
    const off = net.onRoomMessage<CavePartyView>('cave:party', setParty);
    const ask = () => net.send('cave:action', { action: 'party' });
    ask();
    const timer = window.setInterval(ask, 4000);
    return () => {
      off();
      window.clearInterval(timer);
      // Who was there before the line dropped says nothing of who is there after it.
      setParty(null);
    };
  }, [connected]);
  const go = (host: string) => {
    play('pop');
    setGoing(true);
    window.setTimeout(() => setGoing(false), 3000);
    net.send('cave:action', { action: 'visit', host });
  };
  const host = party?.mates.find((m) => m.id === party.host);
  return (
    <section className="cave-party" aria-label="Đi cùng tổ đội">
      <p>
        <Users size={14} aria-hidden="true" />
        <span>
          {!party ? (
            'Đang xem tổ đội có ai ở gần…'
          ) : !party.mates.length ? (
            <>
              <strong>Đi cùng bạn bè:</strong> lập tổ đội tối đa bốn người rồi gặp nhau ở cửa hang.
            </>
          ) : guest ? (
            <>
              <strong>Đang ở trại của {host?.name ?? 'bạn'}.</strong> Chủ trại chọn vùng, cả đội cùng xuống.
            </>
          ) : state.mates?.length ? (
            <>
              <strong>Đi {state.mates.length + 1} người:</strong> bạn chọn vùng, cả đội cùng xuống. Quái nhiều
              máu hơn, mỗi người có túi đồ riêng.
            </>
          ) : (
            <>
              <strong>Tổ đội:</strong> sang trại của nhau rồi cùng xuống hang.
            </>
          )}
        </span>
        {party && !party.mates.length ? (
          <SdvShopBtn
            size="xs"
            variant="secondary"
            onClick={() => {
              play('click');
              useUi.getState().setPanel('party');
            }}
          >
            Mở tổ đội
          </SdvShopBtn>
        ) : away ? (
          <SdvShopBtn size="xs" variant="secondary" disabled={going || !connected} onClick={() => go(me!)}>
            Về trại mình
          </SdvShopBtn>
        ) : null}
      </p>
      {party?.mates.length ? (
        <ul>
          {party.mates.map((m) => (
            <li key={m.id}>
              <strong>{m.name}</strong>
              {m.here ? (
                <span className="is-here">Đang ở đây</span>
              ) : m.camp ? (
                <SdvShopBtn
                  size="xs"
                  variant="buy"
                  disabled={going || !connected}
                  onClick={() => go(m.id)}
                  title={`Sang trại của ${m.name}`}
                >
                  <DoorOpen size={12} aria-hidden="true" /> Sang trại
                </SdvShopBtn>
              ) : (
                <span>Chưa ở cửa hang</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** The others, small enough for the card: how much life they have left, and who needs help. */
export function MateRow({ state }: { state: CaveSnapshot }) {
  if (!state.mates?.length) return null;
  return (
    <ul className="cave-mates" aria-label="Đồng đội">
      {state.mates.map((m) => {
        const share = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
        const down = m.hp <= 0 && !m.away;
        return (
          <li key={m.sid} className={down ? 'is-down' : m.away ? 'is-away' : ''}>
            <span>{m.name}</span>
            {m.away ? (
              <em>
                <WifiOff size={11} aria-hidden="true" /> Vắng
              </em>
            ) : down ? (
              <em role="status">
                <HeartPulse size={11} aria-hidden="true" /> Cần cứu
              </em>
            ) : (
              <b className="tabular">{m.hp}</b>
            )}
            <i aria-hidden="true">
              <u style={{ transform: `scaleX(${down ? m.helped : share})` }} />
            </i>
          </li>
        );
      })}
    </ul>
  );
}
