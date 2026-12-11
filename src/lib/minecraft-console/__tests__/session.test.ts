/** Internal simulation integration tests. Teleport/fixture state is used to arrange
 * positions; these are NOT browser E2E evidence. Resources in the progression
 * test are obtained through raycast/mining/drop pickup, never item grants.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { Block, type InventorySlot } from '@/types/minecraft-switch';
import { ConsoleSession, NO_INPUT, type PlayerControls } from '../session';
import { createConsoleWorld, browserWorldStore, validateConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { ChestTileEntity, FurnaceTileEntity } from '@/lib/minecraft-switch/tile-entities';
import { isFullBlockShape } from '@/lib/minecraft-switch/block-shapes';

const idle: PlayerControls = { ...NO_INPUT, mine: false, use: false };
function create(flat = true) {
  return new ConsoleSession(createConsoleWorld({ name: 'Integration fixture', seed: 'legacy-118', mode: 'survival', difficulty: 'normal', settings: { flat } }, 'session-fixture', 1));
}
function tick(session: ConsoleSession, count: number, controls: PlayerControls = idle) {
  for (let i = 0; i < count; i++) session.tick([controls]);
}
function aim(session: ConsoleSession, x: number, y: number, z: number, vertical = .5) {
  const p = session.players[0];
  const eye = p.physics.getEyePosition();
  const dx = x + 0.5 - eye.x, dy = y + vertical - eye.y, dz = z + 0.5 - eye.z;
  p.physics.setRotation(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  tick(session, 1);
}
afterEach(() => vi.restoreAllMocks());

describe('connected ConsoleSession simulation', () => {
  it('isolates two local inventories/cursors and restores a departed player without losing items or physics state', () => {
    const session = create(); session.joinLocalPlayer();
    expect(session.players).toHaveLength(2);
    const [first, second] = session.players;
    // Explicit split-state fixture; no progression claims from granted resources.
    first.inventory.addItem('stone', 9); second.inventory.addItem('oak_log', 7);
    second.physics.setRotation(.7, -.2); second.physics.vx = .25; second.physics.airSupply = 147;
    second.survival.health = 13;
    session.setOverlay('inventory', 1);
    session.inventoryClick('main', 0, true); // take half from player 2
    expect(session.cursor?.count).toBe(4);
    expect(first.inventory.countItem('stone')).toBe(9);
    expect(first.inventory.countItem('oak_log')).toBe(0);
    session.leaveLocalPlayer(); // returns player 2's cursor before switching ownership
    const saved = session.snapshot(); validateConsoleWorld(saved);
    expect(saved.players[1].inventory.main.filter(slot => slot?.item === 'oak_log').reduce((sum, slot) => sum + slot!.count, 0)).toBe(7);
    const resumed = new ConsoleSession(structuredClone(saved)); resumed.joinLocalPlayer();
    const restored = resumed.players[1];
    expect(restored.inventory.countItem('oak_log')).toBe(7);
    expect(resumed.players[0].inventory.countItem('oak_log')).toBe(0);
    expect(restored.survival.health).toBe(13);
    expect(restored.physics.yaw).toBeCloseTo(.7); expect(restored.physics.pitch).toBeCloseTo(-.2);
    expect(restored.physics.vx).toBe(.25); expect(restored.physics.airSupply).toBe(147);
  });
  it('progresses from natural logs to placed tools, furnace, charcoal, torches and a small plank wall without item grants', () => {
    const session = create(false);
    const p = session.players[0];
    session.stream(3); for (let i = 0; i < 49; i++) session.generateNext();
    session.setOverlay('playing');
    type Point = { x: number; y: number; z: number };
    const trees: (Point & { standX: number; standY: number; standZ: number })[] = [];
    for (const key of session.world.getLoadedChunkKeys()) {
      const [cx, cz] = key.split(',').map(Number);
      for (let z = cz * 16; z < cz * 16 + 16; z++) for (let x = cx * 16; x < cx * 16 + 16; x++) {
        const ground = session.world.surfaceHeight(x, z);
        if (session.world.getBlock(x, ground + 1, z) !== Block.OakLog) continue;
        for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
          const sy = session.world.surfaceHeight(x + dx, z + dz) + 1;
          if (Math.abs(sy - ground - 1) > 1 || !session.world.isBlockLoaded(x + dx, sy, z + dz)
            || session.world.getBlock(x + dx, sy, z + dz) !== Block.Air || session.world.getBlock(x + dx, sy + 1, z + dz) !== Block.Air) continue;
          trees.push({ x, y: ground + 1, z, standX: x + dx + 0.5, standY: sy, standZ: z + dz + 0.5 }); break;
        }
      }
    }
    expect(trees.length).toBeGreaterThanOrEqual(2);
    function mine(point: Point, maximumTicks = 500, exactTarget = false) {
      aim(session, point.x, point.y, point.z, .15);
      if (exactTarget) expect(p.target).toMatchObject(point);
      // Intervening natural leaves are also harvested through the same input.
      for (let i = 0; i < maximumTicks && session.world.getBlock(point.x, point.y, point.z) !== Block.Air; i++) tick(session, 1, { ...idle, mine: true });
      expect(session.world.getBlock(point.x, point.y, point.z), `mined ${point.x},${point.y},${point.z}`).toBe(Block.Air);
      tick(session, 1);
    }
    for (const tree of trees.slice(0, 2)) {
      p.physics.teleport(tree.standX, tree.standY, tree.standZ); tick(session, 3);
      for (let dy = 0; dy < 3; dy++) mine({ x: tree.x, y: tree.y + dy, z: tree.z });
      // The three-block trunk space has now been cleared by mining, including headroom.
      p.physics.teleport(tree.x + .5, tree.y, tree.z + .5); tick(session, 24);
    }
    expect(p.inventory.countItem('oak_log')).toBe(6);

    let camp: Point | undefined;
    for (const key of session.world.getLoadedChunkKeys()) {
      const [cx, cz] = key.split(',').map(Number);
      for (let z = cz * 16; z < cz * 16 + 14 && !camp; z++) for (let x = cx * 16; x < cx * 16 + 14 && !camp; x++) {
        const y = session.world.surfaceHeight(x, z);
        let clear = true;
        for (let dx = 0; dx < 3; dx++) for (let dz = 0; dz < 3; dz++) {
          if (!isFullBlockShape(session.world.getBlock(x + dx, y, z + dz)) || session.world.getBlock(x + dx, y + 1, z + dz) !== Block.Air
            || session.world.getBlock(x + dx, y + 2, z + dz) !== Block.Air) clear = false;
        }
        if (clear) camp = { x, y, z };
      }
      if (camp) break;
    }
    expect(camp).toBeDefined();
    function hold(item: string) {
      const slot = p.inventory.findItem(item); expect(slot, `has ${item}`).toBeGreaterThanOrEqual(0);
      if (slot >= 9) {
        session.setOverlay('inventory'); session.inventoryClick('main', slot); session.inventoryClick('main', 0);
        session.setOverlay('playing'); session.selectSlot(0);
      } else session.selectSlot(slot);
      session.setOverlay('playing'); tick(session, 1);
    }
    function targetFromSurface(point: Point, top = false) {
      session.setOverlay('playing');
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2]]) {
        const sx = point.x + dx, sz = point.z + dz, sy = session.world.surfaceHeight(sx, sz) + 1;
        if (!isFullBlockShape(session.world.getBlock(sx, sy - 1, sz)) || session.world.getBlock(sx, sy, sz) !== Block.Air || session.world.getBlock(sx, sy + 1, sz) !== Block.Air) continue;
        p.physics.teleport(sx + .5, sy, sz + .5); tick(session, 2);
        if (top && point.y + 1 >= p.physics.getEyePosition().y) tick(session, 6, { ...idle, jump: true });
        const eye = p.physics.getEyePosition(), tx = point.x + .5 - eye.x, ty = point.y + (top ? .99 : .5) - eye.y, tz = point.z + .5 - eye.z;
        p.physics.setRotation(Math.atan2(-tx, -tz), Math.atan2(ty, Math.hypot(tx, tz))); tick(session, 1);
        if (p.target?.x === point.x && p.target.y === point.y && p.target.z === point.z && (!top || p.target.face === 'top')) return;
      }
      throw new Error(`No unobstructed surface aim at ${point.x},${point.y},${point.z}`);
    }
    function place(item: string, support: Point, expected: number) {
      hold(item); targetFromSurface(support, true);
      tick(session, 1, { ...idle, use: true }); tick(session, 1);
      expect(session.world.getBlock(support.x, support.y + 1, support.z), `placed ${item}`).toBe(expected);
    }
    const table = { ...camp!, y: camp!.y + 1 };
    session.setOverlay('inventory');
    for (let i = 0; i < 5; i++) session.craftRecipe('oak_planks');
    expect(p.inventory.countItem('oak_log')).toBe(1);
    expect(p.inventory.countItem('oak_planks')).toBe(20);
    session.craftRecipe('crafting_table');
    place('crafting_table', camp!, Block.CraftingTable);
    targetFromSurface(table); tick(session, 1, { ...idle, use: true });
    expect(session.overlay).toBe('table');
    session.craftRecipe('stick'); session.craftRecipe('wooden_pickaxe');
    expect(p.inventory.countItem('wooden_pickaxe')).toBe(1);
    hold('wooden_pickaxe');
    function exposedStone(): { block: Point; stand: Point } | undefined {
      for (const key of session.world.getLoadedChunkKeys()) {
        const [cx, cz] = key.split(',').map(Number);
        for (let z = cz * 16; z < cz * 16 + 16; z++) for (let x = cx * 16; x < cx * 16 + 16; x++) {
          for (let y = session.world.surfaceHeight(x, z) - 4; y > -50; y--) {
            if (session.world.getBlock(x, y, z) !== Block.Stone) continue;
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              if (session.world.getBlock(x + dx, y, z + dz) === Block.Air && session.world.getBlock(x + dx, y + 1, z + dz) === Block.Air
                && isFullBlockShape(session.world.getBlock(x + dx, y - 1, z + dz))) {
                return { block: { x, y, z }, stand: { x: x + dx + .5, y, z: z + dz + .5 } };
              }
            }
          }
        }
      }
    }
    for (let i = 0; i < 11; i++) {
      const stone = exposedStone(); expect(stone, `exposed natural stone ${i}`).toBeDefined();
      p.physics.teleport(stone!.stand.x, stone!.stand.y, stone!.stand.z); tick(session, 2);
      mine(stone!.block, 500, true); tick(session, 10);
      expect(p.inventory.countItem('cobblestone')).toBe(i + 1);
    }
    targetFromSurface(table); tick(session, 1, { ...idle, use: true });
    expect(session.overlay).toBe('table');
    session.craftRecipe('stone_pickaxe'); session.craftRecipe('furnace'); session.craftRecipe('stick');
    expect(p.inventory.countItem('stone_pickaxe')).toBe(1); expect(p.inventory.countItem('cobblestone')).toBe(0);
    const furnaceSupport = { x: camp!.x + 2, y: camp!.y, z: camp!.z };
    place('furnace', furnaceSupport, Block.Furnace);
    targetFromSurface({ ...furnaceSupport, y: furnaceSupport.y + 1 }); tick(session, 1, { ...idle, use: true });
    expect(session.overlay).toBe('furnace');
    session.inventoryClick('main', p.inventory.findItem('oak_log')); session.inventoryClick('furnace', 0);
    session.inventoryClick('main', p.inventory.findItem('oak_planks')); session.inventoryClick('furnace', 1, true);
    session.setOverlay('playing'); tick(session, 200);
    targetFromSurface({ ...furnaceSupport, y: furnaceSupport.y + 1 }); tick(session, 1, { ...idle, use: true });
    expect((session.openTile as FurnaceTileEntity).outputSlot).toEqual({ item: 'charcoal', count: 1 });
    session.inventoryClick('furnace', 2);
    expect(session.cursor).toEqual({ item: 'charcoal', count: 1 });
    session.inventoryClick('main', p.inventory.serialize().main.findIndex(slot => slot === null));
    expect(session.cursor).toBeNull();
    expect(p.inventory.countItem('charcoal')).toBe(1);
    session.setOverlay('inventory'); session.craftRecipe('torch_from_charcoal');
    expect(p.inventory.countItem('torch')).toBe(4); expect(p.inventory.countItem('charcoal')).toBe(0);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      place('oak_planks', { x: camp!.x + dx, y: camp!.y + dy, z: camp!.z + 2 }, Block.OakPlanks);
    }
    place('torch', { x: camp!.x, y: camp!.y + 2, z: camp!.z + 2 }, Block.Torch);
    expect(p.inventory.countItem('torch')).toBe(3);
    const snapshot = session.snapshot(); validateConsoleWorld(snapshot);
    expect(snapshot.edits).toContainEqual([`${camp!.x},${camp!.y + 2},${camp!.z + 2}`, Block.OakPlanks]);
    expect(snapshot.facilities.some(facility => facility.type === 'furnace')).toBe(true);
    const resumed = new ConsoleSession(structuredClone(snapshot));
    expect(resumed.players[0].inventory.serialize()).toEqual(p.inventory.serialize());
    expect(resumed.tiles.serialize()).toEqual(session.tiles.serialize());
    expect(resumed.world.getBlock(camp!.x, camp!.y + 3, camp!.z + 2)).toBe(Block.Torch);
  }, 15_000);
  it('round-trips blocks, carried items, chest, active furnace and player state', () => {
    const session = create();
    const p = session.players[0];
    // Dedicated state fixture, explicitly separate from natural-resource progression.
    const stack: InventorySlot = { item: 'cobblestone', count: 17 };
    p.inventory.addStack(stack);
    const chest = new ChestTileEntity(2, 65, 2);
    session.world.setBlock(2, 65, 2, Block.Chest);
    session.tiles.addTileEntity(2, 65, 2, chest);
    session.setOverlay('chest'); session.openTile = chest;
    session.inventoryClick('main', p.inventory.findItem('cobblestone'));
    session.inventoryClick('chest', 0);
    expect(chest.getSlot(0)).toEqual(stack);
    expect(p.inventory.countItem('cobblestone')).toBe(0);
    const furnace = new FurnaceTileEntity(-1, 65, 2);
    session.world.setBlock(-1, 65, 2, Block.Furnace);
    session.tiles.addTileEntity(-1, 65, 2, furnace);
    furnace.inputSlot = { item: 'raw_iron', count: 3 }; furnace.fuelSlot = { item: 'coal', count: 1 };
    session.setOverlay('playing'); tick(session, 80);
    const saved = session.snapshot(); validateConsoleWorld(saved);
    const resumed = new ConsoleSession(structuredClone(saved));
    expect(resumed.players[0].physics.x).toBe(p.physics.x);
    expect(resumed.players[0].inventory.serialize()).toEqual(p.inventory.serialize());
    expect(resumed.tiles.serialize()).toEqual(session.tiles.serialize());
    expect(resumed.world.getBlock(2, 65, 2)).toBe(Block.Chest);
    expect(resumed.world.getBlock(-1, 65, 2)).toBe(Block.Furnace);
    resumed.setOverlay('playing'); tick(resumed, 120);
    expect((resumed.tiles.getTileEntity(-1, 65, 2) as FurnaceTileEntity).outputSlot).toEqual({ item: 'iron_ingot', count: 1 });
  });
  it('returns transient cursor/grid stacks on pause and save without duplication', () => {
    const session = create();
    session.players[0].inventory.addItem('oak_log', 3);
    session.setOverlay('inventory');
    session.inventoryClick('main', 0);
    session.inventoryClick('grid', 0, true);
    expect(session.grid[0]?.count).toBe(1);
    expect(session.cursor?.count).toBe(2);
    session.setOverlay('pause');
    expect(session.players[0].inventory.countItem('oak_log')).toBe(3);
    const saved = session.snapshot();
    expect(saved.players[0].inventory.main.reduce((sum, item) => sum + (item?.count ?? 0), 0)).toBe(3);
    expect(session.cursor).toBeNull();
    expect(session.grid.every(item => item === null)).toBe(true);
  });
  it('does not advance mining or simulation behind inventory/pause screens', () => {
    const session = create();
    session.setOverlay('inventory');
    const time = session.time, edits = session.world.exportEdits();
    tick(session, 200, { ...idle, mine: true, forward: true });
    expect(session.time).toBe(time);
    expect(session.world.exportEdits()).toEqual(edits);
  });
  it('consumes one food only after its complete eating duration', () => {
    const session = create();
    const p = session.players[0];
    p.survival.hunger = 10; p.survival.saturation = 0;
    p.inventory.addItem('apple', 2);
    session.setOverlay('playing'); tick(session, 1);
    tick(session, 1, { ...idle, use: true });
    expect(p.survival.eatProgress).toBe(0); // Input starts the action after this simulation step.
    tick(session, 31, { ...idle, use: true });
    expect(p.inventory.countItem('apple')).toBe(2);
    expect(p.survival.hunger).toBe(10);
    tick(session, 1, { ...idle, use: true });
    expect(p.inventory.countItem('apple')).toBe(1);
    expect(p.survival.hunger).toBe(14);
  });
  it('drops inventory on death and respawns with normal health', () => {
    const session = create();
    const p = session.players[0];
    p.inventory.addItem('oak_log', 3);
    p.survival.health = 0;
    session.setOverlay('playing'); tick(session, 1);
    expect(p.dead).toBe(true);
    expect(session.overlay).toBe('death');
    expect(p.inventory.countItem('oak_log')).toBe(0);
    expect(session.drops.filter(drop => drop.stack.item === 'oak_log').reduce((sum, drop) => sum + drop.stack.count, 0)).toBe(3);
    session.respawn();
    expect(p.dead).toBe(false);
    expect(p.survival.health).toBe(20);
    expect(session.overlay).toBe('pause');
  });
  it('waits for persistence completion and retains an actionable error after failure', async () => {
    const session = create();
    let finish: (() => void) | undefined;
    vi.spyOn(browserWorldStore, 'saveWorld').mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const saving = session.save();
    expect(session.saveStatus).toBe('saving');
    finish!(); await saving;
    expect(session.saveStatus).toBe('saved');
    vi.spyOn(browserWorldStore, 'saveWorld').mockRejectedValueOnce(new Error('Quota exceeded test fixture'));
    await expect(session.save()).rejects.toThrow('Quota exceeded');
    expect(session.saveStatus).toBe('error');
    expect(session.saveError).toContain('Quota exceeded');
  });
});
