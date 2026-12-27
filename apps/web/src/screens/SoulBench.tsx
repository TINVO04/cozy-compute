import { SOUL_IDS, SOULS } from '@cozy/game-data';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Footprints,
  Pause,
  Play,
  StepForward,
  Undo2,
} from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { net } from '../game/net';
import { soulTrial, type TrialMove } from '../game/soul-trial';
import { useSoulTrial } from '../game/trial-state';
import { useUi } from '../lib/store';

const SPEEDS = [
  [1, '1×'],
  [0.5, '½'],
  [0.25, '¼'],
  [0.1, '⅒'],
] as const;
const WAYS = [
  [1, 'Quay trái', ArrowLeft],
  [0, 'Quay xuống', ArrowDown],
  [3, 'Quay lên', ArrowUp],
  [2, 'Quay phải', ArrowRight],
] as const;

function Key({
  on,
  name,
  run,
  children,
}: {
  on?: boolean;
  name?: string;
  run: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={on} aria-label={name} title={name} onClick={run}>
      {children}
    </button>
  );
}
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="soul-row" role="group" aria-label={label}>
    <span>{label}</span>
    <div>{children}</div>
  </div>
);

/** Souls to look at closely, where the player stands: a click changes them, and time goes as fast as one likes. */
export function SoulBench({ room }: { room: string }) {
  const { soul, waits, charge, plumes, speed, walks } = useSoulTrial();
  const zoom = useUi((s) => s.zoom);
  const setZoom = useUi((s) => s.setZoom);
  const town = room === 'town';
  useEffect(() => {
    if (town) soulTrial?.prepare();
    // Nobody should be left standing in a game that does not move.
    return () => soulTrial?.speed(1);
  }, [town]);
  if (!town)
    return (
      <div className="soul-bench">
        <Key run={() => void net.goTown(room)}>Về thị trấn để biến hình</Key>
      </div>
    );
  const is = soul ? SOULS[soul] : null;
  const strike = (move: TrialMove, key: string, name?: string) => (
    <Key name={name} run={() => soulTrial?.strike(move)}>
      {name ? <kbd>{key}</kbd> : null}
      {name ?? key}
    </Key>
  );
  return (
    <div className="soul-bench">
      <div className="soul-faces">
        {SOUL_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={soul === id}
            aria-busy={waits === id}
            onClick={() => soulTrial?.start(id)}
          >
            <img src={`/souls/${id}.webp`} alt="" />
            {SOULS[id].name}
          </button>
        ))}
      </div>
      <Row label="Tốc độ">
        {SPEEDS.map(([rate, label]) => (
          <Key key={rate} on={speed === rate} run={() => soulTrial?.speed(rate)}>
            {label}
          </Key>
        ))}
        <Key
          on={speed === 0}
          name={speed ? 'Dừng hình' : 'Chạy tiếp'}
          run={() => soulTrial?.speed(speed ? 0 : 1)}
        >
          {speed ? <Pause size={13} /> : <Play size={13} />}
        </Key>
        <Key name="Nhích từng hình" run={() => soulTrial?.step()}>
          <StepForward size={13} />
        </Key>
      </Row>
      <Row label="Nhìn gần">
        {[1, 1.5, 2, 2.5].map((z) => (
          <Key key={z} on={zoom === z} run={() => setZoom(z)}>
            {z.toLocaleString('vi-VN')}×
          </Key>
        ))}
      </Row>
      {is ? (
        <>
          <Row label="Dáng">
            {WAYS.map(([dir, name, Icon]) => (
              <Key key={dir} name={name} run={() => soulTrial?.face(dir)}>
                <Icon size={13} />
              </Key>
            ))}
            <Key on={walks !== null} name="Đi tại chỗ" run={() => soulTrial?.walk(walks === null ? 2 : null)}>
              <Footprints size={13} /> Đi
            </Key>
          </Row>
          <Row label="Đòn">
            {strike('light1', '1')}
            {strike('light2', '2')}
            {strike('light3', '3')}
            <Key run={() => soulTrial?.leap()}>
              <kbd>Shift</kbd>Lướt
            </Key>
          </Row>
          <div className="soul-moves">
            {strike('heavy', 'K', is.heavy)}
            {strike('secret', 'L', is.ultimate.name)}
            {strike('grand', 'V', is.grand.name)}
          </div>
          <Row label="Nội tại">
            <Key name={`Đầy ${is.gauge.name}`} run={() => soulTrial?.fill()}>
              Đầy {is.gauge.name}{' '}
              <span className="tabular">
                {is.leap.sticks ? plumes : Math.floor(charge)}/{is.gauge.most}
              </span>
            </Key>
            <Key name={is.passives[is.eats || is.slips ? 1 : 0]!.text} run={() => soulTrial?.passive()}>
              {is.passives[is.eats || is.slips ? 1 : 0]!.name}
            </Key>
          </Row>
          <Row label="Màn diễn">
            <Key run={() => soulTrial?.arrives()}>Xuất hiện</Key>
            <Key run={() => soulTrial?.stop()}>
              <Undo2 size={13} /> Trở lại
            </Key>
          </Row>
        </>
      ) : null}
    </div>
  );
}
