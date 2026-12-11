/** Opt-in Node phase profile, not browser FPS or ordinary-operation E2E evidence.
 * Run with MINECRAFT_PROFILE=1; it has no timing thresholds or item grants. */
import { describe, expect, it, vi } from 'vitest';
import { appendFileSync, writeFileSync } from 'node:fs';
import { ConsoleSession, NO_INPUT } from '../session';
import { createConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';

describe.skipIf(process.env.MINECRAFT_PROFILE !== '1')('session phase profile fixture', () => {
  it('records 49-chunk simulation phase timings', () => {
    const tickLimit = Math.max(10, Math.min(1800, Number(process.env.MINECRAFT_PROFILE_TICKS) || 10));
    const progressLog = 'docs/minecraft/artifacts/session-profile-progress.jsonl';
    writeFileSync(progressLog, '');
    const saved = createConsoleWorld({ name: 'Phase profile fixture', seed: 'console-survival-118', mode: 'survival', difficulty: 'normal' }, 'phase-profile', 1);
    saved.time = 1675;
    saved.players[0].position = { x: .5, y: 95, z: -.9, yaw: 0, pitch: 0 };
    const constructionStart = performance.now();
    const session = new ConsoleSession(saved);
    session.stream(3);
    for (let i = 0; i < 49; i++) session.generateNext();
    const constructionMs = performance.now() - constructionStart;
    const total = new Map<string, { calls: number; ms: number; maxMs: number }>();
    let current: Record<string, number> = {};
    const measure = <T>(name: string, run: () => T): T => {
      const start = performance.now();
      try { return run(); }
      finally {
        const ms = performance.now() - start;
        const stats = total.get(name) ?? { calls: 0, ms: 0, maxMs: 0 };
        stats.calls++; stats.ms += ms; stats.maxMs = Math.max(stats.maxMs, ms);
        total.set(name, stats); current[name] = (current[name] ?? 0) + ms;
      }
    };
    const physics = session.players[0].physics.update.bind(session.players[0].physics);
    const survival = session.players[0].survival.tick.bind(session.players[0].survival);
    const systems = session.systems.tick.bind(session.systems);
    const fluids = session.systems.fluids.tick.bind(session.systems.fluids);
    const redstone = session.systems.redstone.tick.bind(session.systems.redstone);
    const ecosystem = session.ecosystem.tick.bind(session.ecosystem);
    const light = session.world.getBlockLight.bind(session.world);
    const chunkLoad = session.systems.onChunkLoaded.bind(session.systems);
    vi.spyOn(session.players[0].physics, 'update').mockImplementation((...args) => measure('physics', () => physics(...args)));
    vi.spyOn(session.players[0].survival, 'tick').mockImplementation((...args) => measure('survival', () => survival(...args)));
    vi.spyOn(session.systems, 'tick').mockImplementation(() => measure('systems', systems));
    vi.spyOn(session.systems.fluids, 'tick').mockImplementation(() => measure('fluids', fluids));
    vi.spyOn(session.systems.redstone, 'tick').mockImplementation(() => measure('redstone', redstone));
    vi.spyOn(session.systems, 'onChunkLoaded').mockImplementation((...args) => measure('chunkFrontier', () => chunkLoad(...args)));
    vi.spyOn(session.ecosystem, 'tick').mockImplementation((...args) => measure('ecosystem', () => ecosystem(...args)));
    vi.spyOn(session.world, 'getBlockLight').mockImplementation((...args) => measure('blockLight', () => light(...args)));
    session.setOverlay('playing');
    const ticks: Record<string, number>[] = [];
    try {
      for (let i = 0; i < tickLimit; i++) {
        current = { tick: i + 1 };
        measure('wholeTick', () => session.tick([{ ...NO_INPUT, mine: false, use: false }]));
        ticks.push(current);
        if ((i + 1) % 5 === 0) appendFileSync(progressLog, `${JSON.stringify({ progress: i + 1, totals: Object.fromEntries(total), pendingFluidUpdates: session.systems.fluids.serialize().updates.length })}\n`);
      }
      const player = session.players[0].physics;
      console.log(JSON.stringify({ kind: 'Node simulation profile; not browser FPS', seed: saved.seed,
        loadedChunks: session.world.getLoadedChunkCount(), constructionMs, position: { x: player.x, y: player.y, z: player.z },
        totals: Object.fromEntries(total), firstTicks: ticks.slice(0, 10), lastTicks: ticks.slice(-10),
        slowestTicks: [...ticks].sort((a, b) => b.wholeTick - a.wholeTick).slice(0, 10),
        pendingFluidUpdates: session.systems.fluids.serialize().updates.length }, null, 2));
      expect(session.tickCount).toBe(tickLimit);
    } finally { vi.restoreAllMocks(); }
  }, 20000);
});
