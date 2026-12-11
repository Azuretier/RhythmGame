import { Block, type BlockId, type DamageSource, type Difficulty, type MobType } from '@/types/minecraft-switch';
import { getBlockCollisionBoxes } from '@/lib/minecraft-switch/block-shapes';
import { MobStateManager } from '@/lib/minecraft-switch/mobs/mob-state';
import { MobEntity, tickAI, applyMovement, type AIPlayerInfo, type Vec3 } from '@/lib/minecraft-switch/mobs/mob-ai';
import { getConsoleMobDimensions } from './mob-dimensions';
import { getMobDef, getMobDamage } from '@/lib/minecraft-switch/mobs/mob-registry';
import type { ChunkedWorld } from '@/lib/minecraft-switch/world-gen/chunk-world';
import type { SerializedMob } from '@/lib/minecraft-switch/mobs/spawning';

export interface EcosystemWorld {
  readonly dimension?: 'overworld' | 'nether' | 'end';
  getBlock(x: number, y: number, z: number): number;
  getHighestBlock(x: number, z: number): number;
  getBlockState?(x: number, y: number, z: number): number;
  isBlockLoaded?(x: number, y: number, z: number): boolean;
  getBlockLight?(x: number, y: number, z: number): number;
}
export interface EcosystemProjectile { id: string; position: Vec3; velocity: Vec3; life: number; damage: number; owner: string }
export interface EcosystemCallbacks {
  onDamage(playerId: string, damage: number, source: DamageSource): void;
  onDrop(item: string, count: number, position: Vec3): void;
  onExperience?(amount: number, position: Vec3): void;
  onExplosion?(position: Vec3, power: number): void;
  onProjectile?(projectile: EcosystemProjectile): void;
}
const PASSIVES: MobType[] = ['cow', 'pig', 'sheep', 'chicken'];
const HOSTILES: MobType[] = ['zombie', 'skeleton', 'creeper', 'spider'];
const SUPPORTED = new Set([...PASSIVES, ...HOSTILES]);

/** 1.18 requires zero block light; sky light continues to prevent surface day spawns.
 * Source: https://feedback.minecraft.net/hc/en-us/articles/4415128577293-Minecraft-Java-Edition-1-18
 * Spawn density, species selection, and existing AI are explicitly approximate.
 */
export function canSpawnConsoleHostile(world: EcosystemWorld, x: number, y: number, z: number, time: number, difficulty: Difficulty): boolean {
  // This spawn pass only implements Overworld families. Do not reuse it in other dimensions.
  if (world.dimension && world.dimension !== 'overworld') return false;
  if (difficulty === 'peaceful' || !world.getBlockLight) return false;
  const dayTime = ((time % 24000) + 24000) % 24000;
  const skyVisible = y > world.getHighestBlock(x, z);
  if (skyVisible && (dayTime < 13000 || dayTime >= 23000)) return false;
  return world.getBlock(x, y, z) === Block.Air && world.getBlock(x, y + 1, z) === Block.Air
    && getBlockCollisionBoxes(world.getBlock(x, y - 1, z)).length > 0 && world.getBlockLight(x, y, z) === 0;
}

function distance(a: Vec3, b: Vec3): number { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }
function isVec3(value: unknown): value is Vec3 {
  if (!value || typeof value !== 'object') return false;
  const record = value as Vec3;
  return [record.x, record.y, record.z].every(Number.isFinite);
}

/** Stateful bridge around existing mob definitions, damage, drops, and distinct AI.
 * Fixed step: invoke exactly once per 20 Hz game tick. No timers or UI listeners.
 */
export class WorldEcosystem {
  readonly mobs = new MobStateManager();
  private ticks = 0;
  private projectileId = 0;
  private projectiles: EcosystemProjectile[] = [];
  private readonly aiWorld: ChunkedWorld;
  private get dimension(): 'overworld' | 'nether' | 'end' { return this.world.dimension ?? 'overworld'; }

  constructor(private readonly world: EcosystemWorld, private readonly callbacks: EcosystemCallbacks) {
    // Existing AI reads only blocks/height. Unloaded columns are barriers, never
    // generator calls or air through which an entity could fall.
    this.aiWorld = {
      getBlock: (x: number, y: number, z: number) => this.loaded(x, y, z) ? world.getBlock(x, y, z) as BlockId : Block.Bedrock,
      getHighestBlock: (x: number, z: number) => world.getHighestBlock(x, z),
    } as ChunkedWorld;
    this.mobs.onMobDeath = event => {
      const mob = this.mobs.getMob(event.mobId);
      if (Number(mob?.metadata.babyTicks ?? 0) > 0) return;
      const cooked: Record<string, string> = { raw_beef: 'cooked_beef', raw_porkchop: 'cooked_porkchop', raw_mutton: 'cooked_mutton', raw_chicken: 'cooked_chicken' };
      for (const drop of event.drops) if (drop.count > 0) callbacks.onDrop(mob && mob.fireTicks > 0 ? cooked[drop.item] ?? drop.item : drop.item, drop.count, event.position);
      callbacks.onExperience?.(event.experienceDrop, event.position);
    };
  }
  private loaded(x: number, y: number, z: number): boolean { return this.world.isBlockLoaded?.(Math.floor(x), Math.floor(y), Math.floor(z)) ?? true; }
  private obstructed(position: Vec3): boolean {
    const x = Math.floor(position.x), y = Math.floor(position.y), z = Math.floor(position.z);
    if (!this.loaded(x, y, z)) return true;
    const boxes = getBlockCollisionBoxes(this.world.getBlock(x, y, z), this.world.getBlockState?.(x, y, z) ?? 0);
    return boxes.some(box => position.x - x >= box[0] && position.x - x <= box[3]
      && position.y - y >= box[1] && position.y - y <= box[4] && position.z - z >= box[2] && position.z - z <= box[5]);
  }
  private visible(from: Vec3, to: Vec3): boolean {
    const steps = Math.ceil(distance(from, to) * 5);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.obstructed({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t })) return false;
    }
    return true;
  }
  private spawn(players: AIPlayerInfo[], time: number, difficulty: Difficulty): void {
    if (this.dimension !== 'overworld') return;
    const active = this.mobs.getAllMobs();
    if (active.length >= 128) return;
    for (const player of players) {
      if (player.dead || player.dimension !== 'overworld') continue;
      const nearby = active.filter(mob => distance(mob.position, player) < 80);
      const passiveCount = nearby.filter(mob => PASSIVES.includes(mob.type)).length;
      const hostileCount = nearby.filter(mob => HOSTILES.includes(mob.type)).length;
      for (let attempt = 0; attempt < 8; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 24 + Math.random() * 12;
        const x = Math.floor(player.x + Math.sin(angle) * radius), z = Math.floor(player.z + Math.cos(angle) * radius);
        if (!this.loaded(x, Math.floor(player.y), z)) continue;
        const y = this.world.getHighestBlock(x, z) + 1;
        if (!this.loaded(x, y, z) || this.world.getBlock(x, y, z) !== Block.Air || this.world.getBlock(x, y + 1, z) !== Block.Air) continue;
        if (players.some(other => distance(other, { x, y, z }) < 24)) continue;
        const dayTime = time % 24000;
        const passive = passiveCount < 10 && dayTime < 12000 && this.world.getBlock(x, y - 1, z) === Block.Grass;
        const hostile = !passive && hostileCount < 14 && canSpawnConsoleHostile(this.world, x, y, z, time, difficulty);
        if (!passive && !hostile) continue;
        const pool = passive ? PASSIVES : HOSTILES;
        const type = pool[Math.floor(Math.random() * pool.length)];
        const mob = this.mobs.spawnMob(type, x + 0.5, y, z + 0.5);
        mob.persistent = passive;
        mob.onGround = true;
        break;
      }
    }
  }
  tick(players: AIPlayerInfo[], time: number, difficulty: Difficulty): void {
    if (this.ticks % 100 === 0) this.spawn(players, time, difficulty);
    this.ticks++;
    this.mobs.difficulty = difficulty;
    const active = this.mobs.getAllMobs();
    for (const mob of active) {
      if (mob.dying) { if (++mob.deathTime >= 20) this.mobs.removeMob(mob.id); continue; }
      if (!mob.alive) { this.mobs.removeMob(mob.id); continue; }
      const hostile = HOSTILES.includes(mob.type);
      const nearbyPlayers = players.filter(player => (player.dimension === 'the_end' ? 'end' : player.dimension) === this.dimension && !player.dead)
        .map(player => ({ ...player, dimension: this.dimension === 'end' ? 'the_end' : this.dimension }));
      if (hostile && (difficulty === 'peaceful' || nearbyPlayers.every(player => distance(mob.position, player) > 128))) {
        this.mobs.removeMob(mob.id); continue;
      }
      if (!this.loaded(mob.position.x, mob.position.y, mob.position.z) || nearbyPlayers.every(player => distance(mob.position, player) > 80)) continue;
      const dayTime = time % 24000;
      if (this.dimension === 'overworld' && getMobDef(mob.type)?.burnsInDaylight && dayTime < 12000
        && mob.position.y > this.world.getHighestBlock(Math.floor(mob.position.x), Math.floor(mob.position.z))) mob.fireTicks = 160;
      if (mob.fireTicks > 0) {
        mob.fireTicks--;
        if (this.ticks % 20 === 0) this.mobs.damageMob(mob.id, 1, 'fire');
      }
      if (!mob.alive) continue;
      for (const key of ['loveTicks', 'breedingCooldown', 'babyTicks', 'panicTicks']) {
        if (Number(mob.metadata[key]) > 0) mob.metadata[key] = Number(mob.metadata[key]) - 1;
      }
      // Passive panic is driven by damage, independent from the hostile target AI.
      const panic = Number(mob.metadata.panicTicks ?? 0);
      const threat=panic>0?nearbyPlayers.find(player=>player.id===mob.target):undefined;
      if (threat) {
        mob.noAITicks = 0;
        mob.state = 'wandering';
        // Run panic movement directly: legacy passive wandering otherwise clears
        // the velocity before applyMovement when there is no wander path.
        mob.stateTicks++;mob.ticksSinceLastAttack++;if(mob.hurtTime>0)mob.hurtTime--;
        const d=Math.max(.01,Math.hypot(mob.position.x-threat.x,mob.position.z-threat.z));
        mob.velocity.x=(mob.position.x-threat.x)/d*.13;
        mob.velocity.z=(mob.position.z-threat.z)/d*.13;
        applyMovement(mob,this.aiWorld,.05);
      } else tickAI(mob, this.aiWorld, nearbyPlayers, active, 0.05, difficulty);
      if (mob.type === 'creeper' && mob.creeperFuseProgress >= 30 && mob.health <= 0) {
        this.callbacks.onExplosion?.({ ...mob.position }, mob.creeperCharged ? 6 : 3);
        this.mobs.removeMob(mob.id);
        continue;
      }
      if (mob.state === 'attacking' && mob.target && mob.ticksSinceLastAttack === 0) {
        const target = nearbyPlayers.find(player => player.id === mob.target && player.gameMode !== 'creative');
        if (target && this.visible({ ...mob.position, y: mob.position.y + 1.3 }, { ...target, y: target.y + 1 })) {
          // SurvivalManager owns difficulty scaling. Applying it here too doubles it.
          const damage = getMobDamage(mob.type, 2);
          if (mob.type === 'skeleton') this.shoot(mob, target, damage);
          else if (distance(mob.position, target) < 2.5) this.callbacks.onDamage(target.id, damage, 'mob_attack');
        }
      }
      if (Number(mob.metadata.loveTicks ?? 0) > 0 && this.mobs.getAllMobs().length < 128) {
        const mate = active.find(other => other.id !== mob.id && other.type === mob.type && other.alive
          && Number(other.metadata.loveTicks ?? 0) > 0 && distance(other.position, mob.position) < 3);
        if (mate) {
          const child = this.mobs.spawnMob(mob.type, mob.position.x, mob.position.y, mob.position.z);
          child.metadata.babyTicks = 24000;
          child.persistent = true;
          for (const parent of [mob, mate]) { parent.metadata.loveTicks = 0; parent.metadata.breedingCooldown = 6000; }
        }
      }
    }
    this.tickProjectiles(players);
  }
  private shoot(mob: MobEntity, target: AIPlayerInfo, damage: number): void {
    const position = { ...mob.position, y: mob.position.y + 1.4 };
    const destination = { x: target.x, y: target.y + 1, z: target.z };
    const d = Math.max(0.01, distance(position, destination));
    const projectile: EcosystemProjectile = { id: `arrow-${++this.projectileId}`, position, velocity: {
      x: (destination.x - position.x) / d * 0.65, y: (destination.y - position.y) / d * 0.65 + d * 0.012,
      z: (destination.z - position.z) / d * 0.65,
    }, life: 200, damage, owner: mob.id };
    this.projectiles.push(projectile);
    this.callbacks.onProjectile?.(structuredClone(projectile));
  }
  private tickProjectiles(players: AIPlayerInfo[]): void {
    this.projectiles = this.projectiles.filter(arrow => {
      if (--arrow.life <= 0) return false;
      const steps = Math.max(1, Math.ceil(Math.hypot(arrow.velocity.x, arrow.velocity.y, arrow.velocity.z) / 0.15));
      for (let i = 0; i < steps; i++) {
        arrow.position.x += arrow.velocity.x / steps;
        arrow.position.y += arrow.velocity.y / steps;
        arrow.position.z += arrow.velocity.z / steps;
        if (this.obstructed(arrow.position)) return false;
        const hit = players.find(player => !player.dead && player.gameMode !== 'creative'
          && Math.abs(player.x - arrow.position.x) < 0.4 && Math.abs(player.z - arrow.position.z) < 0.4
          && arrow.position.y >= player.y && arrow.position.y <= player.y + 1.8);
        if (hit) { this.callbacks.onDamage(hit.id, arrow.damage, 'projectile'); return false; }
      }
      arrow.velocity.y -= 0.025;
      return true;
    });
  }
  private rayTarget(origin: Vec3, direction: Vec3, reach: number): MobEntity | null {
    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (!length) return null;
    const active = this.mobs.getAllMobs().filter(mob => mob.alive);
    for (let d = 0; d <= reach; d += 0.05) {
      const point = { x: origin.x + direction.x / length * d, y: origin.y + direction.y / length * d, z: origin.z + direction.z / length * d };
      if (this.obstructed(point)) return null;
      const hit = active.find(mob => {
        const size = getConsoleMobDimensions(mob.type), scale = Number(mob.metadata.babyTicks ?? 0) > 0 ? 0.5 : 1;
        return Math.abs(point.x - mob.position.x) <= size.width * scale / 2 && Math.abs(point.z - mob.position.z) <= size.width * scale / 2
          && point.y >= mob.position.y && point.y <= mob.position.y + size.height * scale;
      });
      if (hit) return hit;
    }
    return null;
  }
  attack(origin: Vec3, direction: Vec3, damage: number, attackerId: string, reach = 3): boolean {
    if (!Number.isFinite(damage) || damage <= 0 || !Number.isFinite(reach) || reach <= 0) return false;
    const mob = this.rayTarget(origin, direction, reach);
    if (!mob) return false;
    if (mob.hurtTime > 0) return true;
    this.mobs.damageMob(mob.id, damage, 'player_attack', { x: direction.x * 0.25, y: 0, z: direction.z * 0.25 }, attackerId);
    if (PASSIVES.includes(mob.type)) mob.metadata.panicTicks = 60;
    return true;
  }
  /** Caller consumes one held food only when this returns true. */
  interact(origin: Vec3, direction: Vec3, item: string, reach = 3): boolean {
    const mob = this.rayTarget(origin, direction, reach);
    if (!mob || !getMobDef(mob.type)?.breedingItems.includes(item) || Number(mob.metadata.babyTicks ?? 0) > 0
      || Number(mob.metadata.breedingCooldown ?? 0) > 0 || Number(mob.metadata.loveTicks ?? 0) > 0) return false;
    mob.metadata.loveTicks = 1200;
    mob.persistent = true;
    return true;
  }
  getRenderMobs(): { id: string; type: MobType; x: number; y: number; z: number; yaw: number; hurt: boolean; baby: boolean }[] {
    return this.mobs.getAllMobs().map(mob => ({ id: mob.id, type: mob.type, ...mob.position, yaw: mob.rotation.yaw * Math.PI / 180,
      hurt: mob.hurtTime > 0 || mob.fireTicks > 0, baby: Number(mob.metadata.babyTicks ?? 0) > 0 }));
  }
  getProjectiles(): readonly EcosystemProjectile[] { return this.projectiles; }
  serialize(): Record<string, unknown>[] {
    return [{ kind: 'ecosystem', version: 1, dimension: this.dimension, ticks: this.ticks, projectileId: this.projectileId, projectiles: structuredClone(this.projectiles) },
      ...this.mobs.serialize().map(saved => {
        const mob = this.mobs.getMob(saved.id)!;
        return { kind: 'mob', ...saved, dimension: this.dimension, runtime: structuredClone({ velocity: mob.velocity, state: mob.state, stateTicks: mob.stateTicks,
          target: mob.target, ticksSinceLastAttack: mob.ticksSinceLastAttack, hurtTime: mob.hurtTime, deathTime: mob.deathTime,
          onGround: mob.onGround, fireTicks: mob.fireTicks, creeperFuseProgress: mob.creeperFuseProgress }) };
      })];
  }
  restore(records: Record<string, unknown>[]): void {
    const header = records.find(entry => entry.kind === 'ecosystem');
    if (header) {
      if (header.version !== 1) throw new Error('Unsupported ecosystem save version');
      if (header.dimension !== undefined && header.dimension !== this.dimension) throw new Error('Ecosystem save belongs to another dimension');
      this.ticks = Number(header.ticks) || 0;
      this.projectileId = Number(header.projectileId) || 0;
      this.projectiles = structuredClone((header.projectiles as EcosystemProjectile[] | undefined) ?? []).filter(arrow => isVec3(arrow.position) && isVec3(arrow.velocity));
    }
    const mobs = records.filter(entry => entry.kind === 'mob');
    if (mobs.some(entry => !SUPPORTED.has(entry.type as MobType) || ![entry.x, entry.y, entry.z, entry.health].every(value => typeof value === 'number' && Number.isFinite(value)))) {
      throw new Error('Invalid mob save');
    }
    this.mobs.deserialize(structuredClone(mobs) as unknown as SerializedMob[]);
    for (const saved of mobs) {
      const mob = this.mobs.getMob(String(saved.id));
      if (mob && saved.runtime && typeof saved.runtime === 'object') Object.assign(mob, structuredClone(saved.runtime));
    }
  }
}
