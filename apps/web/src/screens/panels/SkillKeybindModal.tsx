import { MARTIAL_SKILLS, type MartialSkillId } from '@cozy/game-data';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { detectSkillPreset, normalizeSkillKeyInput, type WasdKey } from '../../lib/skill-keybinds';
import { useUi } from '../../lib/store';
import './skill-keybinds.css';

function hexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export function SkillKeybindModal({
  open,
  mode,
  onClose,
}: {
  open: boolean;
  mode: 'martial' | 'cave';
  onClose: () => void;
}) {
  const skillKeybinds = useUi((s) => s.skillKeybinds);
  const setSkillKeybind = useUi((s) => s.setSkillKeybind);
  const applyPreset = useUi((s) => s.applySkillKeybindPreset);

  const [listeningId, setListeningId] = useState<MartialSkillId | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setListeningId(null);
      return;
    }
    const prevFocus = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLButtonElement>('.kb-preset-btn')?.focus();
    return () => {
      prevFocus?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (listeningId) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setListeningId(null);
          return;
        }
        const key = normalizeSkillKeyInput(e.key, e.code);
        if (key) {
          setSkillKeybind(listeningId, key);
          setListeningId(null);
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, listeningId, setSkillKeybind, onClose]);

  if (!open) return null;

  const skills = mode === 'cave' ? MARTIAL_SKILLS.slice(0, 5) : MARTIAL_SKILLS;
  const preset = detectSkillPreset(skillKeybinds);
  const boundWasd = (['W', 'A', 'S', 'D'] as const).filter((k: WasdKey) =>
    skills.some((s) => skillKeybinds[s.id] === k),
  );

  return createPortal(
    <div
      className="kb-backdrop backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="kb-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Tùy chỉnh phím dùng chiêu"
      >
        <div className="kb-head">
          <div>
            <h2>Tùy chỉnh phím dùng chiêu</h2>
            <p>
              Chọn bộ phím nhanh <strong>QWERASD</strong> hoặc bấm vào từng ô để tự gán phím (tự đổi chỗ nếu
              trùng).
            </p>
          </div>
          <button type="button" className="kb-close" onClick={onClose}>
            Đóng · Esc
          </button>
        </div>

        <div className="kb-presets" role="group" aria-label="Bộ phím nhanh">
          <span className="kb-preset-label">Bộ phím nhanh:</span>
          <button
            type="button"
            className={`kb-preset-btn ${preset === 'qwerasd' ? 'is-active' : ''}`}
            aria-pressed={preset === 'qwerasd'}
            onClick={() => {
              setListeningId(null);
              applyPreset('qwerasd');
            }}
          >
            {mode === 'cave' ? 'Q W E R A (Chuột phải)' : 'Q W E R A S D F (Chuột phải)'}
          </button>
          <button
            type="button"
            className={`kb-preset-btn ${preset === 'default' ? 'is-active' : ''}`}
            aria-pressed={preset === 'default'}
            onClick={() => {
              setListeningId(null);
              applyPreset('default');
            }}
          >
            {mode === 'cave' ? 'Mặc định (1–5)' : 'Mặc định (1–8)'}
          </button>
        </div>

        {boundWasd.length > 0 ? (
          <div className="kb-tip" role="status">
            Phím <strong>{boundWasd.join(', ')}</strong> đang gán cho chiêu thức nên sẽ ưu tiên tung chiêu khi
            chiến đấu. Bạn di chuyển bằng <strong>chuột phải</strong> hoặc{' '}
            <strong>phím mũi tên (↑ ↓ ← →)</strong>.
          </div>
        ) : null}

        <div className="kb-grid">
          {skills.map((skill) => {
            const isListening = listeningId === skill.id;
            const currentKey = skillKeybinds[skill.id];
            return (
              <div className="kb-row" key={skill.id}>
                <div className="kb-skill-info">
                  <span
                    className="kb-skill-dot"
                    style={{ '--kb-color': hexColor(skill.color) } as CSSProperties}
                    aria-hidden="true"
                  />
                  <div className="kb-skill-text">
                    <strong>{skill.name}</strong>
                    <span>{skill.energy > 0 ? `${skill.energy} nội lực` : 'Miễn nội lực'}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className={`kb-key-btn ${isListening ? 'is-listening' : ''}`}
                  aria-label={`Đổi phím chiêu ${skill.name}, hiện tại ${currentKey}`}
                  onClick={() => setListeningId(isListening ? null : skill.id)}
                >
                  {isListening ? 'Nhấn phím…' : currentKey}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
