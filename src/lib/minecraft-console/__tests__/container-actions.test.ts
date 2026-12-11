/** Internal fixtures, not ordinary browser progression evidence. */
import { describe, expect, it } from 'vitest';
import { ConsoleSession } from '../session';
import { createConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { ChestTileEntity, FurnaceTileEntity } from '@/lib/minecraft-switch/tile-entities';
import { menuPadIndex, validAddress } from '../container-actions';

function fixture() {
  const session = new ConsoleSession(createConsoleWorld({ name: 'Container regression', seed: 'ui-test', mode: 'survival', difficulty: 'peaceful', settings: { flat: true } }, 'container-test', 1));
  session.setOverlay('inventory');
  return session;
}
describe('Console slot actions', () => {
  it('creates proper Creative cursor stack limits and tool metadata', () => {
    const s = fixture(); s.setMode('creative');
    s.creativePick('oak_planks'); expect(s.cursor).toEqual({ item: 'oak_planks', count: 64 });
    s.creativePick('oak_planks', true); expect(s.cursor).toEqual({ item: 'oak_planks', count: 1 });
    s.creativePick('diamond_pickaxe'); expect(s.cursor).toEqual({ item: 'diamond_pickaxe', count: 1, durability: 1561 });
  });
  it('splits an odd stack, places one and merges without loss', () => {
    const s = fixture(), inventory = s.active.inventory;
    inventory.setSlot(0, { item: 'dirt', count: 9 });
    s.inventoryClick('main', 0, true);
    expect(s.cursor?.count).toBe(5); expect(inventory.getSlot(0)?.count).toBe(4);
    s.inventoryClick('main', 9, true);
    expect(inventory.getSlot(9)?.count).toBe(1); expect(s.cursor?.count).toBe(4);
    s.inventoryClick('main', 0);
    expect(inventory.countItem('dirt')).toBe(9); expect(s.cursor).toBeNull();
  });
  it('quick move merges before empty slots and leaves overflow at source', () => {
    const s = fixture(), chest = new ChestTileEntity(0, 80, 0);
    s.setOverlay('chest'); s.openTile = chest;
    for (let i = 0; i < chest.size; i++) chest.setSlot(i, { item: 'stone', count: 64 });
    chest.setSlot(3, { item: 'dirt', count: 60 });
    s.active.inventory.setSlot(0, { item: 'dirt', count: 12 });
    s.cursor = { item: 'oak_log', count: 3 };
    expect(s.quickMove('main', 0)).toBe(4);
    expect(chest.getSlot(3)?.count).toBe(64); expect(s.active.inventory.getSlot(0)?.count).toBe(8);
    expect(s.cursor).toEqual({ item: 'oak_log', count: 3 });
    expect(s.quickMove('main', 0)).toBe(0);
  });
  it('preserves damaged and enchanted equipment when moving and swapping', () => {
    const s = fixture(), item = { item: 'iron_pickaxe', count: 1, durability: 119, enchantments: [{ type: 'unbreaking' as const, level: 2 }] };
    s.active.inventory.setSlot(0, item); s.quickMove('main', 0);
    expect(s.active.inventory.getSlot(9)).toEqual(item);
    s.swapHotbar({ container: 'main', index: 9 }, 3);
    expect(s.active.inventory.getSlot(3)).toEqual(item); expect(s.active.inventory.getSlot(9)).toBeNull();
  });
  it('equips matching armor, rejects wrong placement and returns it on quick move', () => {
    const s = fixture(); s.active.inventory.setSlot(0, { item: 'iron_helmet', count: 1, durability: 100 });
    s.quickMove('main', 0); expect(s.active.inventory.getArmorSlot(0)?.item).toBe('iron_helmet');
    s.cursor = { item: 'dirt', count: 2 }; s.inventoryClick('armor', 0);
    expect(s.cursor.item).toBe('dirt'); expect(s.active.inventory.getArmorSlot(0)?.item).toBe('iron_helmet');
    s.quickMove('armor', 0); expect(s.active.inventory.getSlot(9)?.durability).toBe(100);
  });
  it('routes smeltable items/fuel and takes output only into a compatible cursor', () => {
    const s = fixture(), furnace = new FurnaceTileEntity(0, 80, 0);
    s.setOverlay('furnace'); s.openTile = furnace;
    s.active.inventory.setSlot(0, { item: 'raw_iron', count: 3 });
    s.active.inventory.setSlot(1, { item: 'coal', count: 4 });
    s.quickMove('main', 0); s.quickMove('main', 1);
    expect(furnace.inputSlot?.item).toBe('raw_iron'); expect(furnace.fuelSlot?.count).toBe(4);
    furnace.outputSlot = { item: 'iron_ingot', count: 5 }; furnace.storedExperience = 3;
    s.cursor = { item: 'dirt', count: 1 }; s.inventoryClick('furnace', 2);
    expect(furnace.outputSlot.count).toBe(5); expect(s.active.experience).toBe(0);
    s.cursor = { item: 'iron_ingot', count: 62 }; s.inventoryClick('furnace', 2);
    expect(s.cursor.count).toBe(64); expect(furnace.outputSlot?.count).toBe(3); expect(s.active.experience).toBe(3);
    s.quickMove('furnace', 2); expect(s.active.inventory.countItem('iron_ingot')).toBe(3); expect(s.active.experience).toBe(3);
  });
  it('takes classic results to cursor atomically and refuses incompatible/full cursors', () => {
    const s = fixture(); s.setOverlay('crafting'); s.grid[0] = { item: 'oak_log', count: 3 };
    s.cursor = { item: 'dirt', count: 1 }; s.craftGrid(true); expect(s.grid[0]?.count).toBe(3);
    s.cursor = { item: 'oak_planks', count: 62 }; s.craftGrid(true); expect(s.grid[0]?.count).toBe(3);
    s.cursor = null; s.craftGrid(true); expect(s.cursor).toEqual({ item: 'oak_planks', count: 4 }); expect(s.grid[0]?.count).toBe(2);
    s.craftGrid(true); expect(s.cursor).toEqual({ item: 'oak_planks', count: 8 });
    s.setOverlay('playing'); expect(s.active.inventory.countItem('oak_log')).toBe(1); expect(s.active.inventory.countItem('oak_planks')).toBe(8);
  });
  it('drops exactly one or the held stack and retains metadata', () => {
    const s = fixture(); s.active.inventory.setSlot(9, { item: 'dirt', count: 3 });
    s.dropInventory({ container: 'main', index: 9 }); expect(s.active.inventory.getSlot(9)?.count).toBe(2);
    s.cursor = { item: 'iron_pickaxe', count: 1, durability: 17 };
    s.dropInventory({ container: 'main', index: 9 }, true);
    expect(s.cursor).toBeNull(); expect(s.active.inventory.getSlot(9)?.count).toBe(2);
    expect(s.snapshot().entities.filter(entity => entity.kind === 'drop').map(drop => drop.stack)).toEqual(expect.arrayContaining([{ item: 'dirt', count: 1 }, { item: 'iron_pickaxe', count: 1, durability: 17 }]));
  });
  it('rejects out-of-range addresses and keeps the two menu owners isolated', () => {
    const s = fixture(); expect(validAddress(s, { container: 'main', index: 36 })).toBe(false);
    expect(validAddress(s, { container: 'grid', index: 4 })).toBe(false);
    expect(validAddress(s, { container: 'main', index: -1 })).toBe(false);
    s.joinLocalPlayer(); s.players[1].inventory.setSlot(0, { item: 'dirt', count: 12 }); s.setOverlay('inventory', 1);
    s.quickMove('main', 0); expect(s.players[1].inventory.getSlot(9)?.count).toBe(12); expect(s.players[0].inventory.countItem('dirt')).toBe(0);
    expect(menuPadIndex(2, 0, 1)).toBe(-1); expect(menuPadIndex(2, 1, 1)).toBe(0);
    expect(menuPadIndex(2, 1, 2)).toBe(1); expect(menuPadIndex(1, 0, 1)).toBe(0);
  });
});
