import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { CaveSnapshot } from '@cozy/game-data';
import { guardCaveNavigation, useCave } from './cave-state';
import { useUi } from '../lib/store';

describe('guardCaveNavigation', () => {
  beforeEach(() => {
    useCave.getState().reset();
    useUi.setState({ room: { kind: 'town', label: 'Thị trấn' } });
  });

  it('executes immediately when outside Cave or on Floor 0 Camp', () => {
    const run = vi.fn();
    guardCaveNavigation(run, { destinationLabel: 'Căn hộ' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(useCave.getState().confirmAction).toBeNull();

    run.mockClear();
    useUi.setState({ room: { kind: 'cave', label: 'Trạm Cửa Hang Ngọc' } });
    useCave.getState().setSnapshot({ floor: 0 } as CaveSnapshot);
    guardCaveNavigation(run, { destinationLabel: 'Căn hộ' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(useCave.getState().confirmAction).toBeNull();
  });

  it('intercepts room jumps during active Cave combat (floor > 0) and queues confirmation', () => {
    const run = vi.fn();
    useUi.setState({ room: { kind: 'cave', label: 'Hang Ngọc · Tầng 7/18' } });
    useCave.getState().setSnapshot({ floor: 7 } as CaveSnapshot);

    guardCaveNavigation(run, { destinationLabel: 'Trang Trại Cá Nhân' });
    expect(run).not.toHaveBeenCalled();
    expect(useCave.getState().confirmAction).toBe('exit_town');
    expect(useCave.getState().pendingNav?.title).toContain('Trang Trại Cá Nhân');

    // Confirming executes the deferred navigation cleanly
    useCave.getState().pendingNav?.run();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
