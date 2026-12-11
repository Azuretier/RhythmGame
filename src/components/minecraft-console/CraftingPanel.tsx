'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getCraftingEngine } from '@/lib/minecraft-switch/crafting/crafting-engine';
import { CRAFT_GROUPS, craftingFamilies, missingPreviewCells, recipePreview } from '@/lib/minecraft-console/crafting-menu';
import { itemName } from '@/lib/minecraft-console/catalog';
import { readSettings } from '@/lib/minecraft-console/settings';
import type { ConsoleSession } from '@/lib/minecraft-console/session';
import type { InventorySlot } from '@/types/minecraft-switch';
import { ItemIcon } from './ItemIcon';
import { ContainerSlot } from './ContainerSlot';
import { ButtonGuide, CarriedItem, InventoryGuide } from './ContainerChrome';
import { useInventoryNavigation } from './useInventoryNavigation';
import chrome from './ContainerUI.module.css';
import styles from './CraftingPanel.module.css';

export default function CraftingPanel({ session, onClose, uiScale = 1 }: {
  session: ConsoleSession; onClose: () => void; uiScale?: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [groupIndex, setGroupIndex] = useState(0);
  const [familyIndex, setFamilyIndex] = useState(0);
  const [variantIndex, setVariantIndex] = useState(0);
  const [description, setDescription] = useState(false);
  const [manual, setManual] = useState(false);
  const [device, setDevice] = useState<'keyboard' | 'gamepad'>('keyboard');
  const [notice, setNotice] = useState('');
  const [fitScale, setFitScale] = useState(1);
  useEffect(() => {
    // Keep the tabs and footer reachable even with a saved large UI scale.
    const resize = () => setFitScale(window.innerWidth <= 600 ? 1 : Math.min(1.5, (window.innerWidth - 36) / 660, (window.innerHeight - 160) / 470));
    resize(); window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const table = session.overlay === 'table', width = table ? 3 : 2;
  const engine = getCraftingEngine();
  const group = CRAFT_GROUPS[groupIndex];
  const families = useMemo(() => craftingFamilies(table, group.id), [table, group.id]);
  const family = families[familyIndex] ?? families[0];
  const recipe = family?.recipes[variantIndex] ?? family?.recipes[0];
  const inventory = session.active.inventory.serialize();
  const counts = new Map<string, number>();
  inventory.main.forEach(stack => { if (stack) counts.set(stack.item, (counts.get(stack.item) ?? 0) + stack.count); });
  const cells = recipe ? recipePreview(recipe, width) : Array(width * width).fill(null) as (string | null)[];
  const missing = missingPreviewCells(cells, counts);
  const available = !!recipe && !missing.some(Boolean);
  const matched = engine.matchRecipe(session.grid.slice(0, width * width).map(s => s?.item ?? null), width);

  const changeGroup = (delta: number) => {
    setGroupIndex(i => (i + delta + CRAFT_GROUPS.length) % CRAFT_GROUPS.length);
    setFamilyIndex(0); setVariantIndex(0); setNotice('');
  };
  const changeFamily = (delta: number) => {
    if (!families.length) return;
    setFamilyIndex(i => (i + delta + families.length) % families.length); setVariantIndex(0); setNotice('');
  };
  const changeVariant = (delta: number) => {
    if (family) setVariantIndex(i => (i + delta + family.recipes.length) % family.recipes.length);
    setNotice('');
  };
  const toggleMode = () => {
    session.returnTransientItems(); setManual(v => !v); setNotice('');
  };
  const controls = useInventoryNavigation(root, session, onClose, { enabled: manual, onAux: toggleMode, screenKey: `manual-${manual}-${width}` });
  const create = () => {
    if (manual) { session.craftGrid(true); return; }
    if (!recipe || !available) { setNotice('材料が足りません。赤い枠を確認してください。'); return; }
    const result = session.craftRecipe(recipe.id);
    setNotice(result ? `${itemName(result.item)} ×${result.count} を作成しました` : '持ち物の空きと材料を確認してください');
  };
  const handlers = useRef({ changeGroup, changeFamily, changeVariant, create, toggleMode, onClose, manual });
  useEffect(() => { handlers.current = { changeGroup, changeFamily, changeVariant, create, toggleMode, onClose, manual }; });
  useEffect(() => {
    if (manual) return;
    const target = root.current?.querySelector<HTMLElement>(`[data-family="${familyIndex}"]`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [groupIndex, familyIndex, manual]);

  useEffect(() => {
    let frame = 0, previous: boolean[] | null = null, held = '', repeatAt = 0;
    const direction = (value: string) => {
      const h = handlers.current;
      if (value === 'left') h.changeFamily(-1);
      if (value === 'right') h.changeFamily(1);
      if (value === 'up') h.changeVariant(-1);
      if (value === 'down') h.changeVariant(1);
    };
    const keydown = (event: KeyboardEvent) => {
      setDevice('keyboard');
      const h = handlers.current;
      if (event.defaultPrevented || h.manual) return;
      if (event.code === 'Tab') {
        const buttons = [...(root.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])].filter(button => button.offsetWidth > 0);
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); buttons.at(-1)?.focus(); }
        else if (!event.shiftKey && (index < 0 || index === buttons.length - 1)) { event.preventDefault(); buttons[0]?.focus(); }
        return;
      }
      if (event.code === 'KeyV') { event.preventDefault(); if (!event.repeat) h.toggleMode(); return; }
      if (h.manual) return;
      const directions: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
      if (directions[event.code]) { event.preventDefault(); direction(directions[event.code]); }
      else if (event.code === 'KeyQ' || event.code === 'KeyE') { event.preventDefault(); if (!event.repeat) h.changeGroup(event.code === 'KeyQ' ? -1 : 1); }
      else if (event.code === 'KeyX') { event.preventDefault(); if (!event.repeat) setDescription(v => !v); }
      else if (event.code === 'Escape') { event.preventDefault(); h.onClose(); }
      else if (event.code === 'Enter' && (event.target as HTMLElement)?.hasAttribute('data-family')) { event.preventDefault(); if (!event.repeat) h.create(); }
    };
    const pointer = () => setDevice('keyboard');
    const poll = (now: number) => {
      const pads = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].filter(p => p?.connected) : [];
      const index = session.players.length > 1 ? (pads.length >= 2 ? session.overlayPlayer : session.overlayPlayer - 1) : 0;
      const pad = pads[index];
      if (pad) {
        const buttons = pad.buttons.map(b => b.pressed), edge = (i: number) => buttons[i] && !previous?.[i];
        if (!previous) previous = buttons; // opening X/A must not activate the new screen
        const deadzone = Math.max(.4, readSettings().deadzone);
        const dir = buttons[14] || pad.axes[0] < -deadzone ? 'left' : buttons[15] || pad.axes[0] > deadzone ? 'right'
          : buttons[12] || pad.axes[1] < -deadzone ? 'up' : buttons[13] || pad.axes[1] > deadzone ? 'down' : '';
        if (buttons.some(Boolean) || dir) setDevice('gamepad');
        const h = handlers.current;
        if (!h.manual) {
          if (dir && (dir !== held || now >= repeatAt)) { direction(dir); repeatAt = now + (dir === held ? 130 : 350); }
          if (edge(0)) h.create();
          if (edge(1)) h.onClose();
          if (edge(2)) setDescription(v => !v);
          if (edge(4)) h.changeGroup(-1);
          if (edge(5)) h.changeGroup(1);
        }
        if (!h.manual && edge(3)) h.toggleMode();
        held = dir; previous = buttons;
      } else { previous = null; held = ''; }
      frame = requestAnimationFrame(poll);
    };
    window.addEventListener('keydown', keydown);
    root.current?.addEventListener('pointerdown', pointer);
    const element = root.current;
    frame = requestAnimationFrame(poll);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', keydown); element?.removeEventListener('pointerdown', pointer); };
  }, [session]);

  if (manual) return <div ref={root} className={chrome.shell} data-console-container style={{ '--menu-scale': Math.min(uiScale, fitScale) } as CSSProperties}>
    <section className={chrome.panel} data-crafting-context={table ? 'table' : 'hand'} aria-label={table ? '作業台クラシッククラフト' : '手持ちクラシッククラフト'}>
      <h2>{table ? '作業台' : 'クラフト'} <small>{width}×{width}</small></h2>
      <div className={chrome.upper}>
        <div className={chrome.craftGrid} style={{ gridTemplateColumns: `repeat(${width}, var(--slot-size))` }}>
          {session.grid.slice(0, width * width).map((stack, i) => <ContainerSlot key={i} session={session} container="grid" index={i} stack={stack}/>)}</div>
        <div className={chrome.progress} aria-hidden="true"/>
        <button data-inventory-output className={chrome.slot} aria-label="選択したレシピを作成" aria-disabled={!matched} onClick={create}>{matched && <><ItemIcon item={matched.result}/><span className={chrome.count}>{matched.resultCount > 1 ? matched.resultCount : ''}</span></>}</button>
      </div>
      <h3>持ち物</h3><div className={chrome.grid}>{inventory.main.slice(9).map((stack, i) => <ContainerSlot key={i} session={session} container="main" index={i + 9} stack={stack}/>)}</div>
      <div className={`${chrome.grid} ${chrome.hotbar}`}>{inventory.main.slice(0, 9).map((stack, i) => <ContainerSlot key={i} session={session} container="main" index={i} stack={stack}/>)}</div>
    </section>
    <CarriedItem cursor={session.cursor} stack={controls.stack} position={controls.position} details={controls.details}/>
    <InventoryGuide pad={controls.device === 'gamepad'} carrying={!!session.cursor} onClose={onClose} perform={controls.perform} extra={<ButtonGuide pad={controls.device === 'gamepad'} button="Back" keyboard="V" onClick={toggleMode}>カテゴリ式</ButtonGuide>}/>
  </div>;

  const displayStack = (stack: InventorySlot | null, index: number) => manual
    ? <ContainerSlot key={index} session={session} container="main" index={index} stack={stack}/>
    : <div key={index} className={styles.itemSlot} role="img" aria-label={stack ? `${itemName(stack.item)} ×${stack.count}` : '空'}>{stack && <><ItemIcon item={stack.item}/><span>{stack.count > 1 ? stack.count : ''}</span></>}</div>;
  return <div ref={root} className={styles.shell} style={{ '--craft-scale': Math.min(uiScale, fitScale) } as CSSProperties}>
    <section className={styles.panel} aria-label={table ? '作業台クラフト' : '手持ちクラフト'} data-crafting-context={table ? 'table' : 'hand'}>
      <nav className={styles.categories} aria-label="クラフトのカテゴリ">
        {CRAFT_GROUPS.map((entry, i) => <button key={entry.id} className={i === groupIndex ? styles.categorySelected : ''} aria-label={entry.label} aria-pressed={i === groupIndex} title={entry.label} onClick={() => { setGroupIndex(i); setFamilyIndex(0); setVariantIndex(0); setManual(false); session.returnTransientItems(); }}><ItemIcon item={entry.icon}/></button>)}
      </nav>
      <div className={styles.heading}><h2>{manual ? 'クラシッククラフト' : group.label}</h2><span>{table ? '作業台 · 3×3' : '手持ち · 2×2'}</span></div>
      {!manual && <div className={styles.recipeStrip} aria-label="レシピ選択">
        {families.map((entry, i) => {
          const active = entry === family, variant = active ? variantIndex % entry.recipes.length : 0, entryRecipe = entry.recipes[variant];
          const canMake = [...engine.getRequiredItems(entryRecipe)].every(([id, n]) => (counts.get(id) ?? 0) >= n);
          return <div key={entry.id} className={styles.recipeColumn}>
            {active && entry.recipes.length > 1 && <button className={styles.variantUp} aria-label="前の素材・種類" onClick={() => changeVariant(-1)}><ItemIcon item={entry.recipes[(variant + entry.recipes.length - 1) % entry.recipes.length].result}/></button>}
            <button data-family={i} className={`${styles.recipeIcon} ${active ? styles.recipeSelected : ''} ${!canMake ? styles.unavailable : ''}`} aria-label={`レシピ ${itemName(entryRecipe.result)}`} aria-pressed={active} title={itemName(entryRecipe.result)} onClick={() => { setFamilyIndex(i); if (!active) setVariantIndex(0); setNotice(''); }}><ItemIcon item={entryRecipe.result}/></button>
            {active && entry.recipes.length > 1 && <button className={styles.variantDown} aria-label="次の素材・種類" onClick={() => changeVariant(1)}><ItemIcon item={entry.recipes[(variant + 1) % entry.recipes.length].result}/></button>}
          </div>;
        })}
        {!families.length && <p className={styles.empty}>{table ? 'このカテゴリの対応レシピはありません。' : '手持ちで作れるレシピはありません。作業台を使用してください。'}</p>}
      </div>}
      <div className={styles.lower}>
        <section className={styles.recipeDetail} aria-label="材料と完成品">
          <h3>{itemName((manual ? matched : recipe)?.result ?? 'レシピを選択')}</h3>
          <div className={styles.formula}>
            <div className={styles.materialGrid} data-grid-size={width} style={{ gridTemplateColumns: `repeat(${width}, var(--craft-cell))` }}>
              {manual ? session.grid.slice(0, width * width).map((stack, i) => <ContainerSlot key={i} session={session} container="grid" index={i} stack={stack}/>)
                : cells.map((item, i) => <div key={i} className={`${styles.itemSlot} ${missing[i] ? styles.missing : ''}`} aria-label={item ? `${itemName(item)}${missing[i] ? ' 不足' : ''}` : '材料なし'}>{item && <ItemIcon item={item}/ >}</div>)}
            </div>
            <span className={styles.arrow} aria-hidden="true">➜</span>
            <button data-inventory-output={manual ? true : undefined} className={`${styles.output} ${!manual && !available ? styles.missing : ''}`} aria-label="選択したレシピを作成" aria-disabled={manual ? !matched : !available} onClick={create}>
              {(manual ? matched : recipe) && <><ItemIcon item={(manual ? matched : recipe)!.result}/><span>{(manual ? matched : recipe)!.resultCount}</span></>}
            </button>
          </div>
          <div className={styles.detailNote} aria-live="polite">
            {notice || (manual ? (session.cursor ? `手に持つ: ${itemName(session.cursor.item)} ×${session.cursor.count}` : '材料を置き、完成品を選んで作成') : !available && recipe ? '材料が足りません' : recipe ? `${recipe.resultCount}個作成できます` : '')}
          </div>
          {!manual && recipe && <small className={styles.variantLabel}>{family && family.recipes.length > 1 ? `種類 ${variantIndex + 1} / ${family.recipes.length}` : ' '}</small>}
        </section>
        <section className={styles.inventory} aria-label="クラフト中の所持品">
          <h3>持ち物</h3>
          <div className={styles.inventorySlots}>{inventory.main.slice(9).map((stack, i) => displayStack(stack, i + 9))}</div>
          <div className={`${styles.inventorySlots} ${styles.hotbar}`}>{inventory.main.slice(0, 9).map((stack, i) => displayStack(stack, i))}</div>
        </section>
      </div>
      {description && !manual && recipe && <aside className={styles.description} aria-label="レシピの説明"><strong>{itemName(recipe.result)}</strong><p>{[...engine.getRequiredItems(recipe)].map(([id, n]) => `${itemName(id)}: ${counts.get(id) ?? 0} / ${n}`).join(' · ')}</p><small>{recipe.type === 'shapeless' ? '材料の配置は自由です。' : '表示された配置で作成します。'} {width === 2 ? '作業台なしで作成できます。' : engine.requiresCraftingTable(recipe) ? '作業台が必要です。' : '手持ちでも作成できます。'}</small></aside>}
    </section>
    {manual ? <><CarriedItem cursor={session.cursor} stack={controls.stack} position={controls.position} details={controls.details}/><InventoryGuide pad={controls.device === 'gamepad'} carrying={!!session.cursor} onClose={onClose} perform={controls.perform} extra={<ButtonGuide pad={controls.device === 'gamepad'} button="Back" keyboard="V" onClick={toggleMode}>カテゴリ式</ButtonGuide>}/></> : <footer className={chrome.guide} aria-label="クラフト操作">
      <ButtonGuide pad={device === 'gamepad'} button="A" keyboard="Enter" onClick={create}>作成</ButtonGuide>
      <ButtonGuide pad={device === 'gamepad'} button="B" keyboard="Esc" onClick={onClose}>終了</ButtonGuide>
      <ButtonGuide pad={device === 'gamepad'} button="X" keyboard="X" onClick={() => setDescription(v => !v)}>説明</ButtonGuide>
      <ButtonGuide pad={device === 'gamepad'} button="LB" keyboard="Q" onClick={() => changeGroup(-1)}>前のカテゴリ</ButtonGuide>
      <ButtonGuide pad={device === 'gamepad'} button="RB" keyboard="E" onClick={() => changeGroup(1)}>次のカテゴリ</ButtonGuide>
      <span>← → レシピ · ↑ ↓ 種類</span>
      <ButtonGuide pad={device === 'gamepad'} button="Y" keyboard="V" onClick={toggleMode}>クラシック</ButtonGuide>
    </footer>}
  </div>;
}
