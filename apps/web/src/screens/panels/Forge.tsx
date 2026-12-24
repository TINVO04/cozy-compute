import {
  CAVE_WEAPONS,
  RARITY_LABELS,
  WEAPON_FAMILIES,
  swordHit,
  swordStyle,
  weaponFamily,
  type CaveWeapon,
  type WeaponFamily,
} from '@cozy/game-data';
import { useState } from 'react';
import { swordIcon } from '../../art/items';
import { play } from '../../lib/sound';
import { SdvShopBtn } from './SdvShopShell';

type Filter = WeaponFamily | 'all' | 'mine';
const FILTERS: readonly (readonly [Filter, string])[] = [
  ['all', 'Tất cả'],
  ['mine', 'Đã có'],
  ...(Object.entries(WEAPON_FAMILIES) as [WeaponFamily, string][]),
];
/** In one word or two, how the weapon is fought with. */
const HOW: Record<WeaponFamily, string> = {
  sword: 'Cân bằng',
  spear: 'Tầm dài, xuyên hàng',
  axe: 'Chậm, quét rộng',
  twin: 'Rất nhanh, áp sát',
  shield: 'Chắc, chịu đòn',
  staff: 'Đánh xa bằng phép',
  bow: 'Bắn xa, nấp sau trụ',
};

/** The weapons of the forge, by kind. */
export function ForgeShelf({
  inHand,
  owned,
  coin,
  busy,
  onTake,
}: {
  inHand: CaveWeapon;
  owned: readonly CaveWeapon[];
  coin: number;
  busy: boolean;
  onTake: (weapon: CaveWeapon) => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const has = (id: CaveWeapon) => id === inHand || owned.includes(id);
  const shown = CAVE_WEAPONS.filter(
    (w) => filter === 'all' || (filter === 'mine' ? has(w.id) : weaponFamily(w.swordItemId) === filter),
  );
  return (
    <>
      <div className="sdv-section-label">
        <span>Lò rèn · {CAVE_WEAPONS.length} vũ khí</span>
        <span>
          Đã có {CAVE_WEAPONS.filter((w) => has(w.id)).length}/{CAVE_WEAPONS.length}
        </span>
      </div>
      <div className="sdv-tabs" role="group" aria-label="Lọc theo loại vũ khí">
        {FILTERS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="sdv-tab"
            aria-pressed={filter === id}
            onClick={() => {
              play('click');
              setFilter(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="sdv-grid-2">
        {shown.map((w) => {
          const equipped = w.id === inHand;
          const mine = has(w.id);
          const affordable = coin >= w.price;
          const style = swordStyle(w.swordItemId)!;
          const heavy = swordHit(w.swordItemId, style.heavy);
          return (
            <article key={w.id} className={`sdv-tile ${equipped ? 'is-equipped' : mine ? 'is-owned' : ''}`}>
              <div className={`sdv-slot is-sm r-${w.rarity}`}>
                <img src={swordIcon(w.swordItemId)} alt="" className="pixel" />
              </div>
              <div className="sdv-tile-body">
                <div className="sdv-row-title">
                  <span>{w.name}</span>
                  <span className="sdv-tag is-neutral">{RARITY_LABELS[w.rarity]}</span>
                </div>
                <div className="sdv-tags">
                  <span className="sdv-tag is-gold">{w.damage} sát thương</span>
                  <span className="sdv-tag is-epic">{Math.round(w.critChance * 100)}% chí mạng</span>
                  <span
                    className="sdv-tag is-sky"
                    title={heavy ? `Đòn mạnh với tới ${heavy.reach} bước` : ''}
                  >
                    {HOW[weaponFamily(w.swordItemId)]}
                  </span>
                </div>
                <p className="sdv-row-desc">{w.passiveLabel}</p>
                {style.secret ? (
                  <p className="sdv-row-desc">
                    <strong>Bí kíp (L):</strong> {style.secret.name}
                  </p>
                ) : null}
                <div className="sdv-tile-foot">
                  <SdvShopBtn
                    size="xs"
                    block
                    variant={equipped ? 'ghost' : mine ? 'equip' : affordable ? 'buy' : 'ghost'}
                    disabled={busy || equipped || (!mine && !affordable)}
                    onClick={() => onTake(w.id)}
                  >
                    {equipped
                      ? '✓ Đang cầm'
                      : mine
                        ? 'Cầm lên'
                        : `Rèn · ${w.price.toLocaleString('vi-VN')} Xu`}
                  </SdvShopBtn>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
