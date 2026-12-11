import {
  Anchor,
  BookOpen,
  Box,
  Calendar,
  Cog,
  Flame,
  Home,
  Maximize2,
  Package,
  Receipt,
  ScrollText,
  Shirt,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Store,
  Tractor,
  User,
  Users,
  Vibrate,
  Wrench,
  X,
} from 'lucide-react';
import { requestLandscapeFullscreen, useDevice, type TouchControlsMode } from '../../lib/device';
import { useFarmUi } from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { isFarmRoomKind, useUi, type Panel } from '../../lib/store';
import { IconButton } from '../../ui/primitives';

export function MobileQuickMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const room = useUi((s) => s.room);
  const setPanel = useUi((s) => s.setPanel);
  const inFarm = isFarmRoomKind(room.kind);
  const touchMode = useDevice((s) => s.touchMode);
  const setTouchMode = useDevice((s) => s.setTouchMode);
  const tapToMove = useDevice((s) => s.tapToMove);
  const setTapToMove = useDevice((s) => s.setTapToMove);
  const haptics = useDevice((s) => s.haptics);
  const setHaptics = useDevice((s) => s.setHaptics);
  const lookSensitivity = useDevice((s) => s.lookSensitivity);
  const setLookSensitivity = useDevice((s) => s.setLookSensitivity);

  if (!open) return null;

  const goPanel = (p: Panel) => {
    play('click');
    setPanel(p);
    onClose();
  };

  const cycleTouchMode = () => {
    const order: TouchControlsMode[] = ['auto', 'on', 'off'];
    const next = order[(order.indexOf(touchMode) + 1) % order.length]!;
    play('click');
    setTouchMode(next);
  };

  return (
    <div
      className="mobile-quickmenu-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Menu nhanh di động"
      onClick={onClose}
    >
      <div className="mobile-quickmenu-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: '0.96rem' }}>Menu Nhanh &amp; Cảm Ứng</strong>
          <IconButton label="Đóng menu nhanh" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </div>

        {inFarm ? (
          <div style={{ display: 'grid', gap: 6 }}>
            <strong style={{ fontSize: '0.84rem', color: 'var(--primary, #15803d)' }}>
              🌾 Lối Tắt Nông Trại
            </strong>
            <div className="mobile-quickmenu-grid">
              <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('farm-shop')}>
                <Store size={18} />
                <span>Bác Sáu</span>
              </button>
              <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('farm-silo')}>
                <Box size={18} />
                <span>Kho Silo</span>
              </button>
              <button
                type="button"
                className="mobile-quickmenu-tile"
                onClick={() => {
                  useFarmUi.getState().setBarnFacilityFilter('all');
                  goPanel('farm-barn');
                }}
              >
                <span aria-hidden style={{ fontSize: 16 }}>
                  🐄
                </span>
                <span>Chuồng &amp; Ao</span>
              </button>
              <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('farm-artisan')}>
                <Cog size={18} />
                <span>Xưởng</span>
              </button>
              <button
                type="button"
                className="mobile-quickmenu-tile"
                onClick={() => {
                  useFarmUi.getState().setOrderBoardTab('orders');
                  goPanel('farm-orders');
                }}
              >
                <ScrollText size={18} />
                <span>Đơn Hàng</span>
              </button>
              <button
                type="button"
                className="mobile-quickmenu-tile"
                onClick={() => {
                  useFarmUi.getState().setUpgradesTab('tools');
                  goPanel('farm-upgrades');
                }}
              >
                <Wrench size={18} />
                <span>Nâng Cấp</span>
              </button>
              <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('farm-tractor')}>
                <Tractor size={18} />
                <span>Máy Cày</span>
              </button>
              <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('farm-helpers')}>
                <Users size={18} />
                <span>Trợ Lý</span>
              </button>
              <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('farm-market')}>
                <Anchor size={18} />
                <span>Chợ Nổi</span>
              </button>
            </div>
          </div>
        ) : null}

        <div className="mobile-quickmenu-grid">
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('backpack')}>
            <Package size={18} />
            <span>Balo</span>
          </button>
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('daily')}>
            <Flame size={18} />
            <span>Nhiệm vụ</span>
          </button>
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('events')}>
            <Calendar size={18} />
            <span>Sự kiện</span>
          </button>
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('apartments')}>
            <Home size={18} />
            <span>Căn hộ</span>
          </button>
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('wardrobe')}>
            <Shirt size={18} />
            <span>Tủ đồ</span>
          </button>
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('fishdex')}>
            <BookOpen size={18} />
            <span>Từ điển cá</span>
          </button>
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('resident')}>
            <Sparkles size={18} />
            <span>Cư dân</span>
          </button>
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('profile')}>
            <User size={18} />
            <span>Hồ sơ</span>
          </button>
          <button type="button" className="mobile-quickmenu-tile" onClick={() => goPanel('ledger')}>
            <Receipt size={18} />
            <span>Giao dịch</span>
          </button>
        </div>

        <div
          style={{
            borderTop: '1px solid var(--line, #e6dfd5)',
            paddingTop: 10,
            display: 'grid',
            gap: 8,
          }}
        >
          <strong style={{ fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <SlidersHorizontal size={15} /> Cài đặt Di động
          </strong>

          <button
            type="button"
            className="menu-item"
            style={{ width: '100%', justifyContent: 'space-between' }}
            onClick={cycleTouchMode}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Smartphone size={15} /> Điều khiển cảm ứng
            </span>
            <strong>{touchMode === 'auto' ? 'Tự động' : touchMode === 'on' ? 'Luôn bật' : 'Tắt'}</strong>
          </button>

          <button
            type="button"
            className="menu-item"
            style={{ width: '100%', justifyContent: 'space-between' }}
            onClick={() => {
              play('click');
              setTapToMove(!tapToMove);
            }}
          >
            <span>Chạm đất để đi (Tap-to-Move)</span>
            <strong>{tapToMove ? 'Bật' : 'Tắt'}</strong>
          </button>

          <button
            type="button"
            className="menu-item"
            style={{ width: '100%', justifyContent: 'space-between' }}
            onClick={() => {
              play('click');
              setHaptics(!haptics);
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Vibrate size={15} /> Rung phản hồi
            </span>
            <strong>{haptics ? 'Bật' : 'Tắt'}</strong>
          </button>

          <label style={{ display: 'grid', gap: 4, fontSize: '0.8rem', padding: '4px 8px' }}>
            <span style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Độ nhạy xoay 3D</span>
              <strong>{Math.round(lookSensitivity * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.1}
              value={lookSensitivity}
              onChange={(e) => setLookSensitivity(Number(e.target.value))}
            />
          </label>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              play('click');
              void requestLandscapeFullscreen();
              onClose();
            }}
          >
            <Maximize2 size={15} /> Bật Toàn Màn Hình Ngang
          </button>
        </div>
      </div>
    </div>
  );
}
