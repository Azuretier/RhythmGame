import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Block } from '@/types/minecraft-switch';
import { getConsoleMobDimensions } from '../mob-dimensions';
import { fitMobVisual, updateMobVisual } from '../renderer';
import { WorldEcosystem } from '../ecosystem';

function visual(){
  const group=new THREE.Group();
  // The runtime's quadruped body/head/leg geometry before hitbox fitting.
  for(const [x,y,z,w,h,d] of [[0,.65,0,.8,.6,1.15],[0,1,-.6,.5,.5,.5],[-.27,.22,-.35,.2,.45,.2],[.27,.22,.35,.2,.45,.2]]){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshLambertMaterial({color:0x765547}));mesh.position.set(x,y,z);group.add(mesh);
  }
  return group;
}
it('fits adult and baby visuals inside the actual selection bounds at every yaw and restores hurt color',()=>{
  for(const type of ['cow','pig','sheep','chicken','spider','zombie']){
    const group=visual(),size=getConsoleMobDimensions(type);fitMobVisual(group,type);
    const body=group.children[0] as THREE.Mesh<THREE.BoxGeometry,THREE.MeshLambertMaterial>,base=body.material.color.getHex();
    for(const baby of [false,true])for(const yaw of [0,Math.PI/4,Math.PI/2,Math.PI]){
      updateMobVisual(group,{id:'visual',type,x:0,y:0,z:0,yaw,hurt:false,baby});
      const bounds=new THREE.Box3().setFromObject(group),scale=baby?.5:1;
      expect(bounds.min.x).toBeGreaterThanOrEqual(-size.width*scale/2-1e-6);expect(bounds.max.x).toBeLessThanOrEqual(size.width*scale/2+1e-6);
      expect(bounds.min.z).toBeGreaterThanOrEqual(-size.width*scale/2-1e-6);expect(bounds.max.z).toBeLessThanOrEqual(size.width*scale/2+1e-6);
      expect(bounds.min.y).toBeGreaterThanOrEqual(-1e-6);expect(bounds.max.y).toBeLessThanOrEqual(size.height*scale+1e-6);
    }
    updateMobVisual(group,{id:'visual',type,x:0,y:0,z:0,yaw:0,hurt:true});expect(body.material.color.getHex()).not.toBe(base);
    updateMobVisual(group,{id:'visual',type,x:0,y:0,z:0,yaw:0,hurt:false});expect(body.material.color.getHex()).toBe(base);
    group.traverse(object=>{if(object instanceof THREE.Mesh){object.geometry.dispose();object.material.dispose();}});
  }
});

it('allows a ray aimed at the visible sideways cow head to damage that same entity',()=>{
  const group=visual();fitMobVisual(group,'cow');updateMobVisual(group,{id:'visual',type:'cow',x:0,y:65,z:-2,yaw:Math.PI/2,hurt:false});
  group.updateMatrixWorld(true);const head=group.children[1].getWorldPosition(new THREE.Vector3());
  const ecosystem=new WorldEcosystem({getBlock:(_x,y)=>y<65?Block.Grass:Block.Air,getHighestBlock:()=>64,isBlockLoaded:()=>true},{onDamage:vi.fn(),onDrop:vi.fn()});
  const cow=ecosystem.mobs.spawnMob('cow',0,65,-2);cow.rotation.yaw=90;
  expect(ecosystem.attack({x:head.x,y:head.y,z:0},{x:0,y:0,z:-1},1,'player-1')).toBe(true);expect(cow.health).toBe(9);
  group.traverse(object=>{if(object instanceof THREE.Mesh){object.geometry.dispose();object.material.dispose();}});
});
