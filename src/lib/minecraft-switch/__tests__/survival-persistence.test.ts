import { describe, expect, it } from 'vitest';
import { FOOD_VALUES, SurvivalManager } from '../survival';
import { getMaxStackSize } from '../inventory';
import foodReference from '../../../../docs/minecraft/artifacts/reference-foods-1.18.json';
import survivalReference from '../../../../docs/minecraft/artifacts/reference-survival-1.18.json';

function survival() { return new SurvivalManager({ difficulty: 'normal', gameMode: 'survival' }); }
describe('survival state continuity', () => {
  it('compares supported nutrition and stack limits against the inspected 1.18 data mapping', () => {
    const rawAliases = new Set(['beef', 'porkchop', 'chicken', 'mutton', 'rabbit', 'cod', 'salmon']);
    let verified = 0;
    for (const food of foodReference) {
      const id = rawAliases.has(food.name) ? `raw_${food.name}` : food.name;
      const implementation = FOOD_VALUES[id];
      if (!implementation) continue; // Missing foods are tracked separately, never called implemented.
      expect(implementation.hunger, id).toBe(food.foodPoints);
      expect(implementation.saturation, id).toBeCloseTo(food.saturation, 5);
      expect(getMaxStackSize(id), id).toBe(food.stackSize);
      verified++;
    }
    expect(verified).toBe(38);
  });
  it('persists regeneration/starvation timers, invulnerability, effects and eating progress', () => {
    const original = survival(); original.health = 12; original.hunger = 18; original.saturation = 0;
    original.addEffect('speed', 1, 100);
    for (let i = 0; i < 41; i++) original.tick();
    original.startEating('apple');
    for (let i = 0; i < 7; i++) original.tick();
    const resumed = survival(); resumed.deserialize(original.serialize());
    expect(resumed.serialize()).toEqual(original.serialize());
    for (let i = 0; i < 100; i++) { original.tick(); resumed.tick(); }
    expect(resumed.serialize()).toEqual(original.serialize());
    const starving = survival(); starving.hunger = 0; starving.saturation = 0;
    for (let i = 0; i < 79; i++) starving.tick();
    const restored = survival(); restored.deserialize(starving.serialize()); restored.tick();
    expect(restored.health).toBe(19);
  });
  it('requires saturation for the rapid regeneration path', () => {
    const state = survival(); state.health = 10; state.hunger = 20; state.saturation = 0;
    for (let i = 0; i < 10; i++) state.tick();
    expect(state.health).toBe(10);
    for (let i = 0; i < 70; i++) state.tick();
    expect(state.health).toBe(11);
  });
  it('cannot corrupt health or exhaustion with invalid deltas', () => {
    const state = survival(); state.health = 10;
    for (const value of [-5, NaN, Infinity]) { state.heal(value); state.addExhaustion(value); }
    expect(state.health).toBe(10); expect(state.exhaustion).toBe(0);
  });
  it('compares guaranteed golden apple, pufferfish and spider eye effects with exact official 1.18 observations', () => {
    for (const item of ['golden_apple', 'enchanted_golden_apple', 'pufferfish', 'spider_eye'] as const) {
      const actual = FOOD_VALUES[item].effects.map(effect => [effect.type, effect.amplifier, effect.duration]);
      expect(actual.sort(), item).toEqual([...survivalReference.observations.Foods[item]].sort());
    }
    const state = survival(); state.eat('golden_apple');
    expect(state.getAbsorptionHearts()).toBe(4);
  });
  it('queues exhaustion, caps at 40 and only drains once per tick above four', () => {
    const state = survival(); state.saturation = 5;
    state.addExhaustion(4); state.tick();
    expect(state.exhaustion).toBe(4); expect(state.saturation).toBe(5);
    state.addExhaustion(.01); expect(state.saturation).toBe(5);
    state.tick(); expect(state.exhaustion).toBeCloseTo(.01); expect(state.saturation).toBe(4);
    state.addExhaustion(100); expect(state.exhaustion).toBe(40);
    state.tick(); expect(state.exhaustion).toBe(36); expect(state.saturation).toBe(3);
  });
  it('heals proportional to available saturation, then queues the cost for a later food tick', () => {
    const state = survival(); state.health = 10; state.saturation = 3;
    for (let i = 0; i < 10; i++) state.tick();
    expect(state.health).toBe(10.5); expect(state.exhaustion).toBe(3); expect(state.saturation).toBe(3);
    for (let i = 0; i < 10; i++) state.tick();
    expect(state.health).toBe(11); expect(state.exhaustion).toBe(6);
    state.tick(); expect(state.saturation).toBe(2); expect(state.exhaustion).toBe(2);
  });
  it('shares the food timer between regeneration and starvation', () => {
    const state = survival(); state.health = 10; state.hunger = 18; state.saturation = 0;
    for (let i = 0; i < 79; i++) state.tick();
    state.hunger = 0; state.tick();
    expect(state.health).toBe(9);
  });
  it('recovers gradually in peaceful and preserves the periodic phase across saving', () => {
    const state = survival(); state.hunger = 10; state.saturation = 0; state.health = 10;
    state.setDifficulty('peaceful');
    expect(state.hunger).toBe(10); expect(state.health).toBe(10);
    for (let i = 0; i < 9; i++) state.tick();
    expect(state.hunger).toBe(10); expect(state.health).toBe(10);
    const resumed = new SurvivalManager({ difficulty: 'peaceful', gameMode: 'survival' });
    resumed.deserialize(state.serialize()); resumed.tick();
    expect(resumed.hunger).toBe(11); expect(resumed.health).toBe(10);
    for (let i = 0; i < 10; i++) resumed.tick();
    expect(resumed.hunger).toBe(12); expect(resumed.health).toBe(11);
  });
  it('uses exponential effect potency and intervals instead of linear level division', () => {
    const state = survival(); state.health = 2;
    state.addEffect('instant_health', 2, 1); expect(state.health).toBe(18);
    state.health = 10; state.hunger = 10;
    state.addEffect('regeneration', 2, 24); state.tick();
    expect(state.health).toBe(11);
    state.addEffect('poison', 2, 12); state.tick(); expect(state.health).toBe(10);
  });
  it('consumes dried kelp in 16 ticks, ordinary food in 32 and honey in 40', () => {
    for (const [item, duration] of [['dried_kelp', 16], ['apple', 32], ['honey_bottle', 40]] as const) {
      const state = survival(); state.hunger = 10;
      expect(state.startEating(item)).toBe(true);
      for (let i = 0; i < duration - 1; i++) state.tick();
      expect(state.isEating).toBe(true); expect(state.hunger).toBe(10);
      state.tick(); expect(state.isEating).toBe(false); expect(state.hunger).toBe(10 + FOOD_VALUES[item].hunger);
      expect(state.getFoodProperties(item)?.eatTime).toBe(duration);
    }
  });
  it('scales hostile damage once with the Java easy rule and preserves fractional health', () => {
    const state = survival(); state.setDifficulty('easy');
    expect(state.damage(3, 'mob_attack')).toBe(2.5);
    expect(state.health).toBe(17.5);
    state.invulnerabilityTicks = 0;
    expect(state.damage(1, 'mob_attack')).toBe(1);
    state.invulnerabilityTicks = 0;
    expect(state.damage(.24, 'magic')).toBe(.24);
    expect(state.health).toBeCloseTo(16.26);
    expect(state.damage(NaN, 'magic')).toBe(0);
    expect(state.health).toBeCloseTo(16.26);
  });
});
