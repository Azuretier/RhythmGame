import { describe, expect, it } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { Java118World, runtimeBlockIndex } from '@/lib/minecraft-switch/world-gen/java118-world';
import { PlayerPhysics } from '@/lib/minecraft-switch/physics';
import { ConsoleWorldSystems } from '../world-systems';
import { collapseBrokenPortal, detectNetherFrame, igniteNetherPortal, scaleNetherCoordinates, validateNetherPortal, tryActivateEndPortal } from '../portals';
import { prepareDimensionTravel } from '../dimension-travel';
import { createConsoleWorld, validateConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { ChestTileEntity } from '@/lib/minecraft-switch/tile-entities';

function frame(world: Java118World, axis: 'x' | 'z', width = 2, height = 3) {
  world.loadChunk(0, 0);
  const dx = axis === 'x' ? 1 : 0, dz = axis === 'z' ? 1 : 0;
  for (let col = 0; col < width; col++) for (const y of [65, 66 + height]) world.setBlock(4 + col * dx, y, 4 + col * dz, Block.Obsidian);
  for (let row = 0; row < height; row++) for (const col of [-1, width]) world.setBlock(4 + col * dx, 66 + row, 4 + col * dz, Block.Obsidian);
}

describe('dimension storage and safe arrivals', () => {
  it('preserves the default Overworld generation when explicitly selecting that dimension', () => {
    const original = new Java118World('parity-default');
    const explicit = new Java118World('parity-default', { dimension: 'overworld' });
    expect(explicit.loadChunk(-1, 0).blocks).toEqual(original.loadChunk(-1, 0).blocks);
    expect(explicit.minY).toBe(-64); expect(explicit.maxY).toBe(320);
  });

  it('uses Nether 0..255 build storage with natural ceiling at 127', () => {
    const world = new Java118World('dimensions', { dimension: 'nether' });
    const chunk = world.loadChunk(-1, 0);
    expect(chunk.blocks.length).toBe(256 * 256);
    expect(world.minY).toBe(0); expect(world.maxY).toBe(256);
    expect(world.getBlock(-1, 0, 0)).toBe(Block.Bedrock);
    expect(world.getBlock(-1, 127, 0)).toBe(Block.Bedrock);
    expect(world.getBlock(-1, 128, 0)).toBe(Block.Air);
    expect(world.setBlock(-1, 255, 0, Block.Stone)).toBe(true);
    expect(chunk.blocks[runtimeBlockIndex(15, 255, 0, world.minY)]).toBe(Block.Stone);
    expect(world.setBlock(-1, -1, 0, Block.Stone)).toBe(false);
    expect(world.setBlock(-1, 256, 0, Block.Stone)).toBe(false);
    const restored = new Java118World('dimensions', { dimension: 'nether', edits: world.exportEdits() });
    restored.loadChunk(-1, 0);
    expect(restored.getBlock(-1, 255, 0)).toBe(Block.Stone);
  });

  it('finds loaded destinations inside the Nether and on the End island', () => {
    for (const dimension of ['nether', 'end'] as const) {
      const world = new Java118World('dimensions', { dimension });
      const spawn = world.findSpawnPoint(), x = Math.floor(spawn.x), z = Math.floor(spawn.z);
      expect(world.getBlock(x, spawn.y, z)).toBe(Block.Air);
      expect(world.getBlock(x, spawn.y + 1, z)).toBe(Block.Air);
      expect(world.isBlockLoaded(x - 1, spawn.y, z - 1)).toBe(true);
      expect(world.getBlock(x, spawn.y - 1, z)).not.toBe(Block.Lava);
      if (dimension === 'nether') expect(spawn.y).toBeLessThan(123);
      if (dimension === 'end') expect(world.loadChunk(32, 0).blocks.every(id => id === Block.Air)).toBe(true);
    }
  });

  it('allows falling into the End void instead of standing on an invisible y0 floor', () => {
    const world = new Java118World('void', { dimension: 'end' });
    world.loadChunk(32, 0);
    const physics = new PlayerPhysics(world);
    physics.teleport(520.5, 2, 8.5);
    for (let i = 0; i < 20; i++) physics.update(0.05, { forward: false, backward: false, left: false, right: false, jump: false, sneak: false, sprint: false, flyToggle: false });
    expect(physics.y).toBeLessThan(0);
  });

  it('evaporates a poured water bucket in the Nether', () => {
    const world = new Java118World('dimensions', { dimension: 'nether' });
    world.loadChunk(0, 0);
    const systems = new ConsoleWorldSystems(world);
    expect(systems.useBucket(1, 140, 1, 'water')).toEqual({ changed: true, result: null });
    expect(world.getBlock(1, 140, 1)).toBe(Block.Air);
  });
});

describe('validated Nether portal frames', () => {
  it.each(['x', 'z'] as const)('ignites a real %s-axis obsidian frame with optional corners', axis => {
    const world = new Java118World('portals', { flat: true }); frame(world, axis);
    const detected = detectNetherFrame(world, 4, 67, 4);
    expect(detected?.axis).toBe(axis); expect(detected?.interior).toHaveLength(6);
    expect(igniteNetherPortal(world, 4, 67, 4)).toBe(true);
    expect(validateNetherPortal(world, 4, 67, 4)).toBe(true);
    expect(world.getBlockState(4, 67, 4)).toBe(axis === 'x' ? 0 : 1);
  });

  it('refuses short, obstructed, incomplete or unloaded frames without changing blocks', () => {
    const world = new Java118World('portals', { flat: true }); frame(world, 'x', 2, 2);
    expect(igniteNetherPortal(world, 4, 66, 4)).toBe(false);
    world.setBlock(4, 68, 4, Block.Air); world.setBlock(5, 68, 4, Block.Air); frame(world, 'x');
    world.setBlock(5, 67, 4, Block.Stone);
    expect(igniteNetherPortal(world, 4, 66, 4)).toBe(false);
    expect(world.getBlock(4, 66, 4)).toBe(Block.Air);
    world.setBlock(5, 67, 4, Block.Air); world.setBlock(3, 67, 4, Block.Air);
    expect(igniteNetherPortal(world, 4, 66, 4)).toBe(false);
    world.unloadChunk(0, 0);
    expect(detectNetherFrame(world, 4, 66, 4)).toBeNull();
  });

  it('removes portal cells when their frame is broken and preserves a valid portal', () => {
    const world = new Java118World('portals', { flat: true }); frame(world, 'x');
    igniteNetherPortal(world, 4, 66, 4);
    expect(collapseBrokenPortal(world, 4, 66, 4)).toEqual([]);
    world.setBlock(3, 67, 4, Block.Air);
    expect(collapseBrokenPortal(world, 4, 66, 4)).toHaveLength(6);
    expect(world.getBlock(5, 68, 4)).toBe(Block.Air);
  });

  it('scales only horizontal coordinates by 8 and preserves negative fractions', () => {
    const position = { x: -33.5, y: 72, z: 80 };
    const nether = scaleNetherCoordinates(position, 'overworld', 'nether');
    expect(nether).toEqual({ x: -4.1875, y: 72, z: 10 });
    expect(scaleNetherCoordinates(nether, 'nether', 'overworld')).toEqual(position);
    expect(scaleNetherCoordinates(position, 'overworld', 'end')).toEqual(position);
  });
});

it('requires all twelve End frame eyes and inward orientations to activate the portal', () => {
  const world = new Java118World('end-frame', { flat: true }); world.loadChunk(0, 0);
  const frames: [number, number, number][] = [];
  for (let offset = -1; offset <= 1; offset++) frames.push([8 + offset, 6, 0], [10, 8 + offset, 1], [8 + offset, 10, 2], [6, 8 + offset, 3]);
  for (const [x, z, direction] of frames) { world.setBlock(x, 65, z, Block.EndPortalFrame); world.setBlockState(x, 65, z, direction | 4); }
  world.setBlockState(7, 65, 6, 0);
  expect(tryActivateEndPortal(world, 7, 65, 6)).toEqual([]);
  world.setBlockState(7, 65, 6, 5);
  expect(tryActivateEndPortal(world, 7, 65, 6)).toEqual([]);
  world.setBlockState(7, 65, 6, 4);
  expect(tryActivateEndPortal(world, 7, 65, 6)).toHaveLength(9);
  expect(world.getBlock(8, 65, 8)).toBe(Block.EndPortal);
});

describe('transactional dimension travel', () => {
  it('preserves source state while preparing validated destinations and return portal edits', () => {
    const save = createConsoleWorld({ name: 'travel', seed: 'dimensions', mode: 'survival', difficulty: 'normal', settings: { flat: true } }, 'travel-test', 1);
    save.players[0].position = { x: 64.5, y: 65, z: 64.5, yaw: 0, pitch: 0 };
    save.players[0].spawnPoint = { x: 0.5, y: 65, z: 0.5 };
    save.edits = [['3,65,3', Block.Chest]];
    const chest = new ChestTileEntity(3, 65, 3); chest.setSlot(0, { item: 'diamond', count: 1 });
    save.facilities = [{ ...chest.serialize(), type: 'chest', x: 3, y: 65, z: 3, dimension: 'overworld' }];
    const sourceWorld = new Java118World(save.seed, { flat: true, edits: save.edits });
    save.pendingUpdates = [{ kind: 'systems', dimension: 'overworld', data: new ConsoleWorldSystems(sourceWorld).serialize() }];
    const before = structuredClone(save);
    const nether = prepareDimensionTravel(save, 'nether');
    expect(save).toEqual(before);
    expect(nether.players[0].dimension).toBe('nether');
    expect(nether.edits).toEqual(save.edits);
    expect(nether.facilities).toEqual(save.facilities);
    expect(nether.pendingUpdates).toContainEqual(save.pendingUpdates[0]);
    expect(nether.dimensionEdits?.nether.some(([, id]) => id === Block.NetherPortal)).toBe(true);
    const position = nether.players[0].position!;
    const destination = new Java118World(nether.seed, { dimension: 'nether', edits: nether.dimensionEdits!.nether });
    destination.loadChunk(Math.floor(position.x / 16), Math.floor(position.z / 16));
    expect(destination.getBlock(Math.floor(position.x), position.y, Math.floor(position.z))).toBe(Block.Air);
    expect(destination.getBlock(Math.floor(position.x), position.y - 1, Math.floor(position.z))).toBe(Block.Obsidian);
    const returned = prepareDimensionTravel(nether, 'overworld');
    expect(returned.players[0].dimension).toBe('overworld');
    expect(returned.edits).toContainEqual(['3,65,3', Block.Chest]);
    expect(returned.dimensionEdits).toEqual(nether.dimensionEdits);
    expect(() => validateConsoleWorld(returned)).not.toThrow();
  });

  it('arrives on the End island without activating its return portal', () => {
    const save = createConsoleWorld({ name: 'end', seed: 'dimensions', mode: 'creative', difficulty: 'peaceful' }, 'end-test', 1);
    save.players[0].position = { x: 0.5, y: 70, z: 0.5, yaw: 0, pitch: 0 };
    const destination = prepareDimensionTravel(save, 'end');
    expect(destination.players[0].dimension).toBe('end');
    expect(destination.dimensionEdits?.end).toEqual([]);
    const world = new Java118World(save.seed, { dimension: 'end' });
    expect(world.loadChunk(0, 0).blocks.some(id => id === Block.EndPortal)).toBe(false);
  });
});
