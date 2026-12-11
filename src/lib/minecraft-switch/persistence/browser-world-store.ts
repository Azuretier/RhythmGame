import { Block, type Difficulty, type InventorySlot } from '@/types/minecraft-switch';
import { InventoryManager, getMaxStackSize, type SerializedInventory } from '../inventory';
import { isFluidSnapshot } from '../fluid-simulation';

/** Independent format: old 0..255 worlds are deliberately retained, never migrated silently. */
export const CONSOLE_SAVE_VERSION = 1;
export const CONSOLE_GENERATOR_VERSION = 'azuret-java118-v1';
const DATABASE = 'azuret-minecraft-java118';
const WORLDS = 'worlds';
const SUMMARIES = 'summaries';
const BACKUPS = 'backups';
const MAX_WORLDS = 20;
type SavedDimension = ConsolePlayerSave['dimension'];
const DIMENSIONS = new Set(['overworld', 'nether', 'end']);
const BLOCK_IDS = new Set<number>(Object.values(Block).filter(value => typeof value === 'number'));

export interface ConsoleWorldMetadata {
  id: string;
  name: string;
  seed: string;
  generatorVersion: string;
  mode: 'survival' | 'creative';
  difficulty: Difficulty;
  createdAt: number;
  updatedAt: number;
}
export interface ConsoleWorldSettings {
  generateStructures: boolean;
  bonusChest: boolean;
  keepInventory: boolean;
  flat: boolean;
}
export interface ConsolePlayerSave {
  id: string;
  position: { x: number; y: number; z: number; yaw: number; pitch: number } | null;
  velocity?: { x: number; y: number; z: number };
  inventory: SerializedInventory;
  health: number;
  hunger: number;
  saturation: number;
  experience: number;
  spawnPoint: { x: number; y: number; z: number } | null;
  dimension: 'overworld' | 'nether' | 'end';
  flying?: boolean;
  exhaustion?: number;
  airSupply?: number;
  dead?: boolean;
  fireTicks?: number;
  invulnerabilityTicks?: number;
  survival?: Record<string, unknown>;
}
export interface ConsoleWorldSave extends ConsoleWorldMetadata {
  schemaVersion: 1;
  settings: ConsoleWorldSettings;
  players: ConsolePlayerSave[];
  edits: [string, number][];
  dimensionEdits?: Record<string, [string, number][]>;
  facilities: Record<string, unknown>[];
  entities: Record<string, unknown>[];
  time: number;
  weather: { type: string; remainingTicks: number };
  pendingUpdates: Record<string, unknown>[];
}
export interface CreateConsoleWorldOptions {
  name: string;
  seed: string;
  mode: 'survival' | 'creative';
  difficulty: Difficulty;
  settings?: Partial<ConsoleWorldSettings>;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`セーブデータを読み込めません: ${message}`);
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function finite(value: unknown, min = -Infinity, max = Infinity): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function vector(value: unknown): value is Record<string, unknown> & { x: number; y: number; z: number } {
  return object(value) && ['x', 'y', 'z'].every(axis => finite(value[axis]));
}
/** Persist plain data only. Reject cycles/non-finite nested values before IndexedDB sees them. */
function validateData(value: unknown, depth = 0, ancestors = new Set<object>()): void {
  assert(depth <= 32, 'nested data too deep');
  if (value === null || value === undefined || typeof value === 'boolean') return;
  if (typeof value === 'number') { assert(finite(value), 'non-finite nested value'); return; }
  if (typeof value === 'string') { assert(value.length <= 262144, 'oversized text'); return; }
  assert(typeof value === 'object' && !ancestors.has(value), 'invalid/cyclic nested data');
  ancestors.add(value);
  if (Array.isArray(value)) {
    assert(value.length <= 2_000_000, 'oversized nested array');
    for (const entry of value) validateData(entry, depth + 1, ancestors);
  } else {
    assert(Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null, 'non-plain nested object');
    for (const entry of Object.values(value)) validateData(entry, depth + 1, ancestors);
  }
  ancestors.delete(value);
}
function validSlot(value: unknown): value is InventorySlot | null {
  if (value === null) return true;
  return object(value) && typeof value.item === 'string' && /^[a-z0-9_:.-]{1,128}$/.test(value.item)
    && Number.isInteger(value.count) && finite(value.count, 1, getMaxStackSize(value.item))
    && (value.durability === undefined || finite(value.durability, 0))
    && (value.enchantments === undefined || (Array.isArray(value.enchantments) && value.enchantments.length <= 64
      && value.enchantments.every(effect => object(effect) && typeof effect.type === 'string'
        && Number.isInteger(effect.level) && finite(effect.level, 1, 255))))
    && (value.nbt === undefined || object(value.nbt));
}
export function validateConsoleInventory(value: unknown): asserts value is SerializedInventory {
  assert(object(value), 'inventory missing');
  for (const [key, length] of [['main', 36], ['armor', 4], ['craftingGrid', 4]] as const) {
    const slots = value[key];
    assert(Array.isArray(slots) && slots.length === length && slots.every(validSlot), `invalid ${key} slots`);
  }
  assert(validSlot(value.offhand) && validSlot(value.craftingOutput), 'invalid auxiliary slots');
  assert(Number.isInteger(value.selectedHotbarSlot) && finite(value.selectedHotbarSlot, 0, 8), 'invalid selected slot');
  validateData(value);
}
function coordinate(key: unknown, dimension: SavedDimension): boolean {
  if (typeof key !== 'string' || !/^-?\d+,-?\d+,-?\d+$/.test(key)) return false;
  const [x, y, z] = key.split(',').map(Number);
  return key === `${x},${y},${z}` && Number.isSafeInteger(x) && Number.isSafeInteger(z) && finite(x, -30_000_000, 30_000_000)
    && finite(z, -30_000_000, 30_000_000) && Number.isInteger(y)
    && y >= (dimension === 'overworld' ? -64 : 0) && y < (dimension === 'overworld' ? 320 : 256);
}
function coordinateKey(key: unknown): key is string {
  return typeof key === 'string' && /^-?\d+,-?\d+,-?\d+$/.test(key) && key.split(',').map(Number).every(Number.isSafeInteger);
}
function pairs(value: unknown, validValue: (entry: unknown) => boolean): boolean {
  return Array.isArray(value) && value.every(entry => Array.isArray(entry) && entry.length === 2 && coordinateKey(entry[0]) && validValue(entry[1]));
}
function validateEdits(value: unknown, dimension: SavedDimension = 'overworld'): void {
  assert(Array.isArray(value) && value.length <= 2_000_000, 'invalid block edits');
  const seen = new Set<string>();
  for (const entry of value) {
    assert(Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string', 'invalid edit');
    assert(coordinate(entry[0], dimension) && !seen.has(entry[0]), 'duplicate block or outside dimension bounds');
    seen.add(entry[0]);
    assert(Number.isInteger(entry[1]) && BLOCK_IDS.has(entry[1]), 'unknown block id');
  }
}
function recordDimension(record: Record<string, unknown>): SavedDimension {
  const dimension = record.dimension ?? 'overworld';
  assert(typeof dimension === 'string' && DIMENSIONS.has(dimension), 'invalid record dimension');
  return dimension as SavedDimension;
}
function validateFacility(facility: Record<string, unknown>): void {
  const dimension = recordDimension(facility);
  assert(vector(facility) && coordinate(`${facility.x},${facility.y},${facility.z}`, dimension), 'invalid facility position');
  const slots = (key: string, length: number) => assert(Array.isArray(facility[key]) && (facility[key] as unknown[]).length === length
    && (facility[key] as unknown[]).every(validSlot), `invalid facility ${key}`);
  const numbers = (...keys: string[]) => { for (const key of keys) assert(finite(facility[key], 0), `invalid facility ${key}`); };
  switch (facility.type) {
    case 'furnace':
      for (const key of ['inputSlot', 'fuelSlot', 'outputSlot']) assert(validSlot(facility[key]), `invalid furnace ${key}`);
      numbers('burnTimeRemaining', 'burnTimeTotal', 'cookProgress', 'cookTimeTotal', 'storedExperience');
      assert(finite(facility.cookTimeTotal, 1), 'invalid furnace duration');
      if (facility.fractionalTicks !== undefined) assert(finite(facility.fractionalTicks, 0, 1), 'invalid fractional furnace timer');
      break;
    case 'chest':
      assert(typeof facility.isDoubleChest === 'boolean', 'invalid chest size flag');
      slots('slots', facility.isDoubleChest ? 54 : 27);
      assert(facility.pairedChestPos === null || vector(facility.pairedChestPos), 'invalid chest pair');
      break;
    case 'hopper': slots('slots', 5); numbers('transferCooldown'); break;
    case 'brewing_stand':
      slots('bottleSlots', 3);
      assert(validSlot(facility.ingredientSlot) && validSlot(facility.fuelSlot), 'invalid brewing slots');
      numbers('brewTime', 'fuelAmount'); break;
    case 'sign':
      assert(Array.isArray(facility.lines) && facility.lines.length === 4 && facility.lines.every(line => typeof line === 'string'), 'invalid sign lines'); break;
    case 'jukebox': assert(facility.discItem === null || typeof facility.discItem === 'string', 'invalid jukebox disc'); break;
    default: assert(false, 'unsupported facility type; original save retained');
  }
  validateData(facility);
}
function validateSurvival(value: unknown): void {
  assert(object(value), 'invalid extended survival state');
  for (const key of ['health', 'maxHealth', 'absorptionAmount', 'hunger', 'saturation', 'exhaustion', 'invulnerabilityTicks']) {
    assert(finite(value[key], 0), `invalid survival ${key}`);
  }
  assert(finite(value.maxHealth, 1, 20) && finite(value.health, 0, value.maxHealth) && finite(value.hunger, 0, 20)
    && finite(value.saturation, 0, 20) && finite(value.exhaustion, 0, 40), 'survival stat outside limits');
  assert(Array.isArray(value.effects) && value.effects.length <= 64 && value.effects.every(effect => object(effect)
    && typeof effect.type === 'string' && Number.isInteger(effect.amplifier) && finite(effect.amplifier, 0, 255)
    && Number.isInteger(effect.duration) && finite(effect.duration, -1)), 'invalid saved effects');
  for (const key of ['foodTickCounter', 'tickCount', 'regenTickCounter', 'starvationTickCounter', 'eatProgress']) {
    if (value[key] !== undefined) assert(Number.isInteger(value[key]) && finite(value[key], 0), `invalid survival timer ${key}`);
  }
  if (value.isEating !== undefined) assert(typeof value.isEating === 'boolean', 'invalid eating flag');
  if (value.eatingItem !== undefined) assert(value.eatingItem === null || typeof value.eatingItem === 'string', 'invalid eating item');
  validateData(value);
}
/** Validate before any write and after every load; never replace invalid saves with defaults. */
export function validateConsoleWorld(value: unknown): asserts value is ConsoleWorldSave {
  assert(object(value), 'world missing');
  assert(value.schemaVersion === CONSOLE_SAVE_VERSION, 'unsupported save version; original save retained');
  assert(value.generatorVersion === CONSOLE_GENERATOR_VERSION, 'unsupported generator version; original save retained');
  assert(typeof value.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value.id), 'invalid world id');
  assert(typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 64, 'invalid world name');
  assert(typeof value.seed === 'string' && value.seed.length <= 256, 'invalid seed');
  assert(['survival', 'creative'].includes(String(value.mode)), 'unsupported game mode');
  assert(['peaceful', 'easy', 'normal', 'hard'].includes(String(value.difficulty)), 'invalid difficulty');
  assert(finite(value.createdAt, 0) && finite(value.updatedAt, 0), 'invalid timestamp');
  assert(object(value.settings), 'settings missing');
  for (const key of ['flat', 'keepInventory', 'bonusChest', 'generateStructures']) {
    assert(typeof value.settings[key] === 'boolean', `invalid setting ${key}`);
  }
  assert(Array.isArray(value.players) && value.players.length >= 1 && value.players.length <= 4, 'invalid players');
  const playerIds = new Set<string>();
  for (const player of value.players) {
    assert(object(player) && typeof player.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(player.id) && !playerIds.has(player.id), 'invalid player');
    playerIds.add(player.id);
    validateConsoleInventory(player.inventory);
    assert(finite(player.health, 0, 20) && finite(player.hunger, 0, 20) && finite(player.saturation, 0, 20)
      && finite(player.experience, 0), 'invalid survival state');
    assert(['overworld', 'nether', 'end'].includes(String(player.dimension)), 'invalid dimension');
    for (const key of ['position', 'spawnPoint']) {
      const position = player[key];
      assert(position === null || (object(position) && ['x', 'y', 'z'].every(axis => finite(position[axis]))), 'invalid position');
    }
    if (player.position !== null) {
      const position = player.position as Record<string, unknown>;
      assert(finite(position.yaw) && finite(position.pitch), 'invalid camera');
    }
    if (player.velocity !== undefined) assert(vector(player.velocity), 'invalid player velocity');
    for (const key of ['flying', 'dead']) if (player[key] !== undefined) assert(typeof player[key] === 'boolean', `invalid player ${key}`);
    for (const key of ['exhaustion', 'airSupply', 'fireTicks', 'invulnerabilityTicks']) {
      if (player[key] !== undefined) assert(finite(player[key], 0), `invalid player ${key}`);
    }
    if (player.survival !== undefined) {
      validateSurvival(player.survival);
      assert(object(player.survival) && ['health', 'hunger', 'saturation'].every(key => player.survival && (player.survival as Record<string, unknown>)[key] === player[key]), 'inconsistent mirrored survival state');
    }
  }
  validateEdits(value.edits);
  if (value.dimensionEdits !== undefined) {
    assert(object(value.dimensionEdits), 'invalid dimension edits');
    for (const [dimension, changes] of Object.entries(value.dimensionEdits)) {
      assert(dimension === 'nether' || dimension === 'end', 'unsupported dimension edits');
      validateEdits(changes, dimension);
    }
  }
  for (const key of ['facilities', 'entities', 'pendingUpdates']) {
    assert(Array.isArray(value[key]) && (value[key] as unknown[]).length <= 100_000 && (value[key] as unknown[]).every(object), `invalid ${key}`);
  }
  const facilityPositions = new Set<string>();
  for (const facility of value.facilities as Record<string, unknown>[]) {
    validateFacility(facility);
    const key = `${recordDimension(facility)}:${facility.x},${facility.y},${facility.z}`;
    assert(!facilityPositions.has(key), 'duplicate facility would lose contents');
    facilityPositions.add(key);
  }
  const entityIds = new Set<string>();
  for (const entity of value.entities as Record<string, unknown>[]) {
    const dimension = recordDimension(entity); validateData(entity);
    const key = `${dimension}:${entity.kind}:${entity.kind === 'ecosystem' ? 'header' : entity.id}`;
    assert(!entityIds.has(key), 'duplicate entity would lose state'); entityIds.add(key);
    if (entity.kind === 'drop') {
      assert(typeof entity.id === 'string' && vector(entity) && validSlot(entity.stack) && entity.stack !== null
        && finite(entity.vy) && finite(entity.age, 0) && finite(entity.delay, 0), 'invalid dropped item');
    } else if (entity.kind === 'ecosystem') {
      assert(entity.version === 1 && finite(entity.ticks, 0) && finite(entity.projectileId, 0) && Array.isArray(entity.projectiles), 'invalid ecosystem header');
      for (const arrow of entity.projectiles) assert(object(arrow) && typeof arrow.id === 'string' && typeof arrow.owner === 'string'
        && vector(arrow.position) && vector(arrow.velocity) && finite(arrow.life, 0) && finite(arrow.damage, 0), 'invalid saved projectile');
    } else if (entity.kind === 'mob') {
      assert(typeof entity.id === 'string' && ['cow', 'pig', 'sheep', 'chicken', 'zombie', 'skeleton', 'creeper', 'spider'].includes(String(entity.type)) && vector(entity) && finite(entity.maxHealth, 1)
        && finite(entity.health, 0, entity.maxHealth) && finite(entity.yaw) && finite(entity.pitch) && object(entity.metadata), 'invalid mob');
      if (entity.runtime !== undefined) {
        assert(object(entity.runtime) && vector(entity.runtime.velocity) && typeof entity.runtime.state === 'string', 'invalid mob runtime');
        for (const field of ['stateTicks', 'ticksSinceLastAttack', 'hurtTime', 'deathTime', 'fireTicks', 'creeperFuseProgress']) {
          assert(finite(entity.runtime[field], 0), `invalid mob ${field}`);
        }
      }
    } else assert(false, 'unsupported entity type; original save retained');
  }
  for (const update of value.pendingUpdates as Record<string, unknown>[]) {
    const dimension = recordDimension(update); validateData(update);
    if (update.kind === 'portal_cooldown') { assert(finite(update.ticks, 0), 'invalid portal cooldown'); continue; }
    assert(update.kind === 'systems' && object(update.data) && update.data.version === 1, 'unsupported pending update');
    const data = update.data;
    assert(Array.isArray(data.states) && data.states.every(entry => Array.isArray(entry) && entry.length === 2
      && coordinate(entry[0], dimension) && Number.isInteger(entry[1]) && finite(entry[1], 0, 65535)), 'invalid saved block state');
    assert(Array.isArray(data.pending) && data.pending.every(entry => Array.isArray(entry) && entry.length === 4 && entry.every(Number.isInteger)), 'invalid pending block update');
    assert(Array.isArray(data.mechanisms) && data.mechanisms.every(key => coordinate(key, dimension)), 'invalid saved mechanism');
    assert(isFluidSnapshot(data.fluid), 'invalid fluid queue');
    assert(object(data.redstone) && finite(data.redstone.currentTick, 0)
      && ['powerLevels', 'componentStates', 'scheduledUpdates', 'pendingUpdates', 'torchBurnout'].every(key => Array.isArray((data.redstone as Record<string, unknown>)[key])), 'invalid redstone queue');
    assert(pairs(data.redstone.powerLevels, level => Number.isInteger(level) && finite(level, 0, 15))
      && pairs(data.redstone.componentStates, object)
      && pairs(data.redstone.torchBurnout, entry => object(entry) && Array.isArray(entry.toggleTicks) && entry.toggleTicks.every(tick => finite(tick, 0)))
      && (data.redstone.pendingUpdates as unknown[]).every(coordinateKey)
      && (data.redstone.scheduledUpdates as unknown[]).every(update => object(update) && vector(update) && finite(update.triggerTick, 0) && finite(update.priority)), 'invalid queued redstone entry');
  }
  assert(finite(value.time, 0) && object(value.weather) && ['clear', 'rain', 'thunder'].includes(String(value.weather.type))
    && finite(value.weather.remainingTicks, 0), 'invalid world clock/weather');
}

export function createConsoleWorld(options: CreateConsoleWorldOptions, id = crypto.randomUUID(), now = Date.now()): ConsoleWorldSave {
  const world: ConsoleWorldSave = {
    schemaVersion: 1, id, name: options.name.trim(), seed: options.seed,
    generatorVersion: CONSOLE_GENERATOR_VERSION, mode: options.mode, difficulty: options.difficulty,
    createdAt: now, updatedAt: now,
    settings: { flat: false, generateStructures: false, bonusChest: false, keepInventory: false, ...options.settings },
    players: [{ id: 'player-1', position: null, inventory: new InventoryManager().serialize(), health: 20, hunger: 20,
      saturation: 5, experience: 0, spawnPoint: null, dimension: 'overworld' }],
    edits: [], facilities: [], entities: [], pendingUpdates: [], time: 1000,
    weather: { type: 'clear', remainingTicks: 12000 },
  };
  validateConsoleWorld(world);
  return world;
}
function metadata(world: ConsoleWorldSave): ConsoleWorldMetadata {
  const { id, name, seed, generatorVersion, mode, difficulty, createdAt, updatedAt } = world;
  return { id, name, seed, generatorVersion, mode, difficulty, createdAt, updatedAt };
}
function request<T>(query: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    query.onsuccess = () => resolve(query.result);
    query.onerror = () => reject(query.error ?? new Error('IndexedDB request failed'));
  });
}
/** A successful put request is not a committed transaction. */
export function waitForTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('保存が中断されました。前回のセーブは保持されています。'));
    transaction.onerror = () => reject(transaction.error ?? new Error('保存に失敗しました。空き容量を確認してください。'));
  });
}

export class BrowserWorldStore {
  private connection: Promise<IDBDatabase> | null = null;
  private open(): Promise<IDBDatabase> {
    if (!this.connection) {
      this.connection = new Promise<IDBDatabase>((resolve, reject) => {
        if (typeof indexedDB === 'undefined') { reject(new Error('このブラウザーでは IndexedDB を使用できません。')); return; }
        const opening = indexedDB.open(DATABASE, 1);
        opening.onupgradeneeded = () => {
          for (const name of [WORLDS, SUMMARIES, BACKUPS]) opening.result.createObjectStore(name, { keyPath: 'id' });
        };
        opening.onsuccess = () => {
          const db = opening.result;
          db.onversionchange = () => { db.close(); this.connection = null; };
          resolve(db);
        };
        opening.onerror = () => reject(opening.error);
        opening.onblocked = () => reject(new Error('別のタブのワールドを閉じて再試行してください。'));
      }).catch(error => { this.connection = null; throw error; });
    }
    return this.connection;
  }
  async listWorlds(): Promise<ConsoleWorldMetadata[]> {
    const db = await this.open();
    const rows = await request(db.transaction(SUMMARIES, 'readonly').objectStore(SUMMARIES).getAll());
    return (rows as ConsoleWorldMetadata[]).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async createWorld(options: CreateConsoleWorldOptions): Promise<ConsoleWorldSave> {
    const world = createConsoleWorld(options);
    const db = await this.open();
    const tx = db.transaction([WORLDS, SUMMARIES], 'readwrite');
    const complete = waitForTransaction(tx);
    // Keep the request chain inside one transaction so concurrent creations respect the limit.
    const count = tx.objectStore(SUMMARIES).count();
    count.onsuccess = () => {
      if (count.result >= MAX_WORLDS) { tx.abort(); return; }
      tx.objectStore(WORLDS).add(world);
      tx.objectStore(SUMMARIES).add(metadata(world));
    };
    await complete;
    return world;
  }
  async loadWorld(id: string): Promise<ConsoleWorldSave | null> {
    const db = await this.open();
    const world: unknown = await request(db.transaction(WORLDS, 'readonly').objectStore(WORLDS).get(id));
    if (world === undefined) return null;
    validateConsoleWorld(world);
    return world;
  }
  async saveWorld(world: ConsoleWorldSave): Promise<void> {
    validateConsoleWorld(world);
    // Snapshot synchronously: later simulation mutations must not alter this save.
    const snapshot = structuredClone(world);
    const expectedUpdatedAt = snapshot.updatedAt;
    const db = await this.open();
    const tx = db.transaction([WORLDS, SUMMARIES, BACKUPS], 'readwrite');
    const complete = waitForTransaction(tx);
    const store = tx.objectStore(WORLDS);
    let conflict = false;
    const previous = store.get(snapshot.id);
    previous.onsuccess = () => {
      // A stale game session must not resurrect a world deleted in another tab.
      if (!previous.result) { tx.abort(); return; }
      try { validateConsoleWorld(previous.result); }
      catch { tx.abort(); return; }
      // Two tabs must not silently replace one another's building/inventory edits.
      if (previous.result.updatedAt !== expectedUpdatedAt) { conflict = true; tx.abort(); return; }
      snapshot.updatedAt = Math.max(Date.now(), expectedUpdatedAt + 1);
      tx.objectStore(BACKUPS).put(previous.result);
      store.put(snapshot);
      tx.objectStore(SUMMARIES).put(metadata(snapshot));
    };
    await complete.catch(error => {
      if (conflict) throw new Error('別のタブでワールドが更新されました。現在のタブを保存せず、ワールドを読み込み直してください。');
      throw error;
    });
    world.updatedAt = snapshot.updatedAt;
  }
  async renameWorld(id: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 64) throw new Error('ワールド名は 1〜64 文字で入力してください。');
    const db = await this.open();
    const tx = db.transaction([WORLDS, SUMMARIES], 'readwrite');
    const complete = waitForTransaction(tx);
    const query = tx.objectStore(WORLDS).get(id);
    query.onsuccess = () => {
      if (!query.result) { tx.abort(); return; }
      try { validateConsoleWorld(query.result); } catch { tx.abort(); return; }
      const world = query.result as ConsoleWorldSave;
      world.name = trimmed;
      world.updatedAt = Math.max(Date.now(), world.updatedAt + 1);
      tx.objectStore(WORLDS).put(world);
      tx.objectStore(SUMMARIES).put(metadata(world));
    };
    await complete;
  }
  async deleteWorld(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction([WORLDS, SUMMARIES, BACKUPS], 'readwrite');
    const complete = waitForTransaction(tx);
    for (const name of [WORLDS, SUMMARIES, BACKUPS]) tx.objectStore(name).delete(id);
    await complete;
  }
  async close(): Promise<void> {
    const opening = this.connection;
    this.connection = null;
    if (opening) (await opening).close();
  }
}
export const browserWorldStore = new BrowserWorldStore();
