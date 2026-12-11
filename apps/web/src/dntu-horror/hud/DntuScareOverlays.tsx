import React, { useCallback, useEffect, useState } from 'react';
import type { DntuScareFrameOutput, GhostCallUiState } from '../DntuScareDirector';

export interface DntuScareOverlaysProps {
  /** Per-frame output from `DntuScareDirector.update(...)`. */
  scare?: DntuScareFrameOutput | null;
  /** Alias for `scare` so callers can pass either `scare={...}` or `output={...}`. */
  output?: DntuScareFrameOutput | null;
  /** Accessibility photosensitivity safe mode — automatically tones down flashes & VHS strobe tears. */
  reducedFlashing?: boolean;
  /** Invoked when player presses `[Space]` or clicks `[Space / Click] Tắt máy` on a hijacked Ghost Call. */
  onDismissGhostCall?: () => void;
}

const PRIMARY_GHOST_IMAGES: Record<GhostCallUiState['framePhase'], string> = {
  normal: '/dntu-horror/textures/memorial_vy_normal.webp',
  cursed: '/dntu-horror/textures/memorial_vy_cursed.webp',
  smile: '/horror/textures/vn-ghost-smile-face.png',
};

const FALLBACK_GHOST_IMAGES: Record<GhostCallUiState['framePhase'], string> = {
  normal: '/dntu-horror/textures/ngoc_vy_face.webp',
  cursed: '/horror/textures/portrait-demon.webp',
  smile: '/horror/textures/vn-ghost-face.webp',
};

const WAVEFORM_SEEDS = [
  0.35, 0.72, 0.94, 0.52, 0.88, 0.41, 1.0, 0.64, 0.91, 0.47, 0.83, 0.59, 0.96, 0.68, 0.38,
];

const SCARE_OVERLAY_CSS = `
@keyframes dntuPhoneVibrate {
  0% { transform: translate3d(0, 0, 0) rotate(-1.2deg); }
  20% { transform: translate3d(-3px, 2px, 0) rotate(-2.1deg); }
  40% { transform: translate3d(3px, -2px, 0) rotate(-0.3deg); }
  60% { transform: translate3d(-2px, -1px, 0) rotate(-1.8deg); }
  80% { transform: translate3d(2px, 2px, 0) rotate(-0.7deg); }
  100% { transform: translate3d(0, 0, 0) rotate(-1.2deg); }
}

@keyframes dntuVhsScan {
  0% { transform: translateY(-100%); }
  100% { transform: translateY(420%); }
}

@keyframes dntuBloodPulse {
  0%, 100% { transform: scale(1); }
  45% { transform: scale(1.018); }
}

@keyframes dntuWaveBounce {
  0%, 100% { transform: scaleY(0.26); }
  50% { transform: scaleY(1); }
}

@keyframes dntuWhisperReveal {
  0% { opacity: 0; transform: translate(-50%, 6px); }
  100% { opacity: 1; transform: translate(-50%, 0); }
}

.dntu-scare-hud-root {
  position: absolute;
  inset: 0;
  z-index: 26;
  pointer-events: none;
  overflow: hidden;
  font-family: 'Be Vietnam Pro', 'Segoe UI', system-ui, sans-serif;
  user-select: none;
}

.dntu-scare-blood-vignette {
  position: absolute;
  inset: -2%;
  pointer-events: none;
  background:
    radial-gradient(
      ellipse at 50% 50%,
      rgba(0, 0, 0, 0) 42%,
      rgba(127, 17, 24, 0.48) 76%,
      rgba(69, 6, 12, 0.92) 100%
    );
  transition: opacity 110ms linear;
}

.dntu-scare-blood-vignette.pulsing {
  animation: dntuBloodPulse 0.86s ease-in-out infinite;
}

.dntu-scare-cursed-bleed {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 110px;
  pointer-events: none;
  background: linear-gradient(180deg, rgba(136, 11, 19, 0.72) 0%, rgba(88, 6, 12, 0.24) 56%, transparent 100%);
}

.dntu-scare-vhs-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(
    0deg,
    rgba(255, 36, 36, 0.08) 0px,
    rgba(255, 36, 36, 0.08) 2px,
    rgba(0, 0, 0, 0.14) 2px,
    rgba(0, 0, 0, 0.14) 5px
  );
  mix-blend-mode: screen;
}

.dntu-scare-vhs-tear-bar {
  position: absolute;
  left: 0;
  right: 0;
  height: 22%;
  background: linear-gradient(
    180deg,
    transparent 0%,
    rgba(248, 113, 113, 0.24) 44%,
    rgba(56, 189, 248, 0.18) 52%,
    transparent 100%
  );
  animation: dntuVhsScan 1.35s linear infinite;
}

.dntu-scare-talisman-wrap {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.dntu-scare-whisper-banner {
  position: absolute;
  top: 172px;
  left: 50%;
  transform: translateX(-50%);
  max-width: min(760px, 90vw);
  padding: 10px 22px;
  border-radius: 10px;
  background: linear-gradient(90deg, rgba(18, 6, 12, 0.92), rgba(56, 10, 18, 0.94), rgba(18, 6, 12, 0.92));
  border: 1px solid rgba(248, 113, 113, 0.62);
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.78), 0 0 24px rgba(220, 38, 38, 0.34);
  color: #fef2f2;
  font-size: 13.5px;
  font-weight: 800;
  letter-spacing: 0.055em;
  text-align: center;
  text-shadow: 0 0 14px rgba(239, 68, 68, 0.72);
  animation: dntuWhisperReveal 160ms ease-out;
}

.dntu-ghost-call-card {
  position: absolute;
  right: 22px;
  bottom: 26px;
  width: min(334px, 88vw);
  border-radius: 24px;
  padding: 12px;
  background: linear-gradient(165deg, #0b0d17 0%, #170910 60%, #090b12 100%);
  border: 2px solid rgba(239, 68, 68, 0.78);
  box-shadow:
    0 24px 64px rgba(0, 0, 0, 0.9),
    0 0 34px rgba(220, 38, 38, 0.42),
    inset 0 0 18px rgba(239, 68, 68, 0.22);
  pointer-events: auto;
  transform: rotate(-1.2deg);
}

.dntu-ghost-call-card.vibrating {
  animation: dntuPhoneVibrate 0.13s linear infinite;
}

.dntu-ghost-call-notch {
  width: 92px;
  height: 5px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.28);
  margin: 0 auto 8px;
}

.dntu-ghost-call-statusbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #fca5a5;
  margin-bottom: 6px;
}

.dntu-ghost-call-live-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ef4444;
  box-shadow: 0 0 8px #ef4444;
  margin-right: 5px;
}

.dntu-ghost-call-caller {
  margin-bottom: 8px;
}

.dntu-ghost-call-caller strong {
  display: block;
  font-size: 12.5px;
  font-weight: 800;
  color: #fef2f2;
  letter-spacing: 0.03em;
  text-shadow: 0 0 10px rgba(239, 68, 68, 0.65);
}

.dntu-ghost-call-caller span {
  display: block;
  font-size: 10.5px;
  color: #f87171;
  margin-top: 2px;
}

.dntu-ghost-call-viewport {
  position: relative;
  width: 100%;
  height: 204px;
  border-radius: 14px;
  overflow: hidden;
  background: #05050a;
  border: 1px solid rgba(248, 113, 113, 0.45);
}

.dntu-ghost-call-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  filter: contrast(1.24) saturate(0.88);
}

.dntu-ghost-call-img.cursed {
  filter: contrast(1.48) saturate(1.35) hue-rotate(-14deg);
  transform: scale(1.06);
}

.dntu-ghost-call-img.smile {
  filter: contrast(1.62) brightness(0.95) drop-shadow(0 0 14px #dc2626);
  transform: scale(1.12);
}

.dntu-ghost-call-crt {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    repeating-linear-gradient(
      0deg,
      rgba(0, 0, 0, 0.36) 0px,
      rgba(0, 0, 0, 0.36) 2px,
      rgba(255, 255, 255, 0.03) 2px,
      rgba(255, 255, 255, 0.03) 4px
    ),
    radial-gradient(circle at 50% 42%, transparent 45%, rgba(7, 4, 10, 0.76) 100%);
}

.dntu-ghost-call-cracks {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  opacity: 0.74;
}

.dntu-ghost-call-waveform {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 26px;
  margin: 8px 0 6px;
  padding: 3px 8px;
  border-radius: 8px;
  background: rgba(15, 6, 12, 0.85);
  border: 1px solid rgba(239, 68, 68, 0.25);
}

.dntu-ghost-call-wavebar {
  width: 4px;
  border-radius: 2px;
  background: linear-gradient(180deg, #fca5a5, #dc2626);
  transform-origin: center;
  animation: dntuWaveBounce 0.42s ease-in-out infinite;
}

.dntu-ghost-call-transcript {
  margin: 0 0 10px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(45, 8, 16, 0.72);
  border-left: 3px solid #ef4444;
  color: #fee2e2;
  font-size: 12px;
  font-style: italic;
  line-height: 1.42;
}

.dntu-ghost-call-hangup-btn {
  width: 100%;
  padding: 9px 12px;
  border-radius: 12px;
  border: 1px solid rgba(252, 165, 165, 0.55);
  background: linear-gradient(135deg, #dc2626, #7f1d1d);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 800;
  letter-spacing: 0.04em;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(185, 28, 28, 0.55);
  transition: transform 0.1s ease, filter 0.1s ease;
}

.dntu-ghost-call-hangup-btn:hover {
  filter: brightness(1.12);
  transform: translateY(-1px);
}
`;

/**
 * Hijacked Cracked-Smartphone Ghost FaceTime Call Overlay (`activeGhostCall`).
 */
export const DntuGhostCallOverlay: React.FC<{
  call: GhostCallUiState;
  reducedFlashing: boolean;
  onHangUp: () => void;
}> = ({ call, reducedFlashing, onHangUp }) => {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        onHangUp();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onHangUp]);

  const primarySrc = call.imageUrl || PRIMARY_GHOST_IMAGES[call.framePhase];
  const resolvedSrc = failedUrls[primarySrc] ? FALLBACK_GHOST_IMAGES[call.framePhase] : primarySrc;

  return (
    <div
      className={`dntu-ghost-call-card ${reducedFlashing ? '' : 'vibrating'}`}
      role="alertdialog"
      aria-label={`Cuộc gọi video đến từ ${call.callerNameVi}`}
    >
      <div className="dntu-ghost-call-notch" aria-hidden="true" />
      <div className="dntu-ghost-call-statusbar">
        <span>
          <i className="dntu-ghost-call-live-dot" aria-hidden="true" />
          FACETIME 13Hz · NHIỄU SÓNG
        </span>
        <span>00:{String(Math.min(59, Math.floor(call.elapsedSec))).padStart(2, '0')} · 🔋13%</span>
      </div>

      <div className="dntu-ghost-call-caller">
        <strong>{call.callerNameVi}</strong>
        <span>{call.callerSubVi}</span>
      </div>

      <div className="dntu-ghost-call-viewport">
        <img
          src={resolvedSrc}
          alt={call.callerNameVi}
          className={`dntu-ghost-call-img ${call.framePhase}`}
          onError={() => {
            if (!failedUrls[primarySrc]) {
              setFailedUrls((prev) => ({ ...prev, [primarySrc]: true }));
            }
          }}
        />

        {/* CRT Scanlines + Vignette */}
        <div className="dntu-ghost-call-crt" aria-hidden="true" />
        {!reducedFlashing && <div className="dntu-scare-vhs-tear-bar" aria-hidden="true" />}

        {/* Cracked Smartphone Tempered-Glass Spiderweb Fracture SVG */}
        <svg className="dntu-ghost-call-cracks" viewBox="0 0 300 200" fill="none" aria-hidden="true">
          <g stroke="rgba(248, 250, 252, 0.58)" strokeWidth="1.2">
            <path d="M236 38 L188 74 L118 96 L42 152" />
            <path d="M236 38 L272 8 L296 42" />
            <path d="M236 38 L254 114 L292 176" />
            <path d="M236 38 L164 22 L88 14" />
            <path d="M188 74 L212 146 L176 196" />
            <path d="M118 96 L84 62 L14 48" />
            <path d="M214 26 A26 26 0 0 1 258 56" stroke="rgba(248, 113, 113, 0.45)" />
            <path d="M196 18 A46 46 0 0 1 268 74" stroke="rgba(248, 250, 252, 0.32)" />
          </g>
        </svg>
      </div>

      {/* Distorted 13Hz Voice Waveform */}
      <div className="dntu-ghost-call-waveform" aria-hidden="true">
        {WAVEFORM_SEEDS.map((seed, idx) => (
          <span
            key={idx}
            className="dntu-ghost-call-wavebar"
            style={{
              height: `${Math.round(8 + seed * 15)}px`,
              animationPlayState: reducedFlashing ? 'paused' : 'running',
              animationDelay: `${(idx * 0.07).toFixed(2)}s`,
            }}
          />
        ))}
      </div>

      {/* Whisper Transcript */}
      <p className="dntu-ghost-call-transcript">“{call.transcriptVi}”</p>

      {/* Interactive Hang-up Control */}
      <button type="button" className="dntu-ghost-call-hangup-btn" onClick={onHangUp}>
        📵 [Space / Click] Tắt máy
      </button>
    </div>
  );
};

/**
 * Diegetic HUD Terror Layers for "HỌC KỲ THỨ 13 — ĐÊM KHÓA CỔNG DNTU":
 * 1. Hijacked Ghost FaceTime Call Overlay (`activeGhostCall`)
 * 2. Subliminal Vermilion Talisman (Bùa Chu Sa) & VHS Tracking Tear Overlay (`glitchOverlay > 0`, honoring `reducedFlashing`)
 * 3. Arterial Blood Vignette Pulse & Cursed Portrait Top-Edge Bleed (`redSurge` / `cursedPortrait`)
 * 4. Eerie Vietnamese Whisper / Scare Caption (`scareBannerVi`)
 */
export const DntuScareOverlays: React.FC<DntuScareOverlaysProps> = ({
  scare,
  output,
  reducedFlashing = false,
  onDismissGhostCall,
}) => {
  const frame = scare ?? output ?? null;
  const [locallyDismissedCallId, setLocallyDismissedCallId] = useState<string | null>(null);

  const activeCall =
    frame?.activeGhostCall && frame.activeGhostCall.callId !== locallyDismissedCallId
      ? frame.activeGhostCall
      : null;

  const handleHangUp = useCallback(() => {
    if (frame?.activeGhostCall) {
      setLocallyDismissedCallId(frame.activeGhostCall.callId);
    }
    onDismissGhostCall?.();
  }, [frame?.activeGhostCall, onDismissGhostCall]);

  if (!frame) return null;

  const glitch = Math.max(0, Math.min(1, frame.glitchOverlay));
  const effectiveGlitch = reducedFlashing ? Math.min(0.24, glitch * 0.4) : glitch;
  const bloodIntensity = Math.max(0, Math.min(1, Math.max(frame.redSurge, frame.cursedPortrait ? 0.55 : 0)));
  const effectiveBlood = reducedFlashing ? Math.min(0.38, bloodIntensity * 0.65) : bloodIntensity;
  const showTalisman = reducedFlashing ? glitch > 0.18 : glitch > 0.42;

  const hasAnyLayer =
    effectiveBlood > 0.02 ||
    effectiveGlitch > 0.02 ||
    frame.cursedPortrait ||
    Boolean(frame.scareBannerVi) ||
    Boolean(activeCall);

  if (!hasAnyLayer) return null;

  return (
    <div className="dntu-scare-hud-root" data-testid="dntu-scare-overlays">
      <style>{SCARE_OVERLAY_CSS}</style>

      {/* 1. Blood Vignette Pulse + Cursed Portrait Top Bleed */}
      {effectiveBlood > 0.02 && (
        <div
          className={`dntu-scare-blood-vignette ${!reducedFlashing && effectiveBlood > 0.35 ? 'pulsing' : ''}`}
          style={{ opacity: Number(effectiveBlood.toFixed(3)) }}
          aria-hidden="true"
        />
      )}
      {frame.cursedPortrait && (
        <div
          className="dntu-scare-cursed-bleed"
          style={{ opacity: reducedFlashing ? 0.42 : 0.85 }}
          aria-hidden="true"
        />
      )}

      {/* 2. Subliminal Vermilion Talisman (Bùa Chu Sa) & VHS Tracking Tear Overlay */}
      {effectiveGlitch > 0.02 && (
        <div
          className="dntu-scare-vhs-layer"
          style={{ opacity: Number((effectiveGlitch * 0.82).toFixed(3)) }}
          aria-hidden="true"
        >
          {!reducedFlashing && <div className="dntu-scare-vhs-tear-bar" />}
        </div>
      )}

      {showTalisman && (
        <div
          className="dntu-scare-talisman-wrap"
          style={{
            opacity: Number((reducedFlashing ? 0.12 : Math.min(0.36, (glitch - 0.35) * 0.62)).toFixed(3)),
          }}
          aria-hidden="true"
        >
          <svg width="260" height="440" viewBox="0 0 260 440" fill="none">
            <rect
              x="18"
              y="14"
              width="224"
              height="412"
              rx="8"
              stroke="#dc2626"
              strokeWidth="4"
              fill="rgba(69, 10, 10, 0.18)"
            />
            <rect
              x="28"
              y="24"
              width="204"
              height="392"
              stroke="#f87171"
              strokeWidth="1.6"
              strokeDasharray="10 6"
            />
            <circle cx="130" cy="84" r="34" stroke="#ef4444" strokeWidth="3.2" />
            <path
              d="M130 44 L130 356 M86 84 L174 84 M94 146 L166 146 L102 198 L162 198 L130 262 M88 292 Q130 264 172 292 M96 328 L164 328"
              stroke="#ef4444"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <text
              x="130"
              y="388"
              textAnchor="middle"
              fill="#fecaca"
              fontSize="13"
              fontWeight="800"
              letterSpacing="3"
            >
              HỌC KỲ XIII · K17-013
            </text>
          </svg>
        </div>
      )}

      {/* 3. Eerie Whisper / Jumpscare Caption */}
      {frame.scareBannerVi && (
        <div className="dntu-scare-whisper-banner" role="status" aria-live="assertive">
          ✦ {frame.scareBannerVi} ✦
        </div>
      )}

      {/* 4. Hijacked Vibrating Ghost FaceTime Call Overlay */}
      {activeCall && (
        <DntuGhostCallOverlay call={activeCall} reducedFlashing={reducedFlashing} onHangUp={handleHangUp} />
      )}
    </div>
  );
};

export default DntuScareOverlays;
