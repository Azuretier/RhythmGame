import type { InventorySlot } from '@/types/minecraft-switch';
import { cloneInventorySlot, getMaxStackSize } from '@/lib/minecraft-switch/inventory';
import { ChestTileEntity, FurnaceTileEntity } from '@/lib/minecraft-switch/tile-entities';
import { getFuelValue, getSmeltingRecipe } from '@/lib/minecraft-switch/crafting/smelting';
import type { ConsoleSession } from './session';
import { sameStack } from './slot-transfer';

export type ContainerKind = 'main' | 'grid' | 'armor' | 'offhand' | 'chest' | 'furnace';
export interface SlotAddress { container: ContainerKind; index: number }
export function validAddress(session: ConsoleSession, { container, index }: SlotAddress) {
  if (!Number.isInteger(index) || index < 0) return false;
  if (container === 'main') return index < 36;
  if (container === 'armor') return index < 4;
  if (container === 'offhand') return index === 0;
  if (container === 'grid') return index < (session.overlay === 'table' ? 9 : 4);
  if (container === 'chest') return session.openTile instanceof ChestTileEntity && index < session.openTile.size;
  return container === 'furnace' && session.openTile instanceof FurnaceTileEntity && index < 3;
}
export function readSlot(session: ConsoleSession, address: SlotAddress): InventorySlot | null {
  if (!validAddress(session, address)) return null;
  const { container, index } = address, inventory = session.active.inventory;
  if (container === 'main') return inventory.getSlot(index);
  if (container === 'armor') return inventory.getArmorSlot(index);
  if (container === 'offhand') return inventory.getOffhand();
  if (container === 'grid') return cloneInventorySlot(session.grid[index]);
  if (container === 'chest') return (session.openTile as ChestTileEntity).getSlot(index);
  const tile = session.openTile as FurnaceTileEntity;
  return cloneInventorySlot([tile.inputSlot, tile.fuelSlot, tile.outputSlot][index]);
}
export function acceptsSlot(address: SlotAddress, stack: InventorySlot) {
  if (address.container === 'armor') return stack.count === 1 && stack.item.endsWith(['_helmet', '_chestplate', '_leggings', '_boots'][address.index]);
  if (address.container === 'furnace') return address.index === 0 || address.index === 1 && getFuelValue(stack.item) > 0;
  return true;
}
export function writeSlot(session: ConsoleSession, { container, index }: SlotAddress, stack: InventorySlot | null) {
  const inventory = session.active.inventory;
  if (container === 'main') inventory.setSlot(index, stack);
  else if (container === 'armor') inventory.setArmorSlot(index, stack);
  else if (container === 'offhand') inventory.setOffhand(stack);
  else if (container === 'grid') session.grid[index] = cloneInventorySlot(stack);
  else if (container === 'chest') (session.openTile as ChestTileEntity).setSlot(index, stack);
  else { const tile = session.openTile as FurnaceTileEntity; if (index === 0) tile.inputSlot = cloneInventorySlot(stack); else if (index === 1) tile.fuelSlot = cloneInventorySlot(stack); else tile.outputSlot = cloneInventorySlot(stack); }
}
const range = (container: ContainerKind, start: number, end: number): SlotAddress[] => Array.from({ length: end - start }, (_, i) => ({ container, index: i + start }));

/** Console Y / Shift-click: merge before empty slots; leave any overflow at source.
 * The carried cursor is independent and never silently deposited or consumed. */
export function quickMove(session: ConsoleSession, source: SlotAddress): number {
  if (session.isBusy || !validAddress(session, source)) return 0;
  const stack = readSlot(session, source); if (!stack) return 0;
  let targets: SlotAddress[];
  if (source.container !== 'main') targets = [...range('main', 9, 36), ...range('main', 0, 9)];
  else if (session.openTile instanceof ChestTileEntity) targets = range('chest', 0, session.openTile.size);
  else if (session.openTile instanceof FurnaceTileEntity) targets = getSmeltingRecipe(stack.item) ? [{ container: 'furnace', index: 0 }] : getFuelValue(stack.item) > 0 ? [{ container: 'furnace', index: 1 }] : source.index < 9 ? range('main', 9, 36) : range('main', 0, 9);
  else {
    const armor = range('armor', 0, 4).find(target => acceptsSlot(target, stack) && !readSlot(session, target));
    targets = armor ? [armor] : source.index < 9 ? range('main', 9, 36) : range('main', 0, 9);
  }
  let remaining = stack.count;
  for (const empty of [false, true]) for (const target of targets) {
    if (!remaining) break;
    const value = readSlot(session, target);
    if (!!value === empty || (value && !sameStack(value, stack))) continue;
    const count = Math.min(remaining, getMaxStackSize(stack.item) - (value?.count ?? 0));
    if (count <= 0) continue;
    const next = { ...stack, count: (value?.count ?? 0) + count };
    if (!acceptsSlot(target, next)) continue;
    writeSlot(session, target, next); remaining -= count;
  }
  const moved = stack.count - remaining;
  if (moved) {
    writeSlot(session, source, remaining ? { ...stack, count: remaining } : null);
    if (source.container === 'furnace' && source.index === 2) session.active.experience += (session.openTile as FurnaceTileEntity).collectExperience();
    session.changed();
  }
  return moved;
}

export function swapHotbar(session: ConsoleSession, source: SlotAddress, index: number) {
  if (session.isBusy || !validAddress(session, source) || !Number.isInteger(index) || index < 0 || index > 8 || (source.container === 'furnace' && source.index === 2)) return;
  const target: SlotAddress = { container: 'main', index }, from = readSlot(session, source), to = readSlot(session, target);
  if (to && !acceptsSlot(source, to)) return;
  writeSlot(session, source, to); writeSlot(session, target, from); session.changed();
}

/** Select only the controller belonging to the player who owns this menu. */
export function menuPadIndex(playerCount: number, owner: number, connectedPads: number) {
  return playerCount > 1 ? connectedPads >= 2 ? owner : owner - 1 : 0;
}
