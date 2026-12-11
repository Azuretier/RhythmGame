import { describe, expect, it } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { Java118World, hashSeedText, runtimeBlockIndex, type BlockWorld } from '../world-gen/java118-world';
import { getBlockCollisionBoxes } from '../block-shapes';
import { canHarvest, canPlaceBlock, getBlockDrops, getBreakTime, raycastBlock } from '../block-interaction';
import { PlayerPhysics, type PhysicsInput } from '../physics';

const idle: PhysicsInput = { forward: false, backward: false, left: false, right: false, jump: false, sneak: false, sprint: false, flyToggle: false };

describe('versioned Java118 runtime world', () => {
  it('does not round adjacent 64-bit decimal seed strings', () => {
    expect(hashSeedText('9223372036854775806')).not.toBe(hashSeedText('9223372036854775807'));
    expect(hashSeedText('日本語 world')).toBe(hashSeedText('日本語 world'));
  });

  it('generates identical chunks regardless of generation order or gameplay randomness', () => {
    const first = new Java118World('acceptance-118');
    const second = new Java118World('acceptance-118');
    const a = first.loadChunk(-1, 0).blocks.slice();
    first.loadChunk(0, 0);
    second.loadChunk(0, 0);
    for (let i = 0; i < 40; i++) Math.random();
    expect(second.loadChunk(-1, 0).blocks).toEqual(a);
    expect(second.getChunk(0, 0)!.blocks).toEqual(first.getChunk(0, 0)!.blocks);
  });

  it('preserves boundary edits through unload/reload and a serialized save round trip', () => {
    const world = new Java118World('118', { flat: true });
    world.loadChunk(-2, -1);
    world.loadChunk(-1, -1);
    world.consumeDirtyChunks();
    expect(world.setBlock(-17, 319, -1, Block.Glass)).toBe(true);
    expect(world.getChunk(-2, -1)!.blocks[runtimeBlockIndex(15, 319, 15)]).toBe(Block.Glass);
    expect(world.getHighestBlock(-17, -1)).toBe(319);
    expect(world.consumeDirtyChunks().sort()).toEqual(['-1,-1', '-2,-1']);
    expect(world.setBlock(-17, -64, -1, Block.Stone)).toBe(true);
    expect(world.setBlock(-17, 320, -1, Block.Stone)).toBe(false);
    expect(world.setBlock(-17, -65, -1, Block.Stone)).toBe(false);
    world.unloadChunk(-2, -1);
    expect(world.setBlock(-17, 70, -1, Block.Stone)).toBe(false);
    world.loadChunk(-2, -1);
    expect(world.getBlock(-17, 319, -1)).toBe(Block.Glass);
    const restored = new Java118World('118', { flat: true, edits: JSON.parse(JSON.stringify(world.exportEdits())) });
    restored.loadChunk(-2, -1);
    expect(restored.getBlock(-17, 319, -1)).toBe(Block.Glass);
    expect(restored.getBlock(-17, -64, -1)).toBe(Block.Stone);
  });

  it('rejects malformed edits and nonintegral positions without creating phantom chunks', () => {
    expect(() => new Java118World('x', { edits: [['NaN,65,0', Block.Stone]] })).toThrow();
    expect(() => new Java118World('x', { edits: [['0,320,0', Block.Stone]] })).toThrow();
    const world = new Java118World('x');
    expect(world.setBlock(0, 65, 0, Block.Stone)).toBe(false);
    expect(world.setBlock(0.5, 65, 0, Block.Stone)).toBe(false);
    expect(world.getLoadedChunkCount()).toBe(0);
  });

  it('finds an actually loaded spawn on grass with headroom', () => {
    const world = new Java118World('survival-118');
    const spawn = world.findSpawnPoint();
    const x = Math.floor(spawn.x), z = Math.floor(spawn.z);
    expect(world.getBlock(x, spawn.y - 1, z)).toBe(Block.Grass);
    expect(world.getBlock(x, spawn.y, z)).toBe(Block.Air);
    expect(world.getBlock(x, spawn.y + 1, z)).toBe(Block.Air);
    expect(world.isBlockLoaded(x - 1, spawn.y, z - 1)).toBe(true);
  });

  it('keeps large veins in 1.18 height bands with their host rock', () => {
    const world = new Java118World('vein-fixture');
    const found = new Set<number>();
    for (let y = -64; y < 90; y += 2) for (let z = -32; z < 32; z += 2) for (let x = -32; x < 32; x += 2) {
      const block = world.sampleLargeVein(x, y, z);
      if (block === null) continue;
      found.add(block);
      if (block === Block.CopperOre || block === Block.Granite) expect(y >= 0 && y <= 50).toBe(true);
      else expect(y >= -60 && y <= -8).toBe(true);
    }
    expect(found.has(Block.CopperOre)).toBe(true);
    expect(found.has(Block.Granite)).toBe(true);
    expect(found.has(Block.DeepslateIronOre)).toBe(true);
    expect(found.has(Block.Tuff)).toBe(true);
  });
});

describe('mining and targeting regressions', () => {
  it('allows the actual initial survival chain, with Java mining timing', () => {
    expect(canHarvest(Block.OakLog, null)).toBe(true);
    expect(getBlockDrops(Block.OakLog, null)).toEqual([{ itemId: 'oak_log', count: 1 }]);
    expect(getBreakTime(Block.OakLog, null)).toBe(60);
    expect(getBreakTime(Block.OakLog, 'wooden_axe')).toBe(30);
    expect(getBreakTime(Block.Stone, 'wooden_pickaxe')).toBe(23);
    expect(getBreakTime(Block.Stone, null)).toBe(150);
    expect(getBreakTime(Block.Stone, 'golden_pickaxe')).toBe(4);
    expect(getBlockDrops(Block.Stone, null)).toEqual([]);
    expect(getBlockDrops(Block.Stone, 'wooden_pickaxe')).toEqual([{ itemId: 'cobblestone', count: 1 }]);
    expect(getBlockDrops(Block.IronOre, 'stone_pickaxe')).toEqual([{ itemId: 'raw_iron', count: 1 }]);
  });

  it('targets negative Y blocks and rejects placement in unloaded chunks or at Y320', () => {
    const world = new Java118World('x', { flat: true });
    world.loadChunk(0, 0);
    world.setBlock(1, -10, 1, Block.Glass);
    expect(raycastBlock([1.5, -9.5, 1.5], [0, -1, 0], 5, world)?.y).toBe(-10);
    expect(canPlaceBlock(Block.Stone, 16, 70, 1, 'top', world)).toBe(false);
    expect(canPlaceBlock(Block.Stone, 1, 320, 1, 'top', world)).toBe(false);
    expect(raycastBlock([1, 70, 1], [0, 0, 0], 5, world)).toBeNull();
  });

  it('does not target the empty top half of a slab', () => {
    const world: BlockWorld = { getBlock: (x, y, z) => x === 1 && y === 0 && z === 0 ? Block.OakSlab : Block.Air };
    expect(raycastBlock([0.5, 0.8, 0.5], [1, 0, 0], 5, world)).toBeNull();
    expect(raycastBlock([0.5, 0.2, 0.5], [1, 0, 0], 5, world)?.face).toBe('west');
  });

  it('correctly targets an exact negative-direction voxel boundary', () => {
    const world: BlockWorld = { getBlock: (x, y, z) => x === -1 && y === 0 && z === 0 ? Block.Stone : Block.Air };
    expect(raycastBlock([0, 0.5, 0.5], [-1, 0, 0], 5, world)).toEqual({ x: -1, y: 0, z: 0, face: 'east', distance: 0 });
  });
});

describe('physics boundary and shape regressions', () => {
  it('does not tunnel through one-block floors at terminal velocity', () => {
    const floor: BlockWorld = { minY: -64, maxY: 320, getBlock: (_x, y) => y === -8 ? Block.Stone : Block.Air };
    const physics = new PlayerPhysics(floor);
    physics.teleport(0.5, -4, 0.5);
    physics.vy = -78.4;
    physics.update(0.1, idle);
    expect(physics.y).toBe(-7);
    expect(physics.isOnGround).toBe(true);
  });

  it('lands on slab top and prevents passage into unloaded space', () => {
    const world: BlockWorld = {
      minY: -64, maxY: 320,
      getBlock: (_x, y) => y === 0 ? Block.OakSlab : Block.Air,
      isBlockLoaded: (x) => x >= 0 && x < 16,
    };
    const physics = new PlayerPhysics(world);
    physics.teleport(14.5, 2, 1.5);
    for (let i = 0; i < 80; i++) physics.update(0.05, { ...idle, right: true });
    expect(physics.y).toBe(0.5);
    expect(physics.x).toBeLessThanOrEqual(15.7);
  });

  it('uses different stair, slab and fence shapes', () => {
    expect(getBlockCollisionBoxes(Block.OakStairs)).toHaveLength(2);
    expect(getBlockCollisionBoxes(Block.OakSlab)[0][4]).toBe(0.5);
    expect(Math.max(...getBlockCollisionBoxes(Block.OakFence).map(box => box[4]))).toBe(1.5);
    expect(getBlockCollisionBoxes(Block.OakDoor, 4)).not.toEqual(getBlockCollisionBoxes(Block.OakDoor, 0));
  });

  it('walks at configured speed instead of applying friction twice', () => {
    const floor: BlockWorld = { minY: -64, maxY: 320, getBlock: (_x, y) => y === 0 ? Block.Stone : Block.Air };
    const physics = new PlayerPhysics(floor);
    physics.teleport(0.5, 1, 0.5);
    physics.update(0.05, idle);
    const start = physics.x;
    for (let i = 0; i < 20; i++) physics.update(0.05, { ...idle, right: true });
    expect(physics.x - start).toBeCloseTo(physics.getConfig().walkSpeed, 4);
  });
});
