/** Internal recipe/UI-model tests. Inventory fixtures are not browser E2E. */
import { describe, expect, it } from 'vitest';
import { CRAFT_GROUPS, craftingFamilies, missingPreviewCells, recipePreview } from '../crafting-menu';
import { getCraftingEngine } from '@/lib/minecraft-switch/crafting/crafting-engine';
import { RECIPES } from '@/lib/minecraft-switch/crafting/recipes';
import { ConsoleSession } from '../session';
import { createConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { normalizeSettings } from '../settings';

const engine = getCraftingEngine();
const menuRecipes = (table: boolean) => CRAFT_GROUPS.flatMap(group => craftingFamilies(table, group.id).flatMap(family => family.recipes));

describe('Console hand/table crafting boundary', () => {
  it('only offers 2x2 recipes by hand, with table-only tools and furnace exposed at a table', () => {
    const hand = menuRecipes(false), table = menuRecipes(true);
    expect(hand.some(recipe => recipe.result === 'crafting_table')).toBe(true);
    for (const recipe of hand) expect(engine.requiresCraftingTable(recipe), recipe.id).toBe(false);
    for (const result of ['wooden_pickaxe', 'furnace']) {
      expect(hand.some(recipe => recipe.result === result)).toBe(false);
      expect(table.some(recipe => recipe.result === result)).toBe(true);
    }
  });
  it('renders grids that match the actual crafting engine for every displayed recipe', () => {
    for (const width of [2, 3] as const) for (const recipe of menuRecipes(width === 3)) {
      const preview = recipePreview(recipe, width);
      expect(preview).toHaveLength(width * width);
      expect(engine.matchRecipe(preview, width), recipe.id).toMatchObject({ result: recipe.result, resultCount: recipe.resultCount });
      const counts = new Map<string, number>();
      preview.forEach(item => { if (item) counts.set(item, (counts.get(item) ?? 0) + 1); });
      expect(counts, recipe.id).toEqual(engine.getRequiredItems(recipe));
    }
  });
  it('retains real ingredient variants and only marks owned quantities as available', () => {
    const family = craftingFamilies(false, 'structures').find(family => family.recipes.some(recipe => recipe.result === 'oak_planks'))!;
    expect(family.recipes.some(recipe => recipe.result === 'birch_planks')).toBe(true);
    const recipe = RECIPES.find(recipe => recipe.id === 'crafting_table')!;
    const counts = new Map([['oak_planks', 1]]);
    expect(missingPreviewCells(recipePreview(recipe, 2), counts)).toEqual([false, true, true, true]);
    expect(counts.get('oak_planks')).toBe(1);
  });
  it('enforces the hand/table boundary in material consumption, and returns transient items on exit', () => {
    const session = new ConsoleSession(createConsoleWorld({ name: 'Craft fixture', seed: 'craft', mode: 'survival', difficulty: 'normal', settings: { flat: true } }, 'craft-fixture', 1));
    const inventory = session.active.inventory;
    inventory.addItem('oak_planks', 10); inventory.addItem('stick', 4);
    session.setOverlay('crafting');
    expect(session.craftRecipe('wooden_pickaxe')).toBeNull();
    expect(inventory.countItem('oak_planks')).toBe(10);
    expect(session.craftRecipe('crafting_table')).toMatchObject({ item: 'crafting_table', count: 1 });
    expect(inventory.countItem('oak_planks')).toBe(6);
    session.setOverlay('table'); // Explicit UI-context fixture; real block use is covered in session.test.ts.
    expect(session.craftRecipe('wooden_pickaxe')).toMatchObject({ item: 'wooden_pickaxe', count: 1 });
    expect(inventory.countItem('oak_planks')).toBe(3);
    expect(inventory.countItem('stick')).toBe(2);
    session.setOverlay('crafting');
    expect(session.craftRecipe('wooden_pickaxe')).toBeNull();
    session.inventoryClick('main', 0);
    session.inventoryClick('grid', 0);
    session.setOverlay('pause');
    expect(session.cursor).toBeNull();
    expect(session.grid.every(slot => !slot)).toBe(true);
    expect(inventory.countItem('oak_planks')).toBe(3);
  });
  it('adds a non-conflicting shortcut when migrating previous custom bindings', () => {
    const settings = normalizeSettings({ bindings: { inventory: 'KeyC' } });
    expect(settings.bindings.inventory).toBe('KeyC');
    expect(settings.bindings.crafting).toBe('KeyG');
  });
});
