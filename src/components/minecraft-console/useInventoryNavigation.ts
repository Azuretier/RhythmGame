'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { menuPadIndex, readSlot, type SlotAddress } from '@/lib/minecraft-console/container-actions';
import { readSettings } from '@/lib/minecraft-console/settings';
import type { ConsoleSession } from '@/lib/minecraft-console/session';
import type { InventorySlot } from '@/types/minecraft-switch';

export type InventoryAction = 'take' | 'half' | 'quick' | 'drop' | 'details';
export function useInventoryNavigation(root: RefObject<HTMLElement | null>, session: ConsoleSession, onClose: () => void,
  options: { enabled?: boolean; onGroup?: (delta: number) => void; onAux?: () => void; onCraft?: () => void; screenKey?: string } = {}) {
  const [device, setDevice] = useState<'keyboard' | 'gamepad'>('keyboard');
  const [selected, setSelected] = useState('main:0');
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [details, setDetails] = useState(false);
  const selectedElement = useRef<HTMLElement | null>(null);
  const callbacks = useRef({ onClose, onGroup: options.onGroup, onAux: options.onAux, onCraft: options.onCraft });
  useEffect(() => { callbacks.current = { onClose, onGroup: options.onGroup, onAux: options.onAux, onCraft: options.onCraft }; });
  const enabled = options.enabled !== false;
  const perform = (action: InventoryAction, all = false) => {
    if (action === 'details') { setDetails(v => !v); return; }
    const element = selectedElement.current;
    if (!element || !root.current?.contains(element)) return;
    const address = element.dataset.inventorySlot;
    if (address) {
      const [container, rawIndex] = address.split(':'), index = Number(rawIndex), target = { container, index } as SlotAddress;
      if (action === 'take' || action === 'half') session.inventoryClick(target.container, index, action === 'half');
      if (action === 'quick') session.quickMove(target.container, index);
      if (action === 'drop') session.dropInventory(target, all);
    } else if (element.dataset.creativeItem) {
      if (action === 'drop') { if (!session.cursor) session.creativePick(element.dataset.creativeItem, true); session.dropInventory({ container: 'main', index: 0 }, all); }
      if (action === 'quick') session.creativeItem(element.dataset.creativeItem);
      else if (action === 'take' || action === 'half') session.creativePick(element.dataset.creativeItem, action === 'half');
    } else if (element.hasAttribute('data-inventory-output') && (action === 'take' || action === 'quick')) session.craftGrid(action === 'take');
  };
  const actions = useRef(perform); useEffect(() => { actions.current = perform; });
  useEffect(() => {
    if (!enabled) return;
    const element = root.current; if (!element) return;
    let frame = 0, previous: boolean[] | null = null, padId = '', held = '', repeatAt = 0;
    const buttons = () => [...element.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter(button => button.offsetWidth > 0);
    const choose = (target: HTMLElement) => {
      if (!target.matches('[data-inventory-slot], [data-creative-item], [data-inventory-output]')) return;
      selectedElement.current = target; setSelected(target.dataset.inventorySlot ?? (target.dataset.creativeItem ? `creative:${target.dataset.creativeItem}` : 'output'));
      const box = target.getBoundingClientRect(); setPosition({ x: box.right, y: box.top });
    };
    const focus = (event: FocusEvent) => choose(event.target as HTMLElement);
    const pointer = (event: PointerEvent) => { setDevice('keyboard'); if (session.cursor) setPosition({ x: event.clientX + 4, y: event.clientY + 4 }); };
    const move = (direction: string) => {
      const items = buttons(), current = document.activeElement as HTMLElement;
      if (!items.includes(current as HTMLButtonElement)) { (selectedElement.current ?? items[0])?.focus(); return; }
      const box = current.getBoundingClientRect(), vertical = direction === 'up' || direction === 'down', sign = direction === 'up' || direction === 'left' ? -1 : 1;
      const targets = items.filter(item => item !== current).map(item => {
        const rect = item.getBoundingClientRect(), dx = rect.x + rect.width / 2 - box.x - box.width / 2, dy = rect.y + rect.height / 2 - box.y - box.height / 2;
        return { item, forward: (vertical ? dy : dx) * sign, side: Math.abs(vertical ? dx : dy) };
      }).filter(target => target.forward > 4).sort((a, b) => a.forward + a.side * 5 - b.forward - b.side * 5);
      targets[0]?.item.focus(); targets[0]?.item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    const keydown = (event: KeyboardEvent) => {
      setDevice('keyboard');
      if (event.defaultPrevented) return;
      if (event.code === readSettings().bindings.crafting && callbacks.current.onCraft) { event.preventDefault(); callbacks.current.onCraft(); return; }
      if (event.code === 'KeyV' && callbacks.current.onAux) { event.preventDefault(); callbacks.current.onAux(); return; }
      if (event.code === 'Escape') { event.preventDefault(); callbacks.current.onClose(); return; }
      if (event.code === 'Tab') {
        const items = buttons(), index = items.indexOf(document.activeElement as HTMLButtonElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); items.at(-1)?.focus(); }
        else if (!event.shiftKey && (index < 0 || index === items.length - 1)) { event.preventDefault(); items[0]?.focus(); } return;
      }
      const directions: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
      if (directions[event.code]) { event.preventDefault(); move(directions[event.code]); return; }
      const action: InventoryAction | undefined = event.code === 'KeyX' ? 'half' : event.code === 'KeyY' ? 'quick' : event.code === 'KeyQ' ? 'drop' : event.code === 'KeyI' ? 'details' : undefined;
      if (action) { event.preventDefault(); if (!event.repeat) actions.current(action, event.ctrlKey); }
      if (/Digit[1-9]/.test(event.code) && selectedElement.current?.dataset.inventorySlot) {
        const [container, index] = selectedElement.current.dataset.inventorySlot.split(':');
        session.swapHotbar({ container, index: Number(index) } as SlotAddress, Number(event.code.slice(-1)) - 1);
      }
    };
    const initial = requestAnimationFrame(() => { const target = element.querySelector<HTMLElement>('[data-menu-focus], [data-inventory-slot="main:0"], [data-creative-item]'); target?.focus(); if (target) choose(target); });
    const poll = (now: number) => {
      const pads = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].filter(pad => pad?.connected) : [];
      const pad = pads[menuPadIndex(session.players.length, session.overlayPlayer, pads.length)];
      if (pad) {
        const pressed = pad.buttons.map(button => button.pressed);
        if (padId !== `${pad.index}:${pad.id}` || !previous) { previous = pressed; padId = `${pad.index}:${pad.id}`; }
        const edge = (i: number) => pressed[i] && !previous?.[i];
        const deadzone = Math.max(.4, readSettings().deadzone), x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0;
        const dir = pressed[12] || y < -deadzone ? 'up' : pressed[13] || y > deadzone ? 'down' : pressed[14] || x < -deadzone ? 'left' : pressed[15] || x > deadzone ? 'right' : '';
        if (dir || pressed.some(Boolean)) setDevice('gamepad');
        if (dir && (dir !== held || now >= repeatAt)) { move(dir); repeatAt = now + (dir === held ? 130 : 350); }
        if (edge(0)) { const active = document.activeElement as HTMLElement; if (active && element.contains(active)) active.click(); }
        if (edge(1)) callbacks.current.onClose();
        if (edge(2)) actions.current('half');
        if (edge(3)) actions.current('quick');
        if (callbacks.current.onGroup) { if (edge(4)) callbacks.current.onGroup(-1); if (edge(5)) callbacks.current.onGroup(1); }
        else if (edge(5)) actions.current('details');
        if (edge(8)) callbacks.current.onAux?.();
        if (edge(11) && callbacks.current.onGroup) actions.current('details');
        if (edge(10)) actions.current('drop');
        held = dir; previous = pressed;
      } else { previous = null; held = ''; padId = ''; }
      frame = requestAnimationFrame(poll);
    };
    element.addEventListener('focusin', focus); element.addEventListener('pointermove', pointer); window.addEventListener('keydown', keydown);
    frame = requestAnimationFrame(poll);
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(initial); element.removeEventListener('focusin', focus); element.removeEventListener('pointermove', pointer); window.removeEventListener('keydown', keydown); };
  }, [enabled, root, session, options.screenKey]);
  let stack: InventorySlot | null = null;
  if (selected.startsWith('creative:')) stack = { item: selected.slice(9), count: 1 };
  else if (selected.includes(':')) { const [container, index] = selected.split(':'); stack = readSlot(session, { container, index: Number(index) } as SlotAddress); }
  return { device, selected, position, stack, details, perform };
}
