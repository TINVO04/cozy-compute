import { Car, Hand, Minus, Plus, Smile, Sparkles, Sword, Tractor } from 'lucide-react';
import { useEffect, useState } from 'react';
import { swordStyle, vehicleById, weaponFamily } from '@cozy/game-data';
import type { Me } from '../../lib/api';
import { net } from '../../game/net';
import { strikeButton, strikeNow } from '../../game/scenes';
import { triggerHaptic, useDevice } from '../../lib/device';
import { getActiveFarmTool, useFarmUi, type FarmNearbyTarget } from '../../lib/farm-store';
import { play } from '../../lib/sound';
import { isFarmRoomKind, useUi } from '../../lib/store';
import { useSecretWait } from '../FightBar';
import { VirtualJoystick } from './VirtualJoystick';

const QUICK_EMOTES: readonly [string, string, string][] = [
  ['wave', '👋', 'Chào'],
  ['heart', '❤️', 'Tim'],
  ['laugh', '😄', 'Cười'],
  ['thumbs', '👍', 'Đỉnh'],
  ['sparkle', '✨', 'Lấp lánh'],
  ['clap', '👏', 'Vỗ tay'],
];

function getFarmInteractLabel(
  target: FarmNearbyTarget | null,
  tractorDriving: boolean,
  tractorMode: string,
  activeSlot: number,
  pinnedSlots: Record<number, string | null>,
  activeFertilizerId: string | null,
): string {
  if (tractorDriving) {
    if (tractorMode === 'till') return 'Xới Hàng';
    if (tractorMode === 'water') return 'Tưới Luống';
    if (tractorMode === 'plant') return 'Gieo Luống';
    return 'Gặt Luống';
  }
  if (!target) return 'Tương tác';
  if (target.poiId === 'farm_well' || target.poiId === 'farm_pond') return 'Múc nước';
  if (target.kind === 'animal') return 'Chăm thú';
  if (target.kind === 'boat') return 'Chợ Nổi';
  if (target.kind === 'gate' || target.kind === 'portal') return 'Đi qua';
  if (target.kind === 'tractor') return 'Máy Cày';
  if (target.kind === 'helper' || target.kind === 'scarecrow') return 'Trợ Lý';
  if (target.kind === 'plot') {
    const tool = getActiveFarmTool({ activeSlot, pinnedSlots, activeFertilizerId, snapshot: null });
    if (tool.tool === 'hoe') return 'Cuốc';
    if (tool.tool === 'watering_can') return 'Tưới';
    if (tool.tool === 'scythe') return 'Gặt';
    if (tool.tool === 'seed') return 'Gieo';
    if (tool.tool === 'fertilizer') return 'Bón phân';
    return 'Xem ô';
  }
  return 'Mở';
}

/**
 * Lazy-loaded Mobile 2D World Touch Overlay covering ALL 13 Phaser scenes:
 * - Left analog multi-touch joystick (writes directly into zero-GC `virtualInput` bus).
 * - Right thumb cluster: Contextual Interact (triggers `[E]` handlers universally + Farm direct actions),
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
  const tractorMode = useFarmUi((s) => s.tractorMode);
  const farmNearbyTarget = useFarmUi((s) => s.nearbyTarget);
  const farmActiveSlot = useFarmUi((s) => s.activeSlot);
  const farmPinnedSlots = useFarmUi((s) => s.pinnedSlots);
  const farmActiveFert = useFarmUi((s) => s.activeFertilizerId);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const secretWait = useSecretWait();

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
  const bow = weaponFamily(me.appearance.sword) === 'bow';
  const hasVehicle = Boolean(vehicleById(me.appearance.vehicle));
  const inFarm = isFarmRoomKind(room.kind);
  const interactReady = inFarm ? Boolean(tractorDriving || farmNearbyTarget) : Boolean(zone);
  const interactLabel = inFarm
    ? getFarmInteractLabel(
        farmNearbyTarget,
        tractorDriving,
        tractorMode,
        farmActiveSlot,
        farmPinnedSlots,
        farmActiveFert,
      )
    : 'Tương tác';

  const fireInteract = () => {
    triggerHaptic(18);
    play('click');
    if (inFarm) {
      if (tractorDriving) {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }),
        );
        return;
      }
      if (farmNearbyTarget) {
        useFarmUi.getState().requestFarmInteract(farmNearbyTarget);
        return;
      }
    }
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

            {!tractorDriving ? (
              <button
                type="button"
                className="mobile-touch-btn mobile-touch-btn--round"
                aria-label={bow ? 'Bắn, giữ để kéo căng' : 'Đánh'}
                onPointerDown={(e) => {
                  triggerHaptic(15);
                  strikeButton.onPointerDown(e);
                }}
                onClick={strikeButton.onClick}
              >
                <Sword size={18} />
                <span>{bow ? 'Bắn' : 'Đánh'}</span>
              </button>
            ) : null}

            {!tractorDriving && !isCombatRoom && swordStyle(me.appearance.sword)?.secret ? (
              <button
                type="button"
                className="mobile-touch-btn mobile-touch-btn--round"
                aria-label={`Bí kíp ${swordStyle(me.appearance.sword)!.secret!.name}`}
                disabled={secretWait > 0}
                onClick={() => {
                  triggerHaptic(30);
                  strikeNow('secret');
                }}
              >
                <Sparkles size={18} />
                <span>{secretWait ? `${secretWait}s` : 'Bí kíp'}</span>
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
              className={`mobile-touch-btn mobile-touch-btn--primary ${interactReady ? 'is-ready' : ''}`}
              aria-label={interactLabel}
              data-testid="mobile-interact-btn"
              onClick={fireInteract}
            >
              <Hand size={22} />
              <span>{interactLabel}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
