import { afterEach, describe, expect, it, vi } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { getBlockDrops } from '../block-interaction';
import { CraftingEngine } from '../crafting/crafting-engine';
import { InventoryManager } from '../inventory';
import { getMobDef } from '../mobs/mob-registry';
import { WorldEcosystem } from '@/lib/minecraft-console/ecosystem';
import reference from '../../../../docs/minecraft/artifacts/reference-progression-1.18.json';

afterEach(() => vi.restoreAllMocks());
describe('selected official Java 1.18 progression data', () => {
  it('crafts flint and steel shapeless in different 2x2 slots and consumes both ingredients', () => {
    const inventory = new InventoryManager(); const engine = new CraftingEngine();
    const grid = [null, { item: reference.flintAndSteel.inputs[0], count: 1 }, { item: reference.flintAndSteel.inputs[1], count: 1 }, null];
    expect(engine.craftGrid(inventory, grid, 2)).toMatchObject({ item: reference.flintAndSteel.result, count: reference.flintAndSteel.count });
    expect(grid).toEqual([null, null, null, null]);
    expect(inventory.getSlot(0)).toEqual({ item: 'flint_and_steel', count: 1, durability: 64 });
  });
  it('provides flint from gravel at the inspected Fortune thresholds, with Silk Touch taking precedence', () => {
    const random = vi.spyOn(Math, 'random');
    for (const [fortune, probability] of reference.gravel.flintChanceByFortune.entries()) {
      random.mockReturnValue(probability - .000001);
      expect(getBlockDrops(Block.Gravel, null, fortune)).toEqual([{ itemId: 'flint', count: 1 }]);
      if (probability < 1) {
        random.mockReturnValue(probability);
        expect(getBlockDrops(Block.Gravel, null, fortune)).toEqual([{ itemId: 'gravel', count: 1 }]);
      }
    }
    random.mockReturnValue(0);
    expect(getBlockDrops(Block.Gravel, null, 3, true)).toEqual([{ itemId: 'gravel', count: 1 }]);
  });
  it('allows apples from oak and dark oak leaves through independent loot rolls', () => {
    const random = vi.spyOn(Math, 'random');
    for (const block of [Block.OakLeaves, Block.DarkOakLeaves]) {
      random.mockReturnValueOnce(.99).mockReturnValueOnce(.99).mockReturnValueOnce(reference.oakLeaves.appleChanceByFortune[0] - .00001);
      expect(getBlockDrops(block)).toEqual([{ itemId: 'apple', count: 1 }]);
      random.mockReturnValue(0);
      expect(getBlockDrops(block, 'shears')).toEqual([{ itemId: block === Block.OakLeaves ? 'oak_leaves' : 'dark_oak_leaves', count: 1 }]);
    }
  });
  it('matches base meat/secondary quantities for the four supported food animals', () => {
    for (const [animal, drops] of Object.entries(reference.animals.baseAdultDrops)) {
      const definition = getMobDef(animal as 'cow' | 'pig' | 'chicken' | 'sheep');
      for (const [item, [minimum, maximum]] of Object.entries(drops)) {
        const id = item === 'leather' || item === 'feather' ? item : `raw_${item}`;
        expect(definition?.drops.find(drop => drop.item === id)).toMatchObject({ countMin: minimum, countMax: maximum, chance: 1 });
      }
    }
  });
  it('drops wool once and cooks meat from a burning animal', () => {
    vi.spyOn(Math, 'random').mockReturnValue(.5);
    const onDrop = vi.fn();
    const ecosystem = new WorldEcosystem({ getBlock: () => Block.Air, getHighestBlock: () => 63 }, { onDrop, onDamage: vi.fn() });
    const sheep = ecosystem.mobs.spawnMob('sheep', 0, 64, -2); sheep.fireTicks = 50;
    ecosystem.attack({ x: 0, y: 65, z: 0 }, { x: 0, y: 0, z: -1 }, 20, 'player-1');
    expect(onDrop.mock.calls.filter(([item]) => item === 'white_wool')).toHaveLength(1);
    expect(onDrop.mock.calls.some(([item]) => item === 'cooked_mutton')).toBe(true);
    expect(onDrop.mock.calls.some(([item]) => item === 'raw_mutton')).toBe(false);
  });
});
