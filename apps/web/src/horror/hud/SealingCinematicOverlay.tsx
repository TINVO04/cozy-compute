import { useEffect, useRef, useState } from 'react';
import { Flame, PhoneCall, Play, RotateCcw, SkipForward, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { HorrorSealChoice } from '@cozy/game-data';
import type { HorrorSealingStage } from '../sealing-cinematic';

export interface SealingCinematicOverlayProps {
  stage: HorrorSealingStage;
  choice: HorrorSealChoice | null;
  volume: number;
  muted: boolean;
  isReplay?: boolean;
  onVideoEnded: () => void;
  onChoose: (choice: HorrorSealChoice) => void;
  onPlayUncleChuckle: () => void;
  onFinishEpilogue: () => void;
}

/**
 * Movie-grade UI overlay for the WC 2 Sealing Climax & Cutscene 4 Part 2 Spoiler:
 * - GRAB_INTRO: Subtle non-verbal narrator caption (ZERO ghost speech subtitles!).
 * - MEMORY_VIDEO: Fullscreen 1280x720 H.264/AAC emotional memory film (`/horror/video/ghost-origin-memory.mp4`).
 * - MORAL_CHOICE: Live 3D hand-grab backdrop + [1] Phong ấn (Tin Bác Ba) vs [2] Thả linh hồn ra (Tin Sự Thật).
 * - SECRET_EPILOGUE: Animated Ken-Burns Bác Ba mastermind reveal + Part 2 Spoiler title card!
 */
export function SealingCinematicOverlay({
  stage,
  choice,
  volume,
  muted,
  isReplay = false,
  onVideoEnded,
  onChoose,
  onPlayUncleChuckle,
  onFinishEpilogue,
}: SealingCinematicOverlayProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoElapsedSec, setVideoElapsedSec] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [replayingVideoInChoice, setReplayingVideoInChoice] = useState(false);
  const [epilogueBeat, setEpilogueBeat] = useState<0 | 1 | 2>(0);
  const [choicePending, setChoicePending] = useState(false);

  const showingVideo = stage === 'MEMORY_VIDEO' || (stage === 'MORAL_CHOICE' && replayingVideoInChoice);

  // Sync audio volume & muted flag onto the HTML5 <video> element
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = Math.max(0, Math.min(1, volume));
    v.muted = muted;
  }, [volume, muted, showingVideo]);

  // Autoplay emotional Memory Video when entering MEMORY_VIDEO or replaying from MORAL_CHOICE
  useEffect(() => {
    if (!showingVideo) {
      setVideoProgress(0);
      setVideoElapsedSec(0);
      setAutoplayBlocked(false);
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.volume = Math.max(0, Math.min(1, volume));
    v.muted = muted;
    const p = v.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        setAutoplayBlocked(true);
      });
    }
  }, [showingVideo, volume, muted]);

  // Reset pending choice lock whenever stage changes
  useEffect(() => {
    if (stage !== 'MORAL_CHOICE') {
      setChoicePending(false);
      setReplayingVideoInChoice(false);
    }
  }, [stage]);

  // Keyboard shortcuts [1] / [2] during MORAL_CHOICE
  useEffect(() => {
    if (stage !== 'MORAL_CHOICE' || replayingVideoInChoice || choicePending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Digit1') {
        e.preventDefault();
        setChoicePending(true);
        onChoose('seal');
      } else if (e.code === 'Digit2') {
        e.preventDefault();
        setChoicePending(true);
        onChoose('release');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, replayingVideoInChoice, choicePending, onChoose]);

  // Timed 3-beat cinema reveal + Bác Ba chuckle for Cutscene 4 (SECRET_EPILOGUE)
  useEffect(() => {
    if (stage !== 'SECRET_EPILOGUE') {
      setEpilogueBeat(0);
      return;
    }
    setEpilogueBeat(0);
    onPlayUncleChuckle();
    const t1 = window.setTimeout(() => setEpilogueBeat((b) => (b < 1 ? 1 : b)), 4_400);
    const t2 = window.setTimeout(() => setEpilogueBeat(2), 9_000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [stage, onPlayUncleChuckle]);

  // Keyboard Space/Enter advance in SECRET_EPILOGUE
  useEffect(() => {
    if (stage !== 'SECRET_EPILOGUE') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        setEpilogueBeat((prev) => {
          if (prev < 2) return (prev + 1) as 1 | 2;
          onFinishEpilogue();
          return 2;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, onFinishEpilogue]);

  if (stage === 'IDLE') return null;

  // 1. GRAB_INTRO — Non-verbal narrator caption ONLY (strictly ZERO ghost speech subtitles!)
  if (stage === 'GRAB_INTRO') {
    return (
      <div className="horror-cinema-sub horror-cinema-sub--tender" role="status" aria-live="polite">
        Một bàn tay lạnh buốt vươn ra từ sau tấm gương nứt, giữ chặt cổ tay cầm lá bùa của bạn... Một dòng ký
        ức vỡ òa tràn vào tâm trí.
      </div>
    );
  }

  // 2. MEMORY_VIDEO — Fullscreen Emotional Origin Story Video
  if (showingVideo) {
    const finishVideo = () => {
      if (replayingVideoInChoice) {
        setReplayingVideoInChoice(false);
      } else {
        onVideoEnded();
      }
    };
    return (
      <div
        className="horror-video-stage"
        role="dialog"
        aria-modal="true"
        aria-label="Ký ức nguồn gốc oán linh và sự thật về Bác Ba"
      >
        <video
          ref={videoRef}
          className="horror-video-player"
          src="/horror/video/ghost-origin-memory.mp4"
          poster="/horror/textures/ending-spirit-plea.webp"
          playsInline
          preload="auto"
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            setVideoElapsedSec(v.currentTime);
            if (v.duration && Number.isFinite(v.duration) && v.duration > 0) {
              setVideoProgress(Math.min(1, v.currentTime / v.duration));
            }
          }}
          onEnded={finishVideo}
          onError={finishVideo}
        />

        <div className="horror-video-topbar">
          <span className="horror-video-badge">● KÝ ỨC TỪ BÀN TAY LẠNH BUỐT · SỰ THẬT BỊ CHÔN VÙI</span>
          <span className="horror-video-sound-pill">
            {muted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
            {muted ? 'Đang tắt tiếng' : 'Âm thanh điện ảnh'}
          </span>
        </div>

        {autoplayBlocked ? (
          <div className="horror-video-play-gate">
            <button
              type="button"
              className="horror-btn horror-btn--primary horror-video-play-btn"
              onClick={() => {
                const v = videoRef.current;
                if (v) {
                  setAutoplayBlocked(false);
                  void v.play();
                }
              }}
            >
              <Play size={18} aria-hidden="true" /> Bấm để xem thước phim ký ức
            </button>
          </div>
        ) : null}

        <div className="horror-video-floating-actions">
          <button
            type="button"
            className="horror-btn horror-btn--ghost"
            style={{ padding: '6px 11px', fontSize: '0.75rem' }}
            onClick={() => {
              const v = videoRef.current;
              if (v) {
                v.currentTime = 0;
                void v.play();
              }
            }}
          >
            <RotateCcw size={13} aria-hidden="true" /> Xem từ đầu
          </button>
          {isReplay || videoElapsedSec >= 2.5 ? (
            <button
              type="button"
              className="horror-btn horror-btn--cyan"
              style={{ padding: '6px 13px', fontSize: '0.75rem' }}
              onClick={finishVideo}
            >
              <SkipForward size={13} aria-hidden="true" />
              {isReplay ? 'Đóng video' : replayingVideoInChoice ? 'Quay lại lựa chọn' : 'Tới lựa chọn'}
            </button>
          ) : null}
        </div>

        <div className="horror-video-progress horror-video-progress--edge" aria-hidden="true">
          <div
            className="horror-video-progress-fill"
            style={{ width: `${(videoProgress * 100).toFixed(1)}%` }}
          />
        </div>
      </div>
    );
  }

  // 3. MORAL_CHOICE — Interactive Dual Ending Decision over Live Slow-Motion 3D WC 2 Hand-Grab!
  if (stage === 'MORAL_CHOICE') {
    return (
      <div
        className="horror-choice-stage"
        role="dialog"
        aria-modal="true"
        aria-label="Quyết định số phận linh hồn"
      >
        <div className="horror-choice-dock">
          <div className="horror-choice-head">
            <span className="horror-choice-eyebrow">KHOẢNH KHẮC QUYẾT ĐỊNH · BẠN SẼ TIN AI?</span>
            <button
              type="button"
              className="horror-btn horror-btn--ghost"
              style={{ padding: '5px 10px', fontSize: '0.74rem' }}
              onClick={() => setReplayingVideoInChoice(true)}
            >
              <RotateCcw size={12} aria-hidden="true" /> Xem lại video ký ức
            </button>
          </div>

          <h2 className="horror-choice-title">Chính Bác Ba Là Kẻ Tạo Ra Oán Linh Khi Cô Còn Là Người</h2>
          <p className="horror-choice-lead">
            Bàn tay lạnh buốt vẫn đang níu nhẹ cổ tay bạn trước tấm gương nứt. Lá Bùa Cổ của Bác Ba đang rực
            sáng trong tay — bạn chọn <strong>tin Bác Ba để tiếp tục phong ấn</strong> hay{' '}
            <strong>xé bùa trả lại tự do cho linh hồn oan khuất</strong>?
          </p>

          <div className="horror-choice-grid">
            <button
              type="button"
              className="horror-choice-card horror-choice-card--seal"
              disabled={choicePending}
              onClick={() => {
                setChoicePending(true);
                onChoose('seal');
              }}
            >
              <div className="horror-choice-card-top">
                <span className="horror-choice-kbd">[1]</span>
                <span className="horror-choice-tag horror-choice-tag--seal">
                  <Flame size={12} aria-hidden="true" /> TIN BÁC BA · THẦY BÙA
                </span>
              </div>
              <div className="horror-choice-card-title">Tiếp Tục Phong Ấn</div>
              <div className="horror-choice-card-desc">
                Ép chặt Lá Bùa Hoàng Kim vào gương nứt WC Tầng 2 theo lời Bác Ba, khóa chặt oán linh vĩnh viễn
                phía sau bức tường.
              </div>
              <div className="horror-choice-reward">+250 Xu · Danh hiệu: Thầy Trừ Tà Ca Đêm</div>
            </button>

            <button
              type="button"
              className="horror-choice-card horror-choice-card--release"
              disabled={choicePending}
              onClick={() => {
                setChoicePending(true);
                onChoose('release');
              }}
            >
              <div className="horror-choice-card-top">
                <span className="horror-choice-kbd">[2]</span>
                <span className="horror-choice-tag horror-choice-tag--release">
                  <Sparkles size={12} aria-hidden="true" /> TIN SỰ THẬT · XÉ LÁ BÙA
                </span>
              </div>
              <div className="horror-choice-card-title">Thả Linh Hồn Ra</div>
              <div className="horror-choice-card-desc">
                Xé đôi Lá Bùa Cổ do Bác Ba bày đặt, hóa giải nỗi oan suốt 7 năm và để cô được siêu thoát trong
                ánh trăng.
              </div>
              <div className="horror-choice-reward">+250 Xu · Danh hiệu: Người Giải Oan Ca Đêm</div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. RESOLVE_SEAL / RESOLVE_RELEASE — Subtle non-verbal narrator caption ONLY (ZERO ghost subtitles!)
  if (stage === 'RESOLVE_SEAL') {
    return (
      <div className="horror-cinema-sub" role="status" aria-live="polite">
        Ánh vàng từ Lá Bùa Cổ bùng cháy dữ dội... Tấm gương WC Tầng 2 lại khép chặt nỗi đau phía sau bức tường
        lạnh.
      </div>
    );
  }

  if (stage === 'RESOLVE_RELEASE') {
    return (
      <div className="horror-cinema-sub horror-cinema-sub--moon" role="status" aria-live="polite">
        Lá Bùa Cổ rách làm đôi rơi xuống nền gạch... Ánh trăng dịu nhẹ ôm lấy linh hồn cô gái trước khi tan
        vào hư không.
      </div>
    );
  }

  // 5. SECRET_EPILOGUE (Cutscene 4) — Animated Bác Ba True Villain Reveal & Part 2 Spoiler!
  const choseSeal = choice === 'seal';
  return (
    <div
      className="horror-epilogue-stage"
      role="dialog"
      aria-modal="true"
      aria-label="Hồi kết bí mật — Hé lộ Phần 2: Bác Ba Thầy Bùa"
    >
      <div className="horror-epilogue-bg-wrap" aria-hidden="true">
        <img src="/horror/textures/ending-uncle-ba-truth.webp" alt="" className="horror-epilogue-bg-img" />
        <div className="horror-epilogue-vignette" />
      </div>

      <div className="horror-epilogue-content">
        <div className="horror-epilogue-row">
          {/* Beat 1+: Bác Ba's chilling villain phone call */}
          <div className={`horror-epilogue-call ${epilogueBeat >= 0 ? 'is-visible' : ''}`}>
            <div className="horror-epilogue-call-head">
              <span className="horror-epilogue-call-icon">
                <PhoneCall size={15} aria-hidden="true" />
              </span>
              <div>
                <div className="horror-epilogue-call-name">Bác Ba — “Thầy Bùa”</div>
                <div className="horror-epilogue-call-sub">● CUỘC GỌI CUỐI · TIẾNG CƯỜI TRONG KHÓI NHANG</div>
              </div>
            </div>
            <p className="horror-epilogue-quote">
              {choseSeal
                ? '“Khà khà... Giỏi lắm cháu! Không ngờ lại có đứa ngây thơ xuống tận WC Tầng 2 dán bùa giùm chú. Thế là ấn phong mới lại siết chặt thêm mười năm nữa — chẳng ai còn đào ra tội lỗi năm xưa...”'
                : '“Hừ... Mày dám xé lá bùa của tao sao? Thấy hết ký ức lúc nó còn là người rồi chứ gì? Tưởng thả nó đi là xong à... Mày vừa tự ghi tên mình vào chiếc hũ tiếp theo trên bàn thờ của tao rồi đấy!”'}
            </p>
          </div>

          {/* Beat 2+: Narrator revelation */}
          {epilogueBeat >= 1 ? (
            <div className="horror-epilogue-truth">
              <div className="horror-epilogue-truth-tag">SỰ THẬT PHƠI BÀY</div>
              Trong căn phòng hương án ngập khói nhang với hàng chục chiếc hũ thủy tinh phát ánh đỏ rực, gã
              thầy bùa từng gọi điện chỉ đường cho bạn khẽ ngắt máy.{' '}
              <strong>Bác Ba mới là kẻ xấu thật sự</strong> — kẻ đã tạo ra oán linh từ khi cô còn sống.
            </div>
          ) : null}
        </div>

        {/* Beat 3: Dramatic Part 2 Spoiler Title Card */}
        {epilogueBeat >= 2 ? (
          <div className="horror-part2-card">
            <div className="horror-part2-eyebrow">HÉ LỘ PHẦN TIẾP THEO · TO BE CONTINUED</div>
            <h1 className="horror-part2-title">VIETPRODEV CA ĐÊM · PHẦN 2: BÍ MẬT THẦY BÙA BÁC BA</h1>
            <p className="horror-part2-desc">
              {choseSeal
                ? 'Bạn đã vô tình tiếp tay cho Bác Ba giam cầm linh hồn oan khuất thêm một lần nữa. Cuộc điều tra hang ổ hương án của lão sẽ bắt đầu ở Phần 2!'
                : 'Linh hồn cô gái đã được giải thoát, nhưng cơn thịnh nộ thật sự của Thầy Bùa Bác Ba giờ mới nhắm thẳng vào bạn. Hẹn gặp lại ở Phần 2!'}
            </p>
          </div>
        ) : null}

        <div className="horror-epilogue-actions">
          {epilogueBeat < 2 ? (
            <button
              type="button"
              className="horror-btn horror-btn--ghost"
              onClick={() => setEpilogueBeat((b) => Math.min(2, b + 1) as 1 | 2)}
            >
              Tiếp tục (Space / Enter) →
            </button>
          ) : (
            <button type="button" className="horror-btn horror-btn--primary" onClick={onFinishEpilogue}>
              <Sparkles size={16} aria-hidden="true" />
              {isReplay ? 'Quay lại Tổng Kết' : 'Xem Tổng Kết & Nhận Thưởng (+250 Xu)'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
