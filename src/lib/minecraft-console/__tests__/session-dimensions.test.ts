/** Fixture-driven simulation integration; these tests are not browser E2E. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { browserWorldStore, createConsoleWorld, validateConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { ChestTileEntity } from '@/lib/minecraft-switch/tile-entities';
import { ConsoleSession, NO_INPUT } from '../session';
import { igniteNetherPortal, validateNetherPortal } from '../portals';
import { prepareDimensionTravel } from '../dimension-travel';

const idle = { ...NO_INPUT, mine: false, use: false };
function create(mode: 'survival' | 'creative' = 'survival') {
  const session = new ConsoleSession(createConsoleWorld({ name: 'Dimensions', seed: 'dimensions', mode, difficulty: 'peaceful', settings: { flat: true } }, 'dimensions-session', 1));
  // This suite isolates travel from unrelated entity/fluid ticks; their suites exercise those simulations.
  vi.spyOn(session.systems, 'tick').mockImplementation(() => {});
  vi.spyOn(session.ecosystem, 'tick').mockImplementation(() => {});
  return session;
}
function buildFrame(session: ConsoleSession) {
  for (let x = 4; x <= 5; x++) for (const y of [65, 69]) session.world.setBlock(x, y, 4, Block.Obsidian);
  for (let y = 66; y <= 68; y++) for (const x of [3, 6]) session.world.setBlock(x, y, 4, Block.Obsidian);
}
function enterPortal(session: ConsoleSession) {
  buildFrame(session); expect(igniteNetherPortal(session.world, 4, 66, 4)).toBe(true);
  session.players[0].physics.teleport(4.5, 66, 4.5); session.setOverlay('playing');
}
afterEach(() => vi.restoreAllMocks());

describe('session dimension transitions', () => {
  it('ignites an obsidian frame using the held tool and consumes durability', () => {
    const session = create(), player = session.players[0]; buildFrame(session);
    player.inventory.addItem('flint_and_steel', 1);
    const durability = player.inventory.getHeldItem()!.durability!;
    player.target = { x: 4, y: 65, z: 4, face: 'top', distance: 2 };
    session.use(0);
    expect(validateNetherPortal(session.world, 4, 66, 4)).toBe(true);
    expect(player.inventory.getHeldItem()?.durability).toBe(durability - 1);
  });

  it('consumes the final Eye and activates a complete inward-facing End frame', () => {
    const session = create(), p = session.players[0];
    for (let offset = -1; offset <= 1; offset++) for (const [x, z, facing] of [[8 + offset, 6, 0], [10, 8 + offset, 1], [8 + offset, 10, 2], [6, 8 + offset, 3]]) {
      session.world.setBlock(x, 65, z, Block.EndPortalFrame); session.world.setBlockState(x, 65, z, facing | 4);
    }
    session.world.setBlockState(7, 65, 6, 0); p.inventory.addItem('ender_eye', 1);
    p.target = { x: 7, y: 65, z: 6, face: 'top', distance: 2 };
    session.use(0);
    expect(p.inventory.countItem('ender_eye')).toBe(0);
    expect(session.world.getBlock(8, 65, 8)).toBe(Block.EndPortal);
  });

  it('waits 80 survival ticks and commits the save before invoking the UI callback', async () => {
    const session = create(); enterPortal(session);
    let commit!: () => void;
    const save = vi.spyOn(browserWorldStore, 'saveWorld').mockImplementation(() => new Promise<void>(resolve => { commit = resolve; }));
    session.onTravel = vi.fn(async () => {});
    for (let i = 0; i < 79; i++) session.tick([idle]);
    expect(session.isTraveling).toBe(false); expect(save).not.toHaveBeenCalled();
    session.tick([idle]); expect(session.isTraveling).toBe(true);
    await Promise.resolve(); expect(save).toHaveBeenCalledTimes(1); expect(session.onTravel).not.toHaveBeenCalled();
    const destination = save.mock.calls[0][0]; validateConsoleWorld(destination);
    expect(destination.players[0].dimension).toBe('nether'); expect(destination.edits).toContainEqual(['4,66,4', Block.NetherPortal]);
    const originalInventory = session.players[0].inventory.serialize();
    session.setOverlay('playing'); session.setOverlay('inventory'); session.setMode('creative'); session.creativeItem('diamond'); session.dropHeld();
    expect(session.overlay).toBe('pause'); expect(session.saved.mode).toBe('survival'); expect(session.players[0].inventory.serialize()).toEqual(originalInventory);
    commit(); await session.waitForTravel();
    expect(session.onTravel).toHaveBeenCalledWith(destination);
    const tickCount = session.tickCount; session.setOverlay('playing'); session.tick([idle]); expect(session.tickCount).toBe(tickCount);
    await session.save(); expect(save).toHaveBeenCalledTimes(1); // stale session cannot overwrite the destination
  });

  it('rolls back with the committed revision if the UI transition fails, then permits saving again', async () => {
    const session = create('creative'); enterPortal(session); let storedRevision = session.saved.updatedAt;
    let storedDimension = 'overworld';
    const save = vi.spyOn(browserWorldStore, 'saveWorld').mockImplementation(async world => {
      expect(world.updatedAt).toBe(storedRevision);
      world.updatedAt = ++storedRevision; storedDimension = world.players[0].dimension;
    });
    session.onTravel = vi.fn(async () => { throw new Error('renderer creation fixture'); });
    await expect(session.requestTravel('nether')).rejects.toThrow('renderer creation fixture');
    expect(save).toHaveBeenCalledTimes(2); expect(storedDimension).toBe('overworld');
    expect(session.saved.updatedAt).toBe(storedRevision); expect(session.isTraveling).toBe(false);
    await session.save(); expect(save).toHaveBeenCalledTimes(3); expect(storedDimension).toBe('overworld');
  });

  it('uses an immediate creative transition and preserves the source when saving fails', async () => {
    const session = create('creative'); enterPortal(session);
    session.players[0].inventory.addItem('diamond', 3);
    const save = vi.spyOn(browserWorldStore, 'saveWorld').mockRejectedValue(new Error('quota fixture'));
    session.onTravel = vi.fn(async () => {});
    session.tick([idle]); expect(session.isTraveling).toBe(true);
    await expect(session.waitForTravel()).rejects.toThrow('quota fixture');
    expect(save).toHaveBeenCalledTimes(1); expect(session.onTravel).not.toHaveBeenCalled();
    expect(session.dimension).toBe('overworld'); expect(session.world.getBlock(4, 66, 4)).toBe(Block.NetherPortal);
    expect(session.players[0].inventory.countItem('diamond')).toBe(3);
    expect(session.saveStatus).toBe('error'); expect(session.overlay).toBe('pause'); expect(session.isTraveling).toBe(false);
  });

  it('restores and snapshots dimension-specific facilities, blocks, drops and processing independently', () => {
    const source = create(); const chest = new ChestTileEntity(3, 65, 3); chest.setSlot(0, { item: 'diamond', count: 5 });
    source.world.setBlock(3, 65, 3, Block.Chest); source.tiles.addTileEntity(3, 65, 3, chest);
    source.drop({ item: 'coal', count: 3 }, 3.5, 66, 3.5);
    const destination = prepareDimensionTravel(source.snapshot(), 'nether'); const session = new ConsoleSession(destination);
    const netherChest = new ChestTileEntity(3, 65, 3); netherChest.setSlot(0, { item: 'gold_ingot', count: 7 });
    session.world.loadChunk(0, 0); session.world.setBlock(3, 65, 3, Block.Chest); session.tiles.addTileEntity(3, 65, 3, netherChest);
    session.drop({ item: 'netherrack', count: 2 }, 3.5, 66, 3.5);
    const snapshot = session.snapshot(); validateConsoleWorld(snapshot);
    expect(snapshot.edits).toContainEqual(['3,65,3', Block.Chest]); expect(snapshot.dimensionEdits?.nether).toContainEqual(['3,65,3', Block.Chest]);
    expect(snapshot.facilities).toHaveLength(2); expect(snapshot.entities.filter(e => e.kind === 'drop')).toHaveLength(2);
    expect(snapshot.pendingUpdates.filter(e => e.kind === 'systems').map(e => e.dimension).sort()).toEqual(['nether', 'overworld']);
    const restored = new ConsoleSession(snapshot);
    expect((restored.tiles.getTileEntity(3, 65, 3) as ChestTileEntity).getSlot(0)).toEqual({ item: 'gold_ingot', count: 7 });
    expect(restored.drops.map(d => d.stack.item)).toEqual(['netherrack']);
    const returned = new ConsoleSession(prepareDimensionTravel(snapshot, 'overworld'));
    expect((returned.tiles.getTileEntity(3, 65, 3) as ChestTileEntity).getSlot(0)).toEqual({ item: 'diamond', count: 5 });
    expect(returned.drops.map(d => d.stack.item)).toEqual(['coal']);
  });

  it('retains arrival cooldown across reload and safely respawns a Nether death in the Overworld', async () => {
    const source = create(), original = source.snapshot();
    const nether = prepareDimensionTravel(original, 'nether'); const session = new ConsoleSession(nether);
    expect(session.snapshot().pendingUpdates).toContainEqual({ kind: 'portal_cooldown', dimension: 'nether', ticks: 100 });
    session.players[0].inventory.addItem('diamond', 2); session.players[0].survival.health = 0;
    vi.spyOn(session.systems, 'tick').mockImplementation(() => {}); vi.spyOn(session.ecosystem, 'tick').mockImplementation(() => {});
    session.setOverlay('playing'); session.tick([idle]); expect(session.overlay).toBe('death');
    const save = vi.spyOn(browserWorldStore, 'saveWorld').mockResolvedValue(); session.onTravel = vi.fn(async () => {});
    session.respawn(); await session.waitForTravel();
    const saved = save.mock.calls[0][0]; validateConsoleWorld(saved);
    expect(saved.players[0]).toMatchObject({ dimension: 'overworld', health: 20, dead: false });
    expect(saved.players[0].inventory.main.every(slot => slot === null)).toBe(true);
    expect(saved.entities.find(e => e.kind === 'drop')).toMatchObject({ dimension: 'nether', stack: { item: 'diamond', count: 2 } });
    expect(saved.players[0].position?.x).toBe(original.players[0].spawnPoint?.x);
  });

  it('does not write a transition without a connected UI and does not apply Overworld void damage above -128', async () => {
    const session = create(); const save = vi.spyOn(browserWorldStore, 'saveWorld').mockResolvedValue();
    await expect(session.requestTravel('nether')).rejects.toThrow('接続'); expect(save).not.toHaveBeenCalled();
    const p = session.players[0]; p.physics.teleport(.5, -70, .5); session.setOverlay('playing'); session.tick([idle]); expect(p.survival.health).toBe(20);
    p.physics.teleport(.5, -130, .5); session.tick([idle]); expect(p.survival.health).toBe(16);
  });
});
