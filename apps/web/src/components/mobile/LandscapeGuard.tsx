import { Maximize2, RotateCw, Smartphone } from 'lucide-react';
import { requestLandscapeFullscreen, useDevice } from '../../lib/device';

/**
 * Landscape-first prompt for mobile touch sessions when the phone is held upright (portrait).
 * - Never renders on Desktop (`touchControlsActive === false`).
 * - Never blocks Auth screen (only mounted inside active game / Tour / Horror views).
 * - Always offers a non-blocking escape hatch ("Chơi tạm màn hình dọc") so rotation-locked
 *   iOS devices are never trapped.
 */
export function LandscapeGuard() {
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const viewportTier = useDevice((s) => s.viewportTier);
  const orientation = useDevice((s) => s.orientation);
  const portraitBypassed = useDevice((s) => s.portraitBypassed);
  const setPortraitBypassed = useDevice((s) => s.setPortraitBypassed);

  if (!touchControlsActive || viewportTier !== 'phone' || orientation !== 'portrait' || portraitBypassed) {
    return null;
  }

  return (
    <div
      className="mobile-rotate-guard"
      role="dialog"
      aria-modal="true"
      aria-label="Xoay ngang điện thoại để chơi Cozy Biên Hòa"
    >
      <div className="mobile-rotate-card">
        <div className="mobile-rotate-icon" aria-hidden="true">
          <Smartphone size={40} />
          <RotateCw size={22} className="mobile-rotate-spin" />
        </div>
        <h2>Xoay ngang điện thoại để trải nghiệm tốt nhất</h2>
        <p>
          Cozy Biên Hòa MMO được tối ưu cho chế độ <strong>màn hình ngang (Landscape)</strong> giống game nhập
          vai di động — góc nhìn rộng hơn, joystick và cụm kỹ năng thoải mái hơn.
        </p>
        <div className="mobile-rotate-actions">
          <button
            type="button"
            className="mobile-rotate-btn mobile-rotate-btn--primary"
            onClick={() => void requestLandscapeFullscreen()}
          >
            <Maximize2 size={16} aria-hidden="true" />
            Toàn màn hình ngang
          </button>
          <button
            type="button"
            className="mobile-rotate-btn mobile-rotate-btn--ghost"
            onClick={() => setPortraitBypassed(true)}
          >
            Chơi tạm màn hình dọc
          </button>
        </div>
      </div>
    </div>
  );
}
