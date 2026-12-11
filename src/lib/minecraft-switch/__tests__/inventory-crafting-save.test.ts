import { describe, expect, it } from 'vitest';
import { InventoryManager } from '../inventory';
import { CraftingEngine } from '../crafting/crafting-engine';
import { FurnaceTileEntity, ChestTileEntity, TileEntityManager, createTileEntity } from '../tile-entities';
import { createConsoleWorld, validateConsoleWorld, waitForTransaction } from '../persistence/browser-world-store';
import initialRecipeReference from '../../../../docs/minecraft/artifacts/reference-initial-recipes.json';

describe('inventory conservation', () => {
  it('ignores negative, fractional and non-finite removals', () => {
    const inventory = new InventoryManager();
    inventory.addItem('oak_log', 4);
    for (const count of [-1, 0.5, NaN, Infinity]) {
      expect(inventory.removeItem(0, count)).toBe(0);
      expect(inventory.consumeItem('oak_log', count)).toBe(0);
    }
    expect(inventory.countItem('oak_log')).toBe(4);
  });
  it('preserves metadata and does not merge incompatible tags', () => {
    const inventory = new InventoryManager();
    inventory.addStack({ item: 'stone', count: 12, nbt: { display: { name: 'A' } } });
    inventory.addStack({ item: 'stone', count: 16, nbt: { display: { name: 'B' } } });
    inventory.moveItem(0, 1);
    expect(inventory.getSlot(0)?.count).toBe(16);
    expect(inventory.getSlot(1)?.count).toBe(12);
    const saved = inventory.serialize();
    (saved.main[0]!.nbt!.display as { name: string }).name = 'Changed';
    expect(inventory.getSlot(0)?.nbt?.display).toEqual({ name: 'B' });
  });
  it('returns the exact overflow and splits singleton stacks', () => {
    const inventory = new InventoryManager();
    expect(inventory.addItem('stone', 36 * 64 + 7)).toBe(7);
    expect(inventory.countItem('stone')).toBe(36 * 64);
    inventory.setSlot(0, { item: 'wooden_pickaxe', count: 1, durability: 7 });
    expect(inventory.splitStack(0)).toEqual({ item: 'wooden_pickaxe', count: 1, durability: 7 });
    expect(inventory.getSlot(0)).toBeNull();
  });
  it('rejects malformed restores without changing the live inventory', () => {
    const inventory = new InventoryManager();
    inventory.addItem('oak_log', 4);
    const snapshot = inventory.serialize();
    const bad = structuredClone(snapshot);
    bad.main[0]!.count = -4;
    expect(() => inventory.deserialize(bad)).toThrow();
    expect(inventory.serialize()).toEqual(snapshot);
  });
  it('preserves worn tools when returning the crafting grid', () => {
    const inventory = new InventoryManager();
    inventory.addStack({ item: 'stone_pickaxe', count: 1, durability: 9 });
    expect(inventory.getSlot(0)?.durability).toBe(9);
  });
});

describe('category and manual crafting transactions', () => {
  const engine = new CraftingEngine();
  it.each(initialRecipeReference)('matches the inspected 1.18 data recipe for $item', reference => {
    const grid: (string | null)[] = new Array(9).fill(null);
    if (typeof reference.ingredients === 'string') grid[0] = reference.ingredients;
    else reference.ingredients.forEach((row, y) => row.forEach((item, x) => { grid[y * 3 + x] = item; }));
    const result = engine.getCraftResult(grid, 3);
    expect(result?.item).toBe(reference.item);
    expect(result?.count).toBe(reference.count);
  });
  it('supports the initial progression using only consumed materials', () => {
    const inventory = new InventoryManager();
    inventory.addItem('oak_log', 6);
    for (let i = 0; i < 6; i++) expect(engine.craftFromInventory(inventory, 'oak_planks')).not.toBeNull();
    expect(inventory.countItem('oak_log')).toBe(0);
    expect(inventory.countItem('oak_planks')).toBe(24);
    expect(engine.craftFromInventory(inventory, 'crafting_table')).not.toBeNull();
    expect(engine.craftFromInventory(inventory, 'stick')).not.toBeNull();
    expect(engine.craftFromInventory(inventory, 'wooden_pickaxe')).toBeNull();
    expect(engine.craftFromInventory(inventory, 'wooden_pickaxe', true)).not.toBeNull();
    expect(inventory.countItem('oak_planks')).toBe(15);
    expect(inventory.countItem('stick')).toBe(2);
    expect(inventory.countItem('crafting_table')).toBe(1);
    expect(inventory.getSlot(inventory.findItem('wooden_pickaxe'))?.durability).toBeGreaterThan(0);
  });
  it('does not consume inputs when the result cannot fit', () => {
    const inventory = new InventoryManager();
    inventory.addItem('stone', 36 * 64);
    inventory.setSlot(0, { item: 'oak_log', count: 64 });
    const before = inventory.serialize();
    expect(engine.craftFromInventory(inventory, 'oak_planks')).toBeNull();
    expect(inventory.serialize()).toEqual(before);
  });
  it('manual crafting retains excess inputs and uses the same recipe', () => {
    const inventory = new InventoryManager();
    const grid = [{ item: 'oak_log', count: 2 }, null, null, null];
    expect(engine.craftGrid(inventory, grid, 2)?.item).toBe('oak_planks');
    expect(grid[0]?.count).toBe(1);
    expect(inventory.countItem('oak_planks')).toBe(4);
  });
  it('rejects invalid dimensions and negative input stacks', () => {
    const inventory = new InventoryManager();
    expect(engine.matchRecipe(['oak_log'], 1)).toBeNull();
    expect(engine.matchRecipe(['oak_log'], 2)).toBeNull();
    expect(engine.craftGrid(inventory, [{ item: 'oak_log', count: -1 }, null, null, null], 2)).toBeNull();
  });
  it('does not duplicate by supplying a forged recipe result', () => {
    const inventory = new InventoryManager();
    inventory.addItem('oak_log', 1);
    expect(engine.craftFromInventory(inventory, { id: 'oak_planks', type: 'shapeless', ingredients: ['oak_log'], result: 'diamond', resultCount: 64, category: 'misc' })?.item).toBe('oak_planks');
    expect(inventory.countItem('diamond')).toBe(0);
  });
});

describe('facilities and versioned saves', () => {
  it('preserves furnace timing through serialization and batched tick calls', () => {
    const original = new FurnaceTileEntity(-1, 65, 16);
    original.inputSlot = { item: 'raw_iron', count: 8 };
    original.fuelSlot = { item: 'coal', count: 1 };
    original.tick(91.5);
    const resumed = new FurnaceTileEntity(-1, 65, 16);
    resumed.deserialize(original.serialize());
    original.tick(1508.5);
    for (let i = 0; i < 3017; i++) resumed.tick(0.5);
    expect(resumed.serialize()).toEqual(original.serialize());
    expect(original.outputSlot).toEqual({ item: 'iron_ingot', count: 8 });
    expect(original.inputSlot).toBeNull();
  });
  it('retains chest and furnace contents through manager save/restore', () => {
    const manager = new TileEntityManager();
    const chest = new ChestTileEntity(-1, 70, 15);
    chest.addItem('cobblestone', 47);
    const furnace = new FurnaceTileEntity(16, 70, -1);
    furnace.inputSlot = { item: 'oak_log', count: 2 };
    furnace.fuelSlot = { item: 'oak_planks', count: 1 };
    furnace.tick(70);
    manager.addTileEntity(chest.x, chest.y, chest.z, chest);
    manager.addTileEntity(furnace.x, furnace.y, furnace.z, furnace);
    const resumed = new TileEntityManager();
    resumed.deserialize(structuredClone(manager.serialize()), createTileEntity);
    expect(resumed.serialize()).toEqual(manager.serialize());
  });
  it('round-trips a full snapshot without rounding a 64-bit seed', () => {
    const world = createConsoleWorld({ name: 'Test', seed: '9223372036854775807', mode: 'survival', difficulty: 'normal' }, 'test-world', 1);
    world.edits = [['-1,-64,16', 1], ['16,319,-1', 4]];
    world.players[0].position = { x: -1.5, y: 70, z: 16.5, yaw: 1, pitch: -0.5 };
    const furnace = new FurnaceTileEntity(-1, 70, 16); furnace.cookProgress = 91;
    world.facilities = [{ x: -1, y: 70, z: 16, type: 'furnace', ...furnace.serialize() }];
    const loaded: unknown = JSON.parse(JSON.stringify(world));
    validateConsoleWorld(loaded);
    expect(loaded).toEqual(world);
    expect(loaded.seed).toBe('9223372036854775807');
  });
  it.each([
    (world: ReturnType<typeof createConsoleWorld>) => { world.edits = [['0,320,0', 1]]; },
    (world: ReturnType<typeof createConsoleWorld>) => { world.edits = [['0,-65,0', 1]]; },
    (world: ReturnType<typeof createConsoleWorld>) => { world.generatorVersion = 'future-generator'; },
    (world: ReturnType<typeof createConsoleWorld>) => { world.players[0].inventory.main[0] = { item: 'stone', count: 65 }; },
    (world: ReturnType<typeof createConsoleWorld>) => { world.players[0].health = NaN; },
  ])('rejects corrupt/unsupported state without defaults', mutate => {
    const world = createConsoleWorld({ name: 'Test', seed: '0', mode: 'survival', difficulty: 'normal' }, 'test-world', 1);
    mutate(world);
    expect(() => validateConsoleWorld(world)).toThrow();
  });
  it('waits for transaction completion and rejects transaction abort', async () => {
    const transaction = {} as IDBTransaction;
    let finished = false;
    const complete = waitForTransaction(transaction).then(() => { finished = true; });
    await Promise.resolve();
    expect(finished).toBe(false);
    transaction.oncomplete!.call(transaction, {} as Event);
    await complete;
    expect(finished).toBe(true);
    const failed = {} as IDBTransaction;
    const failure = waitForTransaction(failed);
    failed.onabort!.call(failed, {} as Event);
    await expect(failure).rejects.toThrow('保存が中断');
  });
});
