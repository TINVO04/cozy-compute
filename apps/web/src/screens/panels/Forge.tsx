import {
  armInHand,
  burstCost,
  CAVE_REGIONS,
  CAVE_RESOURCES,
  CAVE_WEAPONS,
  DROPS,
  GEM_ELEMENT_IDS,
  GEM_ELEMENTS,
  getCaveWeapon,
  MASTERY_KIND,
  MASTERY_MAX,
  MASTERY_STEPS,
  RARITY_LABELS,
  regionHaul,
  swordStyle,
  TEMPER_MAX,
  temperCost,
  temperPower,
  WEAPON_FAMILIES,
  weaponFamily,
  weaponTraits,
  type CaveArts,
  type CaveBag,
  type CaveResource,
  type CaveWeapon,
  type WeaponFamily,
} from '@cozy/game-data';
import { BookOpenText, Check, Gem, Hammer, Hand, Lock, MapPin } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { swordIcon } from '../../art/items';
import { play } from '../../lib/sound';
import { SdvShopBtn } from './SdvShopShell';
import './forge.css';

/** In a few words, how the weapon is fought with. */
const HOW: Record<WeaponFamily, string> = {
  sword: 'Cân bằng, dễ dùng',
  spear: 'Tầm dài, xuyên hàng',
  axe: 'Chậm, quét rộng',
  twin: 'Rất nhanh, áp sát',
  shield: 'Chắc, chịu đòn',
  staff: 'Đánh xa bằng phép',
  bow: 'Bắn xa, giữ để kéo căng',
  dagger: 'Nhanh nhất, áp sát',
  boomerang: 'Ném đi, tự quay về',
  flail: 'Vung rộng, gây choáng',
  mace: 'Nặng, hất lùi',
  whip: 'Tầm dài, kéo lại gần',
  wand: 'Tia phép nhanh, tỏa ba hướng',
};

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
/** The first region down that gives this ore. */
const FOUND_IN = Object.fromEntries(
  CAVE_RESOURCES.map((r) => [
    r.id,
    CAVE_REGIONS.find(({ region }) => regionHaul(region)[r.id] > 0)?.region ?? 1,
  ]),
) as Record<CaveResource, number>;
/** What a step of tempering brings besides the four in a hundred. */
const stepWords = (step: number) =>
  burstCost(step) < burstCost(step - 1) ? `, chỉ cần ${burstCost(step)} nội lực là đầy` : '';

type Shelf = 'mine' | 'new';

/** All weapons on the left; on the right the one that is looked at, with everything that can be done with it. */
export function ForgeShelf({
  inHand,
  owned,
  coin,
  busy,
  temper,
  purse,
  arts,
  onTake,
  onTemper,
  onStudy,
  onKind,
  onSeek,
}: {
  inHand: CaveWeapon;
  owned: readonly CaveWeapon[];
  coin: number;
  busy: boolean;
  /** How far each weapon has been tempered. */
  temper: Partial<Record<CaveWeapon, number>>;
  purse: CaveBag;
  arts: CaveArts;
  onTake: (weapon: CaveWeapon) => void;
  onTemper: (weapon: CaveWeapon) => void;
  onStudy: (weapon: CaveWeapon) => void;
  onKind: (kinds: CaveArts['kinds']) => void;
  /** Shows where to go for an ore. */
  onSeek: (region: number) => void;
}) {
  const has = (id: CaveWeapon) => id === inHand || owned.includes(id);
  const mine = CAVE_WEAPONS.filter((w) => has(w.id));
  const [shelf, setShelf] = useState<Shelf>('mine');
  const [family, setFamily] = useState<WeaponFamily | 'all'>('all');
  const [picked, setPicked] = useState<CaveWeapon>(inHand);
  const stock = shelf === 'mine' ? mine : CAVE_WEAPONS.filter((w) => !has(w.id));
  const shown = stock.filter((w) => family === 'all' || weaponFamily(w.swordItemId) === family);

  return (
    <div className="forge">
      <div className="forge-shelf">
        <div className="sdv-tabs" role="group" aria-label="Xem vũ khí">
          {(
            [
              ['mine', `Của bạn (${mine.length})`],
              ['new', `Chưa có (${CAVE_WEAPONS.length - mine.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="sdv-tab"
              aria-pressed={shelf === id}
              onClick={() => {
                play('click');
                setShelf(id);
              }}
            >
              {label}
            </button>
          ))}
          <select
            className="forge-kind"
            aria-label="Loại vũ khí"
            value={family}
            onChange={(e) => setFamily(e.target.value as WeaponFamily | 'all')}
          >
            <option value="all">Mọi loại</option>
            {(Object.entries(WEAPON_FAMILIES) as [WeaponFamily, string][]).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {shown.length ? (
          <ul className="forge-list">
            {shown.map((w) => (
              <li key={w.id}>
                <button
                  type="button"
                  className="forge-item"
                  aria-pressed={picked === w.id}
                  onClick={() => {
                    play('click');
                    setPicked(w.id);
                  }}
                >
                  <span className={`sdv-slot is-sm r-${w.rarity}`}>
                    <img src={swordIcon(w.swordItemId)} alt="" className="pixel" />
                  </span>
                  <span className="forge-item-name">
                    <strong>
                      {w.name}
                      {temper[w.id] ? ` +${temper[w.id]}` : ''}
                    </strong>
                    <small>
                      {w.id === inHand
                        ? 'Đang cầm'
                        : has(w.id)
                          ? HOW[weaponFamily(w.swordItemId)]
                          : `${w.price.toLocaleString('vi-VN')} Xu`}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sdv-empty">
            {shelf === 'new' && stock.length === 0 ? 'Bạn đã có đủ mọi vũ khí.' : 'Không có vũ khí loại này.'}
          </p>
        )}
      </div>
      <Bench
        key={picked}
        id={picked}
        inHand={inHand}
        mine={has(picked)}
        coin={coin}
        busy={busy}
        level={temper[picked] ?? 0}
        handLevel={temper[inHand] ?? 0}
        purse={purse}
        arts={arts}
        onTake={onTake}
        onTemper={onTemper}
        onStudy={onStudy}
        onKind={onKind}
        onSeek={onSeek}
      />
    </div>
  );
}

function Bench({
  id,
  inHand,
  mine,
  coin,
  busy,
  level,
  handLevel,
  purse,
  arts,
  onTake,
  onTemper,
  onStudy,
  onKind,
  onSeek,
}: {
  id: CaveWeapon;
  inHand: CaveWeapon;
  mine: boolean;
  coin: number;
  busy: boolean;
  level: number;
  handLevel: number;
  purse: CaveBag;
  arts: CaveArts;
  onTake: (weapon: CaveWeapon) => void;
  onTemper: (weapon: CaveWeapon) => void;
  onStudy: (weapon: CaveWeapon) => void;
  onKind: (kinds: CaveArts['kinds']) => void;
  onSeek: (region: number) => void;
}) {
  const w = getCaveWeapon(id);
  const { secret } = swordStyle(w.swordItemId)!;
  const damage = (n: number) => Math.round(w.damage * temperPower(n) * 10) / 10;
  const inHandDamage = Math.round(getCaveWeapon(inHand).damage * temperPower(handLevel) * 10) / 10;
  const cost = temperCost(id, level);
  const needs = cost
    ? [
        ...CAVE_RESOURCES.filter((r) => cost.resources[r.id]).map((r) => ({
          key: r.id as string,
          name: r.name as string,
          color: css(r.color),
          have: purse.resources[r.id],
          need: cost.resources[r.id],
          region: FOUND_IN[r.id],
          where: `có ở vùng ${FOUND_IN[r.id]}`,
        })),
        ...(cost.essence
          ? [
              {
                key: 'essence',
                name: 'Tinh Túy Ngọc',
                color: '#a78bfa',
                have: purse.essence,
                need: cost.essence,
                region: 1,
                where: 'có ở mọi vùng, vùng sâu nhiều hơn',
              },
            ]
          : []),
      ]
    : [];
  const missing = needs.find((n) => n.have < n.need);
  return (
    <section className="forge-bench" aria-label={w.name}>
      <header>
        <span className={`sdv-slot is-lg r-${w.rarity}`}>
          <img src={swordIcon(w.swordItemId)} alt="" className="pixel" />
        </span>
        <div>
          <h3>
            {w.name}
            {level ? ` +${level}` : ''}
          </h3>
          <p>
            {RARITY_LABELS[w.rarity]} · {HOW[weaponFamily(w.swordItemId)]}
          </p>
        </div>
        {id === inHand ? (
          <span className="forge-held">
            <Check size={14} aria-hidden="true" /> Đang cầm
          </span>
        ) : mine ? (
          <SdvShopBtn variant="equip" disabled={busy} onClick={() => onTake(id)}>
            <Hand size={14} aria-hidden="true" /> Cầm lên
          </SdvShopBtn>
        ) : (
          <SdvShopBtn
            variant={coin >= w.price ? 'buy' : 'ghost'}
            disabled={busy || coin < w.price}
            onClick={() => onTake(id)}
          >
            <Hammer size={14} aria-hidden="true" /> Rèn, {w.price.toLocaleString('vi-VN')} Xu
          </SdvShopBtn>
        )}
      </header>
      <dl className="forge-facts">
        <div>
          <dt>Sức mạnh gốc</dt>
          <dd className="tabular">
            {damage(level).toLocaleString('vi-VN')}
            {id === inHand ? null : (
              <em className={damage(level) >= inHandDamage ? 'is-up' : 'is-down'}>
                đang cầm: {inHandDamage.toLocaleString('vi-VN')}
              </em>
            )}
          </dd>
        </div>
        <div>
          <dt>Tỉ lệ chí mạng</dt>
          <dd className="tabular">{Math.round(w.critChance * 100)}%</dd>
        </div>
        <div className="is-wide">
          <dt>Điểm riêng</dt>
          <dd>{w.passiveLabel}</dd>
        </div>
        {secret ? (
          <div className="is-wide">
            <dt>Bí kíp, phím L</dt>
            <dd>{secret.name}</dd>
          </div>
        ) : null}
      </dl>
      <ul className="forge-traits" aria-label="Điểm mạnh và điểm yếu">
        {weaponTraits(id).map((t) => (
          <li key={t.id}>
            <span>{t.name}</span>
            <span className="forge-stars" role="img" aria-label={`${t.stars} trên 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <i key={n} className={n <= t.stars ? 'is-lit' : ''} />
              ))}
            </span>
            <small className="tabular">{t.words}</small>
          </li>
        ))}
      </ul>
      {!mine ? (
        <p className="forge-hint">
          <Lock size={14} aria-hidden="true" />
          {coin >= w.price
            ? 'Rèn xong là có vĩnh viễn, rồi mới tôi luyện mạnh thêm được.'
            : `Còn thiếu ${(w.price - coin).toLocaleString('vi-VN')} Xu. Bán quặng ở thẻ bên cạnh để có thêm.`}
        </p>
      ) : (
        <div className="forge-temper">
          <h4>Tôi luyện: dùng quặng để vũ khí mạnh thêm</h4>
          <ol aria-label={`Đã tôi luyện ${level} trên ${TEMPER_MAX} bậc`}>
            {Array.from({ length: TEMPER_MAX }, (_, i) => (
              <li key={i} className={i < level ? 'is-done' : i === level ? 'is-next' : ''}>
                <b>+{i + 1}</b>
                <span className="tabular">{damage(i + 1).toLocaleString('vi-VN')}</span>
              </li>
            ))}
          </ol>
          {cost ? (
            <>
              <p>
                Bậc +{level + 1}: sát thương {damage(level).toLocaleString('vi-VN')} lên{' '}
                <strong>{damage(level + 1).toLocaleString('vi-VN')}</strong>
                {stepWords(level + 1)}. Luôn thành công.
              </p>
              <ul className="forge-needs">
                {needs.map((n) => (
                  <li key={n.key} className={n.have >= n.need ? 'is-enough' : ''}>
                    <span className="cave-ore-gem" style={{ backgroundColor: n.color }} aria-hidden="true">
                      <Gem size={10} />
                    </span>
                    <span>
                      <strong>{n.name}</strong>
                      {n.have >= n.need ? null : <small>{n.where}</small>}
                    </span>
                    <b className="tabular">
                      {n.have}/{n.need}
                    </b>
                    <i aria-hidden="true">
                      <u style={{ '--share': Math.min(1, n.have / n.need) } as CSSProperties} />
                    </i>
                  </li>
                ))}
              </ul>
              {missing ? (
                <div className="forge-act">
                  <span>
                    Còn thiếu {missing.need - missing.have} {missing.name}.
                  </span>
                  <SdvShopBtn variant="secondary" onClick={() => onSeek(missing.region)}>
                    <MapPin size={14} aria-hidden="true" /> Xuống vùng {missing.region} để tìm
                  </SdvShopBtn>
                </div>
              ) : (
                <div className="forge-act">
                  <SdvShopBtn block variant="reward" disabled={busy} onClick={() => onTemper(id)}>
                    <Hammer size={14} aria-hidden="true" /> Tôi luyện lên +{level + 1}
                  </SdvShopBtn>
                </div>
              )}
            </>
          ) : (
            <p>Đã tới bậc cao nhất, không cần thêm gì nữa.</p>
          )}
        </div>
      )}
      {mine ? <Manual id={id} arts={arts} busy={busy} onStudy={onStudy} onKind={onKind} /> : null}
    </section>
  );
}

/** What manuals make of the skill of a weapon, and the kind it may then be given. */
function Manual({
  id,
  arts,
  busy,
  onStudy,
  onKind,
}: {
  id: CaveWeapon;
  arts: CaveArts;
  busy: boolean;
  onStudy: (weapon: CaveWeapon) => void;
  onKind: (kinds: CaveArts['kinds']) => void;
}) {
  const level = arts.mastery[id] ?? 0;
  const { kind } = armInHand(id, arts);
  const { secret } = swordStyle(getCaveWeapon(id).swordItemId)!;
  const next = MASTERY_STEPS[level];
  return (
    <div className="forge-temper forge-manual">
      <h4>
        Binh Pháp:{' '}
        {secret ? `nâng bí kíp ${secret.name} (phím L)` : 'nâng Khí Thịnh, đòn mạnh khi đầy nội lực'}
        <span className="tabular">
          <BookOpenText size={14} aria-hidden="true" /> {arts.manuals} quyển
        </span>
      </h4>
      <ol aria-label={`Kỹ năng bậc ${level} trên ${MASTERY_MAX}`}>
        {Array.from({ length: MASTERY_MAX }, (_, i) => (
          <li key={i} className={i < level ? 'is-done' : i === level ? 'is-next' : ''}>
            <b>Bậc {i + 1}</b>
            <span className="tabular">+{(i + 1) * 12}%</span>
          </li>
        ))}
      </ol>
      {next ? (
        <>
          <p>
            Bậc {level + 1}: {next}
          </p>
          <SdvShopBtn
            block
            variant={arts.manuals ? 'reward' : 'ghost'}
            disabled={busy || !arts.manuals}
            onClick={() => onStudy(id)}
          >
            {arts.manuals
              ? `Luyện một quyển Binh Pháp lên bậc ${level + 1}`
              : `Chưa có Binh Pháp. Mỗi lần hạ trùm có ${DROPS.manual * 100}% rơi ra`}
          </SdvShopBtn>
        </>
      ) : (
        <p>Kỹ năng đã tới bậc cao nhất.</p>
      )}
      {level >= MASTERY_KIND ? (
        <div className="forge-kinds" role="group" aria-label="Hệ nguyên tố của vũ khí">
          {GEM_ELEMENT_IDS.map((e) => (
            <button
              key={e}
              type="button"
              aria-pressed={kind === e}
              disabled={busy}
              title={GEM_ELEMENTS[e].burst}
              style={{ '--kind': GEM_ELEMENTS[e].color } as CSSProperties}
              onClick={() => {
                if (kind === e) return;
                play('pop');
                onKind({ ...arts.kinds, [id]: e });
              }}
            >
              {GEM_ELEMENTS[e].name}
            </button>
          ))}
          {kind ? (
            <small>
              {secret ? 'Bí kíp kèm' : 'Khí Thịnh kèm'}: {GEM_ELEMENTS[kind].burst}
            </small>
          ) : (
            <small>Chọn một hệ, đổi lúc nào cũng được.</small>
          )}
        </div>
      ) : null}
    </div>
  );
}
