import { Block } from '@/types/minecraft-switch';
import { isFullBlockShape } from '@/lib/minecraft-switch/block-shapes';
import { Java118World, type RuntimeDimension } from '@/lib/minecraft-switch/world-gen/java118-world';
import { validateConsoleWorld, type ConsoleWorldSave } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { ConsoleWorldSystems, type WorldSystemsSnapshot } from './world-systems';
import { detectNetherFrame, igniteNetherPortal, scaleNetherCoordinates, validateNetherPortal } from './portals';

type Position = { x: number; y: number; z: number };
const dangerous = new Set<number>([Block.Lava, Block.StillLava, Block.Water, Block.StillWater, Block.MagmaBlock, Block.Cactus]);

function loadAround(world: Java118World, x: number, z: number): void {
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) world.loadChunk(cx + dx, cz + dz);
}

function safeStanding(world: Java118World, x: number, y: number, z: number): boolean {
  const bx = Math.floor(x), bz = Math.floor(z), by = Math.floor(y);
  if (!world.isBlockLoaded(bx, by - 1, bz) || !world.isBlockLoaded(bx, by + 1, bz)) return false;
  const below = world.getBlock(bx, by - 1, bz);
  return isFullBlockShape(below) && !dangerous.has(below) && world.getBlock(bx, by, bz) === Block.Air && world.getBlock(bx, by + 1, bz) === Block.Air;
}

/** Returns outside the portal so arriving players do not immediately teleport back. */
function existingArrival(world: Java118World, desired: Position): Position | null {
  const portals = world.exportEdits().filter(([, id]) => id === Block.NetherPortal).map(([key]) => key.split(',').map(Number))
    .filter(([x, , z]) => Math.hypot(x - desired.x, z - desired.z) <= 128)
    .sort((a, b) => Math.hypot(a[0] - desired.x, a[2] - desired.z) - Math.hypot(b[0] - desired.x, b[2] - desired.z));
  for (const [x, y, z] of portals) {
    loadAround(world, x, z);
    if (!validateNetherPortal(world, x, y, z)) continue;
    const frame = detectNetherFrame(world, x, y, z)!;
    for (const side of [-1, 1]) {
      const px = frame.bounds.minX + 0.5 + (frame.axis === 'z' ? side : 0);
      const pz = frame.bounds.minZ + 0.5 + (frame.axis === 'x' ? side : 0);
      if (safeStanding(world, px, frame.bounds.minY, pz)) return { x: px, y: frame.bounds.minY, z: pz };
    }
  }
  return null;
}

/** Builds only in clear, unedited space. A failed search leaves the input save untouched. */
function createArrival(world: Java118World, desired: Position): Position {
  const protectedEdits = new Set(world.exportEdits().map(([key]) => key));
  for (let radius = 0; radius <= 48; radius += 4) {
    for (let dz = -radius; dz <= radius; dz += 4) for (let dx = -radius; dx <= radius; dx += 4) {
      if (radius && Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
      let spawn: Position;
      try { spawn = world.findSafeSpawnNear(desired.x + dx, desired.z + dz, 0); } catch { continue; }
      const x = Math.floor(spawn.x), y = spawn.y, z = Math.floor(spawn.z);
      if (y + 3 >= world.maxY || (world.dimension === 'nether' && y + 3 >= 123)) continue;
      let valid = true;
      // Four-wide by three-deep landing area and portal headroom.
      for (let zz = z; zz <= z + 2 && valid; zz++) for (let xx = x - 1; xx <= x + 2 && valid; xx++) {
        for (let yy = y - 1; yy <= y + 3; yy++) {
          const block = world.getBlock(xx, yy, zz);
          if (!world.isBlockLoaded(xx, yy, zz) || protectedEdits.has(`${xx},${yy},${zz}`) || dangerous.has(block) ||
            (yy >= y && block !== Block.Air)) { valid = false; break; }
        }
      }
      if (!valid) continue;
      for (let zz = z; zz <= z + 2; zz++) for (let xx = x - 1; xx <= x + 2; xx++) world.setBlock(xx, y - 1, zz, Block.Obsidian);
      for (let yy = y; yy < y + 3; yy++) { world.setBlock(x - 1, yy, z, Block.Obsidian); world.setBlock(x + 2, yy, z, Block.Obsidian); }
      for (let xx = x; xx <= x + 1; xx++) world.setBlock(xx, y + 3, z, Block.Obsidian);
      if (!igniteNetherPortal(world, x, y, z) || !safeStanding(world, x + 0.5, y, z + 1.5)) throw new Error('Generated destination failed collision validation');
      return { x: x + 0.5, y, z: z + 1.5 };
    }
  }
  throw new Error('安全なポータル設置場所が見つかりません。移動元のセーブは変更されていません。');
}

/**
 * Prepare a complete, independently valid save before the caller replaces a session.
 * Local players travel together in the current shared-dimension implementation.
 * This returns data only; the caller owns IndexedDB commit and session switching.
 */
export function prepareDimensionTravel(current: ConsoleWorldSave, target: RuntimeDimension, options: { respawnAt?: Position } = {}): ConsoleWorldSave {
  validateConsoleWorld(current);
  if (!['overworld', 'nether', 'end'].includes(target)) throw new Error('Unsupported dimension');
  const result = structuredClone(current);
  const from = current.players[0].dimension;
  if (from === target) return result;
  const origin = current.players[0].position ?? current.players[0].spawnPoint;
  if (!origin) throw new Error('移動元の位置がありません。');
  const scaled = scaleNetherCoordinates(origin, from, target);
  // Match this independent runtime's finite world border, not vanilla's border.
  const desired = { x: Math.max(-999_900, Math.min(999_900, scaled.x)), y: scaled.y, z: Math.max(-999_900, Math.min(999_900, scaled.z)) };
  const edits = target === 'overworld' ? current.edits : current.dimensionEdits?.[target] ?? [];
  const world = new Java118World(current.seed, { dimension: target, flat: current.settings.flat, edits });
  const savedSystems = current.pendingUpdates.find(update => update.kind === 'systems' && (update.dimension ?? 'overworld') === target);
  const systems = new ConsoleWorldSystems(world, savedSystems?.data as WorldSystemsSnapshot | undefined);
  let arrival: Position;
  if (options.respawnAt && target === 'overworld') {
    loadAround(world, options.respawnAt.x, options.respawnAt.z);
    arrival = safeStanding(world, options.respawnAt.x, options.respawnAt.y, options.respawnAt.z)
      ? options.respawnAt : world.findSafeSpawnNear(options.respawnAt.x, options.respawnAt.z);
  } else if (target === 'end') {
    // Do not activate the natural exit before a boss/progression implementation.
    arrival = world.findSafeSpawnNear(8, 8);
  } else if (from === 'end') {
    const bed = current.players[0].spawnPoint;
    arrival = world.findSafeSpawnNear(bed?.x ?? 0, bed?.z ?? 0);
  } else {
    arrival = existingArrival(world, desired) ?? createArrival(world, desired);
  }
  if (!safeStanding(world, arrival.x, arrival.y, arrival.z)) throw new Error('Unsafe dimension arrival');
  result.players = result.players.map((player, index) => {
    const candidates = [[0, 0], [1, 0], [0, 1], [1, 1]];
    const offset = candidates[index % candidates.length];
    const separate = { x: arrival.x + offset[0], y: arrival.y, z: arrival.z + offset[1] };
    const position = safeStanding(world, separate.x, separate.y, separate.z) ? separate : arrival;
    return { ...player, dimension: target, position: { ...position, yaw: 0, pitch: 0 }, velocity: { x: 0, y: 0, z: 0 }, flying: false, fireTicks: 0 };
  });
  if (target === 'overworld') result.edits = world.exportEdits();
  else result.dimensionEdits = { ...result.dimensionEdits, [target]: world.exportEdits() };
  result.pendingUpdates = result.pendingUpdates.filter(update => !(update.kind === 'systems' && (update.dimension ?? 'overworld') === target) && update.kind !== 'portal_cooldown');
  result.pendingUpdates.push({ kind: 'systems', dimension: target, data: systems.serialize() }, { kind: 'portal_cooldown', dimension: target, ticks: 100 });
  validateConsoleWorld(result);
  return result;
}
