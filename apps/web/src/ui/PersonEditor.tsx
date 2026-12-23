import {
  changeWear,
  dressed,
  FACE_SLIDERS,
  PERSON_COLORS,
  PERSON_HAIR,
  PERSON_WEAR,
  PLAIN_FACE,
  starterPerson,
  type FaceShape,
  type PersonBuild,
  type PersonLook,
  type PersonSlot,
  type PersonTint,
} from '@cozy/game-data';
import { Check, Dices, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import './person.css';

const BUILDS: [PersonBuild, string][] = [
  ['nu', 'Nữ'],
  ['nam', 'Nam'],
];
const WEAR: [string, (slots: readonly PersonSlot[]) => boolean][] = [
  ['Áo', (s) => s.length === 1 && s[0] === 'ao'],
  ['Quần & chân váy', (s) => s.length === 1 && s[0] === 'quan'],
  ['Váy liền', (s) => s.length > 1],
  ['Giày', (s) => s[0] === 'giay'],
];
type Slider = (typeof FACE_SLIDERS)[number]['id'];
const FACE: [string, [Slider, string, string][]][] = [
  [
    'Mắt',
    [
      ['eyeSize', 'Nhỏ', 'To'],
      ['eyeGap', 'Gần', 'Xa'],
      ['eyeTilt', 'Cụp', 'Xếch'],
      ['eyeHeight', 'Thấp', 'Cao'],
    ],
  ],
  [
    'Mũi & miệng',
    [
      ['nose', 'Thấp', 'Cao'],
      ['mouthWidth', 'Hẹp', 'Rộng'],
      ['mouthHeight', 'Thấp', 'Cao'],
    ],
  ],
  [
    'Dáng mặt',
    [
      ['jaw', 'Thon', 'Vuông'],
      ['chin', 'Ngắn', 'Dài'],
    ],
  ],
];

/** A picture to pick. The check mark keeps the choice clear without relying on colour. */
export function PickCard({
  picture,
  name,
  picked,
  disabled,
  onPick,
}: {
  picture: ReactNode;
  name: string;
  picked: boolean;
  disabled?: boolean;
  onPick: () => void;
}) {
  return (
    <button type="button" className="pick-card" aria-pressed={picked} disabled={disabled} onClick={onPick}>
      <span className="pick-picture">{picture}</span>
      <span className="pick-name">{name}</span>
      {picked ? <Check className="pick-check" size={14} strokeWidth={3} aria-hidden="true" /> : null}
    </button>
  );
}
const photo = (file: string) => (
  <img src={`/anime3d/anh/${file}.webp`} alt="" width={84} height={84} loading="lazy" />
);

interface Editing {
  look: PersonLook;
  onChange: (look: PersonLook) => void;
}

function Tint({ what, label, look, onChange }: Editing & { what: PersonTint; label: string }) {
  const pick = (i: number | null) => onChange({ ...look, colors: { ...look.colors, [what]: i } });
  return (
    <section role="group" aria-label={label}>
      <h4>{label}</h4>
      <div className="person-row">
        <button
          type="button"
          className="person-chip"
          aria-pressed={look.colors[what] === null}
          onClick={() => pick(null)}
        >
          Gốc
        </button>
        {PERSON_COLORS[what].map((hex, i) => (
          <button
            key={hex}
            type="button"
            className="person-swatch"
            aria-label={`${label} ${i + 1}`}
            aria-pressed={look.colors[what] === i}
            style={{ background: hex }}
            onClick={() => pick(i)}
          />
        ))}
      </div>
    </section>
  );
}

export function PersonHairTab({ look, onChange }: Editing) {
  return (
    <div className="person-editor">
      <section role="group" aria-label="Cơ thể">
        <h4>Cơ thể</h4>
        <div className="person-row">
          {BUILDS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="person-chip"
              aria-pressed={look.build === id}
              onClick={() => {
                if (look.build === id) return;
                const fresh = starterPerson(id);
                onChange({ ...look, build: id, hair: fresh.hair, wear: fresh.wear });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
      <section role="group" aria-label="Kiểu tóc">
        <h4>Kiểu tóc</h4>
        <div className="pick-grid">
          {PERSON_HAIR.map((h) => (
            <PickCard
              key={h.id}
              name={h.name}
              picture={photo(`toc-${h.id}`)}
              picked={look.hair === h.id}
              onPick={() => onChange({ ...look, hair: h.id })}
            />
          ))}
        </div>
      </section>
      <div className="person-pair">
        <Tint what="hair" label="Màu tóc" look={look} onChange={onChange} />
        <Tint what="skin" label="Màu da" look={look} onChange={onChange} />
      </div>
    </div>
  );
}

export function PersonFaceTab({ look, onChange }: Editing) {
  const shape = (face: FaceShape) => onChange({ ...look, face });
  return (
    <div className="person-editor">
      <Tint what="eyes" label="Màu mắt" look={look} onChange={onChange} />
      {FACE.map(([group, sliders]) => (
        <section key={group} role="group" aria-label={group}>
          <h4>{group}</h4>
          <div className="person-face">
            {sliders.map(([id, low, high]) => (
              <label key={id}>
                {FACE_SLIDERS.find((f) => f.id === id)!.name}
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.1}
                  value={look.face[id]}
                  onChange={(e) => shape({ ...look.face, [id]: Number(e.target.value) })}
                />
                <span aria-hidden="true">
                  <i>{low}</i>
                  <i>{high}</i>
                </span>
              </label>
            ))}
          </div>
        </section>
      ))}
      <div className="person-row">
        <button
          type="button"
          className="person-chip"
          onClick={() =>
            shape(
              Object.fromEntries(
                FACE_SLIDERS.map((f) => [f.id, Math.round(Math.random() * 14 - 7) / 10]),
              ) as FaceShape,
            )
          }
        >
          <Dices size={15} aria-hidden="true" /> Ngẫu nhiên
        </button>
        <button type="button" className="person-chip" onClick={() => shape({ ...PLAIN_FACE })}>
          <RotateCcw size={14} aria-hidden="true" /> Mặt gốc
        </button>
      </div>
    </div>
  );
}

export function PersonWearTab({ look, onChange }: Editing) {
  const fits = PERSON_WEAR.filter((w) => w.build === look.build);
  return (
    <div className="person-editor">
      {WEAR.map(([title, belongs]) => {
        const items = fits.filter((w) => belongs(w.slots));
        return items.length ? (
          <section key={title} role="group" aria-label={title}>
            <h4>{title}</h4>
            <div className="pick-grid">
              {items.map((w) => (
                <PickCard
                  key={w.id}
                  name={w.name}
                  picture={photo(`do-${w.id}`)}
                  picked={look.wear.includes(w.id)}
                  onPick={() => onChange({ ...look, wear: dressed(look.build, changeWear(look.wear, w.id)) })}
                />
              ))}
            </div>
          </section>
        ) : null;
      })}
    </div>
  );
}

export interface PersonTab {
  id: string;
  label: string;
  icon: ReactNode;
}
/** Tabs of the wardrobe; arrow keys move between them. */
export function PersonTabs({
  tabs,
  tab,
  onTab,
}: {
  tabs: PersonTab[];
  tab: string;
  onTab: (id: string) => void;
}) {
  return (
    <div className="person-tabs" role="tablist" aria-label="Phần cần chỉnh">
      {tabs.map((t, i) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`person-tab-${t.id}`}
          aria-selected={tab === t.id}
          aria-controls="person-tab-panel"
          tabIndex={tab === t.id ? 0 : -1}
          onClick={() => onTab(t.id)}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            e.stopPropagation();
            onTab(tabs[(i + step + tabs.length) % tabs.length]!.id);
            const next = (i + step + tabs.length) % tabs.length;
            (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
          }}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}
