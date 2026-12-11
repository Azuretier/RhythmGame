import * as THREE from 'three';
import { Block } from '@/types/minecraft-switch';
import { BLOCK_FACE_TEXTURES, BLOCK_LIQUID, BLOCK_TRANSPARENT, createExpandedTextureAtlas, getTexUV } from '@/lib/minecraft-switch/texture-registry';
import type { Java118World } from '@/lib/minecraft-switch/world-gen/java118-world';
import type { ConsoleSettings } from './settings';
import { blockNames } from './catalog';
import { getBlockCollisionBoxes, isFullBlockShape, type BlockBox } from '@/lib/minecraft-switch/block-shapes';
import { getConsoleMobDimensions } from './mob-dimensions';

const FACES = [
  { n: [1,0,0], v: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]], tex: 'side', shade: .8 },
  { n: [-1,0,0], v: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]], tex: 'side', shade: .8 },
  { n: [0,1,0], v: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], tex: 'top', shade: 1 },
  { n: [0,-1,0], v: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]], tex: 'bottom', shade: .5 },
  { n: [0,0,1], v: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]], tex: 'side', shade: .7 },
  { n: [0,0,-1], v: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]], tex: 'side', shade: .7 },
] as const;

/** Retain every nonempty column's surface even when the camera flies far above it. */
export function chunkMeshFloor(focusFloor:number,minY:number,heightMap:ArrayLike<number>):number|null {
  let lowestSurface=Infinity;
  for(let i=0;i<heightMap.length;i++)if(heightMap[i]>=minY)lowestSurface=Math.min(lowestSurface,heightMap[i]);
  return Number.isFinite(lowestSurface)?Math.max(minY,Math.min(focusFloor,lowestSurface-1)):null;
}

export function renderBounds(id: number, state=0): readonly BlockBox[] {
  if(id===Block.NetherPortal)return state&1?[[.375,0,0,.625,1,1]]:[[0,0,.375,1,1,.625]];
  if(id===Block.EndPortal)return [[0,.75,0,1,.76,1]];
  const collision=getBlockCollisionBoxes(id,state);
  if(collision.length)return collision;
  const name = blockNames.get(id) ?? '';
  if (name.endsWith('_slab')) return [[0,0,0,1,.5,1]];
  if (name.endsWith('_stairs')) return [[0,0,0,1,.5,1],[0,.5,.5,1,1,1]];
  if (name.endsWith('_fence')) return [[.375,0,.375,.625,1.5,.625],[0,.4,.4375,1,.6,.5625],[0,.85,.4375,1,1.05,.5625]];
  if (name.includes('torch')) return [[.43,0,.43,.57,.7,.57]];
  if (name === 'bed') return [[0,0,0,1,.5625,1]];
  if (name.includes('door')) return [[0,0,0,1,1,.1875]];
  if (name === 'redstone_dust') return [[0,0,0,1,.03,1]];
  if (name === 'lever') return [[.35,0,.35,.65,.5,.65]];
  if (name === 'wheat' || name.includes('sapling') || name === 'tall_grass' || name === 'glow_berries') return [[.2,0,.2,.8,.65,.8]];
  if (name === 'pointed_dripstone') return [[.3,0,.3,.7,1,.7]];
  if (BLOCK_LIQUID.has(id)) return [[0,0,0,1,.88,1]];
  return [[0,0,0,1,1,1]];
}

export interface RenderPlayer { x: number; y: number; z: number; yaw: number; pitch: number; sneaking: boolean; thirdPerson: boolean }
export interface RenderDrop { id: string; x: number; y: number; z: number; item: string }
export interface RenderMob { id: string; type: string; x: number; y: number; z: number; yaw: number; hurt: boolean; baby?:boolean }

/** Keep the simplified model selectable, including its head, at every yaw. */
export function fitMobVisual(group:THREE.Group,type:string):void{
  const bounds=new THREE.Box3().setFromObject(group),center=bounds.getCenter(new THREE.Vector3());
  const size=getConsoleMobDimensions(type),extent=bounds.getSize(new THREE.Vector3());
  const horizontal=size.width/(Math.hypot(extent.x,extent.z)||1),vertical=size.height/(extent.y||1);
  for(const child of group.children){
    child.position.set((child.position.x-center.x)*horizontal,(child.position.y-bounds.min.y)*vertical,(child.position.z-center.z)*horizontal);
    if(child instanceof THREE.Mesh){child.geometry.scale(horizontal,vertical,horizontal);child.userData.baseColor=(child.material as THREE.MeshLambertMaterial).color.getHex();}
  }
}

export function updateMobVisual(group:THREE.Group,mob:RenderMob):void{
  group.position.set(mob.x,mob.y,mob.z);group.rotation.y=mob.yaw;group.scale.setScalar(mob.baby?.5:1);
  group.children.forEach(child=>{if(child instanceof THREE.Mesh){const material=child.material as THREE.MeshLambertMaterial;material.color.setHex(child.userData.baseColor);if(mob.hurt)material.color.lerp(new THREE.Color(0xff3333),.65);}});
}

/** Imperative GPU resources; React never owns individual voxels. */
export class VoxelRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly gpuName:string;
  readonly scene = new THREE.Scene();
  readonly cameras = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];
  private readonly texture: THREE.CanvasTexture;
  private readonly opaque: THREE.MeshLambertMaterial;
  private readonly water: THREE.MeshLambertMaterial;
  private readonly portal: THREE.MeshBasicMaterial;
  private readonly chunks = new Map<string, THREE.Group>();
  private readonly queue = new Set<string>();
  private readonly boundsCache = new Map<string, readonly BlockBox[]>();
  private readonly outlines: THREE.LineSegments[] = [];
  private readonly entities = new Map<string, THREE.Group>();
  private readonly hands = [new THREE.Group(),new THREE.Group()];
  private readonly heldNames = ['', ''];
  private readonly sunlight = new THREE.DirectionalLight(0xfff4dd, 1.5);
  private readonly ambient = new THREE.HemisphereLight(0xc3e5ff, 0x62533b, 1.4);
  private readonly lamps: THREE.PointLight[] = [];
  private readonly observer: ResizeObserver;
  private settings: ConsoleSettings;
  private disposed = false;
  private width = 1;
  private height = 1;
  private floorY = -64;
  meshTimeMs = 0;
  maxMeshTimeMs = 0;
  triangles = 0;

  constructor(readonly host: HTMLElement, readonly world: Java118World, settings: ConsoleSettings) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    const gl=this.renderer.getContext(),gpuInfo=gl.getExtension('WEBGL_debug_renderer_info');
    this.gpuName=String(gpuInfo?gl.getParameter(gpuInfo.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER));
    this.renderer.domElement.setAttribute('aria-label', 'Minecraft 3D ワールド');
    this.renderer.domElement.tabIndex = 0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);
    this.texture = new THREE.CanvasTexture(createExpandedTextureAtlas());
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.opaque = new THREE.MeshLambertMaterial({ map: this.texture, vertexColors: true, alphaTest: .4 });
    this.water = new THREE.MeshLambertMaterial({ map: this.texture, vertexColors: true, transparent: true, opacity: .7, depthWrite: false, side: THREE.DoubleSide });
    this.portal = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .82, depthWrite: false, side: THREE.DoubleSide });
    this.scene.add(this.ambient, this.sunlight);
    this.cameras.forEach((camera,i)=>{camera.add(this.hands[i]);this.scene.add(camera);});
    this.sunlight.position.set(70,120,45);
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffb960, 0, 14, 1.5); this.lamps.push(l); this.scene.add(l); }
    for (let i = 0; i < 2; i++) {
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006,1.006,1.006)), new THREE.LineBasicMaterial({ color: 0x151515 }));
      outline.visible = false; this.outlines.push(outline); this.scene.add(outline);
    }
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.applySettings(settings);
    this.resize();
  }

  applySettings(settings: ConsoleSettings) {
    this.settings = settings;
    this.renderer.setPixelRatio(settings.quality === 'fancy' ? Math.min(devicePixelRatio, 1.75) : .75);
    for (const c of this.cameras) { c.fov = settings.fov; c.near = .04; c.far = settings.renderDistance * 24 + 48; c.updateProjectionMatrix(); }
    this.resize();
  }
  private resize() {
    this.width = Math.max(1, this.host.clientWidth); this.height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(this.width, this.height);
  }
  invalidate(keys: string[]) { keys.forEach(k => this.queue.add(k)); }
  setFocus(y:number){const floor=Math.max(this.world.minY,Math.floor(y/16)*16-48);if(floor!==this.floorY){this.floorY=floor;this.invalidate(this.world.getLoadedChunkKeys());}}
  private removeChunk(key: string) {
    const group = this.chunks.get(key);
    if (!group) return;
    group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.scene.remove(group); this.chunks.delete(key);
  }
  updateMeshes() {
    for (const key of this.chunks.keys()) { const [cx,cz] = key.split(',').map(Number); if (!this.world.hasChunk(cx,cz)) this.removeChunk(key); }
    const key = this.queue.values().next().value as string | undefined;
    if (key === undefined) return;
    this.queue.delete(key);
    const [cx, cz] = key.split(',').map(Number);
    const chunk = this.world.getChunk(cx,cz);
    if (!chunk) return;
    const started = performance.now();
    this.removeChunk(key);
    const meshFloor=chunkMeshFloor(this.floorY,this.world.minY,chunk.heightMap);
    if(meshFloor===null)return;
    const arrays = [0,1,2].map(() => ({ p: [] as number[], n: [] as number[], uv: [] as number[], c: [] as number[], indices: [] as number[] }));
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = cx*16+x, wz=cz*16+z;
      for (let y = meshFloor; y <= Math.min(this.world.maxY-1,chunk.heightMap[z*16+x]); y++) {
        const id = chunk.blocks[(y-this.world.minY)*256+z*16+x];
        if (!id) continue;
        const state=this.world.getBlockState(wx,y,wz),shapeKey=`${id}:${state}`;
        let bounds=this.boundsCache.get(shapeKey);if(!bounds){bounds=renderBounds(id,state);this.boundsCache.set(shapeKey,bounds);}
        const special = bounds.length > 1 || bounds[0].some((n,i) => n !== (i<3 ? 0:1));
        const isPortal=id===Block.NetherPortal||id===Block.EndPortal;
        const a = arrays[isPortal?2:BLOCK_LIQUID.has(id) || id === Block.Glass ? 1 : 0];
        const tex = BLOCK_FACE_TEXTURES[id] ?? BLOCK_FACE_TEXTURES[Block.Stone];
        for (const b of bounds) for (const face of FACES) {
          const neighbor = this.world.getBlock(wx+face.n[0],y+face.n[1],wz+face.n[2]);
          if (!special && neighbor && ((!BLOCK_TRANSPARENT.has(neighbor)&&isFullBlockShape(neighbor,this.world.getBlockState(wx+face.n[0],y+face.n[1],wz+face.n[2]))) || neighbor === id)) continue;
          if (BLOCK_LIQUID.has(id)) {
            const waterFamily=(value:number)=>value===Block.Water||value===Block.StillWater;
            if(BLOCK_LIQUID.has(neighbor)&&waterFamily(neighbor)===waterFamily(id))continue;
            if(neighbor&&!BLOCK_TRANSPARENT.has(neighbor)&&isFullBlockShape(neighbor))continue;
          }
          const uv = getTexUV(tex[face.tex]);
          const base = a.p.length/3;
          const exposed=y >= chunk.heightMap[z*16+x]-2;
          const blockLight=exposed?0:this.world.getBlockLight(wx+face.n[0],y+face.n[1],wz+face.n[2])/15;
          const sky = Math.max(exposed ? 1 : .13,blockLight);
          const tint = face.shade*sky;
          for (const vertex of face.v) {
            a.p.push(wx+b[0]+vertex[0]*(b[3]-b[0]), y+b[1]+vertex[1]*(b[4]-b[1]), wz+b[2]+vertex[2]*(b[5]-b[2]));
            a.n.push(...face.n);
            if(isPortal){if(id===Block.NetherPortal)a.c.push(.55,.05,1);else a.c.push(.03,.25,.22);}else a.c.push(tint,tint,tint);
          }
          a.uv.push(uv.u0,uv.v0, uv.u1,uv.v0, uv.u1,uv.v1, uv.u0,uv.v1);
          a.indices.push(base,base+1,base+2,base,base+2,base+3);
        }
      }
    }
    const group = new THREE.Group();
    arrays.forEach((a,i) => {
      if (!a.p.length) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(a.p,3));
      geometry.setAttribute('normal',new THREE.Float32BufferAttribute(a.n,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(a.uv,2));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(a.c,3));
      geometry.setIndex(a.indices); geometry.computeBoundingSphere();
      group.add(new THREE.Mesh(geometry,i===0?this.opaque:i===1?this.water:this.portal));
    });
    this.scene.add(group); this.chunks.set(key,group);
    this.meshTimeMs = performance.now()-started; this.maxMeshTimeMs = Math.max(this.maxMeshTimeMs,this.meshTimeMs);
  }
  setTarget(player: number, target: {x:number;y:number;z:number}|null) {
    const o = this.outlines[player]; o.visible = !!target;o.userData.targetVisible=!!target;
    if (target) o.position.set(target.x+.5,target.y+.5,target.z+.5);
  }
  updateLights(points: {x:number;y:number;z:number}[]) {
    this.lamps.forEach((l,i) => { l.intensity=points[i]?12:0; if(points[i]) l.position.set(points[i].x+.5,points[i].y+.75,points[i].z+.5); });
  }
  setHeldItem(index:number,item:string|null){
    const name=item??'hand';if(this.heldNames[index]===name)return;this.heldNames[index]=name;
    const hand=this.hands[index];hand.children.forEach(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();(o.material as THREE.Material).dispose();}});hand.clear();
    const add=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshBasicMaterial({color}));mesh.position.set(x,y,z);hand.add(mesh);};
    add(.4,-.35,-.6,.13,.3,.15,0xc78c62);
    if(item){if(/pickaxe|axe|sword|shovel/.test(item)){add(.42,-.2,-.65,.04,.34,.04,0x9f713f);add(.42,-.03,-.65,item.includes('shovel')?.08:.23,.08,.045,item.startsWith('diamond')?0x50d6d0:item.startsWith('iron')?0xc9ced0:item.startsWith('wood')?0xa9834f:0x989c9d);}else add(.38,-.25,-.67,.19,.19,.19,0x9b8154);}
    hand.rotation.set(-.15,0,-.15);
  }
  updateEntities(drops: RenderDrop[], mobs: RenderMob[], time: number) {
    const keep = new Set<string>();
    const box = (group: THREE.Group,x:number,y:number,z:number,w:number,h:number,d:number,color:number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshLambertMaterial({color})); mesh.position.set(x,y,z);group.add(mesh);
    };
    for (const d of drops) {
      keep.add(d.id); let group=this.entities.get(d.id);
      if (!group) { group=new THREE.Group();box(group,0,0,0,.22,.22,.22,0xd9bd88);this.scene.add(group);this.entities.set(d.id,group); }
      group.position.set(d.x,d.y+.15+Math.sin(time*2)*.08,d.z);group.rotation.y=time;
    }
    for (const m of mobs) {
      keep.add(m.id); let group=this.entities.get(m.id);
      if (!group) {
        group=new THREE.Group();
        const hostile=/zombie|skeleton|creeper/.test(m.type);
        if (hostile) {
          box(group,0,1.52,0,.5,.5,.5,m.type==='skeleton'?0xccccbb:0x689843);
          box(group,0,.95,0,.5,.65,.3,m.type==='zombie'?0x327986:0x779753);
          for(const sign of [-1,1]) {box(group,sign*.15,.3,0,.22,.6,.25,0x3b4678);box(group,sign*.4,1.05,-.2,.2,.55,.22,0x689843);}
        } else if(m.type==='spider'){
          box(group,0,.4,0,.9,.5,1.1,0x3e332f);box(group,0,.45,-.7,.6,.4,.5,0x382c2a);
          for(const side of [-1,1])for(let j=0;j<4;j++)box(group,side*.65,.3,(j-1.5)*.25,.6,.09,.09,0x302724);
        } else if(m.type==='chicken'){
          box(group,0,.42,0,.42,.5,.55,0xeee6d6);box(group,0,.75,-.25,.3,.35,.3,0xf7f0df);box(group,0,.72,-.45,.22,.1,.2,0xffc348);
          box(group,-.12,.1,0,.08,.2,.08,0xc39850);box(group,.12,.1,0,.08,.2,.08,0xc39850);
        } else {
          const color=m.type==='pig'?0xf1a6a0:m.type==='sheep'?0xe8e2d3:0x765547;
          box(group,0,.65,0,.8,.6,1.15,color);box(group,0,1,-.6,.5,.5,.5,color);
          for (const x of [-.27,.27]) for(const z of [-.35,.35]) box(group,x,.22,z,.2,.45,.2,0x52433a);
        }
        box(group,-.13,hostile?1.58:1.08,-(hostile?.26:.86),.07,.07,.015,0x161920);
        box(group,.13,hostile?1.58:1.08,-(hostile?.26:.86),.07,.07,.015,0x161920);
        fitMobVisual(group,m.type);
        this.scene.add(group);this.entities.set(m.id,group);
      }
      updateMobVisual(group,m);
    }
    for(const [id,group] of this.entities) if(!keep.has(id)) {
      group.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();(o.material as THREE.Material).dispose();}});this.scene.remove(group);this.entities.delete(id);
    }
  }
  render(players: RenderPlayer[], dayTime: number, raining: boolean) {
    if(this.disposed) return;
    const day = Math.max(.07,Math.min(1,Math.cos((dayTime-6000)/24000*Math.PI*2)*2+.4));
    const sky=new THREE.Color(0x8fc9ed).multiplyScalar(day*(raining?.65:1));
    this.scene.background=sky; this.scene.fog=new THREE.Fog(sky,this.settings.renderDistance*9,this.settings.renderDistance*16+10);
    this.ambient.intensity=.17+day*1.2;this.sunlight.intensity=day*1.5;
    this.renderer.setScissorTest(true);
    players.forEach((p,i)=>{
      const height=this.height/players.length, y=this.height-height*(i+1);
      const camera=this.cameras[i];camera.aspect=this.width/height;camera.updateProjectionMatrix();
      this.hands.forEach((hand,j)=>{hand.visible=j===i&&!p.thirdPerson;});
      camera.rotation.order='YXZ';camera.rotation.set(p.pitch,p.yaw,0);
      camera.position.set(p.x,p.y+(p.sneaking?1.5:1.62),p.z);
      if(p.thirdPerson) camera.translateZ(3);
      this.outlines.forEach((o,j)=>{o.visible = j===i && o.userData.targetVisible === true;});
      this.renderer.setViewport(0,y,this.width,height);this.renderer.setScissor(0,y,this.width,height);
      this.renderer.render(this.scene,camera);
    });
    this.renderer.setScissorTest(false);this.triangles=this.renderer.info.render.triangles;
  }
  getStats(){return {chunks:this.chunks.size,queued:this.queue.size,geometries:this.renderer.info.memory.geometries,textures:this.renderer.info.memory.textures,triangles:this.triangles,maxMeshMs:this.maxMeshTimeMs};}
  dispose() {
    this.disposed=true;this.observer.disconnect();
    for(const key of this.chunks.keys())this.removeChunk(key);
    for(const group of this.entities.values())group.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();(o.material as THREE.Material).dispose();}});
    this.outlines.forEach(o=>{o.geometry.dispose();(o.material as THREE.Material).dispose();});
    this.hands.forEach(h=>h.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();(o.material as THREE.Material).dispose();}}));
    this.opaque.dispose();this.water.dispose();this.portal.dispose();this.texture.dispose();this.renderer.dispose();this.renderer.forceContextLoss();this.renderer.domElement.remove();
  }
}
