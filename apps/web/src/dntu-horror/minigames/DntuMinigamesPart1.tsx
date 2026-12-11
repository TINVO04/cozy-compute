import React, { useEffect, useRef, useState } from 'react';
import {
  MG01_TARGET_FREQ,
  MG02_UV_CLUES,
  MG03_DEWEY_EXPECTED,
  MG05_MIRROR_SEQUENCE,
  MG06_IT_BLOCKS,
  isAiGateAligned,
  isGymTreadmillPrefixValid,
  isGymTreadmillSolved,
  isItCodeRecoverySolved,
  isOpacDeweySolved,
  isRadioTuned,
  isUvChalkboardSolved,
} from './minigame-logic';

export interface MinigameProps {
  onSolve: () => void;
  onPlaySfx: (id: string) => void;
}

/** Mini-Game 1: Guard Booth Radio Frequency Tuner (Cổng Chính) */
export const Mg01RadioTuner: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [freq, setFreq] = useState(98.4);
  const [holdSec, setHoldSec] = useState(0);
  const onSolveRef = useRef(onSolve);
  onSolveRef.current = onSolve;
  const tuned = isRadioTuned(freq);
  const dist = Math.abs(freq - MG01_TARGET_FREQ);
  const signal = Math.max(0, Math.min(100, Math.round((1 - dist / 4.5) * 100)));

  useEffect(() => {
    if (!tuned) {
      setHoldSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setHoldSec((prev) => {
        const next = prev + 0.1;
        if (next >= 1.5) {
          window.clearInterval(timer);
          onSolveRef.current();
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [tuned]);

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Xoay núm tần số FM để bắt tín hiệu cầu cứu từ Khánh Linh (gợi ý trên sổ trực:{' '}
        <strong>104.7 MHz</strong>) và giữ ổn định 1.5 giây.
      </p>
      <div className="dntu-radio-screen">
        <div className="dntu-radio-freq">{freq.toFixed(1)} MHz</div>
        <div className="dntu-radio-bars">
          {Array.from({ length: 16 }).map((_, i) => {
            const active = i * 6.5 < signal;
            return (
              <span
                key={i}
                className={`dntu-radio-bar ${active ? (tuned ? 'ok' : 'mid') : ''}`}
                style={{ height: `${22 + ((i * 19) % 48)}px` }}
              />
            );
          })}
        </div>
        <div className="dntu-radio-status">
          {tuned
            ? `ĐÃ BẮT TÍN HIỆU KHÁNH LINH (${Math.min(100, Math.round((holdSec / 1.5) * 100))}%) — GIỮ NGUYÊN!`
            : `Nhiễu sóng FM · Tín hiệu ${signal}%`}
        </div>
      </div>

      <input
        type="range"
        min={96.0}
        max={108.0}
        step={0.1}
        value={freq}
        onChange={(e) => {
          setFreq(Number(e.target.value));
          onPlaySfx('dntu_radio_static');
        }}
        className="dntu-slider"
        aria-label="Tần số Radio MHz"
      />
      <div className="dntu-mg-btn-row">
        <button
          type="button"
          className="dntu-btn-sec"
          onClick={() => setFreq((f) => Math.max(96, +(f - 0.1).toFixed(1)))}
        >
          −0.1 MHz
        </button>
        <button
          type="button"
          className="dntu-btn-sec"
          onClick={() => setFreq((f) => Math.min(108, +(f + 0.1).toFixed(1)))}
        >
          +0.1 MHz
        </button>
      </div>
    </div>
  );
};

/** Mini-Game 2: Khu A Chalkboard UV Forensic Sweep & Locker Code */
export const Mg02UvChalkboard: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [lens, setLens] = useState({ x: 50, y: 50 });
  const [revealed, setRevealed] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');

  const sweep = (nx: number, ny: number) => {
    setLens({ x: nx, y: ny });
    for (const c of MG02_UV_CLUES) {
      if (Math.hypot(c.x - nx, c.y - ny) < 16 && !revealed.includes(c.id)) {
        onPlaySfx('dntu_uv_hum');
        setRevealed((prev) => (prev.includes(c.id) ? prev : [...prev, c.id]));
      }
    }
  };

  const handleConfirm = () => {
    if (isUvChalkboardSolved(revealed, code)) {
      onSolve();
    } else {
      onPlaySfx('door_locked');
      setErr(
        revealed.length < 4
          ? 'Hãy rọi đèn UV tìm đủ 4/4 dòng chữ ẩn trên bảng phấn trước!'
          : 'Sai mã tủ giáo viên! Hãy xem lại ngày sự cố trên bảng UV (1311).',
      );
    }
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Di chuyển ống kính Đèn UV khắp bảng phấn xanh Giảng Đường Khu A để soi đủ{' '}
        <strong>{revealed.length}/4</strong> manh mối phát quang, rồi nhập mã tủ giáo viên.
      </p>
      <div
        className="dntu-uv-board"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          sweep(((e.clientX - rect.left) / rect.width) * 100, ((e.clientY - rect.top) / rect.height) * 100);
        }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          sweep(((e.clientX - rect.left) / rect.width) * 100, ((e.clientY - rect.top) / rect.height) * 100);
        }}
      >
        <div className="dntu-uv-spot" style={{ left: `${lens.x}%`, top: `${lens.y}%` }} />
        {MG02_UV_CLUES.map((c) => {
          const found = revealed.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              className={`dntu-uv-clue ${found ? 'found' : ''}`}
              style={{ left: `${c.x}%`, top: `${c.y}%` }}
              onClick={() => sweep(c.x, c.y)}
            >
              {found ? c.text : '???'}
            </button>
          );
        })}
      </div>
      <div className="dntu-mg-input-row">
        <input
          type="text"
          maxLength={6}
          placeholder="Nhập mã 4 số tủ Khu A..."
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setErr('');
          }}
          className="dntu-input"
        />
        <button type="button" className="dntu-btn-primary" onClick={handleConfirm}>
          Mở Tủ Giáo Viên
        </button>
      </div>
      {err && <div className="dntu-mg-error">{err}</div>}
    </div>
  );
};

/** Mini-Game 3: Thư Viện C OPAC Terminal & Dewey File Ordering */
export const Mg03OpacDewey: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [slots, setSlots] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [err, setErr] = useState('');
  const pool = ['621.381', '004.678', '155.9'];

  const toggleCode = (code: string) => {
    onPlaySfx('keypad_beep');
    setErr('');
    setSlots((prev) => (prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]));
  };

  const submit = () => {
    if (isOpacDeweySolved(slots, query)) {
      onSolve();
    } else {
      onPlaySfx('door_locked');
      setErr('Sắp xếp 3 mã Dewey tăng dần (004.678 → 155.9 → 621.381) và tra mã sinh viên K17-013!');
    }
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Trạm tra cứu <strong>OPAC Thư Viện C</strong>: Xếp 3 tập hồ sơ theo mã phân loại Dewey tăng dần (
        {MG03_DEWEY_EXPECTED.join(' → ')}), sau đó truy xuất hồ sơ bị xóa của mã sinh viên{' '}
        <strong>K17-013</strong>.
      </p>
      <div className="dntu-opac-grid">
        {pool.map((c) => {
          const idx = slots.indexOf(c);
          return (
            <button
              key={c}
              type="button"
              className={`dntu-chip-btn ${idx >= 0 ? 'active' : ''}`}
              onClick={() => toggleCode(c)}
            >
              <span>Mã Dewey {c}</span>
              <small>{idx >= 0 ? `Vị trí #${idx + 1}` : 'Nhấn để xếp'}</small>
            </button>
          );
        })}
      </div>
      <div className="dntu-opac-preview">
        Thứ tự đã chọn: <code>{slots.length ? slots.join('  →  ') : '(chưa xếp)'}</code>
      </div>
      <div className="dntu-mg-input-row">
        <input
          type="text"
          placeholder="Nhập mã sinh viên (vd: K17-013)"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setErr('');
          }}
          className="dntu-input"
        />
        <button type="button" className="dntu-btn-primary" onClick={submit}>
          Truy Xuất Hồ Sơ OPAC
        </button>
      </div>
      {err && <div className="dntu-mg-error">{err}</div>}
    </div>
  );
};

/** Mini-Game 4: Khu G AI Facial-Recognition Gate Bypass */
export const Mg04AiGateBypass: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [rings, setRings] = useState<[number, number, number]>([120, 240, 180]);

  const rotateRing = (idx: 0 | 1 | 2, delta: number) => {
    onPlaySfx('keypad_beep');
    setRings((prev) => {
      const next: [number, number, number] = [...prev];
      next[idx] = (next[idx] + delta + 360) % 360;
      if (isAiGateAligned(next)) {
        window.setTimeout(onSolve, 260);
      }
      return next;
    });
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Xoay 3 vòng cảm biến Cổng Nhận Diện Khuôn Mặt Khu G về đúng đỉnh <strong>0°</strong> để đồng bộ Thẻ AI
        Tạm mà không kích hoạt báo động đỏ.
      </p>
      <div className="dntu-ai-rings">
        {rings.map((deg, idx) => {
          const ok = Math.min(deg, 360 - deg) <= 15;
          return (
            <div key={idx} className={`dntu-ring-card ${ok ? 'ok' : ''}`}>
              <div className="dntu-ring-dial-wrap">
                <span className="dntu-ring-target-mark" aria-hidden="true">
                  ▼ 0°
                </span>
                <div className="dntu-ring-dial" style={{ transform: `rotate(${deg}deg)` }}>
                  <span className="dntu-ring-needle" />
                </div>
              </div>
              <div className="dntu-ring-label">
                Vòng #{idx + 1}: <strong>{deg}°</strong>
              </div>
              <div className="dntu-mg-btn-row">
                <button
                  type="button"
                  className="dntu-btn-sec"
                  onClick={() => rotateRing(idx as 0 | 1 | 2, -30)}
                >
                  ↺ −30°
                </button>
                <button
                  type="button"
                  className="dntu-btn-sec"
                  onClick={() => rotateRing(idx as 0 | 1 | 2, 30)}
                >
                  ↻ +30°
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Mini-Game 5: Phòng GYM Mirror 6-Treadmill Shutdown Sequence */
export const Mg05GymMirrorTreadmill: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [entered, setEntered] = useState<number[]>([]);
  const [err, setErr] = useState('');

  const pressMachine = (n: number) => {
    const next = [...entered, n];
    if (!isGymTreadmillPrefixValid(next)) {
      onPlaySfx('dntu_treadmill_hum');
      setEntered([]);
      setErr('Sai thứ tự phản chiếu trong gương! Các máy chạy bộ quay lại tốc độ tối đa — thử lại từ đầu.');
      return;
    }
    onPlaySfx('switch_click');
    setErr('');
    setEntered(next);
    if (isGymTreadmillSolved(next)) {
      window.setTimeout(onSolve, 220);
    }
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Trong gương lớn Phòng GYM, đèn đỏ trên 6 máy chạy bộ đang tắt theo chuỗi phản chiếu:
      </p>
      <div className="dntu-mirror-strip">
        {MG05_MIRROR_SEQUENCE.map((num, i) => (
          <span key={i} className={`dntu-mirror-digit ${i < entered.length ? 'done' : ''}`}>
            #{num}
          </span>
        ))}
      </div>
      <div className="dntu-treadmill-grid">
        {[1, 2, 3, 4, 5, 6].map((n) => {
          const isOff = entered.includes(n);
          return (
            <button
              key={n}
              type="button"
              disabled={isOff}
              className={`dntu-treadmill-btn ${isOff ? 'off' : ''}`}
              onClick={() => pressMachine(n)}
            >
              <strong>Máy chạy #{n}</strong>
              <span>{isOff ? 'ĐÃ NGẮT' : 'ĐANG CHẠY MA'}</span>
            </button>
          );
        })}
      </div>
      {err && <div className="dntu-mg-error">{err}</div>}
    </div>
  );
};

/** Mini-Game 6: Khu G Floor 2 IT Lab Code & Log Recovery */
export const Mg06ItCodeRecovery: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [picks, setPicks] = useState<Array<number | null>>([null, null, null]);
  const [err, setErr] = useState('');

  const choose = (blockIdx: number, optIdx: number) => {
    onPlaySfx('keypad_beep');
    setErr('');
    setPicks((prev) => prev.map((v, i) => (i === blockIdx ? optIdx : v)));
  };

  const runRecovery = () => {
    if (isItCodeRecoverySolved(picks)) {
      onSolve();
    } else {
      onPlaySfx('door_locked');
      setErr('Một hoặc nhiều đoạn lệnh truy xuất sai cú pháp sự cố 13/11/2019 — kiểm tra lại 3 khối lệnh!');
    }
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Khôi phục 3 dòng lệnh máy chủ tại <strong>Phòng Tin Học - Kế Toán (Tầng 2 Khu G)</strong> để xuất Nhật
        Ký AI 2019 và mở khóa Nhà F:
      </p>
      <div className="dntu-code-list">
        {MG06_IT_BLOCKS.map((blk, bi) => (
          <div key={blk.id} className="dntu-code-card">
            <div className="dntu-code-title">{blk.promptVi}</div>
            <code className="dntu-code-broken">{blk.corruptedLine}</code>
            <div className="dntu-code-opts">
              {blk.options.map((opt, oi) => (
                <button
                  key={oi}
                  type="button"
                  className={`dntu-code-opt ${picks[bi] === oi ? 'selected' : ''}`}
                  onClick={() => choose(bi, oi)}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button type="button" className="dntu-btn-primary" onClick={runRecovery}>
        Chạy Kịch Bản Khôi Phục Máy Chủ
      </button>
      {err && <div className="dntu-mg-error">{err}</div>}
    </div>
  );
};
