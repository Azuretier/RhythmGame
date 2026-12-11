import { describe, expect, it } from 'vitest';
import { createConsoleWorld, validateConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { ConsoleSession } from '../session';
import { isCraftingResultVisible } from '../catalog';
import { RECIPES } from '@/lib/minecraft-switch/crafting/recipes';

const create=()=>new ConsoleSession(createConsoleWorld({name:'Creative fixture',seed:'creative-inventory',mode:'creative',difficulty:'peaceful',settings:{flat:true}},'creative-catalog',1));

describe('Creative catalogue inventory actions',()=>{
  it('adds one tool while normal blocks and empty buckets use their own maximum stack sizes',()=>{
    const session=create(),inventory=session.active.inventory;
    session.creativeItem('diamond_pickaxe');session.creativeItem('stone');session.creativeItem('bucket');
    expect(inventory.countItem('diamond_pickaxe')).toBe(1);
    expect(inventory.countItem('stone')).toBe(64);
    expect(inventory.countItem('bucket')).toBe(16);
    expect(inventory.serialize().main.filter(Boolean)).toHaveLength(3);
    expect(inventory.getSlot(0)?.durability).toBeGreaterThan(0);
    expect(()=>validateConsoleWorld(session.snapshot())).not.toThrow();
  });

  it('preserves all existing stacks when the last free slot receives a tool and later selections overflow',()=>{
    const session=create(),inventory=session.active.inventory;
    inventory.addItem('oak_planks',35*64);
    const before=inventory.serialize().main.slice(0,35);
    session.creativeItem('diamond_pickaxe');
    expect(inventory.serialize().main.slice(0,35)).toEqual(before);
    expect(inventory.getSlot(35)).toMatchObject({item:'diamond_pickaxe',count:1});
    const full=inventory.serialize();session.creativeItem('diamond_axe');session.creativeItem('stone');
    expect(inventory.serialize()).toEqual(full);
    expect(()=>validateConsoleWorld(session.snapshot())).not.toThrow();
  });

  it('only fills the available space of a partial stack in an otherwise full inventory',()=>{
    const session=create(),inventory=session.active.inventory;
    inventory.addItem('stone',36*64-1);session.creativeItem('stone');
    expect(inventory.countItem('stone')).toBe(36*64);
    expect(inventory.serialize().main.every(slot=>slot?.item==='stone'&&slot.count===64)).toBe(true);
  });
});

it('offers actual sticks and building recipes without advertising carrot-on-a-stick riding',()=>{
  const visible=RECIPES.filter(recipe=>isCraftingResultVisible(recipe.result)).map(recipe=>recipe.result);
  expect(visible).toContain('stick');expect(visible).toContain('oak_planks');expect(visible).toContain('oak_stairs');expect(visible).toContain('wooden_pickaxe');
  expect(visible).not.toContain('carrot_on_a_stick');expect(isCraftingResultVisible('warped_fungus_on_a_stick')).toBe(false);
});
