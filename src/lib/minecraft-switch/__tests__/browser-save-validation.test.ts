import { describe, expect, it } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { createConsoleWorld, validateConsoleWorld, type ConsoleWorldSave } from '../persistence/browser-world-store';
import { ChestTileEntity, FurnaceTileEntity } from '../tile-entities';
import { SurvivalManager } from '../survival';
import { FluidSimulator } from '../fluid-simulation';
import { RedstoneEngine } from '../redstone/signal';

function save() {
  return createConsoleWorld({ name: 'Validation fixture', seed: '0', mode: 'survival', difficulty: 'normal' }, 'save-validation', 1);
}
function chest(dimension = 'overworld', y = 65): Record<string, unknown> {
  return { ...new ChestTileEntity(0, y, 0).serialize(), type: 'chest', dimension, x: 0, y, z: 0 };
}

describe('persistent browser snapshot validation (internal, no IndexedDB emulation)', () => {
  it('uses the runtime fluid content rules before reporting a save as successful', () => {
    const world = save();
    const blocks = { getBlock: () => Block.Air, setBlock: () => true };
    const fluid = new FluidSimulator(blocks).serialize();
    world.pendingUpdates = [{ kind: 'systems', data: { version: 1, states: [], pending: [], mechanisms: [], fluid, redstone: new RedstoneEngine(blocks).serialize() } }];
    expect(() => validateConsoleWorld(world)).not.toThrow();
    fluid.currentTick = 0.5;
    expect(() => validateConsoleWorld(world)).toThrow('invalid fluid queue');
    fluid.currentTick = 0;
    fluid.updates.push({ x: 0, y: -32, z: -17, scheduledTick: -1 });
    expect(() => validateConsoleWorld(world)).toThrow('invalid fluid queue');
    fluid.updates[0].scheduledTick = 5;
    expect(() => validateConsoleWorld(world)).not.toThrow();
  });
  it('keeps distinct Overworld and Nether/End block bounds and permits facility reuse across dimensions', () => {
    const world = save();
    world.edits = [['0,-64,0', Block.Stone], ['0,319,0', Block.Stone]];
    world.dimensionEdits = { nether: [['0,0,0', Block.Netherrack], ['0,255,0', Block.Netherrack]], end: [['0,0,0', Block.EndStone]] };
    world.facilities = [chest(), chest('nether'), chest('end')];
    expect(() => validateConsoleWorld(world)).not.toThrow();
  });
  it.each<[(world: ConsoleWorldSave) => void]>([
    [world => { world.dimensionEdits = { nether: [['0,-1,0', Block.Stone]] }; }],
    [world => { world.dimensionEdits = { end: [['0,256,0', Block.Stone]] }; }],
    [world => { world.dimensionEdits = { unknown: [] }; }],
    [world => { world.edits = [['0,65,0', 65535]]; }],
    [world => { world.edits = [['0,65,0', Block.Stone], ['0,65,0', Block.Dirt]]; }],
    [world => { world.edits = [['-0,65,0', Block.Stone]]; }],
    [world => { world.players[0].velocity = { x: NaN, y: 0, z: 0 }; }],
    [world => { world.players[0].inventory.main[0] = { item: 'stone', count: 1, nbt: { invalid: Infinity } }; }],
    [world => { world.facilities = [chest('nether', -1)]; }],
    [world => { world.facilities = [chest(), chest()]; }],
    [world => { world.facilities = [{ ...chest(), type: 'unsupported-machine' }]; }],
    [world => { const facility = chest(); (facility.slots as unknown[])[0] = { item: 'stone', count: 65 }; world.facilities = [facility]; }],
    [world => { world.facilities = [{ ...chest(), slots: [] }]; }],
    [world => { world.entities = [{ kind: 'drop', id: 'bad', x: 0, y: 65, z: 0, vy: 0, age: 0, delay: 0, stack: { item: 'stone', count: -1 } }]; }],
    [world => { world.players[0].survival = { ...new SurvivalManager({ gameMode: 'survival', difficulty: 'normal' }).serialize(), health: 5 }; }],
    [world => { const furnace = new FurnaceTileEntity(0, 65, 0); world.facilities = [{ x: 0, y: 65, z: 0, type: 'furnace', ...furnace.serialize(), burnTimeRemaining: NaN }]; }],
    [world => { world.pendingUpdates = [{ kind: 'systems', data: { version: 1, states: [], pending: [], mechanisms: [], fluid: {}, redstone: {} } }]; }],
  ])('rejects corrupt state before replacing its stored predecessor', mutate => {
    const world = save(); mutate(world);
    const unchanged = structuredClone(world);
    expect(() => validateConsoleWorld(world)).toThrow('セーブデータ');
    expect(world).toEqual(unchanged); // validation is non-mutating, including failed validation
  });
});
