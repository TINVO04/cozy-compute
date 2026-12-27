import type { CaveSnapshot, RaidView } from '@cozy/game-data';
import { HeartCrack, ShieldAlert, Skull, Swords, TriangleAlert, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import './raid.css';

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** The clock of the room, ticking by itself between two words from it. */
function useRoomClock(offset: number, everyMs = 250): number {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return Date.now() + offset;
}

/** The evening with the guardian of the world, where other rooms show how far one has come. */
export function RaidCard({ raid, clockOffset }: { raid: RaidView; clockOffset: number }) {
  const now = useRoomClock(clockOffset);
  const { phase, until } = raid;
  return (
    <div className="raid-card">
      <header>
        <Skull size={15} aria-hidden="true" />
        <strong role="status">
          {phase === 'soon'
            ? 'Trùm thức giấc sau'
            : phase === 'fight'
              ? raid.rage
                ? 'Cuồng nộ, còn'
                : 'Còn lại'
              : phase === 'fallen'
                ? 'Đã hạ! Đóng cửa sau'
                : 'Trùm đã ngủ. Đóng cửa sau'}
        </strong>
        <b className={`tabular ${raid.rage ? 'is-rage' : ''}`}>{clock(until - now)}</b>
      </header>
      {phase === 'soon' ? (
        <p>Chọn ngọc trước đi. Cùng một trùm cho tất cả mọi người trong điện.</p>
      ) : (
        <dl>
          <div>
            <dt>
              <Swords size={13} aria-hidden="true" /> Bạn góp
            </dt>
            <dd className="tabular">{Math.round(raid.share * 100)}%</dd>
          </div>
          <div>
            <dt>
              <Users size={13} aria-hidden="true" /> Đang đánh
            </dt>
            <dd className="tabular">{raid.fighters}</dd>
          </div>
          {raid.down ? (
            <div className="is-down">
              <dt>
                <HeartCrack size={13} aria-hidden="true" /> Đang gục
              </dt>
              <dd className="tabular">{raid.down}</dd>
            </div>
          ) : null}
        </dl>
      )}
      {raid.top.length > 1 ? (
        <ol aria-label="Góp nhiều nhất">
          {raid.top.map((p) => (
            <li key={p.name}>
              <span>{p.name}</span>
              <b className="tabular">{Math.round(p.share * 100)}%</b>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** One short order at a time, for what is about to come down. */
export function RaidCall({
  state,
  raid,
  sid,
  clockOffset,
}: {
  state: CaveSnapshot;
  raid: RaidView;
  sid: string | null;
  clockOffset: number;
}) {
  const now = useRoomClock(clockOffset, 200);
  if (raid.phase !== 'fight') return null;
  if (state.hp <= 0)
    return (
      <div className="raid-call is-down" role="status">
        <HeartCrack size={18} aria-hidden="true" />
        <p>
          <strong>Bạn đang gục</strong>
          {raid.upAt
            ? `Tự đứng dậy sau ${Math.max(0, Math.ceil((raid.upAt - now) / 1000))} giây, hoặc sớm hơn nếu có người cứu`
            : 'Chờ đồng đội đứng cạnh để cứu'}
        </p>
      </div>
    );
  const gather = raid.marks.find((m) => m.kind === 'gather');
  const scatters = raid.marks.filter((m) => m.kind === 'scatter');
  if (gather) {
    const enough = (gather.inside ?? 0) >= (gather.needs ?? 1);
    return (
      <div className={`raid-call ${enough ? 'is-good' : 'is-gather'}`} role="alert">
        <Users size={18} aria-hidden="true" />
        <p>
          <strong>Tụ lại!</strong>
          {enough
            ? 'Đủ người rồi, đứng yên trong vòng'
            : `Đứng chung một vòng, cần ${gather.needs} người, đang có ${gather.inside}`}
        </p>
      </div>
    );
  }
  if (scatters.length) {
    const mine = scatters.some((m) => m.sid === sid);
    return (
      <div className="raid-call is-scatter" role="alert">
        <TriangleAlert size={18} aria-hidden="true" />
        <p>
          <strong>Tản ra!</strong>
          {mine
            ? raid.fighters > 1
              ? 'Vòng đỏ bám theo bạn, tránh xa mọi người'
              : 'Vòng đỏ bám theo bạn, giữ máu cho chắc'
            : 'Tránh xa người mang vòng đỏ'}
        </p>
      </div>
    );
  }
  if (raid.ward)
    return (
      <div className="raid-call is-ward" role="status">
        <ShieldAlert size={18} aria-hidden="true" />
        <p>
          <strong>
            Kết giới: phá trụ {raid.ward.of - raid.ward.pillars.length}/{raid.ward.of}
          </strong>
          {`Còn ${Math.max(0, Math.ceil((raid.ward.until - now) / 1000))} giây`}
          {now - raid.ward.from < 7000 ? '. Còn trụ thì trùm gần như không mất máu' : ''}
        </p>
      </div>
    );
  return null;
}
