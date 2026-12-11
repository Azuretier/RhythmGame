import { Block, type BlockId } from '@/types/minecraft-switch';
import { Java118World, runtimeBlockIndex, type MutableBlockWorld } from '@/lib/minecraft-switch/world-gen/java118-world';
import { FluidSimulator, type FluidSnapshot } from '@/lib/minecraft-switch/fluid-simulation';
import { RedstoneEngine, type RedstoneSnapshot } from '@/lib/minecraft-switch/redstone/signal';
import { PistonEngine, type PistonDirection } from '@/lib/minecraft-switch/redstone/piston';

export interface WorldSystemsSnapshot {
  version: 1;
  states: [string, number][];
  fluid: FluidSnapshot;
  redstone: RedstoneSnapshot;
  pending: [number, number, number, number][];
  mechanisms: string[];
}

const neighbors = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const doors = new Set<number>(Object.entries(Block).filter(([name]) => name.endsWith('Door') || name.endsWith('Trapdoor') || name.endsWith('FenceGate')).map(([, id]) => id));
const buttons = new Set<number>(Object.entries(Block).filter(([name]) => name.endsWith('Button')).map(([, id]) => id));
const mechanisms = new Set<number>([...doors, Block.Piston, Block.StickyPiston]);
const fluid = new Set<number>([Block.Water, Block.StillWater, Block.Lava, Block.StillLava]);
const directions: PistonDirection[] = ['south', 'west', 'north', 'east'];

/** Bridges the existing tick engines into persistent browser gameplay. */
export class ConsoleWorldSystems {
  readonly fluids: FluidSimulator;
  readonly redstone: RedstoneEngine;
  private readonly pistons: PistonEngine;
  private readonly pending = new Map<string, [number, number, number, number]>();
  private readonly controlled = new Set<string>();
  private knownChunks: Set<string>;

  constructor(readonly world: Java118World, saved?: WorldSystemsSnapshot) {
    this.knownChunks = new Set(world.getLoadedChunkKeys());
    const bounded: MutableBlockWorld = {
      minY: world.minY, maxY: world.maxY,
      isYInBounds: y => world.isYInBounds(y),
      isInBounds: (x, z) => world.isInBounds(x, z),
      isBlockLoaded: (x, y, z) => world.isBlockLoaded(x, y, z),
      // Engines must not treat unloaded space as an empty fluid destination.
      getBlock: (x, y, z) => world.isBlockLoaded(x, y, z) ? world.getBlock(x, y, z) : Block.Barrier,
      setBlock: (x, y, z, block) => {
        const previous = world.getBlock(x, y, z);
        if (!world.setBlock(x, y, z, block)) return false;
        if (previous !== block) this.queueChange(x, y, z, previous);
        return true;
      },
    };
    this.fluids = new FluidSimulator(bounded, world.dimension === 'end' ? 'the_end' : world.dimension);
    this.redstone = new RedstoneEngine(bounded);
    this.pistons = new PistonEngine(bounded);
    if (saved) {
      if (saved.version !== 1) throw new Error('Unsupported world systems save');
      world.importStates(saved.states);
      this.fluids.restore(saved.fluid);
      this.redstone.restore(saved.redstone);
      for (const change of saved.pending) this.pending.set(change.slice(0, 3).join(','), [...change]);
      for (const key of saved.mechanisms) this.controlled.add(key);
    } else {
      for (const [key, block] of world.exportEdits()) if (mechanisms.has(block)) this.controlled.add(key);
    }
  }

  private queueChange(x: number, y: number, z: number, previous: number): void {
    const key = `${x},${y},${z}`;
    if (!this.pending.has(key)) this.pending.set(key, [x, y, z, previous]);
  }

  /** Call after player/world edits; oldBlock is useful when removing a fluid. */
  onBlockChanged(x: number, y: number, z: number, oldBlock: number = Block.Air): void {
    this.queueChange(x, y, z, oldBlock);
  }

  tick(): void {
    const currentChunks = new Set(this.world.getLoadedChunkKeys());
    for (const key of currentChunks) if (!this.knownChunks.has(key)) {
      const [cx, cz] = key.split(',').map(Number);
      this.onChunkLoaded(cx, cz);
    }
    this.knownChunks = currentChunks;
    const changes = [...this.pending.values()];
    this.pending.clear();
    for (const [x, y, z, oldBlock] of changes) {
      if (!this.world.isBlockLoaded(x, y, z)) { this.queueChange(x, y, z, oldBlock); continue; }
      const block = this.world.getBlock(x, y, z), key = `${x},${y},${z}`;
      if (mechanisms.has(block)) this.controlled.add(key); else this.controlled.delete(key);
      if (block !== oldBlock) this.redstone.removeState(x, y, z);
      this.redstone.updateBlock(x, y, z);
      this.fluids.onBlockChange(x, y, z, oldBlock as BlockId, block);
      this.fluids.scheduleFluidUpdate(x, y, z);
      for (const [dx, dy, dz] of neighbors) {
        this.fluids.scheduleFluidUpdate(x + dx, y + dy, z + dz);
        this.redstone.updateBlock(x + dx, y + dy, z + dz);
      }
    }
    this.fluids.tick();
    this.redstone.tick();
    for (const key of this.controlled) {
      const [x, y, z] = key.split(',').map(Number);
      if (!this.world.isBlockLoaded(x, y, z)) continue;
      const block = this.world.getBlock(x, y, z), state = this.world.getBlockState(x, y, z);
      const powered = neighbors.some(([dx, dy, dz]) => this.redstone.getPowerLevel(x + dx, y + dy, z + dz) > 0);
      if (block === Block.Piston || block === Block.StickyPiston) {
        const extended = Boolean(state & 16);
        if (powered === extended) continue;
        const direction = directions[state & 3];
        const savedStates = new Map(this.world.exportStates());
        const result = powered ? this.pistons.tryPush(x, y, z, direction) : this.pistons.tryPull(x, y, z, direction, block === Block.StickyPiston);
        if (result.success) {
          this.world.setBlockState(x, y, z, powered ? state | 16 : state & ~16);
          if (powered) {
            const offsets = [[0, 0, 1], [-1, 0, 0], [0, 0, -1], [1, 0, 0]][state & 3];
            this.world.setBlockState(x + offsets[0], y, z + offsets[2], state & 3);
          }
          for (const moved of result.movedBlocks) {
            const metadata = savedStates.get(`${moved.fromX},${moved.fromY},${moved.fromZ}`);
            if (metadata) this.world.setBlockState(moved.toX, moved.toY, moved.toZ, metadata);
          }
        }
      } else if (doors.has(block)) {
        // Bit 5 remembers previous electrical input so an unpowered hand-opened
        // door stays open instead of being forced shut on the next tick.
        const previousPower = Boolean(state & 32);
        if (powered !== previousPower) this.world.setBlockState(x, y, z, powered ? state | 4 | 32 : state & ~4 & ~32);
      }
    }
  }

  /** Resume fluid frontiers when an unloaded neighbor becomes available. */
  onChunkLoaded(cx: number, cz: number): void {
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const neighbor = this.world.getChunk(cx + dx, cz + dz);
      if (!neighbor) continue;
      for (let y = this.world.minY; y < this.world.maxY; y++) for (let offset = 0; offset < 16; offset++) {
        const lx = dx === -1 ? 15 : dx === 1 ? 0 : offset;
        const lz = dz === -1 ? 15 : dz === 1 ? 0 : offset;
        const block = neighbor.blocks[runtimeBlockIndex(lx, y, lz, this.world.minY)];
        if (!fluid.has(block)) continue;
        const x = (cx + dx) * 16 + lx, z = (cz + dz) * 16 + lz;
        if (this.world.getBlock(x - dx, y, z - dz) === Block.Air) this.fluids.scheduleFluidUpdate(x, y, z);
      }
    }
  }

  interact(x: number, y: number, z: number): boolean {
    const block = this.world.getBlock(x, y, z);
    if (block === Block.Lever) {
      const on = this.redstone.toggleLever(x, y, z);
      const state = this.world.getBlockState(x, y, z);
      this.world.setBlockState(x, y, z, on ? state | 4 : state & ~4);
      return true;
    }
    if (buttons.has(block)) { this.redstone.pressButton(x, y, z); return true; }
    if (doors.has(block)) {
      this.controlled.add(`${x},${y},${z}`);
      const state = this.world.getBlockState(x, y, z) ^ 4;
      this.world.setBlockState(x, y, z, state);
      // Two-block doors share their open state.
      for (const dy of [-1, 1]) if (this.world.getBlock(x, y + dy, z) === block && !Object.entries(Block).some(([name, id]) => id === block && (name.endsWith('Trapdoor') || name.endsWith('FenceGate')))) this.world.setBlockState(x, y + dy, z, state);
      return true;
    }
    return false;
  }

  getSignal(x: number, y: number, z: number): number { return this.redstone.getPowerLevel(x, y, z); }
  getBlockLight(x: number, y: number, z: number): number { return this.world.getBlockLight(x, y, z); }

  useBucket(x: number, y: number, z: number, filled: 'water' | 'lava' | null): { changed: boolean; result: 'water' | 'lava' | null } {
    if (!this.world.isBlockLoaded(x, y, z)) return { changed: false, result: filled };
    const existing = this.world.getBlock(x, y, z);
    if (filled === null) {
      if (!fluid.has(existing) || this.fluids.getFluidLevel(x, y, z) !== 0) return { changed: false, result: null };
      this.world.setBlock(x, y, z, Block.Air);
      this.onBlockChanged(x, y, z, existing);
      return { changed: true, result: existing === Block.Water || existing === Block.StillWater ? 'water' : 'lava' };
    }
    if (existing !== Block.Air && !fluid.has(existing)) return { changed: false, result: filled };
    if (filled === 'water' && this.world.dimension === 'nether') return { changed: true, result: null }; // Evaporates.
    this.world.setBlock(x, y, z, filled === 'water' ? Block.StillWater : Block.StillLava);
    this.onBlockChanged(x, y, z, existing);
    return { changed: true, result: null };
  }

  serialize(): WorldSystemsSnapshot {
    return { version: 1, states: this.world.exportStates(), fluid: this.fluids.serialize(), redstone: this.redstone.serialize(), pending: [...this.pending.values()].map(change => [...change]), mechanisms: [...this.controlled] };
  }
}
