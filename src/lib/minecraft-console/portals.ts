import { Block } from '@/types/minecraft-switch';
import type { BlockWorld, MutableBlockWorld, RuntimeDimension } from '@/lib/minecraft-switch/world-gen/java118-world';

export type PortalCoordinate = [number, number, number];
export interface NetherPortalFrame {
  axis: 'x' | 'z';
  interior: PortalCoordinate[];
  width: number;
  height: number;
  /** Inclusive interior bounds; corner blocks of the frame are optional. */
  bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number };
}
type PortalWorld = MutableBlockWorld & { setBlockState?(x: number, y: number, z: number, state: number): boolean | void };

const inside = (block: number) => block === Block.Air || block === Block.NetherPortal;
const available = (world: BlockWorld, x: number, y: number, z: number) =>
  y >= (world.minY ?? 0) && y < (world.maxY ?? 256) && (!world.isBlockLoaded || world.isBlockLoaded(x, y, z));

/** Detect a 2x3..21x21 interior from any cell inside it. Corners may be absent. */
export function detectNetherFrame(world: BlockWorld, x: number, y: number, z: number): NetherPortalFrame | null {
  if (![x, y, z].every(Number.isInteger) || !available(world, x, y, z) || !inside(world.getBlock(x, y, z))) return null;
  for (const axis of ['x', 'z'] as const) {
    const dx = axis === 'x' ? 1 : 0, dz = axis === 'z' ? 1 : 0;
    let bottom = y;
    for (let step = 0; step < 21 && available(world, x, bottom - 1, z) && inside(world.getBlock(x, bottom - 1, z)); step++) bottom--;
    if (!available(world, x, bottom - 1, z) || world.getBlock(x, bottom - 1, z) !== Block.Obsidian) continue;
    let leftX = x, leftZ = z;
    for (let step = 0; step < 21 && available(world, leftX - dx, bottom, leftZ - dz) && inside(world.getBlock(leftX - dx, bottom, leftZ - dz)); step++) { leftX -= dx; leftZ -= dz; }
    if (!available(world, leftX - dx, bottom, leftZ - dz) || world.getBlock(leftX - dx, bottom, leftZ - dz) !== Block.Obsidian) continue;
    let width = 0;
    while (width <= 21 && available(world, leftX + dx * width, bottom, leftZ + dz * width) && inside(world.getBlock(leftX + dx * width, bottom, leftZ + dz * width))) width++;
    if (width < 2 || width > 21 || !available(world, leftX + dx * width, bottom, leftZ + dz * width) || world.getBlock(leftX + dx * width, bottom, leftZ + dz * width) !== Block.Obsidian) continue;
    let floorValid = true;
    for (let col = 0; col < width; col++) if (!available(world, leftX + dx * col, bottom - 1, leftZ + dz * col) || world.getBlock(leftX + dx * col, bottom - 1, leftZ + dz * col) !== Block.Obsidian) floorValid = false;
    if (!floorValid) continue;
    const interior: PortalCoordinate[] = [];
    for (let height = 0; height <= 21; height++) {
      const rowY = bottom + height;
      let ceiling = true, clear = true;
      for (let col = 0; col < width; col++) {
        const px = leftX + dx * col, pz = leftZ + dz * col;
        if (!available(world, px, rowY, pz)) { ceiling = false; clear = false; break; }
        const block = world.getBlock(px, rowY, pz);
        if (block !== Block.Obsidian) ceiling = false;
        if (!inside(block)) clear = false;
      }
      if (ceiling && height >= 3 && height <= 21) {
        const rightX = leftX + dx * (width - 1), rightZ = leftZ + dz * (width - 1);
        return { axis, interior, width, height, bounds: { minX: leftX, minY: bottom, minZ: leftZ, maxX: rightX, maxY: rowY - 1, maxZ: rightZ } };
      }
      if (!clear || height === 21 || !available(world, leftX - dx, rowY, leftZ - dz) || !available(world, leftX + width * dx, rowY, leftZ + width * dz) ||
        world.getBlock(leftX - dx, rowY, leftZ - dz) !== Block.Obsidian || world.getBlock(leftX + width * dx, rowY, leftZ + width * dz) !== Block.Obsidian) break;
      for (let col = 0; col < width; col++) interior.push([leftX + col * dx, rowY, leftZ + col * dz]);
    }
  }
  return null;
}

/** Only mutates an entirely validated, loaded frame; never builds a fake frame. */
export function igniteNetherPortal(world: PortalWorld, x: number, y: number, z: number): boolean {
  if (world.dimension === 'end') return false;
  const frame = detectNetherFrame(world, x, y, z);
  if (!frame) return false;
  for (const [px, py, pz] of frame.interior) {
    world.setBlock(px, py, pz, Block.NetherPortal);
    world.setBlockState?.(px, py, pz, frame.axis === 'x' ? 0 : 1);
  }
  return true;
}

export function validateNetherPortal(world: BlockWorld, x: number, y: number, z: number): boolean {
  if (world.dimension === 'end') return false;
  const frame = detectNetherFrame(world, x, y, z);
  return Boolean(frame && frame.interior.every(([px, py, pz]) => world.getBlock(px, py, pz) === Block.NetherPortal));
}

/** Call after removing a nearby frame block; returns portal cells removed. */
export function collapseBrokenPortal(world: PortalWorld, x: number, y: number, z: number): PortalCoordinate[] {
  if (world.getBlock(x, y, z) !== Block.NetherPortal || validateNetherPortal(world, x, y, z)) return [];
  const pending: PortalCoordinate[] = [[x, y, z]], removed: PortalCoordinate[] = [];
  const visited = new Set<string>();
  for (let cursor = 0; cursor < pending.length && cursor < 4096; cursor++) {
    const [px, py, pz] = pending[cursor], key = `${px},${py},${pz}`;
    if (visited.has(key)) continue;
    visited.add(key);
    if (!available(world, px, py, pz) || world.getBlock(px, py, pz) !== Block.NetherPortal) continue;
    world.setBlock(px, py, pz, Block.Air);
    removed.push([px, py, pz]);
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) pending.push([px + dx, py + dy, pz + dz]);
  }
  return removed;
}

/** Nether travel scales horizontal coordinates only. End travel has no 8:1 rule. */
export function scaleNetherCoordinates(position: { x: number; y: number; z: number }, from: RuntimeDimension, to: RuntimeDimension): { x: number; y: number; z: number } {
  if (![position.x, position.y, position.z].every(Number.isFinite)) throw new Error('Invalid portal coordinates');
  const factor = from === 'overworld' && to === 'nether' ? 1 / 8 : from === 'nether' && to === 'overworld' ? 8 : 1;
  return { x: position.x * factor, y: position.y, z: position.z * factor };
}

/** End frame state: low two bits face inward, bit 2 contains an Eye of Ender. */
export function tryActivateEndPortal(world: PortalWorld, frameX: number, frameY: number, frameZ: number): PortalCoordinate[] {
  if (world.getBlock(frameX, frameY, frameZ) !== Block.EndPortalFrame) return [];
  for (let cx = frameX - 2; cx <= frameX + 2; cx++) for (let cz = frameZ - 2; cz <= frameZ + 2; cz++) {
    const required: [number, number, number][] = [];
    for (let offset = -1; offset <= 1; offset++) required.push([cx + offset, cz - 2, 0], [cx + 2, cz + offset, 1], [cx + offset, cz + 2, 2], [cx - 2, cz + offset, 3]);
    if (!required.every(([x, z, direction]) => available(world, x, frameY, z) && world.getBlock(x, frameY, z) === Block.EndPortalFrame &&
      ((world.getBlockState?.(x, frameY, z) ?? 0) & 7) === (direction | 4))) continue;
    const interior: PortalCoordinate[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) interior.push([cx + dx, frameY, cz + dz]);
    if (!interior.every(([x, y, z]) => available(world, x, y, z) && (world.getBlock(x, y, z) === Block.Air || world.getBlock(x, y, z) === Block.EndPortal))) continue;
    for (const [x, y, z] of interior) world.setBlock(x, y, z, Block.EndPortal);
    return interior;
  }
  return [];
}
