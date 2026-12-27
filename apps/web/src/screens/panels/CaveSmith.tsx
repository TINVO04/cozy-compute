import { CAVE_POTION, CAVE_RESOURCES, caveSaleValue, NO_ARTS } from '@cozy/game-data';
import { Coins, FlaskConical, Gem, Hammer, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { openCamp, useCave } from '../../game/cave-state';
import { play } from '../../lib/sound';
import { CoinIcon } from '../../ui/primitives';
import { useCaveTrade } from './cave-trade';
import { ForgeShelf } from './Forge';
import { SdvShopBtn, SdvShopFrame } from './SdvShopShell';

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
export type HeadTab<T extends string> = { id: T; label: string; Icon: LucideIcon };

/** Tabs in the head of a shop, for the mouse and for the arrow keys. */
export function HeadTabs<T extends string>({
  tabs,
  tab,
  name,
  label,
  onTab,
}: {
  tabs: readonly HeadTab<T>[];
  tab: T;
  /** What the ids begin with. */
  name: string;
  label: string;
  onTab: (tab: T) => void;
}) {
  return (
    <div
      className="sdv-head-tabs"
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        play('click');
        const at = tabs.findIndex((t) => t.id === tab) + (e.key === 'ArrowLeft' ? -1 : 1);
        const next = tabs[(at + tabs.length) % tabs.length]!.id;
        onTab(next);
        document.getElementById(`${name}-tab-${next}`)?.focus();
      }}
    >
      {tabs.map(({ id, label: words, Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`${name}-tab-${id}`}
          aria-selected={tab === id}
          aria-controls={`${name}-panel-${id}`}
          tabIndex={tab === id ? 0 : -1}
          className="sdv-head-tab"
          onClick={() => {
            play('click');
            onTab(id);
          }}
        >
          <Icon size={13} aria-hidden="true" /> {words}
        </button>
      ))}
    </div>
  );
}

type SmithTab = 'arms' | 'potions' | 'ores';
const TABS: readonly HeadTab<SmithTab>[] = [
  { id: 'arms', label: 'Vũ khí', Icon: Hammer },
  { id: 'potions', label: 'Bình máu', Icon: FlaskConical },
  { id: 'ores', label: 'Bán quặng', Icon: Coins },
];

/** The smith at the gate: weapons, potions, and money for ore. */
export function CaveShop() {
  const state = useCave((s) => s.snapshot);
  const [tab, setTab] = useState<SmithTab>('arms');
  const { busy, note, run } = useCaveTrade();
  if (!state) return null;
  const { account } = state;
  const worth = caveSaleValue(account.resources);
  const potions = account.potions ?? 0;
  const space = Math.max(0, CAVE_POTION.maxStack - potions);
  return (
    <SdvShopFrame
      icon={<Hammer size={16} />}
      title="Lò Rèn"
      headTabs={<HeadTabs tabs={TABS} tab={tab} name="smith" label="Việc ở lò rèn" onTab={setTab} />}
      wallets={
        <span className="sdv-wallet-pill tabular" title="Số Xu hiện có">
          <CoinIcon size={13} /> {account.coin.toLocaleString('vi-VN')} Xu
        </span>
      }
      footer={
        note ? (
          <p role="status" className={`sdv-status-note tone-${note.tone}`}>
            {note.text}
          </p>
        ) : null
      }
    >
      <div role="tabpanel" id={`smith-panel-${tab}`} aria-labelledby={`smith-tab-${tab}`} className="smith">
        {tab === 'arms' ? (
          <ForgeShelf
            inHand={account.weapon}
            owned={account.arms ?? []}
            coin={account.coin}
            busy={busy}
            temper={account.temper ?? {}}
            purse={{ resources: account.resources, essence: account.essence ?? 0 }}
            onTake={(item) => run({ action: 'buy', item })}
            arts={account.arts ?? NO_ARTS}
            onTemper={(item) => run({ action: 'temper', item })}
            onStudy={(item) => run({ action: 'study', item })}
            onKind={(kinds) => run({ action: 'arts', arts: { kinds } })}
            onSeek={(region) => openCamp('map', region)}
          />
        ) : tab === 'potions' ? (
          <div className="smith-potions">
            <span className="sdv-slot is-lg r-rare" aria-hidden="true">
              <FlaskConical size={34} color="#be123c" />
            </span>
            <div>
              <h3>{CAVE_POTION.name}</h3>
              <p>
                Trong hang bấm <kbd>H</kbd> để uống, hồi {CAVE_POTION.healAmount} máu. Mỗi bình{' '}
                {CAVE_POTION.price} Xu.
              </p>
              <ol aria-label={`Đang có ${potions} trên ${CAVE_POTION.maxStack} bình`}>
                {Array.from({ length: CAVE_POTION.maxStack }, (_, i) => (
                  <li key={i} className={i < potions ? 'is-full' : ''}>
                    <FlaskConical size={18} aria-hidden="true" />
                  </li>
                ))}
              </ol>
              <div className="smith-buttons">
                {[1, 3, space]
                  .filter((n, i, all) => n > 0 && n <= space && all.indexOf(n) === i)
                  .map((n) => (
                    <SdvShopBtn
                      key={n}
                      variant={n === space ? 'buy' : 'secondary'}
                      disabled={busy || account.coin < CAVE_POTION.price * n}
                      onClick={() => run({ action: 'buy_potion', quantity: n })}
                    >
                      {n === space ? `Mua đầy túi, ${n} bình` : `Mua ${n} bình`} ·{' '}
                      {(CAVE_POTION.price * n).toLocaleString('vi-VN')} Xu
                    </SdvShopBtn>
                  ))}
                {space ? null : <p>Túi đã đầy bình.</p>}
              </div>
            </div>
          </div>
        ) : (
          <div className="smith-ores">
            <ul>
              {CAVE_RESOURCES.map((r) => {
                const n = account.resources[r.id] ?? 0;
                return (
                  <li key={r.id} className={n ? '' : 'is-none'}>
                    <span
                      className="cave-ore-gem"
                      style={{ backgroundColor: css(r.color) }}
                      aria-hidden="true"
                    >
                      <Gem size={14} />
                    </span>
                    <strong>{r.name}</strong>
                    <span className="tabular">
                      {n} × {r.price} Xu
                    </span>
                    <b className="tabular">{(n * r.price).toLocaleString('vi-VN')} Xu</b>
                  </li>
                );
              })}
            </ul>
            <p>
              Quặng nhặt trong hang. Bán lấy Xu, hoặc giữ lại để tôi luyện vũ khí. Tinh Túy Ngọc (đang có{' '}
              {account.essence ?? 0}) không bán được, dùng để tôi luyện và luyện biến chiêu.
            </p>
            <SdvShopBtn
              block
              variant={worth ? 'reward' : 'ghost'}
              disabled={busy || !worth}
              onClick={() => run({ action: 'sell' })}
            >
              {worth ? `Bán hết quặng, nhận ${worth.toLocaleString('vi-VN')} Xu` : 'Chưa có quặng để bán'}
            </SdvShopBtn>
          </div>
        )}
      </div>
    </SdvShopFrame>
  );
}
