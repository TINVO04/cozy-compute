import {
  CAVE_REGIONS,
  clockText,
  GEM_ELEMENTS,
  getCaveWeapon,
  GOALS,
  guardianName,
  ROOM_KINDS,
  WEEK_ESSENCE,
  WEEK_FLASKS,
  WEEK_FROM_FLOOR,
  WEEK_PLACES,
  weeklyTrip,
  type CaveSnapshot,
  type CaveTripView,
} from '@cozy/game-data';
import { Timer, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { net } from '../../game/net';
import { play } from '../../lib/sound';
import { SdvShopBtn } from './SdvShopShell';

/** The challenge of the week at the gate: what it is, how one stands, and the way in. */
export function CaveWeek({
  state,
  connected,
  onClose,
}: {
  state: CaveSnapshot;
  connected: boolean;
  onClose: () => void;
}) {
  const board = state.account.weekly;
  if (!board) return null;
  const { region, element, doors } = weeklyTrip(board.week);
  const { biome } = CAVE_REGIONS[region - 1]!;
  const closed = state.account.highestFloor < WEEK_FROM_FLOOR;
  const crowd = Boolean(state.mates?.length);
  return (
    <section className="cave-week" aria-label="Thử thách tuần">
      <header>
        <Trophy size={16} aria-hidden="true" />
        <strong>Thử Thách Tuần: {biome.name}</strong>
        <span className="tabular">
          {board.mine
            ? `Hạng ${board.mine.place}/${board.finishers} · ${clockText(board.mine.ms)}`
            : 'Chưa có giờ'}
        </span>
      </header>
      <p>
        Đi một mình, tính giờ. Ai cũng gặp cùng phòng, cùng quái, cùng ngọc hệ {GEM_ELEMENTS[element].name} và{' '}
        {WEEK_FLASKS} bình máu. Vũ khí nào cũng mạnh như nhau. Không rơi quặng.
      </p>
      <ol aria-label="Các phòng tuần này">
        {doors.map((d, i) => (
          <li key={i}>
            {d.kind === 'boss' ? guardianName(region) : d.goal ? GOALS[d.goal].name : ROOM_KINDS[d.kind].name}
          </li>
        ))}
      </ol>
      <div className="cave-week-foot">
        {board.top.length ? (
          <ol className="cave-week-top" aria-label="Nhanh nhất tuần này">
            {board.top.map((t, i) => (
              <li key={i}>
                <b>{i + 1}</b>
                <span title={getCaveWeapon(t.weapon).name}>{t.name}</span>
                <em className="tabular">{clockText(t.ms)}</em>
              </li>
            ))}
          </ol>
        ) : (
          <p>Tuần này chưa ai về đích.</p>
        )}
        <div>
          <SdvShopBtn
            size="xs"
            block
            variant={closed || crowd ? 'ghost' : 'reward'}
            disabled={!connected || closed || crowd || state.floor !== 0}
            onClick={() => {
              play('pop');
              net.send('cave:action', { action: 'start_week' });
              onClose();
            }}
          >
            <Timer size={12} aria-hidden="true" />{' '}
            {closed
              ? `Hạ ${guardianName(1)} để mở`
              : crowd
                ? 'Chỉ đi một mình'
                : board.mine
                  ? 'Thử nhanh hơn'
                  : 'Vào thử thách'}
          </SdvShopBtn>
          <small>
            Lần đầu về đích mỗi tuần: {WEEK_ESSENCE} Tinh Túy. Ba người nhanh nhất nhận danh hiệu khi hết
            tuần.
            {board.last ? ` ${WEEK_PLACES[0].title} tuần trước: ${board.last}.` : ''}
          </small>
        </div>
      </div>
    </section>
  );
}

/** The clock of the challenge, ticking until its guardian falls. */
export function WeekClock({
  week,
  clockOffset,
}: {
  week: NonNullable<CaveTripView['week']>;
  clockOffset: number;
}) {
  const [, tick] = useState(0);
  const runs = week.ms === null;
  useEffect(() => {
    if (!runs) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 200);
    return () => window.clearInterval(timer);
  }, [runs]);
  const ms = week.ms ?? Math.max(0, Date.now() + clockOffset - week.startedAt);
  return (
    <div className={`cave-week-clock ${runs ? '' : 'is-done'}`}>
      <Timer size={14} aria-hidden="true" />
      <span>{runs ? 'Thử thách tuần' : 'Về đích'}</span>
      <b className="tabular">{clockText(ms)}</b>
    </div>
  );
}
