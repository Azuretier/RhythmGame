import type { CraftingRecipe } from '@/types/minecraft-switch';
import { RECIPES } from '@/lib/minecraft-switch/crafting/recipes';
import { getCraftingEngine } from '@/lib/minecraft-switch/crafting/crafting-engine';
import { isCraftingResultVisible } from './catalog';

export const CRAFT_GROUPS = [
  { id: 'structures', label: '建築', icon: 'oak_planks' },
  { id: 'tools', label: '道具・武器', icon: 'iron_pickaxe' },
  { id: 'food', label: '食べ物', icon: 'bread' },
  { id: 'armour', label: '防具', icon: 'iron_chestplate' },
  { id: 'mechanisms', label: 'レッドストーン', icon: 'redstone' },
  { id: 'transport', label: '乗り物', icon: 'rail' },
  { id: 'decoration', label: '装飾', icon: 'painting' },
] as const;
export type CraftGroup = typeof CRAFT_GROUPS[number]['id'];
export interface RecipeFamily { id: string; recipes: CraftingRecipe[] }

function category(recipe: CraftingRecipe): CraftGroup {
  const id = recipe.result;
  if (/helmet|chestplate|leggings|boots/.test(id)) return 'armour';
  if (/rail|minecart|boat|saddle/.test(id)) return 'transport';
  if (/redstone|piston|lever|button|pressure_plate|repeater|comparator|dispenser|dropper|hopper|daylight|tripwire/.test(id)) return 'mechanisms';
  if (/^torch$|^tnt$|pickaxe|_axe|shovel|_hoe|sword|bow|arrow|flint_and_steel|shears|bucket|compass|clock|fishing/.test(id)) return 'tools';
  if (/bread|stew|soup|cake|cookie|apple|sugar|pie|melon/.test(id)) return 'food';
  if (/bed|painting|frame|carpet|banner|flower|dye/.test(id)) return 'decoration';
  return 'structures';
}

function familyKey(recipe: CraftingRecipe): string {
  // Material alternatives remain real recipes, not a representative recipe with
  // incorrectly shared ingredient counts. Up/down selects the actual variant.
  if (/_(slab|stairs|wall)$/.test(recipe.result) && !/^(dark_oak|oak|spruce|birch|jungle|acacia)_/.test(recipe.result)) return `masonry_${recipe.result.split('_').at(-1)}`;
  return recipe.result
    .replace(/^(dark_oak|oak|spruce|birch|jungle|acacia)_/, 'wood_')
    .replace(/^(wooden|stone|iron|golden|diamond|netherite)_(pickaxe|axe|shovel|hoe|sword|helmet|chestplate|leggings|boots)$/, 'tier_$2')
    .replace(/^(white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black)_(wool|carpet|bed|stained_glass|stained_glass_pane|concrete_powder|terracotta)$/, 'color_$2');
}

export function craftingFamilies(hasTable: boolean, group: CraftGroup): RecipeFamily[] {
  const families = new Map<string, RecipeFamily>();
  const engine = getCraftingEngine();
  for (const recipe of RECIPES) {
    if (!['shaped', 'shapeless'].includes(recipe.type) || !isCraftingResultVisible(recipe.result)
      || (!hasTable && engine.requiresCraftingTable(recipe)) || category(recipe) !== group) continue;
    const key = familyKey(recipe);
    if (!families.has(key)) families.set(key, { id: key, recipes: [] });
    families.get(key)!.recipes.push(recipe);
  }
  const priority = ['wood_planks', 'stick', 'crafting_table', 'chest', 'furnace'];
  return [...families.values()].sort((a, b) => (priority.includes(a.id) ? priority.indexOf(a.id) : 99) - (priority.includes(b.id) ? priority.indexOf(b.id) : 99));
}

/** Render the actual recipe in the current 2x2 or 3x3 space, including holes. */
export function recipePreview(recipe: CraftingRecipe, width: 2 | 3): (string | null)[] {
  if (width === 2 && getCraftingEngine().requiresCraftingTable(recipe)) return Array(4).fill(null);
  const result: (string | null)[] = Array(width * width).fill(null);
  if (recipe.type === 'shapeless') {
    recipe.ingredients?.forEach((item, i) => { if (i < result.length) result[i] = item; });
  } else if (recipe.pattern && recipe.key) {
    const cells = recipe.pattern.flatMap((row, y) => [...row].flatMap((char, x) => char === ' ' ? [] : [{ x, y, item: recipe.key![char] }]));
    const minX = Math.min(...cells.map(c => c.x)), minY = Math.min(...cells.map(c => c.y));
    cells.forEach(c => { const x = c.x - minX, y = c.y - minY; if (x < width && y < width) result[y * width + x] = c.item; });
  }
  return result;
}

/** Allocate stacks to preview cells so repeated ingredients cannot all appear
 * available when the player owns only one of them. No inventory is mutated. */
export function missingPreviewCells(cells: (string | null)[], counts: ReadonlyMap<string, number>): boolean[] {
  const remaining = new Map(counts);
  return cells.map(item => {
    if (!item) return false;
    const available = remaining.get(item) ?? 0;
    remaining.set(item, Math.max(0, available - 1));
    return available < 1;
  });
}
