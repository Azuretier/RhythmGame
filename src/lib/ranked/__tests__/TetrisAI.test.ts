import { describe, expect, it, vi } from 'vitest';
import { AI_DIFFICULTIES, TetrisAIGame, type AIGameCallbacks } from '../TetrisAI';

describe('TetrisAIGame NEXT preview', () => {
  it('sends the upcoming pieces during play and advances the preview when the next piece spawns', () => {
    vi.useFakeTimers();
    const onBoardUpdate = vi.fn<AIGameCallbacks['onBoardUpdate']>();
    const onPlacement = vi.fn(() => onBoardUpdate.mock.calls.length);
    const game = new TetrisAIGame(42, { ...AI_DIFFICULTIES.easy, moveDelay: 70, mistakeRate: 0 }, {
      onBoardUpdate,
      onPlacement,
      onGarbage: vi.fn(),
      onGameOver: vi.fn(),
    });

    try {
      game.start();
      vi.advanceTimersToNextTimer();
      const firstPreview = onBoardUpdate.mock.calls[0][6];
      expect(firstPreview).toHaveLength(3);
      const previewAtSpawn = [...firstPreview];

      vi.advanceTimersByTime(2000);
      const firstPlacementUpdateCount = onPlacement.mock.results[0].value;
      const updatesThroughFirstLock = onBoardUpdate.mock.calls.slice(0, firstPlacementUpdateCount);
      expect(updatesThroughFirstLock.length).toBeGreaterThan(1);
      for (const update of updatesThroughFirstLock) {
        expect(update[6]).toEqual(previewAtSpawn);
      }

      const nextSpawn = onBoardUpdate.mock.calls[firstPlacementUpdateCount];
      expect(nextSpawn[4]).toBe(previewAtSpawn[0]);
      expect(nextSpawn[6]).toHaveLength(3);
      expect(nextSpawn[6].slice(0, 2)).toEqual(previewAtSpawn.slice(1));
      expect(firstPreview).toEqual(previewAtSpawn);
    } finally {
      game.stop();
      vi.useRealTimers();
    }
  });
});
