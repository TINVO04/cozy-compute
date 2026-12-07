import {
  FARM_VALLEY_BLOCKERS,
  FARM_VALLEY_HEIGHT,
  FARM_VALLEY_PLOT_START,
  FARM_VALLEY_PLOT_TOTAL,
  FARM_VALLEY_SPAWN,
  FARM_VALLEY_WIDTH,
  type FarmMapKind,
} from '@cozy/game-data';
import type { WorldSpec } from './base.js';
import { BaseFarmRoom } from './farm-base.js';

/** Connected Farm 3.0 sub-map per owner (farm_valley:${ownerId}): Thung Lũng Hoa & Cảng Chợ Nổi. */
export class FarmValleyRoom extends BaseFarmRoom {
  protected static override expectedMapKind: FarmMapKind = 'farm_valley';
  protected readonly farmMapKind: FarmMapKind = 'farm_valley';
  protected readonly plotIndexMin = FARM_VALLEY_PLOT_START;
  protected readonly plotIndexMax = FARM_VALLEY_PLOT_START + FARM_VALLEY_PLOT_TOTAL - 1;

  protected world(): WorldSpec {
    return {
      width: FARM_VALLEY_WIDTH,
      height: FARM_VALLEY_HEIGHT,
      blockers: FARM_VALLEY_BLOCKERS,
      spawn: FARM_VALLEY_SPAWN,
    };
  }

  protected defaultLabel() {
    return 'Thung Lũng Hoa & Chợ Nổi';
  }

  protected ownerLabel(ownerName: string) {
    return `Thung Lũng Hoa ${ownerName}`;
  }

  override onCreate(options: { ownerId?: string }) {
    super.onCreate(options);
    this.onSecureMessage(
      'farm:portal_main',
      { bucket: 'ws.farm.portal', capacity: 3, refillPerSec: 1, maxBytes: 256 },
      async (client) => {
        await this.issuePortalTicket(client, 'farm', 'farm:travel_main');
      },
    );
  }
}
