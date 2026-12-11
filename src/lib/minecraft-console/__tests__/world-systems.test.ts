import { describe, expect, it } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { Java118World } from '@/lib/minecraft-switch/world-gen/java118-world';
import { ConsoleWorldSystems } from '../world-systems';

function fixture() {
  const world = new Java118World('systems', { flat: true });
  world.loadChunk(0, 0);
  return { world, systems: new ConsoleWorldSystems(world) };
}

describe('connected world tick engines', () => {
  it('spreads water, restores pending flow and drains a falling column when its source is removed', () => {
    const { world, systems } = fixture();
    for (let y = 66; y <= 69; y++) for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) world.setBlock(8 + dx, y, 8 + dz, Block.Stone);
    expect(systems.useBucket(8, 69, 8, 'water').changed).toBe(true);
    for (let t = 0; t < 24; t++) systems.tick();
    expect(world.getBlock(8, 66, 8)).toBe(Block.Water);
    expect(systems.fluids.getFluidLevel(8, 66, 8)).toBe(8);
    const world2 = new Java118World('systems', { flat: true, edits: world.exportEdits() });
    world2.loadChunk(0, 0);
    const resumed = new ConsoleWorldSystems(world2, JSON.parse(JSON.stringify(systems.serialize())));
    expect(resumed.useBucket(8, 69, 8, null)).toEqual({ changed: true, result: 'water' });
    for (let t = 0; t < 160; t++) resumed.tick();
    expect(world2.getBlock(8, 66, 8)).toBe(Block.Air);
    expect(world2.getBlock(8, 68, 8)).toBe(Block.Air);
  });

  it('runs fluids below zero and turns a water-adjacent lava source into obsidian', () => {
    const { world, systems } = fixture();
    for (let y = -7; y <= -2; y++) world.setBlock(8, y, 8, Block.Air);
    systems.useBucket(8, -2, 8, 'water');
    for (let t = 0; t < 30; t++) systems.tick();
    expect(world.getBlock(8, -5, 8)).toBe(Block.Water);
    systems.useBucket(1, 65, 1, 'lava');
    systems.useBucket(2, 65, 1, 'water');
    systems.tick();
    expect(world.getBlock(1, 65, 1)).toBe(Block.Obsidian);
  });

  it('keeps fluids inside loaded chunks without generating the neighboring world', () => {
    const { world, systems } = fixture();
    systems.useBucket(15, 65, 8, 'water');
    for (let t = 0; t < 60; t++) systems.tick();
    expect(world.getLoadedChunkCount()).toBe(1);
    expect(world.exportEdits().every(([key]) => Number(key.split(',')[0]) < 16)).toBe(true);
    world.loadChunk(1, 0);
    for (let t = 0; t < 20; t++) systems.tick();
    expect(world.getBlock(16, 65, 8)).toBe(Block.Water);
  });

  it('propagates lever power through dust, turns it off and preserves lever state in saves', () => {
    const { world, systems } = fixture();
    world.setBlock(3, 65, 3, Block.Lever); systems.onBlockChanged(3, 65, 3);
    for (let x = 4; x <= 8; x++) { world.setBlock(x, 65, 3, Block.RedstoneDust); systems.onBlockChanged(x, 65, 3); }
    systems.tick();
    expect(systems.interact(3, 65, 3)).toBe(true);
    systems.tick();
    expect(systems.getSignal(4, 65, 3)).toBe(15);
    expect(systems.getSignal(8, 65, 3)).toBe(11);
    const saved = systems.serialize();
    expect(saved.redstone.powerLevels.every(([, power]) => power > 0)).toBe(true);
    const world2 = new Java118World('systems', { flat: true, edits: world.exportEdits() }); world2.loadChunk(0, 0);
    const resumed = new ConsoleWorldSystems(world2, saved);
    expect(world2.getBlockState(3, 65, 3) & 4).toBe(4);
    resumed.interact(3, 65, 3); resumed.tick();
    expect(resumed.getSignal(8, 65, 3)).toBe(0);
    expect(resumed.serialize().redstone.powerLevels).toEqual([]);
  });

  it('moves blocks with a powered piston and keeps the extended head in the collision world', () => {
    const { world, systems } = fixture();
    world.setBlock(8, 65, 8, Block.Piston); systems.onBlockChanged(8, 65, 8);
    world.setBlock(8, 65, 9, Block.Stone);
    world.setBlock(7, 65, 8, Block.Lever); systems.onBlockChanged(7, 65, 8);
    systems.tick(); systems.interact(7, 65, 8); systems.tick();
    expect(world.getBlock(8, 65, 10)).toBe(Block.Stone);
    expect(world.getBlock(8, 65, 9)).toBe(Block.PistonHead);
    systems.interact(7, 65, 8); systems.tick();
    expect(world.getBlock(8, 65, 9)).toBe(Block.Air);
    expect(world.getBlock(8, 65, 10)).toBe(Block.Stone);
  });

  it('does not push blocks out of unloaded borders or duplicate them', () => {
    const { world, systems } = fixture();
    world.setBlock(14, 65, 8, Block.Piston); world.setBlockState(14, 65, 8, 3); systems.onBlockChanged(14, 65, 8);
    world.setBlock(15, 65, 8, Block.Stone);
    world.setBlock(13, 65, 8, Block.RedstoneBlock); systems.onBlockChanged(13, 65, 8);
    systems.tick();
    expect(world.getBlock(15, 65, 8)).toBe(Block.Stone);
    expect(world.getBlockState(14, 65, 8) & 16).toBe(0);
  });

  it('restores an extended piston with its powered lever and retracts without keeping zero-power terrain entries', () => {
    const { world, systems } = fixture();
    world.setBlock(8, 65, 8, Block.StickyPiston); systems.onBlockChanged(8, 65, 8);
    world.setBlock(8, 65, 9, Block.Stone);
    world.setBlock(7, 65, 8, Block.Lever); systems.onBlockChanged(7, 65, 8);
    systems.tick(); systems.interact(7, 65, 8); systems.tick();
    const saved = systems.serialize();
    const world2 = new Java118World('systems', { flat: true, edits: world.exportEdits() }); world2.loadChunk(0, 0);
    const restored = new ConsoleWorldSystems(world2, saved);
    expect(world2.getBlock(8, 65, 9)).toBe(Block.PistonHead);
    expect(world2.getBlock(8, 65, 10)).toBe(Block.Stone);
    expect(world2.getBlockState(8, 65, 8) & 16).toBe(16);
    expect(restored.interact(7, 65, 8)).toBe(true);
    restored.tick();
    expect(world2.getBlockState(8, 65, 8) & 16).toBe(0);
    expect(world2.getBlock(8, 65, 9)).toBe(Block.Stone);
    expect(world2.getBlock(8, 65, 10)).toBe(Block.Air);
    expect(restored.serialize().redstone.powerLevels).toEqual([]);
  });

  it('enforces the twelve-block piston limit without changing an over-limit row', () => {
    const { world, systems } = fixture();
    world.setBlock(0, 65, 8, Block.Piston); world.setBlockState(0, 65, 8, 3); systems.onBlockChanged(0, 65, 8);
    for (let x = 1; x <= 13; x++) world.setBlock(x, 65, 8, Block.Stone);
    world.setBlock(0, 65, 7, Block.Lever); systems.onBlockChanged(0, 65, 7);
    systems.tick(); systems.interact(0, 65, 7); systems.tick();
    expect(world.getBlockState(0, 65, 8) & 16).toBe(0);
    expect(world.getBlock(14, 65, 8)).toBe(Block.Air);
    for (let x = 1; x <= 13; x++) expect(world.getBlock(x, 65, 8)).toBe(Block.Stone);
  });

  it('retracts a sticky piston with the moved block rather than deleting the block', () => {
    const { world, systems } = fixture();
    world.setBlock(8, 65, 8, Block.StickyPiston); systems.onBlockChanged(8, 65, 8);
    world.setBlock(8, 65, 9, Block.Stone);
    world.setBlock(7, 65, 8, Block.Lever); systems.onBlockChanged(7, 65, 8);
    systems.tick(); systems.interact(7, 65, 8); systems.tick();
    expect(world.getBlock(8, 65, 10)).toBe(Block.Stone);
    systems.interact(7, 65, 8); systems.tick();
    expect(world.getBlock(8, 65, 9)).toBe(Block.Stone);
    expect(world.getBlock(8, 65, 10)).toBe(Block.Air);
  });

  it('opens doors and computes torch light with geometry invalidation', () => {
    const { world, systems } = fixture();
    world.setBlock(3, 65, 3, Block.OakDoor);
    expect(systems.interact(3, 65, 3)).toBe(true);
    expect(world.getBlockState(3, 65, 3) & 4).toBe(4);
    world.setBlock(8, 65, 8, Block.Torch);
    expect(world.getBlockLight(8, 65, 8)).toBe(14);
    expect(world.getBlockLight(9, 65, 8)).toBe(13);
    world.setBlock(8, 65, 8, Block.Air);
    expect(world.getBlockLight(9, 65, 8)).toBe(0);
  });
});
