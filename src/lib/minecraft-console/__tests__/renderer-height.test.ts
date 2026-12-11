import { describe, expect, it } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { Java118World } from '@/lib/minecraft-switch/world-gen/java118-world';
import { chunkMeshFloor } from '../renderer';

describe('height-aware chunk mesh range',()=>{
  it('keeps generated ground in the mesh range while flying at y145 and beyond build height',()=>{
    const world=new Java118World('flight-regression',{flat:true}),chunk=world.loadChunk(0,0);
    for(const cameraY of [145,320,500]){
      const focusFloor=Math.floor(cameraY/16)*16-48;
      const floor=chunkMeshFloor(focusFloor,world.minY,chunk.heightMap)!;
      for(let z=0;z<16;z++)for(let x=0;x<16;x++){
        const top=chunk.heightMap[z*16+x];
        expect(top).toBeGreaterThanOrEqual(floor);
        expect(world.getBlock(x,top,z)).not.toBe(Block.Air);
      }
      expect(floor).toBe(63); // retains the surface without scanning -64..62
    }
  });

  it('uses the lowest real surface across a sloped chunk and still expands downward near caves',()=>{
    const heights=Int16Array.from([130,98,64,82]);
    expect(chunkMeshFloor(96,-64,heights)).toBe(63);
    expect(chunkMeshFloor(-32,-64,heights)).toBe(-32);
    expect(chunkMeshFloor(-100,-64,heights)).toBe(-64);
    expect(chunkMeshFloor(96,-64,Int16Array.from([-64,-30]))).toBe(-64);
  });

  it('skips empty End chunks and does not treat empty columns as low terrain',()=>{
    expect(chunkMeshFloor(96,0,new Int16Array(256).fill(-1))).toBeNull();
    expect(chunkMeshFloor(96,-64,new Int16Array(256).fill(-65))).toBeNull();
    const islandEdge=new Int16Array(256).fill(-1);islandEdge[25]=64;islandEdge[26]=70;
    expect(chunkMeshFloor(96,0,islandEdge)).toBe(63);
  });
});
