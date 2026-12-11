import { Block } from '@/types/minecraft-switch';

/** Existing project IDs, not vanilla numeric block IDs. */
export const CONTENT_VERSION = 'java-1.18 / azuret-runtime-1';
export const blockItems = new Map<string, number>();
export const blockNames = new Map<number, string>();
for (const [name, value] of Object.entries(Block)) {
  if (typeof value !== 'number') continue;
  const item = name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/_$/, '');
  blockItems.set(item, value);
  blockNames.set(value, item);
}
blockItems.set('grass_block', Block.Grass);
blockItems.set('redstone', Block.RedstoneDust);
blockItems.set('wheat_seeds', Block.Wheat);
blockItems.set('bed', Block.Bed);

/** Gate the category list without mistaking item-name substrings for supported uses. */
export function isCraftingResultVisible(item:string):boolean {
  return blockItems.has(item)||item==='stick'||/pickaxe|axe|shovel|sword|helmet|chestplate|leggings|boots|torch|bread|bucket|ingot|coal|flint_and_steel|ender_eye/.test(item);
}

export function itemName(item: string): string {
  return item.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// Only entries with an implemented use are offered in the creative catalogue.
export const CREATIVE_ITEMS = [
  'stone', 'dirt', 'grass_block', 'cobblestone', 'oak_log', 'oak_planks',
  'oak_leaves', 'glass', 'sand', 'gravel', 'bricks', 'stone_bricks',
  'oak_slab', 'oak_stairs', 'oak_fence', 'torch', 'crafting_table', 'furnace',
  'chest', 'bed', 'coal', 'iron_ore', 'diamond_pickaxe', 'diamond_axe',
  'diamond_shovel', 'diamond_sword', 'iron_ingot', 'apple', 'cooked_beef',
  'water_bucket', 'lava_bucket', 'bucket', 'obsidian', 'white_wool',
  'redstone', 'redstone_torch', 'lever', 'piston', 'sticky_piston', 'oak_door', 'oak_trapdoor', 'oak_fence_gate',
  'flint_and_steel', 'end_portal_frame', 'ender_eye',
];

export function itemColor(item: string): string {
  if (/diamond/.test(item)) return '#43dad8';
  if (/iron/.test(item)) return '#c0bab0';
  if (/gold/.test(item)) return '#e7c14a';
  if (/wood|oak|stick|chest|craft/.test(item)) return '#a97d45';
  if (/leaves|grass|seeds/.test(item)) return '#5b9848';
  if (/dirt/.test(item)) return '#825936';
  if (/apple|beef|pork/.test(item)) return '#d7644d';
  if (/torch|lava/.test(item)) return '#ffbb53';
  if (/water/.test(item)) return '#449be2';
  if (/coal/.test(item)) return '#30333b';
  return '#9ba3ab';
}
