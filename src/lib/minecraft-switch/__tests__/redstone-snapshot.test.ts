import { describe, expect, it } from 'vitest';
import { Block, type BlockId } from '@/types/minecraft-switch';
import { RedstoneEngine, type RedstoneSnapshot } from '../redstone/signal';

function fixture() {
  const blocks = new Map<string, BlockId>();
  const world = { getBlock: (x: number, y: number, z: number) => blocks.get(`${x},${y},${z}`) ?? Block.Air };
  return { blocks, world, engine: new RedstoneEngine(world) };
}

describe('sparse redstone persistence', () => {
  it('does not retain ordinary terrain and fluid neighbors after many zero-power updates', () => {
    const engine = new RedstoneEngine({ getBlock: x => [Block.Air, Block.Stone, Block.Water, Block.Lava][Math.abs(x) % 4] });
    const initial = engine.serialize();
    for (let x = -25_000; x < 25_000; x++) engine.updateBlock(x, 64, 0);
    expect(engine.serialize()).toEqual(initial);
    expect(engine.getPowerLevel(-24_999, 64, 0)).toBe(0);
  });

  it('compacts old zero-filled snapshots while keeping powered sources and editable component state', () => {
    const { blocks, engine } = fixture();
    blocks.set('1,65,0', Block.Lever);
    engine.toggleLever(1, 65, 0);
    engine.tick();
    const legacy = engine.serialize();
    legacy.powerLevels.push(...Array.from({ length: 20_000 }, (_, x): [string, number] => [`${x + 2},64,0`, 0]));
    const restored = new RedstoneEngine({ getBlock: (x, y, z) => blocks.get(`${x},${y},${z}`) ?? Block.Air });
    restored.restore(legacy);
    const compacted = restored.serialize();
    expect(compacted.powerLevels).toEqual([['1,65,0', 15]]);
    // Fixed ASCII fixture sizes make the eliminated save work explicit; these
    // are diagnostic counts, not a claim about browser frame time or FPS.
    console.info('Redstone legacy-save fixture', {
      entriesBefore: legacy.powerLevels.length, entriesAfter: compacted.powerLevels.length,
      jsonBytesBefore: JSON.stringify(legacy).length, jsonBytesAfter: JSON.stringify(compacted).length,
    });
    expect(restored.toggleLever(1, 65, 0)).toBe(false);
    restored.tick();
    expect(restored.serialize().powerLevels).toEqual([]);
    expect(restored.getComponentState(1, 65, 0)?.power).toBe(0);
  });

  it('does not count repeated off-torch updates as toggles before or after restoring a legacy save', () => {
    const { blocks, world, engine } = fixture();
    blocks.set('0,65,0', Block.RedstoneTorch);
    blocks.set('0,64,0', Block.Stone);
    blocks.set('1,64,0', Block.Lever);
    engine.updateBlock(0, 65, 0);
    expect(engine.getPowerLevel(0, 65, 0)).toBe(15);
    expect(engine.serialize().torchBurnout).toEqual([]);
    engine.toggleLever(1, 64, 0);
    engine.updateBlock(0, 65, 0);
    for (let i = 0; i < 20; i++) engine.updateBlock(0, 65, 0);
    expect(engine.getPowerLevel(0, 65, 0)).toBe(0);
    expect(engine.serialize().torchBurnout).toEqual([['0,65,0', { toggleTicks: [0] }]]);
    const legacy = engine.serialize();
    legacy.powerLevels.push(['0,65,0', 0]);
    const restored = new RedstoneEngine(world);
    restored.restore(legacy);
    for (let i = 0; i < 20; i++) restored.updateBlock(0, 65, 0);
    expect(restored.serialize().torchBurnout).toEqual([['0,65,0', { toggleTicks: [0] }]]);
    restored.toggleLever(1, 64, 0);
    restored.updateBlock(0, 65, 0);
    expect(restored.getPowerLevel(0, 65, 0)).toBe(15);
    expect(restored.serialize().torchBurnout).toEqual([['0,65,0', { toggleTicks: [0, 0] }]]);
  });

  it('copies all mutable snapshot data on both serialization and restoration', () => {
    const { engine } = fixture();
    const input: RedstoneSnapshot = {
      currentTick: 5,
      powerLevels: [['0,64,0', 12]],
      componentStates: [['0,64,0', { power: 12, strongPower: true, weakPower: false, delay: 2, mode: 'none', locked: false, connections: { east: true } }]],
      scheduledUpdates: [{ x: 0, y: 64, z: 0, triggerTick: 7, priority: 0, release: true }],
      pendingUpdates: ['1,64,0'],
      torchBurnout: [['2,64,0', { toggleTicks: [1, 3] }]],
    };
    engine.restore(input);
    const expected = engine.serialize();
    const mutate = (snapshot: RedstoneSnapshot) => {
      snapshot.powerLevels[0][1] = 0;
      snapshot.componentStates[0][1].power = 0;
      snapshot.componentStates[0][1].connections.east = false;
      snapshot.scheduledUpdates[0].triggerTick = 99;
      snapshot.pendingUpdates.push('2,64,0');
      snapshot.torchBurnout[0][1].toggleTicks.push(5);
    };
    mutate(input);
    expect(engine.serialize()).toEqual(expected);
    mutate(engine.serialize());
    expect(engine.serialize()).toEqual(expected);
  });

  it('preserves an in-progress button pulse and removes its power entry when it expires', () => {
    const { blocks, world, engine } = fixture();
    blocks.set('0,64,0', Block.StoneButton);
    engine.pressButton(0, 64, 0);
    for (let i = 0; i < 3; i++) engine.tick();
    const restored = new RedstoneEngine(world);
    restored.restore(engine.serialize());
    for (let i = 0; i < 6; i++) restored.tick();
    expect(restored.getPowerLevel(0, 64, 0)).toBe(15);
    restored.tick();
    expect(restored.getPowerLevel(0, 64, 0)).toBe(0);
    expect(restored.serialize().powerLevels).toEqual([]);
    expect(restored.serialize().scheduledUpdates).toEqual([]);
  });
});
