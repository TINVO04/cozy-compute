import { afterEach, describe, expect, it } from 'vitest';
import {
  ALL_NPCS,
  NPC_REGISTRY,
  findStreetVendorNpcIdByName,
  getNpcDefinition,
  getShopNpcForPanel,
  isNpcShopPanel,
  type NpcShopPanelId,
} from './npc-registry';
import { useUi } from '../lib/store';

describe('npc-registry', () => {
  it('registers all 45 talkable NPCs with complete metadata and greetings', () => {
    expect(ALL_NPCS.length).toBeGreaterThanOrEqual(45);
    const ids = new Set<string>();
    for (const npc of ALL_NPCS) {
      expect(npc.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(npc.id)).toBe(false);
      ids.add(npc.id);
      expect(npc.name.trim().length).toBeGreaterThan(0);
      expect(npc.role.trim().length).toBeGreaterThan(0);
      expect(npc.location.trim().length).toBeGreaterThan(0);
      expect(npc.greetings.length).toBeGreaterThan(0);
      expect(npc.greetings[0]!.length).toBeGreaterThan(0);
      expect(npc.canvasAppearance.sceneBg.length).toBeGreaterThan(0);
    }
  });

  it('maps every shop panel to a valid shopkeeper NPC with reactions', () => {
    const shopPanels: NpcShopPanelId[] = [
      'shop-rods',
      'shop-fashion',
      'shop-furniture',
      'shop-vehicles',
      'farm-shop',
      'farm-market',
      'cave-shop',
      'shop-mystic',
    ];

    for (const panelId of shopPanels) {
      expect(isNpcShopPanel(panelId)).toBe(true);
      const npc = getShopNpcForPanel(panelId);
      expect(npc.shopPanel).toBe(panelId);
      expect(npc.shopReactions?.open).toBeTruthy();
    }

    expect(getShopNpcForPanel('farm-market', 'boat_co_khi').id).toBe('boat_co_khi');
    expect(getShopNpcForPanel('farm-market', 'boat_hoang_gia').id).toBe('boat_hoang_gia');
  });

  it('resolves all 6 town street vendors by display name', () => {
    expect(findStreetVendorNpcIdByName('Cô Lan · Bánh mì')).toBe('vendor_0');
    expect(findStreetVendorNpcIdByName('Chú Tư · Cà phê')).toBe('vendor_1');
    expect(findStreetVendorNpcIdByName('Dì Sáu · Trái cây')).toBe('vendor_2');
    expect(findStreetVendorNpcIdByName('Anh Bình · Kem')).toBe('vendor_3');
    expect(findStreetVendorNpcIdByName('Cô Hạnh · Hoa')).toBe('vendor_4');
    expect(findStreetVendorNpcIdByName('Bác Năm · Bắp')).toBe('vendor_5');
    expect(getNpcDefinition('does_not_exist')).toBeNull();
  });
});

describe('useUi NPC dialogue lifecycle', () => {
  afterEach(() => {
    useUi.getState().resetSessionState();
  });

  it('opens, advances multi-page talk-only dialogue, and closes cleanly', () => {
    const ui = useUi.getState();
    ui.openNpcDialogue('vo_su_thanh_son');

    let state = useUi.getState();
    expect(state.activeDialogue?.npcId).toBe('vo_su_thanh_son');
    expect(state.activeDialogue?.shopPanel).toBeNull();
    expect(state.activeDialogue?.pages.length).toBeGreaterThanOrEqual(2);
    expect(state.activeDialogue?.pageIndex).toBe(0);

    ui.advanceNpcDialogue();
    state = useUi.getState();
    expect(state.activeDialogue?.pageIndex).toBe(1);

    ui.advanceNpcDialogue();
    state = useUi.getState();
    expect(state.activeDialogue).toBeNull();
  });

  it('syncs 3-zone shop dialogue when calling setPanel and reacts on purchases', () => {
    const ui = useUi.getState();
    ui.setPanel('shop-rods');

    let state = useUi.getState();
    expect(state.panel).toBe('shop-rods');
    expect(state.activeDialogue?.npcId).toBe('bac_ba_ngu_cu');
    expect(state.activeDialogue?.shopPanel).toBe('shop-rods');

    ui.reactNpcDialogue('Cần câu mới quá đã!', 'excited');
    state = useUi.getState();
    expect(state.activeDialogue?.pages).toEqual(['Cần câu mới quá đã!']);
    expect(state.activeDialogue?.mood).toBe('excited');

    ui.setPanel('shop-fashion');
    state = useUi.getState();
    expect(state.activeDialogue?.npcId).toBe('chu_tiem_threadbare');

    ui.closeNpcDialogue();
    state = useUi.getState();
    expect(state.activeDialogue).toBeNull();
    expect(state.panel).toBeNull();
  });

  it('switches Floating Market boat captains seamlessly while keeping farm-market open', () => {
    const ui = useUi.getState();
    ui.openNpcDialogue('boat_huong_hoa', { openShop: true });
    expect(useUi.getState().panel).toBe('farm-market');
    expect(useUi.getState().activeDialogue?.npcId).toBe('boat_huong_hoa');

    ui.switchDialogueNpc('boat_nong_san');
    const state = useUi.getState();
    expect(state.panel).toBe('farm-market');
    expect(state.activeDialogue?.npcId).toBe('boat_nong_san');
    expect(NPC_REGISTRY.boat_nong_san?.name).toBe('Chú Tư Bến Cát');
  });
});
