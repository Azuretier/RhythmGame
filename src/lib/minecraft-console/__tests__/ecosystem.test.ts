import { describe, expect, it, vi } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { WorldEcosystem, canSpawnConsoleHostile, type EcosystemWorld } from '../ecosystem';
import type { AIPlayerInfo } from '@/lib/minecraft-switch/mobs/mob-ai';

function flat(light = 0): EcosystemWorld {
  return { getBlock: (_x, y) => y <= 63 ? Block.Grass : Block.Air, getHighestBlock: () => 63,
    isBlockLoaded: () => true, getBlockLight: () => light };
}
const player: AIPlayerInfo = { id: 'player-1', x: 0, y: 64, z: 0, yaw: 0, pitch: 0, health: 20,
  dead: false, gameMode: 'survival', dimension: 'overworld' };
function callbacks() { return { onDamage: vi.fn(), onDrop: vi.fn(), onExplosion: vi.fn(), onProjectile: vi.fn() }; }

describe('console ecosystem integration', () => {
  it('gates hostile spawns on zero block light, sky/day and difficulty', () => {
    expect(canSpawnConsoleHostile(flat(), 0, 64, 0, 18000, 'normal')).toBe(true);
    expect(canSpawnConsoleHostile(flat(1), 0, 64, 0, 18000, 'normal')).toBe(false);
    expect(canSpawnConsoleHostile(flat(), 0, 64, 0, 1000, 'normal')).toBe(false);
    expect(canSpawnConsoleHostile(flat(), 0, 64, 0, 18000, 'peaceful')).toBe(false);
  });
  it('avoids block-light traversal for surface daylight and peaceful spawn checks', () => {
    const world = flat(); world.getBlockLight = vi.fn(() => 0);
    expect(canSpawnConsoleHostile(world, 0, 64, 0, 1000, 'normal')).toBe(false);
    expect(canSpawnConsoleHostile(world, 0, 64, 0, 18000, 'peaceful')).toBe(false);
    expect(world.getBlockLight).not.toHaveBeenCalled();
    expect(canSpawnConsoleHostile(world, 0, 64, 0, 18000, 'normal')).toBe(true);
    expect(world.getBlockLight).toHaveBeenCalledTimes(1);
  });
  it('surfaces food as real death drops and prevents repeated hits in hurt time', () => {
    const handlers = callbacks();
    const ecosystem = new WorldEcosystem(flat(), handlers);
    const cow = ecosystem.mobs.spawnMob('cow', 0, 64, -2);
    expect(ecosystem.attack({ x: 0, y: 65, z: 0 }, { x: 0, y: 0, z: -1 }, 4, player.id)).toBe(true);
    expect(cow.health).toBe(6);
    ecosystem.attack({ x: 0, y: 65, z: 0 }, { x: 0, y: 0, z: -1 }, 4, player.id);
    expect(cow.health).toBe(6);
    cow.hurtTime = 0;
    ecosystem.attack({ x: 0, y: 65, z: 0 }, { x: 0, y: 0, z: -1 }, 8, player.id);
    expect(handlers.onDrop).toHaveBeenCalledWith('raw_beef', expect.any(Number), expect.objectContaining({ x: 0, y: 64, z: -2 }));
  });
  it('does not attack through blocks', () => {
    const world = flat();
    world.getBlock = (_x, y, z) => y <= 63 || z === -1 ? Block.Stone : Block.Air;
    const ecosystem = new WorldEcosystem(world, callbacks());
    const cow = ecosystem.mobs.spawnMob('cow', 0, 64, -2);
    expect(ecosystem.attack({ x: 0, y: 65, z: 0 }, { x: 0, y: 0, z: -1 }, 20, player.id)).toBe(false);
    expect(cow.health).toBe(10);
  });
  it('preserves AI, health, fuse and breeding state through save/restore', () => {
    const ecosystem = new WorldEcosystem(flat(), callbacks());
    const mob = ecosystem.mobs.spawnMob('creeper', 1, 64, -2);
    mob.velocity.x = 0.15;
    mob.creeperFuseProgress = 17;
    mob.target = player.id;
    mob.health = 9;
    mob.metadata.loveTicks = 100;
    const snapshot = ecosystem.serialize();
    const resumed = new WorldEcosystem(flat(), callbacks());
    resumed.restore(snapshot);
    expect(resumed.serialize()).toEqual(snapshot);
    mob.velocity.x = 0;
    expect(resumed.mobs.getMob(mob.id)?.velocity.x).toBe(0.15);
  });
  it('explodes a creeper once when its persisted fuse finishes', () => {
    const handlers = callbacks();
    const ecosystem = new WorldEcosystem(flat(), handlers);
    const creeper = ecosystem.mobs.spawnMob('creeper', 1, 64, 0);
    creeper.target = player.id;
    creeper.creeperFuseProgress = 29;
    ecosystem.tick([player], 18000, 'normal');
    expect(handlers.onExplosion).toHaveBeenCalledTimes(1);
    expect(ecosystem.mobs.getMob(creeper.id)).toBeUndefined();
    ecosystem.tick([player], 18001, 'normal');
    expect(handlers.onExplosion).toHaveBeenCalledTimes(1);
  });
  it('removes hostile mobs in peaceful while retaining animals', () => {
    const ecosystem = new WorldEcosystem(flat(), callbacks());
    const zombie = ecosystem.mobs.spawnMob('zombie', 3, 64, 3);
    const cow = ecosystem.mobs.spawnMob('cow', 5, 64, 5);
    ecosystem.tick([player], 18000, 'peaceful');
    expect(ecosystem.mobs.getMob(zombie.id)).toBeUndefined();
    expect(ecosystem.mobs.getMob(cow.id)).toBeDefined();
  });
  it('freezes entities in unloaded terrain and retains them in saves', () => {
    const world = flat();
    world.isBlockLoaded = () => false;
    const ecosystem = new WorldEcosystem(world, callbacks());
    const cow = ecosystem.mobs.spawnMob('cow', 2, 64, 2);
    cow.velocity.y = -1;
    for (let i = 0; i < 100; i++) ecosystem.tick([player], 1000, 'normal');
    expect(cow.position.y).toBe(64);
    expect(ecosystem.serialize().some(entry => entry.id === cow.id)).toBe(true);
  });
  it('does not reuse Overworld spawns in Nether/End and preserves dimension tags', () => {
    for (const dimension of ['nether', 'end'] as const) {
      const world = { ...flat(), dimension };
      const ecosystem = new WorldEcosystem(world, callbacks());
      expect(canSpawnConsoleHostile(world, 0, 64, 0, 18000, 'normal')).toBe(false);
      for (let i = 0; i < 101; i++) ecosystem.tick([{ ...player, dimension }], 1000, 'normal');
      expect(ecosystem.mobs.getAllMobs()).toHaveLength(0);
      ecosystem.mobs.spawnMob('zombie', 3, 64, 3);
      ecosystem.tick([{ ...player, dimension }], 1000, 'normal');
      expect(ecosystem.mobs.getAllMobs()[0].fireTicks).toBe(0);
      const snapshot = ecosystem.serialize();
      expect(snapshot.every(entry => entry.dimension === dimension)).toBe(true);
      const resumed = new WorldEcosystem(world, callbacks()); resumed.restore(snapshot);
      expect(resumed.serialize()).toEqual(snapshot);
      expect(() => new WorldEcosystem(flat(), callbacks()).restore(snapshot)).toThrow('another dimension');
    }
  });
});
