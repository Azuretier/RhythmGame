import type { InventorySlot } from '@/types/minecraft-switch';
import { getMaxStackSize } from '@/lib/minecraft-switch/inventory';

export function sameStack(a: InventorySlot, b: InventorySlot) {
  return a.item === b.item && a.durability === b.durability && JSON.stringify(a.enchantments) === JSON.stringify(b.enchantments) && JSON.stringify(a.nbt) === JSON.stringify(b.nbt);
}
/** Pure cursor transaction used by inventory, crafting grid and every container. */
export function clickSlot(slot: InventorySlot | null, cursor: InventorySlot | null, secondary = false): {slot:InventorySlot|null;cursor:InventorySlot|null} {
  slot=slot?structuredClone(slot):null;cursor=cursor?structuredClone(cursor):null;
  if(!cursor) {
    if(!slot)return {slot,cursor};
    const count=secondary?Math.ceil(slot.count/2):slot.count;
    cursor={...slot,count};slot.count-=count;
    return {slot:slot.count?slot:null,cursor};
  }
  if(!slot||sameStack(slot,cursor)) {
    const count=Math.min(secondary?1:cursor.count,getMaxStackSize(cursor.item)-(slot?.count??0));
    slot={...cursor,count:(slot?.count??0)+count};cursor.count-=count;
    return {slot,cursor:cursor.count?cursor:null};
  }
  return secondary?{slot,cursor}:{slot:cursor,cursor:slot};
}
