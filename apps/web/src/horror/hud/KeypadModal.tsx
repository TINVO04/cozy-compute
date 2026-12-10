import { useEffect, useState } from 'react';
import { Delete, Lock, X } from 'lucide-react';
import type { HorrorKeypadResultEvent } from '../net-horror';

export function KeypadModal({
  lockoutRemainingMs,
  lastResult,
  onBeep,
  onSubmit,
  onClose,
}: {
  lockoutRemainingMs: number;
  lastResult: HorrorKeypadResultEvent | null;
  onBeep: () => void;
  onSubmit: (code: string) => void;
  onClose: () => void;
}) {
  const [digits, setDigits] = useState('');
  const lockedOut = lockoutRemainingMs > 500;

  const pushDigit = (d: string) => {
    if (lockedOut || digits.length >= 4) return;
    onBeep();
    setDigits((prev) => (prev + d).slice(0, 4));
  };

  const backspace = () => {
    onBeep();
    setDigits((prev) => prev.slice(0, -1));
  };

  const submit = () => {
    if (lockedOut || digits.length !== 4) return;
    onSubmit(digits);
    setDigits('');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const displayStr = digits.padEnd(4, '•');

  return (
    <div
      className="horror-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Bàn phím mật mã cầu thang lên Sân Thượng"
    >
      <div className="horror-card horror-card--compact">
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={18} color="#f43f5e" />
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Khóa Mật Khẩu Sân Thượng</h2>
          </div>
          <button type="button" className="horror-btn" onClick={onClose} style={{ padding: '6px 10px' }}>
            <X size={15} />
          </button>
        </div>

        <div
          className={`horror-keypad-display ${lastResult && !lastResult.ok ? 'horror-keypad-display--error' : ''}`}
        >
          {lockedOut ? `${Math.ceil(lockoutRemainingMs / 1000)}s` : displayStr}
        </div>

        {lastResult ? (
          <div
            style={{
              marginBottom: 12,
              fontSize: '0.82rem',
              textAlign: 'center',
              color: lastResult.unlocked ? '#4ade80' : '#fca5a5',
            }}
          >
            {lastResult.message}
          </div>
        ) : (
          <div style={{ marginBottom: 12, fontSize: '0.8rem', textAlign: 'center', color: '#94a3b8' }}>
            Nhập 4 chữ số từ 4 manh mối rải rác trên Tầng 3 theo đúng thứ tự. Sai 3 lần còi sẽ hú!
          </div>
        )}

        <div className="horror-keypad-grid">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              className="horror-keypad-btn"
              disabled={lockedOut}
              onClick={() => pushDigit(n)}
            >
              {n}
            </button>
          ))}
          <button type="button" className="horror-keypad-btn" onClick={backspace} aria-label="Xóa">
            <Delete size={18} style={{ verticalAlign: 'middle' }} />
          </button>
          <button
            type="button"
            className="horror-keypad-btn"
            disabled={lockedOut}
            onClick={() => pushDigit('0')}
          >
            0
          </button>
          <button
            type="button"
            className="horror-keypad-btn"
            style={{ background: '#0369a1', borderColor: '#38bdf8' }}
            disabled={lockedOut || digits.length !== 4}
            onClick={submit}
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
