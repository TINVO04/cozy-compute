import {
  ABYSS_FROM_FLOOR,
  ART_LEVELS,
  ART_SKILLS,
  ART_SLOTS,
  artHaste,
  artPower,
  CAVE_SEALS,
  DROPS,
  FORM_COST,
  guardianName,
  guardianOfArt,
  NO_ARTS,
  SEAL_SLOTS,
  sealLevel,
  SKILL_FORMS,
  SOUL_IDS,
  SOUL_TIME,
  SOULS,
  type SoulId,
  type ArtsChoice,
  type ArtSkill,
  type CaveArts,
  type CaveSnapshot,
  type MartialSkillId,
} from '@cozy/game-data';
import {
  Check,
  ChevronsRight,
  CloudHail,
  Flower2,
  Footprints,
  Gem,
  HeartPulse,
  Lock,
  Shield,
  Sword,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { guardianFace } from '../../art/cave-view';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { SdvShopBtn } from './SdvShopShell';
import './arts.css';

export const SKILL_ICONS: Record<MartialSkillId, LucideIcon> = {
  slash: Sword,
  wave: Waves,
  spin: Flower2,
  guard: Shield,
  bolt: ChevronsRight,
  rain: CloudHail,
  step: Footprints,
  heal: HeartPulse,
};
/** A chance too small for whole numbers. */
export const rarely = (share: number): string =>
  `${(share * 100).toLocaleString('vi-VN', { maximumSignificantDigits: 2 })}%`;
/** What a soul looks like, from the front. */
export const soulFace = (id: SoulId): string => `/souls/${id}.webp`;
const tint = (color: number) => ({ '--art': `#${color.toString(16).padStart(6, '0')}` }) as CSSProperties;
const skillOf = (id: ArtSkill) => ART_SKILLS.find((s) => s.id === id)!;

/** Four places, and what may go into them. Pressing a technique puts it into the place that is chosen. */
export function SkillSet({
  set,
  known,
  picked,
  onPick,
  onSet,
  disabled = false,
}: {
  set: readonly ArtSkill[];
  /** How good each of them is, where one has to have found them first; in the ring all are lent. */
  known?: CaveArts['known'];
  /** The technique that is looked at. */
  picked: ArtSkill;
  onPick: (id: ArtSkill) => void;
  onSet: (set: ArtSkill[]) => void;
  disabled?: boolean;
}) {
  const keys = useUi((s) => s.skillKeybinds);
  const slot = set.indexOf(picked);
  /** Which place gives way: none as long as nobody has asked for it. */
  const [open, setOpen] = useState(false);
  const put = (at: number) => {
    const next = [...set];
    // Whoever is there already only changes places.
    if (slot >= 0 && next[at]) next[slot] = next[at];
    next[at] = picked;
    setOpen(false);
    play('pop');
    onSet(next);
  };
  const { name, description, cooldown, energy, color } = skillOf(picked);
  const level = known ? (known[picked] ?? 0) : 1;
  /** With a place to spare nobody has to give way. */
  const free = set.length < ART_SLOTS;
  return (
    <div className="arts-set">
      <ol aria-label="Bốn chiêu mang theo">
        {set.map((id, i) => {
          const { name: words, color: hue } = skillOf(id);
          const Icon = SKILL_ICONS[id];
          return (
            <li key={id}>
              <button
                type="button"
                style={tint(hue)}
                className={open ? 'is-open' : ''}
                aria-pressed={!open && id === picked}
                disabled={disabled}
                aria-label={
                  open ? `Đặt ${name} vào phím ${keys[i]}, thay ${words}` : `Phím ${keys[i]}: ${words}`
                }
                onClick={() => {
                  if (open) return put(i);
                  play('click');
                  onPick(id);
                }}
              >
                <kbd>{keys[i]}</kbd>
                <Icon size={26} aria-hidden="true" />
                <span>{words}</span>
              </button>
            </li>
          );
        })}
        {Array.from({ length: ART_SLOTS - set.length }, (_, i) => (
          <li key={`free-${i}`} className="arts-free">
            <kbd>{keys[set.length + i]}</kbd>
            <span>Ô trống</span>
          </li>
        ))}
      </ol>
      <div className="arts-spare" role="group" aria-label="Chiêu chưa mang theo">
        <span>{known ? 'Còn lại:' : 'Chưa mang:'}</span>
        {ART_SKILLS.filter((s) => !set.includes(s.id)).map((s) => {
          const Icon = SKILL_ICONS[s.id];
          return (
            <button
              key={s.id}
              type="button"
              style={tint(s.color)}
              className={known && !known[s.id] ? 'is-unknown' : ''}
              aria-pressed={picked === s.id}
              onClick={() => {
                play('click');
                setOpen(false);
                onPick(s.id);
              }}
            >
              {known && !known[s.id] ? (
                <Lock size={15} aria-label="Chưa có ấn" />
              ) : (
                <Icon size={18} aria-hidden="true" />
              )}{' '}
              {s.name}
            </button>
          );
        })}
      </div>
      <div className="arts-one" style={tint(color)}>
        <div>
          <h4>
            {name}
            {known && level ? <ArtLevel level={level} /> : null}
          </h4>
          <p>{description}</p>
          <small>
            {known
              ? level
                ? `Tốn ${energy} nội lực · hồi sau ${Math.round(cooldown * artHaste(level)) / 1000} giây${level > 1 ? ` · mạnh thêm ${Math.round((artPower(level) - 1) * 100)}%` : ''}`
                : `${guardianName(guardianOfArt(picked))} giữ ấn này, mỗi lần hạ có ${DROPS.art * 100}% rơi ra`
              : `Hồi sau ${cooldown / 1000} giây`}
          </small>
        </div>
        {level ? (
          <SdvShopBtn
            variant={slot < 0 ? 'buy' : 'secondary'}
            disabled={disabled || (slot >= 0 && set.length < 2)}
            onClick={() => {
              if (slot < 0 && free) return put(set.length);
              play('click');
              setOpen((v) => !v);
            }}
          >
            {open ? 'Thôi' : slot < 0 ? 'Mang theo' : 'Đổi chỗ'}
          </SdvShopBtn>
        ) : null}
      </div>
      {open ? (
        <p className="arts-hint" role="status">
          Chọn một ô ở trên để đặt {name} vào.
        </p>
      ) : null}
    </div>
  );
}

/** How far a technique has come: one dot for each seal that went into it. */
function ArtLevel({ level }: { level: number }) {
  return (
    <span className="arts-level" role="img" aria-label={`Bậc ${level} trên ${ART_LEVELS}`}>
      {Array.from({ length: ART_LEVELS }, (_, i) => (
        <i key={i} className={i < level ? 'is-lit' : ''} />
      ))}
    </span>
  );
}

/** What somebody makes of themselves: techniques, how each is meant, and the seals of those they have beaten. */
export function ArtsBoard({
  state,
  busy,
  onChoose,
  onLearn,
}: {
  state: CaveSnapshot;
  busy: boolean;
  onChoose: (arts: Partial<ArtsChoice>) => void;
  onLearn: (form: string) => void;
}) {
  const arts: CaveArts = state.account.arts ?? NO_ARTS;
  const [picked, setPicked] = useState<ArtSkill>(arts.set[0] ?? 'wave');
  const owns = Boolean(arts.known[picked]);
  const found = Object.keys(arts.known).length;
  const essence = state.account.essence ?? 0;
  const inUse = arts.form[picked];
  const sealed = state.account.highestFloor < ABYSS_FROM_FLOOR;
  return (
    <div className="arts">
      <section aria-label="Bộ chiêu">
        <h3>
          Chiêu mang theo
          <span className="tabular">
            Đã có {found}/{ART_SKILLS.length} ấn chiêu
          </span>
        </h3>
        {found ? null : (
          <p className="arts-hint">
            Chưa có chiêu nào. Mỗi lần hạ trùm có {DROPS.art * 100}% rơi ấn chiêu của trùm đó; ấn trùng thì
            chiêu lên bậc.
          </p>
        )}
        <SkillSet
          known={arts.known}
          set={arts.set}
          picked={picked}
          onPick={setPicked}
          onSet={(set) => onChoose({ set })}
          disabled={busy}
        />
        <h3>
          Biến chiêu của {skillOf(picked).name}
          <span className="tabular">
            <Gem size={13} aria-hidden="true" /> {essence} Tinh Túy
          </span>
        </h3>
        <div className="arts-forms">
          {(['a', 'b'] as const).map((side) => {
            const form = SKILL_FORMS[picked][side];
            const key = `${picked}:${side}`;
            const known = arts.forms.includes(key);
            const poor = !known && essence < FORM_COST;
            const on = inUse === side;
            return (
              <article key={side} className={on ? 'is-on' : ''}>
                <h4>{form.name}</h4>
                <p>{form.text}</p>
                <SdvShopBtn
                  block
                  variant={on ? 'ghost' : known ? 'secondary' : 'buy'}
                  disabled={busy || !owns || poor}
                  onClick={() => {
                    if (!known) return onLearn(key);
                    const { [picked]: _was, ...others } = arts.form;
                    onChoose({ form: on ? others : { ...others, [picked]: side } });
                  }}
                >
                  {on
                    ? 'Đang dùng, bấm để bỏ'
                    : !owns
                      ? 'Chưa có ấn'
                      : known
                        ? 'Dùng biến chiêu này'
                        : poor
                          ? `Cần ${FORM_COST} Tinh Túy`
                          : `Luyện, ${FORM_COST} Tinh Túy`}
                </SdvShopBtn>
              </article>
            );
          })}
        </div>
      </section>
      <div className="arts-column">
        <section aria-label="Hóa thân">
          <h3>
            Hóa thân
            <span className="tabular">
              Đã có {arts.souls.length}/{SOUL_IDS.length} Tâm Hồn
            </span>
          </h3>
          <p className="arts-hint">
            Dưới hang, đầy nội lực thì bấm V. Kéo dài {SOUL_TIME.lasts / 1000} giây, hạ quái thì lâu hơn. Nghỉ{' '}
            {SOUL_TIME.rests / 1000} giây. Trùm nào cũng có thể rơi, {rarely(DROPS.soul)} mỗi lần hạ, trùm thế
            giới {rarely(DROPS.soul * DROPS.world)}.
          </p>
          <ul className="arts-souls">
            {SOUL_IDS.map((id) => {
              const soul = SOULS[id];
              const owned = arts.souls.includes(id);
              const on = arts.soul === id;
              return (
                <li key={id} style={tint(soul.color)} className={owned ? (on ? 'is-on' : '') : 'is-none'}>
                  <span className="arts-soul-face" aria-hidden="true">
                    <img src={soulFace(id)} alt="" />
                    {owned ? null : <Lock size={16} />}
                  </span>
                  <div>
                    <h4>{soul.name}</h4>
                    <p>{soul.text}</p>
                    {owned ? (
                      <SdvShopBtn
                        variant={on ? 'ghost' : 'secondary'}
                        disabled={busy || on}
                        onClick={() => onChoose({ soul: id })}
                      >
                        {on ? 'Đang chọn' : 'Chọn'}
                      </SdvShopBtn>
                    ) : null}
                  </div>
                  <details>
                    <summary>Nội tại và chiêu</summary>
                    <dl>
                      {soul.passives.map((p) => (
                        <div key={p.name}>
                          <dt>{p.name}</dt>
                          <dd>{p.text}</dd>
                        </div>
                      ))}
                      <div>
                        <dt>
                          <kbd>L</kbd> {soul.ultimate.name}
                        </dt>
                        <dd>{soul.ultimate.text} Lần đầu miễn phí, sau đó cần đầy nội lực.</dd>
                      </div>
                      <div>
                        <dt>
                          <kbd>V</kbd> {soul.grand.name}
                        </dt>
                        <dd>{soul.grand.text} Mỗi lần hóa thân dùng một lần.</dd>
                      </div>
                    </dl>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
        <section aria-label="Ấn trùm">
          <h3>
            Ấn trùm
            <span className="tabular">
              Đang đeo {arts.seals.length}/{SEAL_SLOTS}
            </span>
          </h3>
          <p className="arts-hint">
            {sealed
              ? 'Hạ trùm vùng cuối thì Vực mở ra. Trùm ở Vực giữ những chiếc ấn này.'
              : 'Hạ trùm ở Vực 1 để lấy ấn. Vực 3 và Vực 5 làm ấn lên cấp.'}
          </p>
          <ul className="arts-seals">
            {CAVE_SEALS.map((seal) => {
              const level = sealLevel(arts.depth[seal.region] ?? 0);
              const worn = arts.seals.includes(seal.region);
              const full = !worn && arts.seals.length >= SEAL_SLOTS;
              return (
                <li key={seal.region}>
                  <button
                    type="button"
                    style={tint(seal.color)}
                    className={level && full ? 'is-full' : ''}
                    aria-pressed={worn}
                    disabled={busy || !level || full}
                    onClick={() =>
                      onChoose({
                        seals: worn
                          ? arts.seals.filter((r) => r !== seal.region)
                          : [...arts.seals, seal.region],
                      })
                    }
                  >
                    <span className={`arts-seal ${level ? '' : 'is-none'}`} aria-hidden="true">
                      <img src={guardianFace(seal.region)} alt="" className="pixel" />
                      {level ? null : <Lock size={14} />}
                    </span>
                    <span>
                      <strong>
                        {seal.name}
                        {level ? ` · cấp ${level}` : ''}
                        {worn ? <Check size={14} aria-label="Đang đeo" /> : null}
                      </strong>
                      <small>
                        {seal.text(seal.values[Math.max(0, level - 1)]!)}
                        {level ? '' : ` ${guardianName(seal.region)} giữ.`}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
