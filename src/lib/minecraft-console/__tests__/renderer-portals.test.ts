import { expect, it } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { getBlockCollisionBoxes } from '@/lib/minecraft-switch/block-shapes';
import { renderBounds } from '../renderer';

it('renders visible portal surfaces in their saved orientation without giving them collision', () => {
  expect(renderBounds(Block.NetherPortal, 0)).toEqual([[0, 0, .375, 1, 1, .625]]);
  expect(renderBounds(Block.NetherPortal, 1)).toEqual([[.375, 0, 0, .625, 1, 1]]);
  expect(renderBounds(Block.EndPortal)).toEqual([[0, .75, 0, 1, .76, 1]]);
  expect(getBlockCollisionBoxes(Block.NetherPortal)).toEqual([]);
  expect(getBlockCollisionBoxes(Block.EndPortal)).toEqual([]);
});
