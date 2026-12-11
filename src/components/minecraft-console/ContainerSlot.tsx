'use client';
import type { InventorySlot } from '@/types/minecraft-switch';
import type { ContainerKind } from '@/lib/minecraft-console/container-actions';
import type { ConsoleSession } from '@/lib/minecraft-console/session';
import { itemName } from '@/lib/minecraft-console/catalog';
import { getDefaultDurability } from '@/lib/minecraft-switch/inventory';
import { ItemIcon } from './ItemIcon';
import styles from './ContainerUI.module.css';

export function ContainerSlot({ session, stack, container, index, placeholder }: {
  session: ConsoleSession; stack: InventorySlot | null; container: ContainerKind; index: number; placeholder?: string;
}) {
  return <button className={styles.slot} data-inventory-slot={`${container}:${index}`} aria-label={`${container} ${index + 1}: ${stack ? `${itemName(stack.item)} ×${stack.count}` : '空'}`}
    onMouseEnter={e => e.currentTarget.focus({ preventScroll: true })}
    onClick={e => e.shiftKey ? session.quickMove(container, index) : session.inventoryClick(container, index)}
    onContextMenu={e => { e.preventDefault(); session.inventoryClick(container, index, true); }}>
    {stack ? <><ItemIcon item={stack.item}/><span className={styles.count}>{stack.count > 1 ? stack.count : ''}</span>{stack.durability !== undefined && <span className={styles.durability}><span style={{ width: `${Math.max(0, Math.min(1, stack.durability / Math.max(1, getDefaultDurability(stack.item)))) * 100}%` }}/></span>}</>
      : placeholder ? <span className={styles.placeholder}><ItemIcon item={placeholder}/></span> : null}
  </button>;
}
