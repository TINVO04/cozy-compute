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
  type PersonTint,
} from '@cozy/game-data';
import './person.css';

const BUILDS: [PersonBuild, string][] = [
  ['nu', 'Nữ'],
  ['nam', 'Nam'],
];
const TINTS: [PersonTint, string][] = [
  ['hair', 'Màu tóc'],
  ['eyes', 'Màu mắt'],
  ['skin', 'Màu da'],
];

/** Everything a player can choose about their character. Holds no state: the look goes in and comes out. */
export function PersonEditor({
  look,
  onChange,
  near,
  onNear,
}: {
  look: PersonLook;
  onChange: (look: PersonLook) => void;
  near: boolean;
  onNear: (near: boolean) => void;
}) {
  const set = (part: Partial<PersonLook>) => onChange({ ...look, ...part });
  const shape = (face: FaceShape) => set({ face });
  return (
    <div className="person-editor">
      <div role="group" aria-label="Cơ thể">
        <span>Cơ thể</span>
        {BUILDS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={look.build === id}
            onClick={() => {
              if (look.build === id) return;
              const fresh = starterPerson(id);
              set({ build: id, hair: fresh.hair, wear: fresh.wear });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Kiểu tóc">
        <span>Kiểu tóc</span>
        {PERSON_HAIR.map((h) => (
          <button
            key={h.id}
            type="button"
            aria-pressed={look.hair === h.id}
            onClick={() => set({ hair: h.id })}
          >
            {h.name}
          </button>
        ))}
      </div>
      {TINTS.map(([what, label]) => (
        <div key={what} role="group" aria-label={label}>
          <span>{label}</span>
          <button
            type="button"
            aria-pressed={look.colors[what] === null}
            onClick={() => set({ colors: { ...look.colors, [what]: null } })}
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
              onClick={() => set({ colors: { ...look.colors, [what]: i } })}
            />
          ))}
        </div>
      ))}
      <div role="group" aria-label="Quần áo">
        <span>Quần áo</span>
        {PERSON_WEAR.filter((w) => w.build === look.build).map((w) => (
          <button
            key={w.id}
            type="button"
            aria-pressed={look.wear.includes(w.id)}
            onClick={() => set({ wear: dressed(look.build, changeWear(look.wear, w.id)) })}
          >
            {w.name}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Khuôn mặt">
        <span>Khuôn mặt</span>
        <button type="button" aria-pressed={near} onClick={() => onNear(!near)}>
          Nhìn gần
        </button>
        <button
          type="button"
          onClick={() =>
            shape(
              Object.fromEntries(
                FACE_SLIDERS.map((f) => [f.id, Math.round(Math.random() * 14 - 7) / 10]),
              ) as FaceShape,
            )
          }
        >
          Ngẫu nhiên
        </button>
        <button type="button" onClick={() => shape({ ...PLAIN_FACE })}>
          Về mặc định
        </button>
      </div>
      <div className="person-face">
        {FACE_SLIDERS.map((f) => (
          <label key={f.id}>
            {f.name}
            <input
              type="range"
              min={-1}
              max={1}
              step={0.1}
              value={look.face[f.id]}
              onChange={(e) => shape({ ...look.face, [f.id]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
