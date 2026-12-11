'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { readSettings } from '@/lib/minecraft-console/settings';

type Direction = 'up' | 'down' | 'left' | 'right';

function controls(root: HTMLElement): HTMLElement[] {
  const scope = root.querySelector<HTMLElement>('[data-menu-scope="active"]') || root;
  return [...scope.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')]
    .filter((element) => element.offsetWidth > 0 && element.offsetHeight > 0 && element.getAttribute('aria-hidden') !== 'true');
}

function adjust(element: HTMLElement | null, direction: Direction): boolean {
  if (direction !== 'left' && direction !== 'right') return false;
  const delta = direction === 'right' ? 1 : -1;
  if (element instanceof HTMLSelectElement) {
    element.selectedIndex = (element.selectedIndex + delta + element.options.length) % element.options.length;
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  if (element instanceof HTMLInputElement && element.type === 'range') {
    const next = Math.max(Number(element.min), Math.min(Number(element.max), Number(element.value) + Number(element.step || 1) * delta));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, String(next));
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  return false;
}

function move(root: HTMLElement, direction: Direction) {
  const items = controls(root);
  const current = document.activeElement as HTMLElement | null;
  if (!current || !items.includes(current)) { items[0]?.focus(); return; }
  if (adjust(current, direction)) return;
  const box = current.getBoundingClientRect();
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const vertical = direction === 'up' || direction === 'down';
  const sign = direction === 'up' || direction === 'left' ? -1 : 1;
  const ranked = items.filter((item) => item !== current).map((item) => {
    const rect = item.getBoundingClientRect();
    const dx = rect.left + rect.width / 2 - cx;
    const dy = rect.top + rect.height / 2 - cy;
    return { item, forward: (vertical ? dy : dx) * sign, side: Math.abs(vertical ? dx : dy) };
  }).filter((item) => item.forward > 4).sort((a, b) => (a.forward + a.side * 3) - (b.forward + b.side * 3));
  const target = ranked[0]?.item || items[(items.indexOf(current) + sign + items.length) % items.length];
  target?.focus();
  target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Menu-only polling; never registers gameplay events and resets held buttons on each screen. */
export function useMenuNavigation(
  root: RefObject<HTMLElement | null>, onBack: () => void, screenKey: string,
  options: { enabled?: boolean; onTextEdit?: (input: HTMLInputElement) => void } = {},
) {
  const [inputDevice, setInputDevice] = useState<'keyboard' | 'gamepad'>('keyboard');
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const callbacks = useRef({ onBack, onTextEdit: options.onTextEdit });
  useEffect(() => { callbacks.current = { onBack, onTextEdit: options.onTextEdit }; }, [onBack, options.onTextEdit]);
  const enabled = options.enabled !== false;

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let previousButtons: boolean[] | null = null;
    let heldDirection: Direction | undefined;
    let repeatAt = 0;
    let connected = false;
    let device: 'keyboard' | 'gamepad' | undefined;
    const deadzone = Math.max(0.4, readSettings().deadzone);
    const markDevice = (next: 'keyboard' | 'gamepad') => {
      if (next !== device) { device = next; setInputDevice(next); }
    };
    const focusFrame = requestAnimationFrame(() => {
      const element = root.current;
      if (element) (element.querySelector<HTMLElement>('[data-menu-focus]') || controls(element)[0])?.focus();
    });
    function keydown(event: KeyboardEvent) {
      if (!root.current) return;
      markDevice('keyboard');
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); callbacks.current.onBack(); return; }
      const active = document.activeElement;
      if (event.key === 'Tab' && root.current.querySelector('[data-menu-scope="active"]')) {
        const items = controls(root.current);
        const index = items.indexOf(active as HTMLElement);
        if (event.shiftKey && index <= 0) { event.preventDefault(); items[items.length - 1]?.focus(); }
        else if (!event.shiftKey && (index < 0 || index === items.length - 1)) { event.preventDefault(); items[0]?.focus(); }
        return;
      }
      if (active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement) return;
      const directions: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
      if (directions[event.key]) { event.preventDefault(); move(root.current, directions[event.key]); }
    }
    const pointer = () => markDevice('keyboard');
    function poll(now: number) {
      const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
      const pad = [...pads].find((candidate) => candidate?.connected);
      if (!!pad !== connected) { connected = !!pad; setGamepadConnected(connected); if (!pad) { markDevice('keyboard'); previousButtons = null; } }
      if (pad && root.current) {
        const buttons = pad.buttons.map((button) => button.pressed);
        if (!previousButtons) previousButtons = buttons;
        const horizontal = pad.axes[0] || 0;
        const vertical = pad.axes[1] || 0;
        const direction: Direction | undefined = buttons[12] || vertical < -deadzone ? 'up'
          : buttons[13] || vertical > deadzone ? 'down'
          : buttons[14] || horizontal < -deadzone ? 'left'
          : buttons[15] || horizontal > deadzone ? 'right' : undefined;
        if (direction) {
          markDevice('gamepad');
          if (direction !== heldDirection || now >= repeatAt) {
            move(root.current, direction);
            repeatAt = now + (direction === heldDirection ? 130 : 350);
          }
        }
        heldDirection = direction;
        if (buttons[0] && !previousButtons[0]) {
          markDevice('gamepad');
          const active = document.activeElement;
          if (active instanceof HTMLInputElement && ['text', 'number'].includes(active.type)) callbacks.current.onTextEdit?.(active);
          else if (active instanceof HTMLElement && root.current.contains(active)) active.click();
          else controls(root.current)[0]?.focus();
        }
        if (buttons[1] && !previousButtons[1]) { markDevice('gamepad'); callbacks.current.onBack(); }
        previousButtons = buttons;
      }
      frame = requestAnimationFrame(poll);
    }
    window.addEventListener('keydown', keydown);
    window.addEventListener('pointerdown', pointer);
    frame = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(frame); cancelAnimationFrame(focusFrame);
      window.removeEventListener('keydown', keydown); window.removeEventListener('pointerdown', pointer);
    };
  }, [enabled, root, screenKey]);
  return { inputDevice, gamepadConnected };
}
