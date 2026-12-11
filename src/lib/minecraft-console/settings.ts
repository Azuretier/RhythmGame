/** Browser-local presentation/input settings. World rules belong in each world save. */
export interface ConsoleSettings {
  volume: number;
  mouseSensitivity: number;
  gamepadSensitivity: number;
  fov: number;
  renderDistance: number;
  quality: 'fast' | 'fancy';
  uiScale: number;
  deadzone: number;
  invertY: boolean;
  bindings: Record<'forward' | 'backward' | 'left' | 'right' | 'jump' | 'sneak' | 'sprint' | 'inventory' | 'crafting' | 'drop' | 'perspective', string>;
}

export const SETTINGS_STORAGE_KEY = 'azuretier.minecraft.console.settings.v1';
export const SETTINGS_CHANGED_EVENT = 'minecraft-console-settings';
export const DEFAULT_SETTINGS: ConsoleSettings = {
  volume: 0.5, mouseSensitivity: 1, gamepadSensitivity: 1,
  fov: 75, renderDistance: 3, quality: 'fast', uiScale: 1,
  deadzone: 0.18, invertY: false,
  bindings: { forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sneak: 'ShiftLeft', sprint: 'ControlLeft', inventory: 'KeyE', crafting: 'KeyC', drop: 'KeyQ', perspective: 'F5' },
};

export const KEY_CHOICES = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((key) => `Key${key}`),
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ControlLeft', 'AltLeft', 'Tab', 'F5',
];

export function keyLabel(code: string): string {
  return code.replace(/^Key/, '').replace('Left', ' L').replace('Arrow', 'Arrow ');
}

export function normalizeSettings(raw: unknown): ConsoleSettings {
  const value = raw && typeof raw === 'object' ? raw as Partial<ConsoleSettings> : {};
  const number = (key: keyof ConsoleSettings, min: number, max: number) => {
    const candidate = value[key];
    return typeof candidate === 'number' && Number.isFinite(candidate)
      ? Math.max(min, Math.min(max, candidate)) : DEFAULT_SETTINGS[key] as number;
  };
  const bindings = { ...DEFAULT_SETTINGS.bindings };
  if (value.bindings && typeof value.bindings === 'object') {
    for (const action of Object.keys(bindings) as (keyof typeof bindings)[]) {
      if (KEY_CHOICES.includes(value.bindings[action])) bindings[action] = value.bindings[action];
    }
  }
  // Older saves have no crafting action. Preserve their custom keys without
  // making the new shortcut also move, drop an item, or open the inventory.
  if (!value.bindings?.crafting) {
    const used = new Set(Object.entries(bindings).filter(([action]) => action !== 'crafting').map(([, key]) => key));
    bindings.crafting = ['KeyC', 'KeyG', 'KeyV', ...KEY_CHOICES].find(key => !used.has(key))!;
  }
  return {
    volume: number('volume', 0, 1), mouseSensitivity: number('mouseSensitivity', 0.1, 3),
    gamepadSensitivity: number('gamepadSensitivity', 0.1, 3), fov: number('fov', 50, 110),
    renderDistance: Math.round(number('renderDistance', 2, 6)), quality: value.quality === 'fancy' ? 'fancy' : 'fast',
    uiScale: number('uiScale', 0.8, 1.5), deadzone: number('deadzone', 0.05, 0.45),
    invertY: typeof value.invertY === 'boolean' ? value.invertY : false, bindings,
  };
}

export function readSettings(): ConsoleSettings {
  if (typeof window === 'undefined') return normalizeSettings(null);
  try { return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || 'null')); }
  catch { return normalizeSettings(null); }
}

/** Throws when the browser refuses storage; the UI must not report a successful save. */
export function writeSettings(settings: ConsoleSettings): ConsoleSettings {
  const normalized = normalizeSettings(settings);
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  window.dispatchEvent(new CustomEvent(SETTINGS_CHANGED_EVENT, { detail: normalized }));
  return normalized;
}

export function applyDeadzone(value: number, deadzone: number): number {
  const magnitude = Math.abs(value);
  return magnitude <= deadzone ? 0 : Math.sign(value) * Math.min(1, (magnitude - deadzone) / (1 - deadzone));
}
