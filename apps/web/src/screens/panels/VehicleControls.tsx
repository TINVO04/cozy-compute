import { Car, Warehouse } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { vehicleById } from '@cozy/game-data';
import type { Me } from '../../lib/api';
import { net } from '../../game/net';
import { useFarmUi } from '../../lib/farm-store';
import { useRefreshEconomy, useQueryClient } from '../../lib/queries';
import { isFarmRoomKind, useUi } from '../../lib/store';

const VEHICLE_ACTION_COOLDOWN_MS = 750;

export function VehicleControls({ me }: { me: Me }) {
  const room = useUi((s) => s.room);
  const connection = useUi((s) => s.connection);
  const tractorDriving = useFarmUi((s) => s.tractorDriving);
  const [driving, setDriving] = useState(false);
  const [canMount, setCanMount] = useState(false);
  const lastActionRef = useRef(0);
  const vehicle = vehicleById(me.appearance.vehicle);
  const refresh = useRefreshEconomy();
  const qc = useQueryClient();

  const sendThrottled = (type: string, payload: Record<string, unknown>) => {
    const now = Date.now();
    if (now - lastActionRef.current < VEHICLE_ACTION_COOLDOWN_MS) return;
    lastActionRef.current = now;
    net.send(type, payload);
  };

  useEffect(
    () =>
      net.onRoomMessage<{ text: string }>('traffic:fine', (msg) => {
        refresh();
        void qc.invalidateQueries({ queryKey: ['ledger'] });
        useUi.getState().toast({ kind: 'error', title: 'Biên bản giao thông', body: msg.text });
      }),
    [qc, refresh],
  );
  useEffect(() => {
    let lastDriving = false;
    let lastCanMount = false;
    const syncVehicle = () => {
      if (document.hidden) return;
      const ui = useUi.getState();
      if (ui.room.kind !== 'town' && !isFarmRoomKind(ui.room.kind)) return;
      const state = net.room?.state as
        { players?: Map<string, { vehicle?: string; x: number; y: number }> } | undefined;
      const player = state?.players?.get(net.room?.sessionId ?? '');
      const nextDriving = Boolean(player?.vehicle);
      const nextCanMount = Boolean(player);
      if (nextDriving !== lastDriving) {
        lastDriving = nextDriving;
        setDriving(nextDriving);
      }
      if (nextCanMount !== lastCanMount) {
        lastCanMount = nextCanMount;
        setCanMount(nextCanMount);
      }
    };
    syncVehicle();
    const timer = window.setInterval(syncVehicle, 350);
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const ui = useUi.getState();
      if (
        e.repeat ||
        el.closest('input, textarea, select, [contenteditable=true]') ||
        ui.panel ||
        ui.activity ||
        ui.openModalCount > 0
      )
        return;
      if (e.key.toLowerCase() === 'v' && (ui.room.kind === 'town' || isFarmRoomKind(ui.room.kind))) {
        if (isFarmRoomKind(ui.room.kind) && useFarmUi.getState().tractorDriving) return;
        e.preventDefault();
        sendThrottled('vehicle:toggle', {});
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      clearInterval(timer);
      window.removeEventListener('keydown', key);
    };
  }, []);
  if (room.kind !== 'town' && !isFarmRoomKind(room.kind)) return null;
  const blockedByTractor = isFarmRoomKind(room.kind) && tractorDriving;
  return (
    <>
      {room.kind === 'town' && (
        <button
          className="hud-tool"
          title="Cửa hàng xe & gara"
          aria-label="Cửa hàng xe & gara"
          onClick={() => sendThrottled('showroom:enter', {})}
        >
          <Warehouse size={20} />
        </button>
      )}
      {vehicle ? (
        <div className="vctrl-wrap">
          <button
            type="button"
            className="hud-tool"
            disabled={connection !== 'online' || blockedByTractor || (!driving && !canMount)}
            aria-pressed={driving}
            aria-label={
              blockedByTractor
                ? 'Đang lái Máy Cày (Nhấn T để xuống máy)'
                : driving
                  ? 'Xuống xe (V)'
                  : 'Lên xe (V)'
            }
            title={
              blockedByTractor
                ? 'Đang lái Máy Cày — nhấn [T] để xuống máy trước khi đổi sang xe cá nhân'
                : `${vehicle.name} — ${driving ? 'Xuống xe (V)' : 'Lên xe (V)'}`
            }
            onClick={() => !blockedByTractor && sendThrottled('vehicle:toggle', {})}
            style={
              driving
                ? { background: 'var(--primary)', color: '#ffffff', borderColor: 'var(--primary-2)' }
                : undefined
            }
          >
            <Car size={19} />
            <span style={{ fontSize: 10, fontWeight: 700 }}>V</span>
          </button>
          <div className="vctrl-popover" role="status" aria-live="polite">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              {vehicle.brand ? (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.16)',
                    color: '#f8fafc',
                  }}
                >
                  {vehicle.brand}
                </span>
              ) : null}
              <strong style={{ fontSize: 12.5 }}>{vehicle.name}</strong>
            </div>
            <div style={{ fontSize: 11.5, color: '#d4d4d8', lineHeight: 1.4 }}>
              {driving
                ? 'Đang lái · WASD/Mũi tên di chuyển · V để xuống xe'
                : canMount
                  ? 'Nhấn V hoặc bấm nút xe để lên lái ngay'
                  : 'Ra lòng đường hoặc sân gara rồi nhấn V để lên xe'}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
