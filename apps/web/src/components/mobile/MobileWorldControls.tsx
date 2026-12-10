import { Car, Hand, Minus, Plus, Smile, Tractor } from 'lucide-react';
import { useEffect, useState } from 'react';
import { vehicleById } from '@cozy/game-data';
import type { Me } from '../../lib/api';
import { net } from '../../game/net';
import { triggerHaptic, useDevice } from '../../lib/device';
import { useFarmUi } from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { isFarmRoomKind, useUi } from '../../lib/store';
import { VirtualJoystick } from './VirtualJoystick';

const QUICK_EMOTES: readonly [string, string, string][] = [
  ['wave', '👋', 'Chào'],
  ['heart', '❤️', 'Tim'],
  ['laugh', '😄', 'Cười'],
  ['thumbs', '👍', 'Đỉnh'],
  ['sparkle', '✨', 'Lấp lánh'],
  ['clap', '👏', 'Vỗ tay'],
];

/**
 * Lazy-loaded Mobile 2D World Touch Overlay covering ALL 13 Phaser scenes:
 * - Left analog multi-touch joystick (writes directly into zero-GC `virtualInput` bus).
 * - Right thumb cluster: Contextual Interact (triggers `[E]` handlers universally),
 *   Emote wheel, Vehicle / Farm Tractor quick toggle, and +/- Zoom controls.
 * - Automatically hides while modals, activities, dialogue, or apartment editor are active.
 * - Never mounts on Desktop (`touchControlsActive === false`).
 */
export default function MobileWorldControls({ me }: { me: Me }) {
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const room = useUi((s) => s.room);
  const zone = useUi((s) => s.zone);
  const panel = useUi((s) => s.panel);
  const activity = useUi((s) => s.activity);
  const activeDialogue = useUi((s) => s.activeDialogue);
  const openModalCount = useUi((s) => s.openModalCount);
  const editingApartment = useUi((s) => s.editingApartment);
  const tractorDriving = useFarmUi((s) => s.tractorDriving);
  const [emoteOpen, setEmoteOpen] = useState(false);

  useEffect(() => {
    if (panel || activity || activeDialogue || openModalCount > 0) {
      setEmoteOpen(false);
    }
  }, [panel, activity, activeDialogue, openModalCount]);

  if (
    !touchControlsActive ||
    room.kind === 'horror' ||
    panel !== null ||
    activity !== null ||
    activeDialogue !== null ||
    openModalCount > 0 ||
    editingApartment
  ) {
    return null;
  }

  // Cave & Martial render their own dedicated combat skill arcs on the right;
  // we still provide the Left Virtual Joystick for 360-degree movement/kiting!
  const isCombatRoom = room.kind === 'cave' || room.kind === 'martial';
  const hasVehicle = Boolean(vehicleById(me.appearance.vehicle));
  const inFarm = isFarmRoomKind(room.kind);

  const fireInteract = () => {
    triggerHaptic(18);
    play('click');
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', bubbles: true, cancelable: true }),
    );
  };

  const toggleVehicle = () => {
    triggerHaptic(15);
    play('click');
    if (inFarm && tractorDriving) {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 't', code: 'KeyT', bubbles: true, cancelable: true }),
      );
      return;
    }
    net.send('vehicle:toggle', {});
  };

  const toggleTractor = () => {
    triggerHaptic(15);
    play('click');
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 't', code: 'KeyT', bubbles: true, cancelable: true }),
    );
  };

  return (
    <div className="mobile-world-controls" data-testid="mobile-world-controls">
      <div className="mobile-world-left">
        <VirtualJoystick
          size={isCombatRoom ? 'compact' : 'normal'}
          ariaLabel="Di chuyển nhân vật bằng cần gạt cảm ứng"
        />
      </div>

      {!isCombatRoom ? (
        <div className="mobile-world-right">
          {emoteOpen ? (
            <div
              className="mobile-world-subrow"
              style={{
                background: 'rgba(15, 23, 42, 0.88)',
                padding: '6px 8px',
                borderRadius: 16,
                border: '1px solid rgba(255,255,255,0.22)',
              }}
              role="menu"
              aria-label="Chọn biểu cảm nhanh"
            >
              {QUICK_EMOTES.map(([id, icon, label]) => (
                <button
                  key={id}
                  type="button"
                  role="menuitem"
                  className="mobile-touch-btn mobile-touch-btn--round"
                  style={{ width: 40, height: 40, fontSize: '1.05rem' }}
                  aria-label={label}
                  onClick={() => {
                    triggerHaptic(12);
                    net.send('emote', { emote: id });
                    setEmoteOpen(false);
                  }}
                >
                  {icon}
                </button>
              ))}
            </div>
          ) : null}

          <div className="mobile-world-subrow">
            <button
              type="button"
              className="mobile-touch-btn mobile-touch-btn--round"
              aria-label="Thu nhỏ bản đồ"
              onClick={() => useUi.getState().setZoom((z) => z - 0.15)}
            >
              <Minus size={18} />
            </button>
            <button
              type="button"
              className="mobile-touch-btn mobile-touch-btn--round"
              aria-label="Phóng to bản đồ"
              onClick={() => useUi.getState().setZoom((z) => z + 0.15)}
            >
              <Plus size={18} />
            </button>
            <button
              type="button"
              className={`mobile-touch-btn mobile-touch-btn--round ${emoteOpen ? 'mobile-touch-btn--active' : ''}`}
              aria-label="Biểu cảm"
              aria-pressed={emoteOpen}
              onClick={() => {
                triggerHaptic(12);
                setEmoteOpen((v) => !v);
              }}
            >
              <Smile size={18} />
            </button>
          </div>

          <div className="mobile-world-subrow" style={{ alignItems: 'flex-end' }}>
            {inFarm ? (
              <button
                type="button"
                className={`mobile-touch-btn mobile-touch-btn--round ${tractorDriving ? 'mobile-touch-btn--amber' : ''}`}
                aria-label={tractorDriving ? 'Xuống máy cày' : 'Lái máy cày'}
                onClick={toggleTractor}
              >
                <Tractor size={18} />
                <span>{tractorDriving ? 'Xuống' : 'Cày'}</span>
              </button>
            ) : null}

            {(room.kind === 'town' || inFarm) && hasVehicle ? (
              <button
                type="button"
                className="mobile-touch-btn mobile-touch-btn--round"
                aria-label="Lên hoặc xuống xe"
                onClick={toggleVehicle}
              >
                <Car size={18} />
                <span>Xe</span>
              </button>
            ) : null}

            <button
              type="button"
              className={`mobile-touch-btn mobile-touch-btn--primary ${zone ? 'is-ready' : ''}`}
              aria-label="Tương tác"
              data-testid="mobile-interact-btn"
              onClick={fireInteract}
            >
              <Hand size={22} />
              <span>Tương tác</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
