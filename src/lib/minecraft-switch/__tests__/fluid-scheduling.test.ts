import { describe, expect, it } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { FluidSimulator, isFluidSnapshot, type FluidSnapshot } from '../fluid-simulation';
import { Java118World } from '../world-gen/java118-world';
import { createConsoleWorld, validateConsoleWorld } from '../persistence/browser-world-store';

function fixture() {
  const world = new Java118World('fluid-scheduling', { flat: true });
  world.loadChunk(0, 0);
  return { world, fluid: new FluidSimulator(world, 'overworld') };
}

describe('bounded fluid scheduling', () => {
  it('coalesces repeated notifications without postponing the first actual flow tick', () => {
    const { world, fluid } = fixture();
    world.setBlock(8, 65, 8, Block.StillWater);
    fluid.scheduleFluidUpdate(8, 65, 8);
    for (let tick = 0; tick < 4; tick++) {
      for (let repeat = 0; repeat < 100; repeat++) fluid.scheduleFluidUpdate(8, 65, 8);
      fluid.tick();
    }
    expect(fluid.serialize().updates).toEqual([{ x: 8, y: 65, z: 8, scheduledTick: 5 }]);
    expect(world.getBlock(9, 65, 8)).toBe(Block.Air);
    fluid.tick();
    expect(world.getBlock(9, 65, 8)).toBe(Block.Water);
  });

  it('advances a pending lava deadline when it is replaced with faster water and omits nonfluid work', () => {
    const { world, fluid } = fixture();
    world.setBlock(8, 65, 8, Block.StillLava);
    fluid.scheduleFluidUpdate(8, 65, 8);
    expect(fluid.serialize().updates[0].scheduledTick).toBe(30);
    fluid.tick();
    world.setBlock(8, 65, 8, Block.StillWater);
    fluid.scheduleFluidUpdate(8, 65, 8);
    for (let x = 0; x < 16; x++) fluid.scheduleFluidUpdate(x, 66, 8);
    expect(fluid.serialize().updates).toEqual([{ x: 8, y: 65, z: 8, scheduledTick: 6 }]);
    for (let tick = 0; tick < 5; tick++) fluid.tick();
    expect(world.getBlock(9, 65, 8)).toBe(Block.Water);
  });

  it('preserves unloaded work through a save while allowing loaded work to continue', () => {
    const { world, fluid } = fixture();
    world.loadChunk(1, 0);
    world.setBlock(8, 65, 8, Block.StillWater);
    fluid.scheduleFluidUpdate(8, 65, 8);
    world.unloadChunk(0, 0);
    for (let tick = 0; tick < 5; tick++) fluid.tick();
    expect(world.hasChunk(0, 0)).toBe(false);
    expect(fluid.serialize().updates).toContainEqual({ x: 8, y: 65, z: 8, scheduledTick: 5 });
    world.setBlock(24, 65, 8, Block.StillWater);
    fluid.scheduleFluidUpdate(24, 65, 8);
    for (let tick = 0; tick < 5; tick++) fluid.tick();
    expect(world.getBlock(25, 65, 8)).toBe(Block.Water);
    const restored = new FluidSimulator(world, 'overworld');
    restored.restore(JSON.parse(JSON.stringify(fluid.serialize())));
    world.loadChunk(0, 0);
    restored.tick();
    expect(world.getBlock(9, 65, 8)).toBe(Block.Water);
  });

  it('accepts old duplicate schedules and retains the earliest deadline once', () => {
    const { world, fluid } = fixture();
    world.setBlock(8, 65, 8, Block.StillWater);
    fluid.restore({ currentTick: 10, flowLevels: [], updates: [20, 15, 25].map(scheduledTick => ({ x: 8, y: 65, z: 8, scheduledTick })) });
    expect(fluid.serialize().updates).toEqual([{ x: 8, y: 65, z: 8, scheduledTick: 15 }]);
    for (let tick = 0; tick < 5; tick++) fluid.tick();
    expect(world.getBlock(9, 65, 8)).toBe(Block.Water);
  });

  it('restores its own exploration-sized queue accepted by persistence, including parked negative chunks', () => {
    let loaded = true;
    const world = { minY: -64, maxY: 320, getBlock: () => Block.StillWater, setBlock: () => true, isBlockLoaded: () => loaded };
    const fluid = new FluidSimulator(world);
    for (let x = -100_001; x < 0; x++) fluid.scheduleFluidUpdate(x, -32, -17);
    loaded = false;
    for (let tick = 0; tick < 8; tick++) fluid.tick();
    const snapshot = fluid.serialize();
    expect(snapshot.updates).toHaveLength(100_001);
    expect(snapshot.updates[0]).toEqual({ x: -100_001, y: -32, z: -17, scheduledTick: 5 });
    const save = createConsoleWorld({ name: 'Large fluid round trip', seed: '0', mode: 'creative', difficulty: 'normal' }, 'large-fluid', 1);
    save.pendingUpdates = [{ kind: 'systems', dimension: 'overworld', data: {
      version: 1, states: [], pending: [], mechanisms: [], fluid: snapshot,
      redstone: { currentTick: 0, powerLevels: [], componentStates: [], scheduledUpdates: [], pendingUpdates: [], torchBurnout: [] },
    } }];
    expect(() => validateConsoleWorld(save)).not.toThrow();
    const restored = new FluidSimulator(world);
    expect(() => restored.restore(snapshot)).not.toThrow();
    const savedAgain = restored.serialize();
    expect(savedAgain.currentTick).toBe(snapshot.currentTick);
    expect(savedAgain.updates).toHaveLength(snapshot.updates.length);
    expect(savedAgain.updates.every((update, i) => update.x === snapshot.updates[i].x && update.y === -32 && update.z === -17 && update.scheduledTick === 5)).toBe(true);
    expect(savedAgain.flowLevels).toEqual(snapshot.flowLevels);
    console.info('Fluid exploration-size round trip', { scheduledBefore: snapshot.updates.length, scheduledAfter: savedAgain.updates.length, currentTick: savedAgain.currentTick });
  });

  it('restores overdue duplicate work below zero and resumes it when the negative chunk loads', () => {
    const world = new Java118World('negative-fluid', { flat: true });
    world.loadChunk(-1, -1);
    world.setBlock(-8, -32, -8, Block.StillWater);
    world.setBlock(-8, -33, -8, Block.Air);
    world.unloadChunk(-1, -1);
    const fluid = new FluidSimulator(world);
    fluid.restore({ currentTick: 10, flowLevels: [], updates: [5, 3, 8].map(scheduledTick => ({ x: -8, y: -32, z: -8, scheduledTick })) });
    for (let tick = 0; tick < 5; tick++) fluid.tick();
    expect(fluid.serialize().updates).toEqual([{ x: -8, y: -32, z: -8, scheduledTick: 3 }]);
    const restored = new FluidSimulator(world);
    restored.restore(fluid.serialize());
    world.loadChunk(-1, -1);
    restored.tick();
    expect(world.getBlock(-8, -33, -8)).toBe(Block.Water);
    expect(restored.getFluidLevel(-8, -33, -8)).toBe(8);
  });

  it.each<[(snapshot: FluidSnapshot) => void]>([
    [snapshot => { snapshot.currentTick = -1; }],
    [snapshot => { snapshot.currentTick = 0.5; }],
    [snapshot => { snapshot.updates[0].x = 0.5; }],
    [snapshot => { snapshot.updates[0].y = NaN; }],
    [snapshot => { snapshot.updates[0].scheduledTick = -1; }],
    [snapshot => { snapshot.updates[0].scheduledTick = Infinity; }],
    [snapshot => { snapshot.flowLevels[0][0] = '-0,65,0'; }],
    [snapshot => { snapshot.flowLevels[0][1] = 9; }],
  ])('rejects malformed queue content before changing live simulation state', mutate => {
    const { world, fluid } = fixture();
    world.setBlock(8, 65, 8, Block.StillWater);
    fluid.scheduleFluidUpdate(8, 65, 8);
    const previous = fluid.serialize();
    const invalid: FluidSnapshot = { currentTick: 0, updates: [{ x: 0, y: 65, z: 0, scheduledTick: 5 }], flowLevels: [['0,65,0', 1]] };
    mutate(invalid);
    expect(isFluidSnapshot(invalid)).toBe(false);
    expect(() => fluid.restore(invalid)).toThrow('Invalid fluid snapshot');
    expect(fluid.serialize()).toEqual(previous);
  });
});
