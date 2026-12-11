import React, { useEffect, useRef, useState } from 'react';
import {
  MG08_TEMP_MAX,
  MG08_TEMP_MIN,
  MG09_VR_TRIALS,
  evaluateSmcPlc,
  isBarSuiteSolved,
  isHeartbeatHitInWindow,
  isPrinterTempOptimal,
  isTvBroadcastReady,
  type SmcRelayState,
  type TvMixerState,
} from './minigame-logic';
import type { MinigameProps } from './DntuMinigamesPart1';

/** Mini-Game 7: Nhà F Phòng Điện SMC 24V PLC & Pneumatic Routing */
export const Mg07SmcPlcPower: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [relays, setRelays] = useState<SmcRelayState>({
    r1_24v: false,
    r2_aux: false,
    r3_air: false,
    r4_short: true,
  });
  const evalRes = evaluateSmcPlc(relays);

  const toggle = (key: keyof SmcRelayState) => {
    onPlaySfx('switch_click');
    setRelays((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (evaluateSmcPlc(next).solved) {
        window.setTimeout(onSolve, 280);
      }
      return next;
    });
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Đóng cầu dao tủ <strong>PLC & Khí Nén SMC (Nhà F)</strong> đạt chuẩn <strong>24V DC</strong>, áp suất{' '}
        <strong>6.0 bar</strong> và <strong>ngắt hoàn toàn mạch chạm đất</strong>!
      </p>
      <div className="dntu-plc-meters">
        <div className={`dntu-meter ${evalRes.voltage === 24 ? 'ok' : ''}`}>
          <span>Điện áp PLC</span>
          <strong>{evalRes.voltage} V / 24 V</strong>
        </div>
        <div className={`dntu-meter ${evalRes.pressureBar === 6 ? 'ok' : ''}`}>
          <span>Áp suất SMC</span>
          <strong>{evalRes.pressureBar.toFixed(1)} / 6.0 bar</strong>
        </div>
        <div className={`dntu-meter ${!evalRes.groundFault ? 'ok' : 'bad'}`}>
          <span>Chạm đất 380V</span>
          <strong>{evalRes.groundFault ? 'CẢNH BÁO!' : 'AN TOÀN'}</strong>
        </div>
      </div>
      <div className="dntu-plc-grid">
        <button
          type="button"
          className={`dntu-chip-btn ${relays.r1_24v ? 'active' : ''}`}
          onClick={() => toggle('r1_24v')}
        >
          <span>CB-1 · Nguồn Chính (+12V)</span>
          <small>{relays.r1_24v ? 'ĐANG BẬT' : 'ĐANG TẮT'}</small>
        </button>
        <button
          type="button"
          className={`dntu-chip-btn ${relays.r2_aux ? 'active' : ''}`}
          onClick={() => toggle('r2_aux')}
        >
          <span>CB-2 · Nguồn Phụ Lab (+12V)</span>
          <small>{relays.r2_aux ? 'ĐANG BẬT' : 'ĐANG TẮT'}</small>
        </button>
        <button
          type="button"
          className={`dntu-chip-btn ${relays.r3_air ? 'active' : ''}`}
          onClick={() => toggle('r3_air')}
        >
          <span>Van Khí Nén SMC (+6.0 bar)</span>
          <small>{relays.r3_air ? 'ĐÃ MỞ VAN' : 'ĐANG ĐÓNG'}</small>
        </button>
        <button
          type="button"
          className={`dntu-chip-btn ${relays.r4_short ? 'danger' : 'active'}`}
          onClick={() => toggle('r4_short')}
        >
          <span>Cầu Chì Quá Tải 380V (Chạm Đất)</span>
          <small>{relays.r4_short ? 'ĐANG CHẠM — HÃY NGẮT!' : 'ĐÃ NGẮT AN TOÀN'}</small>
        </button>
      </div>
    </div>
  );
};

/** Mini-Game 8: Nhà F CLB SRC 3D Printer Key Fabrication */
export const Mg08PrinterKey: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [temp, setTemp] = useState(192);
  const [progress, setProgress] = useState(0);
  const doneRef = useRef(false);
  const onSolveRef = useRef(onSolve);
  onSolveRef.current = onSolve;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTemp((t) => {
        const drifted = Math.max(175, Math.min(240, t - 1.6));
        if (isPrinterTempOptimal(drifted)) {
          setProgress((p) => {
            const next = Math.min(100, p + 5.5);
            if (next >= 100 && !doneRef.current) {
              doneRef.current = true;
              window.setTimeout(() => onSolveRef.current(), 220);
            }
            return next;
          });
        }
        return +drifted.toFixed(1);
      });
    }, 180);
    return () => window.clearInterval(timer);
  }, []);

  const optimal = isPrinterTempOptimal(temp);

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Giữ nhiệt độ đầu phun máy in 3D CLB SRC trong vùng tối ưu{' '}
        <strong>
          {MG08_TEMP_MIN}°C – {MG08_TEMP_MAX}°C
        </strong>{' '}
        để hoàn tất bản in <strong>Chìa Khóa Vạn Năng 3D</strong>!
      </p>
      <div className="dntu-printer-box">
        <div className="dntu-printer-row">
          <span>Nhiệt độ đầu phun PLA:</span>
          <strong className={optimal ? 'ok' : 'warn'}>{temp.toFixed(1)}°C</strong>
        </div>
        <div className="dntu-bar-track">
          <div className="dntu-bar-zone" style={{ left: '46%', width: '23%' }} />
          <div
            className="dntu-bar-pin"
            style={{ left: `${Math.max(0, Math.min(100, ((temp - 175) / 65) * 100))}%` }}
          />
        </div>
        <div className="dntu-printer-row">
          <span>Tiến độ in Chìa Khóa Vạn Năng:</span>
          <strong>{Math.round(progress)}%</strong>
        </div>
        <div className="dntu-bar-track">
          <div className="dntu-bar-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="dntu-mg-btn-row">
        <button
          type="button"
          className="dntu-btn-primary"
          onClick={() => {
            onPlaySfx('dntu_printer_whir');
            setTemp((t) => Math.min(240, t + 9));
          }}
        >
          ▲ Gia Nhiệt (+9°C)
        </button>
        <button
          type="button"
          className="dntu-btn-sec"
          onClick={() => {
            onPlaySfx('switch_click');
            setTemp((t) => Math.max(175, t - 7));
          }}
        >
          ▼ Bật Quạt Tản Nhiệt (−7°C)
        </button>
      </div>
    </div>
  );
};

/** Mini-Game 9: Nhà F VR Lab 2019 Real-vs-Fake Memory Trial */
export const Mg09VrMemoryTrial: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [step, setStep] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const current = MG09_VR_TRIALS[step]!;

  const answer = (pickedTrue: boolean) => {
    if (pickedTrue === current.isTrueMemory) {
      onPlaySfx('keypad_beep');
      setFeedback(current.revealNoteVi);
      if (step + 1 >= MG09_VR_TRIALS.length) {
        window.setTimeout(onSolve, 700);
      } else {
        window.setTimeout(() => {
          setFeedback(null);
          setStep((s) => s + 1);
        }, 900);
      }
    } else {
      onPlaySfx('door_locked');
      setFeedback('Ký ức bị nhiễu! Hãy đọc kỹ lại chi tiết ngày 13/11/2019 và thử chọn lại.');
    }
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Phân biệt <strong>Ký Ức Thật 2019</strong> và <strong>Hồ Sơ Ngụy Tạo</strong> ({step + 1}/
        {MG09_VR_TRIALS.length}):
      </p>
      <div className="dntu-vr-card">
        <div className="dntu-vr-tag">TỆP KÝ ỨC VR-2019 #{step + 1}</div>
        <p className="dntu-vr-statement">“{current.statementVi}”</p>
      </div>
      <div className="dntu-mg-btn-row">
        <button type="button" className="dntu-btn-primary" onClick={() => answer(true)}>
          ✓ Ký Ức Thật 2019
        </button>
        <button type="button" className="dntu-btn-danger" onClick={() => answer(false)}>
          ✕ Hồ Sơ Ngụy Tạo
        </button>
      </div>
      {feedback && <div className="dntu-mg-note">{feedback}</div>}
    </div>
  );
};

/** Mini-Game 10: Khối B 5-Star Hotel Bar Mixology & Suite UV Safe */
export const Mg10BarSuitePuzzle: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [recipe, setRecipe] = useState<string[]>([]);
  const [safeCode, setSafeCode] = useState('');
  const [err, setErr] = useState('');

  const ingredients = [
    { id: 'bien_hoa_orange', label: 'Cam Sành Biên Hòa' },
    { id: 'hibiscus', label: 'Thảo Mộc Hibiscus Đỏ' },
    { id: 'forest_honey', label: 'Mật Ong Rừng Đồng Nai' },
  ];

  const addIng = (id: string) => {
    onPlaySfx('switch_click');
    setErr('');
    setRecipe((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const confirm = () => {
    if (isBarSuiteSolved(recipe, safeCode)) {
      onSolve();
    } else {
      onPlaySfx('door_locked');
      setErr(
        'Kiểm tra lại thứ tự 3 nguyên liệu trong Sổ Lưu Trú Khối B (Hibiscus Đỏ → Cam Sành → Mật Ong) và soi Đèn UV [U] lên gương Suite 501 để tìm mã két 4 số!',
      );
    }
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Thực hành nghi thức <strong>Quầy Bar & Buồng Phòng 5 Sao Khối B</strong>: Pha ly trà đón khách VIP
        đúng thứ tự ghi trong Sổ Lưu Trú Khối B, rồi nhập mã két sắt ẩn trên gương bàn trang điểm Suite 501
        dưới ánh Đèn UV.
      </p>
      <div className="dntu-opac-grid">
        {ingredients.map((ing) => {
          const idx = recipe.indexOf(ing.id);
          return (
            <button
              key={ing.id}
              type="button"
              className={`dntu-chip-btn ${idx >= 0 ? 'active' : ''}`}
              onClick={() => addIng(ing.id)}
            >
              <span>{ing.label}</span>
              <small>{idx >= 0 ? `Bước #${idx + 1}` : 'Thêm vào ly'}</small>
            </button>
          );
        })}
      </div>
      <div className="dntu-mg-input-row">
        <input
          type="text"
          maxLength={6}
          placeholder="Mã két sắt Buồng Phòng 5 Sao (4 số)"
          value={safeCode}
          onChange={(e) => {
            setSafeCode(e.target.value);
            setErr('');
          }}
          className="dntu-input"
        />
        <button type="button" className="dntu-btn-primary" onClick={confirm}>
          Mở Két Sắt Sổ Khách VIP
        </button>
      </div>
      {err && <div className="dntu-mg-error">{err}</div>}
    </div>
  );
};

/** Mini-Game 11: KTX Floor 2 Curfew Heartbeat Rhythm QTE ([Space]) */
export const Mg11KtxHeartbeatQte: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [cursor, setCursor] = useState(0);
  const [hits, setHits] = useState(0);
  const [msg, setMsg] = useState(
    'Nhấn [Space] hoặc nút bên dưới khi nhịp tim đi vào vùng xanh an toàn (5 lần)!',
  );
  const cursorRef = useRef(0);
  const hitsRef = useRef(0);

  useEffect(() => {
    let dir = 1;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let next = cursorRef.current + dir * dt * 0.88;
      if (next >= 1) {
        next = 1;
        dir = -1;
      } else if (next <= 0) {
        next = 0;
        dir = 1;
      }
      cursorRef.current = next;
      setCursor(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const attemptBreath = () => {
    if (isHeartbeatHitInWindow(cursorRef.current)) {
      onPlaySfx('heartbeat_slow');
      hitsRef.current += 1;
      setHits(hitsRef.current);
      setMsg(`Tốt lắm! Đã nín thở vượt qua (${hitsRef.current}/5) — bước chân Giám Thị đang lùi xa...`);
      if (hitsRef.current >= 5) {
        window.setTimeout(onSolve, 280);
      }
    } else {
      onPlaySfx('dntu_ruler_tap');
      setMsg('Lệch nhịp! Giữ bình tĩnh và canh đúng vùng xanh giữa thanh!');
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        attemptBreath();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        <strong>Phòng 204 KTX Khối D — 00h00 Giờ Giới Nghiêm:</strong> Giám Thị Điểm Danh Đỏ đang gõ thước gỗ
        ngoài hành lang. Giữ nhịp thở đều trong vùng xanh <strong>{hits}/5</strong> lần!
      </p>
      <div className="dntu-qte-track">
        <div className="dntu-qte-zone" />
        <div className="dntu-qte-cursor" style={{ left: `${cursor * 100}%` }} />
      </div>
      <div className="dntu-mg-note">{msg}</div>
      <button type="button" className="dntu-btn-primary" onClick={attemptBreath}>
        Nín Thở Giữ Nhịp [SPACE] ({hits}/5)
      </button>
    </div>
  );
};

/** Mini-Game 12: Khu A DNTU News Studio Live Broadcast Mixer */
export const Mg12TvBroadcastMixer: React.FC<MinigameProps> = ({ onSolve, onPlaySfx }) => {
  const [mixer, setMixer] = useState<TvMixerState>({
    micGain: 40,
    tapeLevel: 35,
    paOverride: 50,
    channel: 'CH-01',
  });
  const [err, setErr] = useState('');
  const ready = isTvBroadcastReady(mixer);

  const goLive = () => {
    if (ready) {
      onPlaySfx('dntu_mic_feedback');
      onSolve();
    } else {
      onPlaySfx('door_locked');
      setErr('Chỉnh Mic 70–85%, Băng DNTU 2019 ≥ 80%, Loa Toàn Trường ≥ 90% và chọn kênh CH-13!');
    }
  };

  return (
    <div className="dntu-mg-body">
      <p className="dntu-mg-desc">
        Bàn trộn <strong>Trường Quay DNTU News (Khu A)</strong>: Đẩy âm lượng bằng chuẩn phát sóng và khóa
        kênh khẩn cấp <strong>CH-13</strong> để công bố băng ghi hình 2019 ra toàn trường!
      </p>
      <div className="dntu-mixer-sliders">
        <label>
          <span>
            Âm lượng Micro Trường Quay (70–85%): <strong>{mixer.micGain}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={mixer.micGain}
            onChange={(e) => setMixer((m) => ({ ...m, micGain: Number(e.target.value) }))}
            className="dntu-slider"
          />
        </label>
        <label>
          <span>
            Đầu Băng DNTU News 2019 (≥ 80%): <strong>{mixer.tapeLevel}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={mixer.tapeLevel}
            onChange={(e) => setMixer((m) => ({ ...m, tapeLevel: Number(e.target.value) }))}
            className="dntu-slider"
          />
        </label>
        <label>
          <span>
            Ghi Đè Loa Phát Thanh Toàn Trường (≥ 90%): <strong>{mixer.paOverride}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={mixer.paOverride}
            onChange={(e) => setMixer((m) => ({ ...m, paOverride: Number(e.target.value) }))}
            className="dntu-slider"
          />
        </label>
      </div>
      <div className="dntu-mg-btn-row">
        {(['CH-01', 'CH-07', 'CH-13'] as const).map((ch) => (
          <button
            key={ch}
            type="button"
            className={`dntu-chip-btn ${mixer.channel === ch ? 'active' : ''}`}
            onClick={() => {
              onPlaySfx('keypad_beep');
              setMixer((m) => ({ ...m, channel: ch }));
            }}
          >
            Kênh {ch}
          </button>
        ))}
      </div>
      <button type="button" className={`dntu-btn-primary ${ready ? 'live' : ''}`} onClick={goLive}>
        📡 PHÁT SÓNG SỰ THẬT TOÀN TRƯỜNG
      </button>
      {err && <div className="dntu-mg-error">{err}</div>}
    </div>
  );
};
