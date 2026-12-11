import { describe, expect, it } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { Java118World } from '../world-gen/java118-world';

describe('section block-light propagation', () => {
  it('keeps attenuation continuous across a vertical section and invalidates both cached sides', () => {
    const world = new Java118World('section-light', { flat: true });
    world.loadChunk(0, 0);
    world.setBlock(8, 79, 8, Block.Torch);
    expect(world.getBlockLight(8, 78, 8)).toBe(13);
    expect(world.getBlockLight(8, 80, 8)).toBe(13);
    expect(world.getBlockLight(8, 86, 8)).toBe(7);
    expect(world.getBlockLight(8, 93, 8)).toBe(0);

    world.setBlock(8, 95, 8, Block.Glowstone);
    expect(world.getBlockLight(8, 94, 8)).toBe(14);
    expect(world.getBlockLight(8, 96, 8)).toBe(14);
    world.setBlock(8, 79, 8, Block.Air);
    expect(world.getBlockLight(8, 78, 8)).toBe(0);
    expect(world.getBlockLight(8, 80, 8)).toBe(0);
    expect(world.getBlockLight(8, 86, 8)).toBe(6);
  });

  it('propagates around an occluder across the vertical boundary instead of clipping at it', () => {
    const world = new Java118World('light-occlusion', { flat: true });
    world.loadChunk(0, 0);
    world.setBlock(8, 79, 8, Block.Torch);
    world.setBlock(8, 80, 8, Block.Stone);
    expect(world.getBlockLight(8, 80, 8)).toBe(0);
    // A sideways step, two upward steps and a step back is four steps.
    expect(world.getBlockLight(8, 81, 8)).toBe(10);
    world.setBlock(8, 80, 8, Block.Air);
    expect(world.getBlockLight(8, 81, 8)).toBe(12);
  });

  it('invalidates cached light across horizontal chunks when the source chunk unloads or returns', () => {
    const world = new Java118World('light-chunk-edge', { flat: true });
    world.loadChunk(-1, 0);
    world.loadChunk(0, 0);
    world.setBlock(-1, 79, 8, Block.Torch);
    expect(world.getBlockLight(0, 80, 8)).toBe(12);
    expect(world.getBlockLight(0, 78, 8)).toBe(12);
    world.unloadChunk(-1, 0);
    expect(world.getBlockLight(0, 80, 8)).toBe(0);
    world.loadChunk(-1, 0);
    expect(world.getBlockLight(0, 80, 8)).toBe(12);
  });

  it('uses each dimension minimum and clips only outside actual height limits', () => {
    const overworld = new Java118World('negative-light', { flat: true });
    overworld.loadChunk(0, 0);
    for (let y = -3; y <= 2; y++) overworld.setBlock(8, y, 8, Block.Air);
    overworld.setBlock(8, -1, 8, Block.Torch);
    expect(overworld.getBlockLight(8, -2, 8)).toBe(13);
    expect(overworld.getBlockLight(8, 0, 8)).toBe(13);
    overworld.setBlock(8, 319, 8, Block.Torch);
    expect(overworld.getBlockLight(8, 318, 8)).toBe(13);
    expect(overworld.getBlockLight(8, 320, 8)).toBe(0);

    const nether = new Java118World('nether-light', { dimension: 'nether' });
    nether.loadChunk(0, 0);
    nether.setBlock(8, 159, 8, Block.Torch);
    expect(nether.getBlockLight(8, 160, 8)).toBe(13);
    nether.setBlock(8, 255, 8, Block.Torch);
    expect(nether.getBlockLight(8, 254, 8)).toBe(13);
    expect(nether.getBlockLight(8, 256, 8)).toBe(0);
  });
});
