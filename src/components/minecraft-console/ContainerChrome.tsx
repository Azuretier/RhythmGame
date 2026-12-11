'use client';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import type { InventorySlot } from '@/types/minecraft-switch';
import { itemColor, itemName } from '@/lib/minecraft-console/catalog';
import { ItemIcon } from './ItemIcon';
import type { InventoryAction } from './useInventoryNavigation';
import styles from './ContainerUI.module.css';

export function ButtonGuide({ pad, button, keyboard, children, onClick }: { pad: boolean; button: string; keyboard: string; children?: ReactNode; onClick?: () => void }) {
  return <button onClick={onClick}><kbd className={`${styles.badge} ${pad && button.length === 1 ? `${styles.pad} ${styles[button.toLowerCase()] ?? ''}` : ''}`}>{pad ? button : keyboard}</kbd>{children}</button>;
}
export function InventoryGuide({ pad, carrying, onClose, perform, extra, groups = false, catalogSlot = false }: { pad: boolean; carrying: boolean; onClose: () => void; perform: (action: InventoryAction) => void; extra?: ReactNode; groups?: boolean; catalogSlot?: boolean }) {
  return <footer className={styles.guide} aria-label="インベントリ操作">
    <ButtonGuide pad={pad} button="A" keyboard="Enter" onClick={() => perform('take')}>{catalogSlot ? 'スタック取得' : carrying ? 'すべて置く' : 'すべて取る'}</ButtonGuide>
    <ButtonGuide pad={pad} button="B" keyboard="Esc" onClick={onClose}>終了</ButtonGuide>
    <ButtonGuide pad={pad} button="X" keyboard="X / 右" onClick={() => perform('half')}>{catalogSlot ? '1個取得' : carrying ? '1個置く' : '半分取る'}</ButtonGuide>
    <ButtonGuide pad={pad} button="Y" keyboard="Y / Shift" onClick={() => perform('quick')}>クイック移動</ButtonGuide>
    <ButtonGuide pad={pad} button={groups ? "RS" : "RB"} keyboard="I" onClick={() => perform('details')}>これは何？</ButtonGuide>
    <ButtonGuide pad={pad} button="LS" keyboard="Q" onClick={() => perform('drop')}>捨てる</ButtonGuide>{extra}
  </footer>;
}
export function CarriedItem({ cursor, stack, position, details }: { cursor: InventorySlot | null; stack: InventorySlot | null; position: { x: number; y: number }; details: boolean }) {
  if (!cursor && !stack) return null;
  const item = cursor ?? stack!;
  const x = Math.max(8, Math.min(position.x + 12, window.innerWidth - 235)), y = Math.max(8, Math.min(position.y - 36, window.innerHeight - (details ? 170 : 70)));
  return createPortal(<>
    {cursor && <div className={styles.carried} aria-label={`カーソル: ${itemName(cursor.item)} ×${cursor.count}`} style={{ left: Math.min(position.x, window.innerWidth - 40), top: Math.min(position.y, window.innerHeight - 40) }}><ItemIcon item={cursor.item}/><span className={styles.count}>{cursor.count > 1 ? cursor.count : ''}</span></div>}
    <aside className={styles.tooltip} style={{ left: x, top: y }} role="tooltip"><strong>{itemName(item.item)}</strong>
      {details && <><small>個数: {item.count}{item.durability !== undefined ? ` · 耐久: ${item.durability}` : ''}</small>{item.enchantments?.map((effect, i) => <small key={i}>{itemName(effect.type)} {effect.level}</small>)}<small>{item.item.endsWith('_planks') ? '建築や道具の材料になります。' : /pickaxe/.test(item.item) ? '石や鉱石を採掘する道具です。' : /helmet|chestplate|leggings|boots/.test(item.item) ? '対応する装備枠に装着できます。' : '選択して移動。Xで分割、Yで素早く移動できます。'}</small></>}
    </aside>
  </>, document.body);
}

/** Original cuboid portrait. Equipment is read from the active player's slots. */
export function PlayerPortrait({ armor, held }: { armor: (InventorySlot | null)[]; held: InventorySlot | null }) {
  const color = (index: number, fallback: string) => armor[index] ? itemColor(armor[index]!.item) : fallback;
  return <div className={styles.portrait} aria-label={`プレイヤー装備: ${armor.map(item => item ? itemName(item.item) : 'なし').join(' / ')}`}><svg viewBox="0 0 70 100" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#202027" d="M16 96l24 3 22-6-27-4z"/>
    <path fill={color(2, '#4840a1')} d="M24 58h13v33H24zM39 58h12v33H39z"/><path fill="#000" opacity=".2" d="M32 58h5v33h-5zM46 58h5v33h-5z"/>
    <path fill={color(3, '#393c43')} d="M23 86h15v7H23zM38 86h14v7H38z"/>
    <path fill={color(1, '#20a9a8')} d="M21 30h32v33H21zM10 30h11v17H10zM53 30h11v17H53z"/>
    <path fill="#a87b58" d="M10 47h11v17H10zM53 47h11v17H53z"/>
    <path fill="#000" opacity=".17" d="M45 30h8v33h-8zM58 30h6v34h-6z"/>
    <path fill={color(0, '#b98b65')} d="M24 7h26v24H24z"/><path fill={armor[0] ? '#727575' : '#553820'} d="M23 6h28v8H23zM24 13h4v7h-4z"/>
    <path fill="#eee" d="M28 19h6v3h-6zM40 19h6v3h-6z"/><path fill="#414582" d="M31 19h3v3h-3zM40 19h3v3h-3z"/><path fill="#72513d" d="M33 25h9v4h-9z"/>
    {held && <path fill={itemColor(held.item)} stroke="#504331" d="M57 53l9-5 3 4-10 9z"/>}
  </svg></div>;
}
