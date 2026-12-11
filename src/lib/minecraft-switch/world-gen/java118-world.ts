import { Block, type BlockId } from '@/types/minecraft-switch';
import { PerlinNoise, positionSeed, chunkKey } from './chunk-world';
import { isFullBlockShape } from '../block-shapes';
import { generateNetherChunk } from './nether';
import { generateEndChunk } from './end';

/** This is our versioned, approximate generator, not Mojang's seed algorithm. */
export const JAVA118_GENERATION_VERSION = 'azuret-java118-v1';
export const JAVA118_DIMENSIONS = {
  overworld: { minY: -64, maxY: 320, seaLevel: 63 },
  nether: { minY: 0, maxY: 256, seaLevel: 31 },
  end: { minY: 0, maxY: 256, seaLevel: 0 },
} as const;
export const RUNTIME_CHUNK_SIZE = 16;
export type RuntimeDimension = keyof typeof JAVA118_DIMENSIONS;

/** Minimal world contract shared by the old engine and the single-player runtime. */
export interface BlockWorld {
  readonly dimension?: RuntimeDimension;
  getBlock(x: number, y: number, z: number): BlockId;
  isYInBounds?(y: number): boolean;
  isInBounds?(x: number, z: number): boolean;
  isBlockLoaded?(x: number, y: number, z: number): boolean;
  getBlockState?(x: number, y: number, z: number): number;
  readonly minY?: number;
  /** Exclusive upper block boundary. */
  readonly maxY?: number;
}

export interface MutableBlockWorld extends BlockWorld {
  setBlock(x: number, y: number, z: number, block: BlockId): boolean | void;
}

export interface RuntimeChunk {
  coord: { x: number; z: number };
  minY: number;
  maxY: number;
  blocks: Uint16Array;
  heightMap: Int16Array;
  biomes: Uint8Array;
  generated: boolean;
  dirty: boolean;
  revision: number;
  /** Sparse emitter index->intensity, derived from blocks and never persisted. */
  lightSources: Map<number, number>;
}

export type RuntimeBiome = 'plains' | 'forest' | 'desert' | 'snowy_slopes' | 'jagged_peaks' | 'ocean' | 'nether_wastes' | 'the_end';
const BIOMES: RuntimeBiome[] = ['plains', 'forest', 'desert', 'snowy_slopes', 'jagged_peaks', 'ocean'];

/** Hash every UTF-16 code unit; never coerce a 64-bit decimal seed to Number. */
export function hashSeedText(text: string): number {
  let result = 2166136261;
  for (let i = 0; i < text.length; i++) result = Math.imul(result ^ text.charCodeAt(i), 16777619);
  return result >>> 0;
}

export function runtimeBlockIndex(x: number, y: number, z: number, minY = -64): number {
  return (y - minY) * 256 + z * 16 + x;
}

const local = (v: number) => ((v % 16) + 16) % 16;
const validBlockIds = new Set<number>(Object.values(Block));
const liquids = new Set<number>([Block.Water, Block.StillWater, Block.Lava, Block.StillLava]);
const emission = new Map<number, number>([[Block.Torch, 14], [Block.RedstoneTorch, 7], [Block.RedstoneTorch_Wall, 7], [Block.Lava, 15], [Block.StillLava, 15], [Block.Glowstone, 15], [Block.SeaLantern, 15], [Block.Lantern, 15], [Block.ShroomLight, 15]]);

/** Lazy chunks plus sparse persistent edits; unloading never discards player edits. */
export class Java118World implements BlockWorld {
  readonly minY: number;
  readonly maxY: number;
  readonly dimension: RuntimeDimension;
  readonly generationVersion = JAVA118_GENERATION_VERSION;
  readonly seedText: string;
  readonly seed: number;
  readonly flat: boolean;
  private readonly terrain: PerlinNoise;
  private readonly climate: PerlinNoise;
  private readonly caves: PerlinNoise;
  private readonly caveDetail: PerlinNoise;
  private readonly chunks = new Map<string, RuntimeChunk>();
  private readonly edits = new Map<string, number>();
  private readonly editsByChunk = new Map<string, Map<string, number>>();
  private readonly dirtyChunks = new Set<string>();
  private readonly states = new Map<string, number>();
  private readonly lightCache = new Map<string, Map<number, Uint8Array>>();

  constructor(seed: string, options: { flat?: boolean; edits?: [string, number][]; dimension?: RuntimeDimension } = {}) {
    this.dimension = options.dimension ?? 'overworld';
    const limits = JAVA118_DIMENSIONS[this.dimension];
    if (!limits) throw new Error('Unsupported dimension');
    this.minY = limits.minY;
    this.maxY = limits.maxY;
    this.seedText = seed;
    this.seed = hashSeedText(seed);
    this.flat = options.flat === true;
    // PerlinNoise's original LCG requires a positive nonzero seed.
    const noiseSeed = (salt: number) => ((this.seed ^ salt) >>> 0) % 2147483646 + 1;
    this.terrain = new PerlinNoise(noiseSeed(0));
    this.climate = new PerlinNoise(noiseSeed(0x13a53));
    this.caves = new PerlinNoise(noiseSeed(0x68e31));
    this.caveDetail = new PerlinNoise(noiseSeed(0x45127));
    for (const [key, block] of options.edits ?? []) {
      const coords = key.split(',').map(Number);
      if (coords.length !== 3 || !coords.every(Number.isInteger) || !validBlockIds.has(block) ||
        !this.isYInBounds(coords[1]) || !this.isInBounds(coords[0], coords[2])) {
        throw new Error(`Invalid saved block: ${key}`);
      }
      this.recordEdit(coords[0], coords[1], coords[2], block);
    }
  }

  isInBounds(x: number, z: number): boolean {
    return Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) < 1_000_000 && Math.abs(z) < 1_000_000;
  }
  isYInBounds(y: number): boolean { return Number.isInteger(y) && y >= this.minY && y < this.maxY; }
  hasChunk(cx: number, cz: number): boolean { return this.chunks.has(chunkKey(cx, cz)); }
  getChunk(cx: number, cz: number): RuntimeChunk | undefined { return this.chunks.get(chunkKey(cx, cz)); }
  getLoadedChunkKeys(): string[] { return [...this.chunks.keys()]; }
  getLoadedChunkCount(): number { return this.chunks.size; }
  isBlockLoaded(x: number, y: number, z: number): boolean {
    return this.isYInBounds(y) && this.isInBounds(x, z) && this.hasChunk(Math.floor(x / 16), Math.floor(z / 16));
  }

  /** No implicit generation: reads during meshing cannot recursively load a world. */
  getBlock(x: number, y: number, z: number): BlockId {
    if (![x, y, z].every(Number.isInteger) || !this.isYInBounds(y) || !this.isInBounds(x, z)) return Block.Air;
    const chunk = this.getChunk(Math.floor(x / 16), Math.floor(z / 16));
    return (chunk?.blocks[runtimeBlockIndex(local(x), y, local(z), this.minY)] ?? Block.Air) as BlockId;
  }

  setBlock(x: number, y: number, z: number, block: number): boolean {
    if (![x, y, z].every(Number.isInteger) || !validBlockIds.has(block) || !this.isBlockLoaded(x, y, z)) return false;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const chunk = this.getChunk(cx, cz)!;
    const idx = runtimeBlockIndex(local(x), y, local(z), this.minY);
    if (chunk.blocks[idx] === block) return true;
    chunk.blocks[idx] = block;
    this.states.delete(`${x},${y},${z}`);
    if (emission.has(block)) chunk.lightSources.set(idx, emission.get(block)!); else chunk.lightSources.delete(idx);
    this.invalidateLighting(cx, cz);
    chunk.revision++;
    this.recordEdit(x, y, z, block);
    this.recalculateColumn(chunk, local(x), local(z));
    this.markDirty(cx, cz);
    if (local(x) === 0) this.markDirty(cx - 1, cz);
    if (local(x) === 15) this.markDirty(cx + 1, cz);
    if (local(z) === 0) this.markDirty(cx, cz - 1);
    if (local(z) === 15) this.markDirty(cx, cz + 1);
    return true;
  }

  private recordEdit(x: number, y: number, z: number, block: number): void {
    const key = `${x},${y},${z}`, ck = chunkKey(Math.floor(x / 16), Math.floor(z / 16));
    this.edits.set(key, block);
    if (!this.editsByChunk.has(ck)) this.editsByChunk.set(ck, new Map());
    this.editsByChunk.get(ck)!.set(key, block);
  }
  exportEdits(): [string, number][] { return [...this.edits.entries()]; }
  getBlockState(x: number, y: number, z: number): number { return this.states.get(`${x},${y},${z}`) ?? 0; }
  setBlockState(x: number, y: number, z: number, state: number): boolean {
    if (!this.isBlockLoaded(x, y, z) || !Number.isInteger(state) || state < 0 || state > 65535) return false;
    const key = `${x},${y},${z}`;
    if (state) this.states.set(key, state); else this.states.delete(key);
    this.invalidateLighting(Math.floor(x / 16), Math.floor(z / 16));
    this.markDirty(Math.floor(x / 16), Math.floor(z / 16));
    return true;
  }
  exportStates(): [string, number][] { return [...this.states.entries()]; }
  /** Restore state before chunks load; block edits are restored independently. */
  importStates(states: [string, number][]): void {
    for (const [key, state] of states) {
      const coords = key.split(',').map(Number);
      const [x, y, z] = coords;
      if (coords.length !== 3 || !Number.isInteger(x) || !Number.isInteger(z) || !this.isYInBounds(y) || !this.isInBounds(x, z) || !Number.isInteger(state) || state < 0 || state > 65535) throw new Error('Invalid saved block state');
      this.states.set(key, state);
    }
  }
  private invalidateLighting(cx: number, cz: number): void {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const key = chunkKey(cx + dx, cz + dz);
      if (this.lightCache.delete(key)) this.markDirty(cx + dx, cz + dz);
    }
  }
  /** Lazy 16-block vertical sections. A light can travel at most 14 blocks. */
  getBlockLight(x: number, y: number, z: number): number {
    if (!this.isBlockLoaded(x, y, z)) return 0;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16), key = chunkKey(cx, cz);
    const section = Math.floor((y - this.minY) / 16);
    let sections = this.lightCache.get(key);
    if (!sections) { sections = new Map(); this.lightCache.set(key, sections); }
    let values = sections.get(section);
    if (!values) { values = this.buildChunkLight(cx, cz, section); sections.set(section, values); }
    return values[runtimeBlockIndex(local(x), y, local(z), this.minY + section * 16)];
  }

  private buildChunkLight(cx: number, cz: number, section: number): Uint8Array {
    const stride = 48, plane = stride * stride;
    const worldHeight = this.maxY - this.minY;
    const sectionStart = section * 16, sectionEnd = Math.min(sectionStart + 16, worldHeight);
    // Keeping a 15-block halo preserves every path that can deliver positive
    // light to this section, including paths around an occluding block.
    const haloStart = Math.max(0, sectionStart - 15);
    const haloEnd = Math.min(worldHeight, sectionEnd + 15);
    const height = haloEnd - haloStart;
    const halo = new Uint8Array(plane * height);
    const chunks: (RuntimeChunk | undefined)[] = [];
    const queue: number[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const chunk = this.getChunk(cx + dx, cz + dz);
      chunks.push(chunk);
      if (!chunk) continue;
      for (const [idx, intensity] of chunk.lightSources) {
        const sy = Math.floor(idx / 256), sx = idx % 16 + (dx + 1) * 16, sz = Math.floor(idx % 256 / 16) + (dz + 1) * 16;
        const distance = Math.max(16 - sx, 0, sx - 31) + Math.max(16 - sz, 0, sz - 31)
          + Math.max(sectionStart - sy, 0, sy - (sectionEnd - 1));
        if (distance >= intensity) continue;
        const hi = (sy - haloStart) * plane + sz * stride + sx;
        halo[hi] = intensity;
        queue.push(hi);
      }
    }
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const idx = queue[cursor], intensity = halo[idx] - 1;
      if (intensity <= 0) continue;
      const y = Math.floor(idx / plane), z = Math.floor(idx % plane / stride), x = idx % stride;
      for (let direction = 0; direction < 6; direction++) {
        const nx = x + (direction === 0 ? -1 : direction === 1 ? 1 : 0);
        const ny = y + (direction === 2 ? -1 : direction === 3 ? 1 : 0);
        const nz = z + (direction === 4 ? -1 : direction === 5 ? 1 : 0);
        if (nx < 0 || nx >= stride || ny < 0 || ny >= height || nz < 0 || nz >= stride) continue;
        const ni = ny * plane + nz * stride + nx;
        if (halo[ni] >= intensity) continue;
        const target = chunks[Math.floor(nz / 16) * 3 + Math.floor(nx / 16)];
        if (!target) continue;
        const block = target.blocks[(ny + haloStart) * 256 + (nz % 16) * 16 + nx % 16];
        if (isFullBlockShape(block) && block !== Block.Glass && !(block >= Block.OakLeaves && block <= Block.DarkOakLeaves) && !(block >= Block.WhiteStainedGlass && block <= Block.BlackStainedGlass)) continue;
        halo[ni] = intensity;
        queue.push(ni);
      }
    }
    const result = new Uint8Array((sectionEnd - sectionStart) * 256);
    for (let y = 0; y < sectionEnd - sectionStart; y++) for (let z = 0; z < 16; z++) {
      const start = (y + sectionStart - haloStart) * plane + (z + 16) * stride + 16;
      result.set(halo.subarray(start, start + 16), y * 256 + z * 16);
    }
    return result;
  }
  private markDirty(cx: number, cz: number): void {
    const chunk = this.getChunk(cx, cz);
    if (chunk) { chunk.dirty = true; this.dirtyChunks.add(chunkKey(cx, cz)); }
  }
  consumeDirtyChunks(): string[] {
    const keys = [...this.dirtyChunks];
    this.dirtyChunks.clear();
    for (const key of keys) { const chunk = this.chunks.get(key); if (chunk) chunk.dirty = false; }
    return keys;
  }
  unloadChunk(cx: number, cz: number): boolean {
    this.invalidateLighting(cx, cz);
    this.dirtyChunks.delete(chunkKey(cx, cz));
    const removed = this.chunks.delete(chunkKey(cx, cz));
    if (removed) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.markDirty(cx + dx, cz + dz);
    return removed;
  }
  getHighestBlock(x: number, z: number): number {
    return this.getChunk(Math.floor(x / 16), Math.floor(z / 16))?.heightMap[local(z) * 16 + local(x)] ?? this.minY - 1;
  }
  private recalculateColumn(chunk: RuntimeChunk, x: number, z: number): void {
    let top = this.maxY - 1;
    while (top >= this.minY && chunk.blocks[runtimeBlockIndex(x, top, z, this.minY)] === Block.Air) top--;
    chunk.heightMap[z * 16 + x] = top;
  }

  surfaceHeight(x: number, z: number): number {
    if (this.flat) return 64;
    const continent = this.terrain.fbm2d(x / 420 + 19.1, z / 420 - 9.7, 3);
    const hills = this.terrain.fbm2d(x / 75, z / 75, 3) * 16;
    const ridge = Math.max(0, this.climate.noise2d(x / 180 - 28, z / 180 + 15) - 0.08);
    return Math.max(-30, Math.min(290, Math.floor(74 + continent * 72 + hills + ridge * ridge * 330)));
  }
  getSurfaceBiome(x: number, z: number): RuntimeBiome {
    if (this.dimension === 'nether') return 'nether_wastes';
    if (this.dimension === 'end') return 'the_end';
    const height = this.surfaceHeight(x, z);
    if (height < 62) return 'ocean';
    if (height > 150) return 'jagged_peaks';
    if (height > 115) return 'snowy_slopes';
    const heat = this.climate.noise2d(x / 260 + 40, z / 260 - 60);
    if (heat > 0.35) return 'desert';
    return this.climate.noise2d(x / 95, z / 95) > -0.12 ? 'forest' : 'plains';
  }
  getUndergroundBiome(x: number, y: number, z: number): 'caves' | 'lush_caves' | 'dripstone_caves' {
    const climate = this.climate.noise3d(x / 80, y / 100, z / 80);
    return climate > 0.24 ? 'lush_caves' : climate < -0.24 ? 'dripstone_caves' : 'caves';
  }

  private caveAt(x: number, y: number, z: number, surface: number): boolean {
    if (this.flat || y <= -60 || y > surface) return false;
    const cheese = this.caves.noise3d(x / 47, y / 31, z / 47);
    const tunnelA = this.caves.noise3d(x / 30 + 17, y / 23, z / 30);
    const tunnelB = this.caveDetail.noise3d(x / 30, y / 23 + 35, z / 30);
    // Tunnels may meet the surface. Large caverns keep a protective sea floor.
    return (cheese > 0.46 && y < surface - 7) || (Math.abs(tunnelA) < 0.055 && Math.abs(tunnelB) < 0.09 && (surface > 65 || y < surface - 5));
  }

  /** Approximate probabilities constrained by the ranges in the official 1.18 notes. */
  private oreAt(x: number, y: number, z: number, mountain: boolean): BlockId {
    const roll = (positionSeed(this.seed ^ 0x7ec, Math.floor(x / 2), Math.floor(y / 2), Math.floor(z / 2)) >>> 0) / 4294967296;
    const triangular = (center: number, radius: number) => Math.max(0, 1 - Math.abs(y - center) / radius);
    const deep = y < 0;
    const vein = this.sampleLargeVein(x, y, z);
    if (vein !== null) return vein;
    if (y < 16 && roll < 0.001 + (16 - y) / 80 * 0.006) return deep ? Block.DeepslateDiamondOre : Block.DiamondOre;
    if (y < 16 && roll > 0.01 && roll < 0.013 + Math.max(0, -32 - y) / 32 * 0.012) return deep ? Block.DeepslateRedstoneOre : Block.RedstoneOre;
    if (y < 32 && roll > 0.03 && roll < 0.033 + triangular(-16, 48) * 0.01) return deep ? Block.DeepslateGoldOre : Block.GoldOre;
    if (y < 64 && roll > 0.05 && roll < 0.052 + triangular(0, 64) * 0.006) return deep ? Block.DeepslateLapisOre : Block.LapisOre;
    if (((y < 72 && roll > 0.07 && roll < 0.075 + triangular(16, 80) * 0.027) || (y > 80 && roll > 0.07 && roll < 0.075 + Math.min(0.06, (y - 80) / 3000)))) return deep ? Block.DeepslateIronOre : Block.IronOre;
    if (y > 0 && y < 96 && roll > 0.13 && roll < 0.135 + triangular(48, 48) * 0.025) return Block.CopperOre;
    if (y > 0 && roll > 0.18 && roll < 0.193 + Math.min(y, 96) / 96 * 0.022) return Block.CoalOre;
    if (mountain && y > -16 && roll > 0.24 && roll < 0.2405 + Math.max(0, y) / 50000) return deep ? Block.DeepslateEmeraldOre : Block.EmeraldOre;
    return (y < 0 || (y < 8 && ((positionSeed(this.seed, x, y, z) >>> 0) % 8) > y)) ? Block.Deepslate : Block.Stone;
  }

  /** Large, winding approximate veins; official height bands and host rocks. */
  sampleLargeVein(x: number, y: number, z: number): BlockId | null {
    const copper = y >= 0 && y <= 50, iron = y >= -60 && y <= -8;
    if (!copper && !iron) return null;
    const a = this.caveDetail.noise3d(x / 53 + 111, y / 43 - 71, z / 53);
    if (Math.abs(a) > 0.065) return null;
    const b = this.caves.noise3d(x / 49 - 43, y / 41 + 51, z / 49 + 27);
    if (Math.abs(b) > 0.06) return null;
    const density = positionSeed(this.seed ^ 0x7a33, x, y, z) >>> 0;
    if (density % 5 < 2) return copper ? Block.CopperOre : Block.DeepslateIronOre;
    return copper ? Block.Granite : Block.Tuff;
  }

  loadChunk(cx: number, cz: number): RuntimeChunk {
    if (!Number.isInteger(cx) || !Number.isInteger(cz) || !this.isInBounds(cx * 16, cz * 16)) throw new Error('Chunk outside runtime world border');
    const existing = this.getChunk(cx, cz);
    if (existing) return existing;
    const chunk: RuntimeChunk = { coord: { x: cx, z: cz }, minY: this.minY, maxY: this.maxY, blocks: new Uint16Array((this.maxY - this.minY) * 256), heightMap: new Int16Array(256), biomes: new Uint8Array(256), generated: true, dirty: true, revision: 0, lightSources: new Map() };
    const put = (x: number, y: number, z: number, block: number) => { if (x >= 0 && x < 16 && z >= 0 && z < 16 && this.isYInBounds(y)) chunk.blocks[runtimeBlockIndex(x, y, z, this.minY)] = block; };
    if (this.dimension !== 'overworld') {
      // Reuse the repository's independent deterministic dimension generators.
      // These are approximations, including simplified fortresses / End cities.
      const generated = this.dimension === 'nether' ? generateNetherChunk(cx, cz, this.seed) : generateEndChunk(cx, cz, this.seed);
      chunk.blocks = generated.blocks;
      chunk.biomes = generated.biomes;
    } else {
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = cx * 16 + x, wz = cz * 16 + z;
      const surface = this.surfaceHeight(wx, wz), biome = this.getSurfaceBiome(wx, wz);
      chunk.biomes[z * 16 + x] = BIOMES.indexOf(biome);
      const aquiferLevel = Math.floor(this.climate.noise2d(wx / 75, wz / 75) * 13) + 13;
      for (let y = -64; y <= Math.max(surface, 63); y++) {
        let block: BlockId;
        if (y === -64 || (y < -60 && (positionSeed(this.seed, wx, y, wz) >>> 0) % 5 > y + 64)) block = Block.Bedrock;
        else if (y > surface) block = Block.StillWater;
        else if (this.caveAt(wx, y, wz, surface)) block = y < -54 ? Block.StillLava : y < aquiferLevel && aquiferLevel > 14 ? Block.StillWater : Block.Air;
        else if (y === surface) block = biome === 'ocean' || biome === 'desert' ? Block.Sand : biome === 'jagged_peaks' || biome === 'snowy_slopes' ? Block.SnowBlock : Block.Grass;
        else if (y >= surface - 3) block = biome === 'ocean' || biome === 'desert' ? Block.Sand : Block.Dirt;
        else block = this.oreAt(wx, y, wz, biome === 'jagged_peaks' || biome === 'snowy_slopes');
        put(x, y, z, block);
      }
      // Underground biome materials decorate exposed floors, independent of load order.
      for (let y = -58; y < surface - 8; y++) {
        const idx = runtimeBlockIndex(x, y, z), above = chunk.blocks[idx + 256];
        if ((chunk.blocks[idx] !== Block.Stone && chunk.blocks[idx] !== Block.Deepslate) || above !== Block.Air) continue;
        const underground = this.getUndergroundBiome(wx, y, wz);
        if (underground === 'lush_caves') put(x, y, z, Block.MossBlock);
        if (underground === 'dripstone_caves') {
          put(x, y, z, Block.DripstoneBlock);
          if ((positionSeed(this.seed, wx, y, wz) >>> 0) % 7 === 0) put(x, y + 1, z, Block.PointedDripstone);
        }
      }
    }
    this.decorateTrees(cx, cz, put);
    }
    for (const [key, block] of this.editsByChunk.get(chunkKey(cx, cz)) ?? []) {
      const [x, y, z] = key.split(',').map(Number);
      put(local(x), y, local(z), block);
    }
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) this.recalculateColumn(chunk, x, z);
    for (let idx = 0; idx < chunk.blocks.length; idx++) { const value = emission.get(chunk.blocks[idx]); if (value) chunk.lightSources.set(idx, value); }
    this.chunks.set(chunkKey(cx, cz), chunk);
    this.invalidateLighting(cx, cz);
    this.markDirty(cx, cz);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.markDirty(cx + dx, cz + dz);
    return chunk;
  }

  private decorateTrees(cx: number, cz: number, put: (x: number, y: number, z: number, block: number) => void): void {
    if (this.flat) return;
    // Feature anchors belong to a global grid, including neighboring anchors whose
    // leaves cross this chunk. No writes into a neighboring loaded chunk occur.
    for (let gz = cz * 2 - 1; gz <= cz * 2 + 2; gz++) for (let gx = cx * 2 - 1; gx <= cx * 2 + 2; gx++) {
      const hash = positionSeed(this.seed ^ 439, gx, 0, gz) >>> 0;
      const wx = gx * 8 + 2 + hash % 4, wz = gz * 8 + 2 + (hash >>> 4) % 4;
      const biome = this.getSurfaceBiome(wx, wz), y = this.surfaceHeight(wx, wz);
      if (biome !== 'forest' && biome !== 'plains') continue;
      if (hash % (biome === 'forest' ? 3 : 5) !== 0 || this.caveAt(wx, y, wz, y)) continue;
      const height = 4 + hash % 3, x = wx - cx * 16, z = wz - cz * 16;
      for (let dy = height - 2; dy <= height + 1; dy++) {
        const radius = dy > height ? 1 : 2;
        for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) === radius && Math.abs(dz) === radius && (hash + dx + dz + dy) % 2 === 0) continue;
          if (y + dy > this.surfaceHeight(wx + dx, wz + dz)) put(x + dx, y + dy, z + dz, Block.OakLeaves);
        }
      }
      for (let dy = 1; dy <= height; dy++) put(x, y + dy, z, Block.OakLog);
      // Naturally generated melon patches provide obtainable early food.
      if (hash % 7 === 0) {
        const my = this.surfaceHeight(wx + 3, wz);
        if (!this.caveAt(wx + 3, my, wz, my)) put(x + 3, my + 1, z, Block.MelonBlock);
      }
    }
  }

  findSpawnPoint(): { x: number; y: number; z: number } {
    if (this.dimension !== 'overworld') return this.findSafeSpawnNear(0, 0);
    for (let radius = 0; radius < 256; radius += 4) {
      for (let z = -radius; z <= radius; z += 4) for (let x = -radius; x <= radius; x += 4) {
        if (radius && Math.abs(x) !== radius && Math.abs(z) !== radius) continue;
        const surface = this.surfaceHeight(x, z), biome = this.getSurfaceBiome(x, z);
        if (surface < 64 || (biome !== 'forest' && biome !== 'plains')) continue;
        this.loadChunk(Math.floor(x / 16), Math.floor(z / 16));
        const ground = this.getBlock(x, surface, z);
        if (ground !== Block.Grass || liquids.has(ground) || this.getBlock(x, surface + 1, z) !== Block.Air || this.getBlock(x, surface + 2, z) !== Block.Air) continue;
        // Load the whole collision neighborhood before returning a spawn.
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) this.loadChunk(Math.floor(x / 16) + dx, Math.floor(z / 16) + dz);
        return { x: x + 0.5, y: surface + 1, z: z + 0.5 };
      }
    }
    throw new Error('No safe spawn was found. Choose another seed.');
  }

  /** Collision-checked destination search; does not carve or overwrite builds. */
  findSafeSpawnNear(preferredX: number, preferredZ: number, radiusLimit = 64): { x: number; y: number; z: number } {
    if (!Number.isFinite(preferredX) || !Number.isFinite(preferredZ)) throw new Error('Invalid destination position');
    const originX = Math.floor(preferredX), originZ = Math.floor(preferredZ);
    for (let radius = 0; radius <= radiusLimit; radius += 2) {
      for (let dz = -radius; dz <= radius; dz += 2) for (let dx = -radius; dx <= radius; dx += 2) {
        if (radius && Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        const x = originX + dx, z = originZ + dz;
        if (!this.isInBounds(x, z)) continue;
        const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
        this.loadChunk(cx, cz);
        const top = this.dimension === 'nether' ? 119 : Math.min(this.maxY - 3, this.getHighestBlock(x, z));
        const bottom = this.dimension === 'nether' ? 32 : this.minY;
        for (let y = top; y >= bottom; y--) {
          const ground = this.getBlock(x, y, z);
          if (!isFullBlockShape(ground) || liquids.has(ground) || ground === Block.MagmaBlock || ground === Block.Cactus || (ground >= Block.OakLeaves && ground <= Block.DarkOakLeaves)) continue;
          if (this.getBlock(x, y + 1, z) !== Block.Air || this.getBlock(x, y + 2, z) !== Block.Air) continue;
          for (let lz = -1; lz <= 1; lz++) for (let lx = -1; lx <= 1; lx++) this.loadChunk(cx + lx, cz + lz);
          return { x: x + 0.5, y: y + 1, z: z + 0.5 };
        }
      }
    }
    throw new Error('No safe destination found within the loaded search radius');
  }
}
