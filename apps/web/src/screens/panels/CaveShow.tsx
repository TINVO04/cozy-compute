import {
  GUARDIAN_WRATH,
  TIDE,
  type CavePuzzleView,
  type CaveTripView,
  type CaveWrathView,
} from '@cozy/game-data';
import { TriangleAlert } from 'lucide-react';
import { type CSSProperties } from 'react';
import { useCave } from '../../game/cave-state';
import './cave-show.css';

/** What stands over the name. */
const OVER = {
  enter: 'Kẻ canh thang máy',
  fall: 'Đã hạ',
  soul: 'Hóa thân',
  grand: 'Chiêu toàn bản đồ',
} as const;

/** The page's part when a guardian comes in or falls: its name, large, and the edges go dark. */
export function CaveShow() {
  const show = useCave((s) => s.show);
  const raid = useCave((s) => Boolean(s.snapshot?.raid));
  if (!show) return null;
  return (
    <div key={show.id} className={`cave-show is-${show.kind}`} role="status">
      <i aria-hidden="true" />
      <p>
        <small>{raid && show.kind === 'enter' ? 'Trùm thế giới' : OVER[show.kind]}</small>
        <strong>{show.name}</strong>
      </p>
      <i aria-hidden="true" />
    </div>
  );
}

/** The great blow, called out: what it is, what to do, and how long there is. */
export function WrathCall({ wrath, clockOffset }: { wrath: CaveWrathView; clockOffset: number }) {
  const left = wrath.strikeAt - Date.now() - clockOffset;
  const struck = left <= 0;
  return (
    <div key={`${wrath.from}`} className={`cave-wrath ${struck ? 'is-struck' : ''}`} role="alert">
      <strong>
        <TriangleAlert size={20} aria-hidden="true" /> {wrath.name}
        {wrath.parts > 1 ? (
          <span className="tabular">
            {wrath.part}/{wrath.parts}
          </span>
        ) : null}
      </strong>
      <p>{CALL[wrath.mode] ?? wrath.hint}</p>
      <u
        aria-hidden="true"
        style={
          {
            '--wrath-ms': `${Math.max(0, left)}ms`,
            '--wrath-from': Math.min(1, Math.max(0, left / Math.max(1, wrath.strikeAt - wrath.from))),
          } as CSSProperties
        }
      />
    </div>
  );
}
/** The riddle of a vault, in words, until it is solved. */
export function PuzzleCall({ puzzle }: { puzzle: CavePuzzleView }) {
  return (
    <div className="cave-riddle" role="status">
      <strong>{puzzle.title}</strong>
      <p>
        {puzzle.showing ? 'Bia đang hát, nhìn cho kỹ…' : puzzle.hint}. Giải được thì rương mở, không giải cũng
        đi tiếp được.
      </p>
      {puzzle.of ? (
        <ol aria-label={`Được ${puzzle.now} trên ${puzzle.of}`}>
          {Array.from({ length: puzzle.of }, (_, i) => (
            <li key={i} className={i < puzzle.now ? 'is-done' : ''} />
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** What the guardian is about to do to the whole hall, be it its own great blow or the flood it calls up. */
export function wrathNow(trip: CaveTripView, now: number): CaveWrathView | null {
  if (trip.wrath) return now < trip.wrath.until ? trip.wrath : null;
  const { tide } = trip;
  if (!tide || now >= tide.until) return null;
  const { name } = GUARDIAN_WRATH[4]!;
  return {
    name: trip.region === 6 ? 'Hư Không Tràn' : name,
    hint: '',
    mode: 'tide',
    x: 0,
    y: 0,
    from: tide.from - TIDE.warnMs,
    strikeAt: tide.from,
    until: tide.until,
    safe: [],
    part: 1,
    parts: 1,
  };
}
const CALL: Partial<Record<CaveWrathView['mode'], string>> = {
  wave: 'Nấp sau cột đá, hoặc lướt né khi sóng tới!',
  slabs: 'Chạy vào vòng xanh!',
  shade: 'Nấp vào vùng xanh sau cột!',
  tide: 'Đứng lên bệ đá!',
};
