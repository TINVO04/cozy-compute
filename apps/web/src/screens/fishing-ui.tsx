import type { Rarity } from '@cozy/game-data';
import { RARITY_LABELS, RARITY_REGISTRY } from '@cozy/game-data';
import { Backpack, BookOpen, Fish, Star, Wrench } from 'lucide-react';
import type { PointerEvent, ReactNode, Ref } from 'react';
import { fishIcon, FISH_EFFECT_CLASS } from '../art/fish';
import { num } from '../lib/api';
import { Button, CoinIcon } from '../ui/primitives';

export type FishingTone = 'calm' | 'go' | 'alert' | 'stop';

/** The one button of the whole game: it always sits in the same place and says what to do now. */
export function FishingMainButton({
  label,
  keyHint,
  tone,
  held = false,
  disabled = false,
  onPress,
  onKeyboardClick,
}: {
  label: string;
  keyHint: string;
  tone: FishingTone;
  held?: boolean;
  disabled?: boolean;
  onPress: () => void;
  onKeyboardClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`fish-main fish-main--${tone}${held ? ' is-held' : ''}`}
      disabled={disabled}
      // Taking the focus would make the next Space click this button instead of drawing the rod back.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e: PointerEvent) => {
        if (e.button === 0) onPress();
      }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (e.detail === 0) onKeyboardClick();
      }}
    >
      <span>{label}</span>
      <span className="kbd">{keyHint}</span>
    </button>
  );
}

export function FishingBar({ children, tone = 'calm' }: { children: ReactNode; tone?: FishingTone }) {
  return <div className={`fish-bar fish-bar--${tone}`}>{children}</div>;
}

export function FishingShortcuts({
  onRods,
  onBasket,
  onBook,
}: {
  onRods: () => void;
  onBasket: () => void;
  onBook: () => void;
}) {
  const items = [
    ['Cần câu', Wrench, onRods],
    ['Giỏ cá', Backpack, onBasket],
    ['Từ điển cá', BookOpen, onBook],
  ] as const;
  return (
    <>
      {items.map(([label, Icon, run]) => (
        <button
          key={label}
          type="button"
          className="fish-side"
          title={label}
          aria-label={label}
          onClick={run}
        >
          <Icon size={17} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </>
  );
}

/**
 * How far in the fish is, and how close the line is to breaking. Both are moved through the refs, forty times a
 * second, without drawing the whole screen again.
 */
export function FishingFight({
  progressRef,
  fishRef,
  progressLabelRef,
  tensionRef,
  weakRod,
  mythicName,
}: {
  progressRef: Ref<HTMLDivElement>;
  fishRef: Ref<HTMLSpanElement>;
  progressLabelRef: Ref<HTMLSpanElement>;
  tensionRef: Ref<HTMLDivElement>;
  weakRod: boolean;
  mythicName?: string;
}) {
  return (
    <div className="fish-fight">
      {mythicName || weakRod ? (
        <p className="fish-hint">
          {mythicName ? <strong>Cá Thần {mythicName}</strong> : null}
          {mythicName && weakRod ? ' · ' : null}
          {weakRod ? 'Cá quá khoẻ so với cần này, rất khó kéo lên' : null}
        </p>
      ) : null}
      <div className="fish-pull" title="Cá đã được kéo vào tới đâu">
        <div ref={progressRef} className="fish-pull-fill" />
        <span ref={fishRef} className="fish-pull-fish" aria-hidden="true">
          <Fish size={18} />
        </span>
      </div>
      <div className="fish-line" title="Dây căng tới đâu, đầy là đứt">
        <span>Dây căng</span>
        <div className="fish-line-track">
          <div ref={tensionRef} className="fish-line-fill" />
        </div>
      </div>
      <span ref={progressLabelRef} className="sr-only" />
    </div>
  );
}

export interface CatchResult {
  good: boolean;
  title: string;
  body?: string;
  rarity?: string;
  coin?: number;
  fame?: number;
  tired?: boolean;
  fishId?: string;
  sizeCm?: number;
  weightKg?: number;
  sizeCategory?: 'small' | 'standard' | 'large' | 'giant';
  isFirstCatch?: boolean;
  isRecord?: boolean;
  weakRod?: boolean;
}

/** Small on purpose: the angler is holding the catch up right above it. */
export function FishingResultCard({
  result,
  onAgain,
  onLeave,
  onRodShop,
}: {
  result: CatchResult;
  onAgain: () => void;
  onLeave: () => void;
  onRodShop: () => void;
}) {
  const rarity = result.rarity as Rarity | undefined;
  const size =
    result.sizeCategory === 'giant' ? 'khổng lồ' : result.sizeCategory === 'large' ? 'cỡ lớn' : null;
  return (
    <section className={result.good ? 'fish-card' : 'fish-card fish-card--miss'} aria-label="Kết quả câu cá">
      <div className="fish-card-main">
        {result.fishId ? (
          <div className={`fish-card-art ${FISH_EFFECT_CLASS[result.fishId] ?? ''}`}>
            <img src={fishIcon(result.fishId, 3)} alt="" />
          </div>
        ) : null}
        <div className="fish-card-text" role="status" aria-live="polite" aria-atomic="true">
          {result.good ? (
            <p className="fish-card-tags">
              {rarity ? (
                <span>
                  <i style={{ background: RARITY_REGISTRY[rarity]?.color }} />
                  {RARITY_LABELS[rarity]}
                </span>
              ) : null}
              {result.isFirstCatch ? (
                <span className="fish-card-new">Lần đầu câu được</span>
              ) : result.isRecord ? (
                <span className="fish-card-new">Kỷ lục mới</span>
              ) : null}
            </p>
          ) : null}
          <h3>{result.title}</h3>
          {result.sizeCm ? (
            <p>
              {num(result.sizeCm)} cm · {num(result.weightKg ?? 0)} kg{size ? ` · ${size}` : ''}
            </p>
          ) : null}
          {result.body ? <p className={result.good ? 'fish-card-about' : undefined}>{result.body}</p> : null}
          {result.good ? (
            <p className="fish-card-reward">
              <span>
                <CoinIcon size={17} /> +{num(result.coin ?? 0)}
              </span>
              {result.fame ? (
                <span>
                  <Star size={16} aria-label="Danh tiếng" /> +{result.fame}
                </span>
              ) : null}
              {result.tired ? <small>Hôm nay câu nhiều rồi, thưởng ít hơn</small> : null}
            </p>
          ) : null}
        </div>
      </div>
      <div className="fish-card-actions">
        {result.weakRod ? (
          <Button variant="secondary" size="sm" onClick={onRodShop}>
            Xem cần tốt hơn
          </Button>
        ) : null}
        <Button variant="secondary" size="sm" onClick={onLeave}>
          Nghỉ <span className="kbd">Esc</span>
        </Button>
        <Button variant="primary" size="sm" onClick={onAgain}>
          Câu tiếp <span className="kbd">Space</span>
        </Button>
      </div>
    </section>
  );
}
