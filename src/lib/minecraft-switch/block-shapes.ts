import { Block } from '@/types/minecraft-switch';

/** Local block boxes [minX,minY,minZ,maxX,maxY,maxZ], shared by mesh/physics. */
export type BlockBox = readonly [number, number, number, number, number, number];
const FULL: readonly BlockBox[] = [[0, 0, 0, 1, 1, 1]];
const idsEnding = (suffix: string) => new Set<number>(Object.entries(Block).filter(([name]) => name.endsWith(suffix)).map(([, id]) => id));
const slabs = idsEnding('Slab');
slabs.add(Block.NetherBrickSlab_);
const stairs = idsEnding('Stairs');
const fences = idsEnding('Fence');
const doors = idsEnding('Door');
const trapdoors = idsEnding('Trapdoor');
const gates = idsEnding('FenceGate');
const buttons = idsEnding('Button');
const passable = new Set<number>([
  Block.Air, Block.Water, Block.StillWater, Block.Lava, Block.StillLava,
  Block.TallGrass, Block.Fern, Block.DeadBush, Block.SugarCane,
  Block.Wheat, Block.Carrots, Block.Potatoes, Block.Beetroots,
  Block.BrownMushroom, Block.RedMushroom, Block.NetherWart,
  Block.Torch, Block.RedstoneTorch, Block.RedstoneTorch_Wall, Block.RedstoneDust,
  Block.Ladder, Block.Vine, Block.Rail, Block.PoweredRail, Block.DetectorRail,
  Block.ActivatorRail, Block.Sign, Block.WallSign, Block.Cobweb,
  Block.Kelp, Block.SeaGrass, Block.TallSeaGrass, Block.SeaPickle,
  Block.NetherPortal, Block.EndPortal,
]);
for (let id = Block.Dandelion; id <= Block.RoseBush; id++) passable.add(id);
for (let id = Block.TubeCoral; id <= Block.HornCoral; id++) passable.add(id);

/** State: low 2 bits orientation, bit 2 open, bit 3 upper slab/stair. */
export function getBlockCollisionBoxes(block: number, state = 0): readonly BlockBox[] {
  if (passable.has(block)) return [];
  if (slabs.has(block)) return state & 8 ? [[0, 0.5, 0, 1, 1, 1]] : [[0, 0, 0, 1, 0.5, 1]];
  if (stairs.has(block)) {
    const upper = Boolean(state & 8), low = upper ? 0 : 0.5, high = upper ? 0.5 : 1;
    const base: BlockBox = [0, upper ? 0.5 : 0, 0, 1, upper ? 1 : 0.5, 1];
    const step: BlockBox[] = [[0, low, 0.5, 1, high, 1], [0, low, 0, 0.5, high, 1], [0, low, 0, 1, high, 0.5], [0.5, low, 0, 1, high, 1]];
    return [base, step[state & 3]];
  }
  // Connection-aware fence arms are not yet stored; conservative cross rails.
  if (fences.has(block)) return [[0.375, 0, 0.375, 0.625, 1.5, 0.625], [0, 0.375, 0.4375, 1, 1.5, 0.5625], [0.4375, 0.375, 0, 0.5625, 1.5, 1]];
  if (gates.has(block)) return state & 4 ? [] : [[0, 0, 0.375, 1, 1.5, 0.625]];
  if (doors.has(block)) {
    const direction = ((state & 3) + (state & 4 ? 1 : 0)) % 4;
    return direction % 2 ? [[0, 0, 0, 0.1875, 1, 1]] : [[0, 0, 0, 1, 1, 0.1875]];
  }
  if (trapdoors.has(block)) return state & 4 ? [[0, 0, 0, 1, 1, 0.1875]] : [[0, state & 8 ? 0.8125 : 0, 0, 1, state & 8 ? 1 : 0.1875, 1]];
  if (block === Block.Bed) return [[0, 0, 0, 1, 0.5625, 1]];
  if (block === Block.Farmland) return [[0, 0, 0, 1, 0.9375, 1]];
  if (block === Block.SnowLayer || block === Block.Carpet) return [[0, 0, 0, 1, block === Block.Carpet ? 0.0625 : 0.125, 1]];
  if (block === Block.PointedDripstone) return [[0.3125, 0, 0.3125, 0.6875, 1, 0.6875]];
  if (block === Block.Lever) return [[0.25, 0, 0.25, 0.75, 0.5, 0.75]];
  if (buttons.has(block)) return [[0.3125, 0, 0.375, 0.6875, 0.125, 0.625]];
  if (block === Block.PistonHead) {
    const plates: BlockBox[] = [[0, 0, 0.75, 1, 1, 1], [0, 0, 0, 0.25, 1, 1], [0, 0, 0, 1, 1, 0.25], [0.75, 0, 0, 1, 1, 1]];
    const rods: BlockBox[] = [[0.375, 0.375, 0, 0.625, 0.625, 0.75], [0.25, 0.375, 0.375, 1, 0.625, 0.625], [0.375, 0.375, 0.25, 0.625, 0.625, 1], [0, 0.375, 0.375, 0.75, 0.625, 0.625]];
    return [plates[state & 3], rods[state & 3]];
  }
  if (block === Block.Chest || block === Block.TrappedChest) return [[0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375]];
  return FULL;
}

export function isFullBlockShape(block: number, state = 0): boolean {
  return getBlockCollisionBoxes(block, state) === FULL;
}
