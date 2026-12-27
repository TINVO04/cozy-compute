import {
  bagEmpty,
  bagValue,
  CARRY_MAX,
  CARRY_STEP,
  carryEssence,
  CAVE_REGIONS,
  guardianName,
  regionHaul,
  type CaveOption,
  type CaveTripView,
} from '@cozy/game-data';
import { ArrowDownToLine, House, PackageCheck, PackageOpen, type LucideIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useCave } from '../../game/cave-state';
import { BagLine } from './CaveBag';
import './forge.css';

interface Way {
  Icon: LucideIcon;
  color: string;
  risk: string;
  title: string;
  /** What happens, line by line. */
  lines: string[];
}

/** Where to from the lift. The bag is shown first, because all three ways are about what becomes of it. */
export function LiftChoice({
  trip,
  options,
  picked,
  disabled,
  onPick,
}: {
  trip: CaveTripView;
  options: readonly CaveOption[];
  picked: string | null;
  disabled: boolean;
  onPick: (id: string) => void;
}) {
  const next = CAVE_REGIONS[trip.region];
  // What has been dug up there today already pays no second time.
  const left = useCave((s) => 1 - (next ? (s.snapshot?.haul[next.region - 1] ?? 0) : 0));
  const bonus = next
    ? carryEssence(
        bagValue({ resources: regionHaul(next.region), essence: 0 }) * left,
        Math.min(CARRY_MAX, trip.carry + CARRY_STEP),
      )
    : 0;
  const ways: Record<string, Way> = {
    home: {
      Icon: House,
      color: '#2f855a',
      risk: 'An toàn',
      title: 'Về trại',
      lines: ['Nhận hết đồ trong túi.', 'Chuyến đi kết thúc ở đây.'],
    },
    send: {
      Icon: PackageCheck,
      color: '#2b6cb0',
      risk: 'An toàn',
      title: 'Gửi túi về, xuống tiếp',
      lines: [
        'Đồ trong túi về kho ngay, không mất được nữa.',
        `Xuống ${next?.biome.name ?? ''} với túi rỗng, giữ nguyên ngọc.`,
      ],
    },
    carry: {
      Icon: PackageOpen,
      color: '#c2410c',
      risk: 'Mạo hiểm',
      title: 'Ôm túi, xuống tiếp',
      lines: [
        bonus > 0
          ? `Hạ được ${next ? guardianName(next.region) : 'trùm sau'}: thưởng thêm tới ${bonus} Tinh Túy.`
          : 'Quặng vùng dưới hôm nay đã lấy hết, ôm túi không được thưởng thêm.',
        'Gục giữa đường: mất một nửa túi.',
      ],
    },
  };
  return (
    <>
      {bagEmpty(trip.bag) ? null : (
        <section className="cave-lift-bag" aria-label="Đồ đang có trong túi">
          <h3>Trong túi đang có</h3>
          <BagLine bag={trip.bag} label="Đồ trong túi" />
        </section>
      )}
      <div
        className={`cave-offer-grid ${options.length === 2 ? 'is-pair' : options.length === 1 ? 'is-single' : ''}`}
      >
        {options.map((option, i) => {
          const way = trip.week ? null : ways[option.id];
          const Icon = way?.Icon ?? ArrowDownToLine;
          return (
            <button
              key={option.id}
              type="button"
              className={`cave-offer-card cave-lift-card ${picked === option.id ? 'is-picked' : ''}`}
              style={{ '--offer-color': way?.color ?? '#c9a227' } as CSSProperties}
              disabled={disabled}
              onClick={() => onPick(option.id)}
            >
              <span className="cave-offer-card-top">
                <kbd>{i + 1}</kbd>
                {way ? <b>{way.risk}</b> : null}
              </span>
              <Icon size={34} aria-hidden="true" />
              <strong>{way?.title ?? option.title}</strong>
              {(way?.lines ?? [option.text]).map((line) => (
                <span key={line}>{line}</span>
              ))}
            </button>
          );
        })}
      </div>
    </>
  );
}
