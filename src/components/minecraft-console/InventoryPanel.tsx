'use client';
import { useRef, useState, useEffect, type CSSProperties } from 'react';
import type { InventorySlot } from '@/types/minecraft-switch';
import { ChestTileEntity, FurnaceTileEntity } from '@/lib/minecraft-switch/tile-entities';
import { CREATIVE_ITEMS, itemName } from '@/lib/minecraft-console/catalog';
import { readSettings } from '@/lib/minecraft-console/settings';
import type { ConsoleSession } from '@/lib/minecraft-console/session';
import { ContainerSlot } from './ContainerSlot';
import { ButtonGuide, CarriedItem, InventoryGuide, PlayerPortrait } from './ContainerChrome';
import { useInventoryNavigation } from './useInventoryNavigation';
import legacy from './ContainerUI.module.css';
import styles from './Game.module.css';
export { ItemIcon } from './ItemIcon';
import { ItemIcon } from './ItemIcon';

export function Slot({stack,label,selected,onClick,onSecondary}:{stack:InventorySlot|null;label:string;selected?:boolean;onClick?:()=>void;onSecondary?:()=>void}) {
  return <button className={`${styles.slot} ${selected?styles.selected:''}`} aria-label={`${label}${stack?`: ${itemName(stack.item)} ×${stack.count}`:': 空'}`} title={stack?`${itemName(stack.item)} ×${stack.count}${stack.durability!==undefined?` / 耐久 ${stack.durability}`:''}`:label} onClick={onClick} onContextMenu={e=>{e.preventDefault();onSecondary?.();}} onKeyDown={e=>{if(e.code==='KeyX'){e.preventDefault();onSecondary?.();}}}>
    {stack&&<><ItemIcon item={stack.item}/><span className={styles.count}>{stack.count>1?stack.count:''}</span>{stack.durability!==undefined&&<span className={styles.durability} style={{background:stack.durability<10?'#e66c53':'#70b951'}}/>}</>}
  </button>;
}

const CREATIVE_GROUPS = [
  { label: '建築ブロック', icon: 'bricks', accepts: (id: string) => !/pickaxe|axe|shovel|sword|apple|beef|bucket|coal|ingot|redstone|lever|piston|flint|ender_eye/.test(id) },
  { label: '道具・武器', icon: 'diamond_pickaxe', accepts: (id: string) => /pickaxe|axe|shovel|sword|bucket|flint/.test(id) },
  { label: '材料', icon: 'iron_ingot', accepts: (id: string) => /coal|ingot|ender_eye/.test(id) },
  { label: '食べ物', icon: 'apple', accepts: (id: string) => /apple|beef/.test(id) },
  { label: 'レッドストーン', icon: 'redstone', accepts: (id: string) => /redstone|lever|piston/.test(id) },
];
export default function InventoryPanel({ session, onClose, onCraft, uiScale = 1 }: { session: ConsoleSession; onClose: () => void; onCraft: () => void; uiScale?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const [group, setGroup] = useState(0), [page, setPage] = useState(0), [showCreative, setShowCreative] = useState(session.saved.mode === 'creative' && session.overlay === 'inventory');
  const [fitScale, setFitScale] = useState(1);
  useEffect(() => {
    const panel = root.current?.querySelector('section');
    if (!panel) return;
    const resize = () => setFitScale(Math.min(1.5, (window.innerWidth - 30) / panel.offsetWidth, (window.innerHeight - 150) / (panel.offsetHeight + (showCreative ? 60 : 0))));
    resize(); window.addEventListener('resize', resize);
    const observer = new ResizeObserver(resize); observer.observe(panel);
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); };
  }, [showCreative]);
  const changeGroup = (delta: number) => { setGroup(value => (value + delta + CREATIVE_GROUPS.length) % CREATIVE_GROUPS.length); setPage(0); };
  const controls = useInventoryNavigation(root, session, onClose, { onGroup: showCreative ? changeGroup : undefined, onCraft: !session.openTile ? onCraft : undefined, onAux: !session.openTile ? session.saved.mode === 'creative' ? () => setShowCreative(value => !value) : onCraft : undefined, screenKey: `${showCreative}-${group}-${page}` });
  const inventory = session.active.inventory.serialize(), tile = session.openTile, pad = controls.device === 'gamepad';
  const catalogue = CREATIVE_ITEMS.filter(CREATIVE_GROUPS[group].accepts), pages = Math.max(1, Math.ceil(catalogue.length / 36));
  const slot = (stack: InventorySlot | null, container: Parameters<ConsoleSession['inventoryClick']>[0], index: number, placeholder?: string) => <ContainerSlot key={`${container}-${index}`} session={session} stack={stack} container={container} index={index} placeholder={placeholder}/>;
  const main = <><h3>持ち物</h3><div className={legacy.grid}>{inventory.main.slice(9).map((stack, i) => slot(stack, 'main', i + 9))}</div><div className={`${legacy.grid} ${legacy.hotbar}`}>{inventory.main.slice(0, 9).map((stack, i) => slot(stack, 'main', i))}</div></>;
  return <div ref={root} className={legacy.shell} data-console-container style={{ '--menu-scale': Math.min(uiScale, fitScale) } as CSSProperties}>
    <section className={`${legacy.panel} ${showCreative ? legacy.catalogue : ''}`} aria-label={tile instanceof ChestTileEntity ? 'チェスト' : tile instanceof FurnaceTileEntity ? 'かまど' : showCreative ? 'クリエイティブ持ち物' : 'インベントリ'}>
      {showCreative ? <>
        <nav className={legacy.tabs} aria-label="Creativeカテゴリ">{CREATIVE_GROUPS.map((entry, i) => <button className={legacy.tab} key={entry.label} aria-label={entry.label} aria-pressed={group === i} onClick={() => { setGroup(i); setPage(0); }}><ItemIcon item={entry.icon}/></button>)}</nav>
        <h2>{CREATIVE_GROUPS[group].label}</h2><div className={legacy.catalogueGrid}>{Array.from({ length: 36 }, (_, i) => { const id = catalogue[page * 36 + i]; return id ? <button className={legacy.slot} key={i} data-creative-item={id} aria-label={`取得 ${itemName(id)}`} onMouseEnter={event => event.currentTarget.focus({ preventScroll: true })} onContextMenu={event => { event.preventDefault(); session.creativePick(id, true); }} onClick={event => event.shiftKey ? session.creativeItem(id) : session.creativePick(id)}><ItemIcon item={id}/></button> : <div key={i} className={legacy.slot}/>; })}</div>
        <div className={legacy.pages}><button aria-label="前のページ" disabled={!page} onClick={() => setPage(value => value - 1)}>◀</button><span>{page + 1} / {pages}</span><button aria-label="次のページ" disabled={page + 1 >= pages} onClick={() => setPage(value => value + 1)}>▶</button></div>
        <div className={legacy.grid}>{inventory.main.slice(0, 9).map((stack, i) => slot(stack, 'main', i))}</div>
        <div className={legacy.namebar}>{controls.stack ? itemName(controls.stack.item) : ' '}</div>
        <button className={legacy.craftLink} onClick={() => setShowCreative(false)}>持ち物・装備</button>
      </> : tile instanceof ChestTileEntity ? <><h2>{tile.size > 27 ? '大きなチェスト' : 'チェスト'}</h2><div className={legacy.grid} style={{ marginBottom: 20 }}>{Array.from({ length: tile.size }, (_, i) => slot(tile.getSlot(i), 'chest', i))}</div>{main}</>
        : tile instanceof FurnaceTileEntity ? <><h2>かまど</h2><div className={legacy.upper}><div className={legacy.furnaceInputs}>{slot(tile.inputSlot, 'furnace', 0)}<span className={`${legacy.flame} ${!tile.burnTimeRemaining ? legacy.empty : ''}`} aria-label={`燃焼残り${Math.ceil(tile.burnTimeRemaining / 20)}秒`}><svg viewBox="0 0 16 18" shapeRendering="crispEdges" aria-hidden="true"><path fill="#ee8b20" d="M7 0h2v4h3v4h2v7h-2v3H3v-3H1V9h3V5h3z"/><path fill="#ffdf4d" d="M7 7h2v4h2v5H5v-5h2z"/></svg></span>{slot(tile.fuelSlot, 'furnace', 1)}</div><div className={legacy.progress} role="progressbar" aria-label="精錬進捗" aria-valuenow={Math.round(tile.getCookProgress() * 100)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${tile.getCookProgress() * 100}%` }}/></div>{slot(tile.outputSlot, 'furnace', 2)}</div>{main}</>
        : <><div className={legacy.portraitRow}><div className={legacy.armor}>{inventory.armor.map((stack, i) => slot(stack, 'armor', i, ['iron_helmet', 'iron_chestplate', 'iron_leggings', 'iron_boots'][i]))}</div><PlayerPortrait armor={inventory.armor} held={session.active.inventory.getHeldItem()}/><div className={legacy.offhand}>{slot(inventory.offhand, 'offhand', 0, 'shield')}</div></div>{main}</>}

    </section>
    <CarriedItem cursor={session.cursor} stack={controls.stack} position={controls.position} details={controls.details}/>
    <InventoryGuide catalogSlot={showCreative && controls.selected.startsWith('creative:')} groups={showCreative} pad={pad} carrying={!!session.cursor} onClose={onClose} perform={controls.perform} extra={<>
      {!tile && session.saved.mode !== 'creative' && <ButtonGuide pad={pad} button="Back" keyboard={readSettings().bindings.crafting.replace('Key', '')} onClick={onCraft}>クラフト</ButtonGuide>}
      {session.saved.mode === 'creative' && !tile && <><ButtonGuide pad={pad} button="Back" keyboard="V" onClick={() => setShowCreative(!showCreative)}>{showCreative ? '持ち物・装備' : 'アイテム一覧'}</ButtonGuide>{showCreative && <span>LB / RB カテゴリ</span>}</>}
    </>}/>
  </div>;
}
