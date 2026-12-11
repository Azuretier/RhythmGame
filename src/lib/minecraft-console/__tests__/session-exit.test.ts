/** Delayed-store fixtures test state conservation, not browser route rendering. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { browserWorldStore, createConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { ConsoleSession, NO_INPUT } from '../session';

function create(){
  const session=new ConsoleSession(createConsoleWorld({name:'Exit fixture',seed:'exit-lock',mode:'creative',difficulty:'peaceful',settings:{flat:true}},'exit-lock',1));
  session.active.inventory.addItem('stone',10);session.active.inventory.addItem('oak_log',2);
  session.world.setBlock(2,65,2,Block.Stone);session.active.target={x:2,y:65,z:2,face:'top',distance:2};
  return session;
}
afterEach(()=>vi.restoreAllMocks());

describe('explicit save-and-exit transaction',()=>{
  it('freezes resume, inventory, drops, mode, crafting, use, players and travel until the final write commits',async()=>{
    const session=create();session.joinLocalPlayer();session.setOverlay('playing');
    const inventory=session.active.inventory.serialize(),edits=session.world.exportEdits(),time=session.time;
    let finish!:()=>void;
    const save=vi.spyOn(browserWorldStore,'saveWorld').mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));
    const exiting=session.saveAndExit();expect(session.isExiting).toBe(true);
    session.setOverlay('playing');session.setOverlay('inventory');session.selectSlot(1);session.dropHeld();session.setMode('survival');
    session.creativeItem('diamond_pickaxe');session.inventoryClick('main',0);session.craftRecipe('oak_planks');session.use(0);session.leaveLocalPlayer();
    session.tick([{...NO_INPUT,mine:true,use:true,forward:true}]);
    await expect(session.requestTravel('nether')).rejects.toThrow('終了');
    expect(session.overlay).toBe('pause');expect(session.saved.mode).toBe('creative');expect(session.players).toHaveLength(2);
    expect(session.active.inventory.serialize()).toEqual(inventory);expect(session.world.exportEdits()).toEqual(edits);expect(session.time).toBe(time);expect(session.drops).toEqual([]);
    expect(save).toHaveBeenCalledTimes(1);finish();await exiting;
    expect(session.isExiting).toBe(true);session.setOverlay('playing');expect(session.overlay).toBe('pause');
    await session.save();expect(save).toHaveBeenCalledTimes(1);
  });

  it('releases the exit lock on failure and retains the live inventory for retry',async()=>{
    const session=create(),before=session.active.inventory.serialize();
    const save=vi.spyOn(browserWorldStore,'saveWorld').mockRejectedValueOnce(new Error('quota fixture')).mockResolvedValue();
    await expect(session.saveAndExit()).rejects.toThrow('quota fixture');
    expect(session.isBusy).toBe(false);expect(session.saveStatus).toBe('error');expect(session.active.inventory.serialize()).toEqual(before);
    session.setOverlay('playing');session.dropHeld();expect(session.overlay).toBe('playing');expect(session.active.inventory.countItem('stone')).toBe(9);
    await session.saveAndExit();expect(session.saveStatus).toBe('saved');expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0].players[0].inventory.main[0]?.count).toBe(9);
  });

  it('keeps autosaves interactive and flushes newer edits before completing a concurrent exit',async()=>{
    const session=create();session.setOverlay('playing');let finish!:()=>void;
    const save=vi.spyOn(browserWorldStore,'saveWorld').mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=resolve;})).mockResolvedValue();
    const autosave=session.save();expect(session.isBusy).toBe(false);
    session.dropHeld();expect(session.active.inventory.countItem('stone')).toBe(9);expect(session.overlay).toBe('playing');
    const exiting=session.saveAndExit();await Promise.resolve();
    finish();await Promise.all([autosave,exiting]);
    expect(save).toHaveBeenCalledTimes(2);expect(save.mock.calls[0][0].players[0].inventory.main[0]?.count).toBe(10);
    expect(save.mock.calls[1][0].players[0].inventory.main[0]?.count).toBe(9);
    expect(save.mock.calls[1][0].entities.some(entity=>entity.kind==='drop')).toBe(true);
  });
});
