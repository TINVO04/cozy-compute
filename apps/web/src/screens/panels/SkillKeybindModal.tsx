import { ART_SKILLS, type ArtSkill } from '@cozy/game-data';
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
  set,
  onClose,
}: {
  open: boolean;
  /** What lies on the four keys just now. */
  set: readonly ArtSkill[];
  onClose: () => void;
}) {
  const skillKeybinds = useUi((s) => s.skillKeybinds);
  const setSkillKeybind = useUi((s) => s.setSkillKeybind);
  const applyPreset = useUi((s) => s.applySkillKeybindPreset);

  const [listening, setListening] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setListening(null);
      return;
    }
    useUi.getState().incModalCount();
    const prevFocus = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLButtonElement>('.kb-preset-btn')?.focus();
    return () => {
      useUi.getState().decModalCount();
      prevFocus?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (listening !== null) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setListening(null);
          return;
        }
        const key = normalizeSkillKeyInput(e.key, e.code);
        if (key) {
          setSkillKeybind(listening, key);
          setListening(null);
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
  }, [open, listening, setSkillKeybind, onClose]);

  if (!open) return null;

  const preset = detectSkillPreset(skillKeybinds);
  const boundWasd = (['W', 'A', 'S', 'D'] as const).filter((k: WasdKey) => skillKeybinds.includes(k));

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
            <p>Chọn sẵn một bộ, hoặc bấm vào từng ô rồi nhấn phím muốn dùng.</p>
          </div>
          <button type="button" className="kb-close" onClick={onClose}>
            Đóng · Esc
          </button>
        </div>

        <div className="kb-presets" role="group" aria-label="Bộ phím nhanh">
          <span className="kb-preset-label">Bộ phím nhanh:</span>
          <button
            type="button"
            className={`kb-preset-btn ${preset === 'qwer' ? 'is-active' : ''}`}
            aria-pressed={preset === 'qwer'}
            onClick={() => {
              setListening(null);
              applyPreset('qwer');
            }}
          >
            Q W E R (đi bằng chuột phải)
          </button>
          <button
            type="button"
            className={`kb-preset-btn ${preset === 'default' ? 'is-active' : ''}`}
            aria-pressed={preset === 'default'}
            onClick={() => {
              setListening(null);
              applyPreset('default');
            }}
          >
            1 2 3 4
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
          {set.map((id, slot) => {
            const skill = ART_SKILLS.find((s) => s.id === id)!;
            const isListening = listening === slot;
            const currentKey = skillKeybinds[slot];
            return (
              <div className="kb-row" key={id}>
                <div className="kb-skill-info">
                  <span
                    className="kb-skill-dot"
                    style={{ '--kb-color': hexColor(skill.color) } as CSSProperties}
                    aria-hidden="true"
                  />
                  <div className="kb-skill-text">
                    <strong>{skill.name}</strong>
                    <span>Hồi sau {skill.cooldown / 1000} giây</span>
                  </div>
                </div>
                <button
                  type="button"
                  className={`kb-key-btn ${isListening ? 'is-listening' : ''}`}
                  aria-label={`Đổi phím chiêu ${skill.name}, hiện tại ${currentKey}`}
                  onClick={() => setListening(isListening ? null : slot)}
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
