import { SHOWROOM_PEDESTALS, vehicleById } from '@cozy/game-data';
import { useEffect } from 'react';
import { net } from '../../game/net';
import { useUi } from '../../lib/store';
import { Button } from '../../ui/primitives';
import './showroom.css';

const total = SHOWROOM_PEDESTALS.reduce((sum, group) => sum + group.vehicles.length, 0);

export function ShowroomHud() {
  const id = useUi((s) => s.showroomVehicle);
  const pedestalIndex = useUi((s) => s.showroomPedestalIndex);
  const panel = useUi((s) => s.panel);
  const activeDialogue = useUi((s) => s.activeDialogue);
  const vehicle = vehicleById(id);
  const pedestal = pedestalIndex !== null ? (SHOWROOM_PEDESTALS[pedestalIndex] ?? null) : null;
  const currentIdx = pedestal && id ? pedestal.vehicles.indexOf(id) : -1;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.repeat ||
        panel ||
        activeDialogue ||
        document.querySelector('.backdrop') ||
        (e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')
      )
        return;
      if (e.key.toLowerCase() === 'e' && pedestalIndex !== null) {
        e.preventDefault();
        useUi.getState().cycleShowroomPedestal(1);
      }
      if (e.key === 'Escape') void net.goTown('showroom');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [id, pedestalIndex, panel, activeDialogue]);

  if (panel || activeDialogue) return null;

  return (
    <div className="hud-bottom showroom-dock">
      <div className="showroom-controls">
        <div role="status" className="showroom-summary">
          <strong>{vehicle?.name ?? 'Gara Bạc Hà · ' + total + ' mẫu xe'}</strong>
          <span>
            {vehicle
              ? vehicle.price.toLocaleString('vi-VN') + ' Xu · ' + vehicle.speed + ' px/s'
              : 'Đến gần bục để chọn xe hoặc gặp Minh Quân.'}
          </span>
        </div>
        {vehicle && pedestal ? (
          <>
            <Button
              size="sm"
              onClick={() => useUi.getState().cycleShowroomPedestal(-1)}
              aria-label="Mẫu xe trước"
            >
              ◀
            </Button>
            <Button
              size="sm"
              onClick={() => useUi.getState().cycleShowroomPedestal(1)}
              aria-label="Mẫu xe tiếp theo (E)"
            >
              <span className="kbd">E</span> {currentIdx + 1}/{pedestal.vehicles.length} ▶
            </Button>
          </>
        ) : null}
        <Button variant="primary" size="sm" onClick={() => useUi.getState().setPanel('shop-vehicles')}>
          {vehicle ? 'Xem & mua xe' : 'Xem tất cả xe'}
        </Button>
        <Button size="sm" onClick={() => void net.goTown('showroom')}>
          Ra sân gara
        </Button>
      </div>
    </div>
  );
}
