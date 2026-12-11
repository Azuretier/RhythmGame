import { describe, expect, it } from 'vitest';
import { applyDeadzone, DEFAULT_SETTINGS, normalizeSettings } from '../settings';

describe('console settings validation', () => {
  it('recovers malformed settings without retaining shared default references', () => {
    const settings = normalizeSettings(null);
    expect(settings).toEqual(DEFAULT_SETTINGS);
    settings.bindings.forward = 'KeyI';
    expect(DEFAULT_SETTINGS.bindings.forward).toBe('KeyW');
  });

  it('clamps persisted values and ignores invalid key bindings', () => {
    const settings = normalizeSettings({ fov: 999, renderDistance: -1, volume: Number.NaN, deadzone: 1,
      quality: 'ultra', bindings: { forward: 'KeyI', backward: 'Escape' } });
    expect(settings.fov).toBe(110);
    expect(settings.renderDistance).toBe(2);
    expect(settings.volume).toBe(DEFAULT_SETTINGS.volume);
    expect(settings.deadzone).toBe(0.45);
    expect(settings.quality).toBe('fast');
    expect(settings.bindings.forward).toBe('KeyI');
    expect(settings.bindings.backward).toBe('KeyS');
  });

  it('has no stick drift inside the deadzone and retains full travel outside it', () => {
    expect(applyDeadzone(0.1, 0.18)).toBe(0);
    expect(applyDeadzone(-0.18, 0.18)).toBe(0);
    expect(applyDeadzone(1, 0.18)).toBe(1);
    expect(applyDeadzone(-1, 0.18)).toBe(-1);
    expect(applyDeadzone(0.59, 0.18)).toBeCloseTo(0.5);
  });
});
