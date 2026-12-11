import { blockItems } from './catalog';
import { BLOCK_FACE_TEXTURES } from '@/lib/minecraft-switch/tex-block-faces';
import { ATLAS_COLS, TILE } from '@/lib/minecraft-switch/tex-constants';
import { createExpandedTextureAtlas } from '@/lib/minecraft-switch/tex-atlas-assembly';

let atlas: HTMLCanvasElement | null = null;
const icons = new Map<string, string>();
/** Cached CPU-only isometric item thumbnails using the existing original atlas.
 * No per-slot WebGL context, external texture pack, animation loop or GPU resource. */
export function blockIcon(item: string): string | null {
  const block = blockItems.get(item), faces = block !== undefined ? BLOCK_FACE_TEXTURES[block] : undefined;
  if (!faces || typeof document === 'undefined') return null;
  if (icons.has(item)) return icons.get(item)!;
  atlas ??= createExpandedTextureAtlas();
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d'); if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  const face = (index: number, transform: number[], shade = 0) => {
    ctx.save(); ctx.setTransform(...transform as [number, number, number, number, number, number]);
    ctx.drawImage(atlas!, (index % ATLAS_COLS) * TILE, Math.floor(index / ATLAS_COLS) * TILE, TILE, TILE, 0, 0, TILE, TILE);
    if (shade) { ctx.fillStyle = `rgba(0,0,0,${shade})`; ctx.fillRect(0, 0, TILE, TILE); } ctx.restore();
  };
  const height = item.includes('slab') ? .42 : item.includes('carpet') || item.includes('pressure_plate') ? .08 : .85;
  const y = 30 - TILE * height - 7;
  face(faces.top, [.875, .44, -.875, .44, 16, y]);
  face(faces.side, [.875, .44, 0, height, 2, y + 7], .08);
  face(faces.side, [.875, -.44, 0, height, 16, y + 14], .3);
  const result = canvas.toDataURL(); icons.set(item, result); return result;
}
