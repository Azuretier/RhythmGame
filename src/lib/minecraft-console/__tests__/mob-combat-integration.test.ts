import { expect, it, vi } from 'vitest';
import { Block } from '@/types/minecraft-switch';
import { WorldEcosystem } from '../ecosystem';
import { ConsoleSession, NO_INPUT } from '../session';
import { createConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';

it('moves an attacked cow away from the player during its panic ticks',()=>{
  const ecosystem=new WorldEcosystem({getBlock:(_x,y)=>y<65?Block.Grass:Block.Air,getHighestBlock:()=>64,isBlockLoaded:()=>true,getBlockLight:()=>15},{onDamage:vi.fn(),onDrop:vi.fn()});
  const cow=ecosystem.mobs.spawnMob('cow',0,65,-2);cow.onGround=true;
  ecosystem.attack({x:0,y:66,z:0},{x:0,y:0,z:-1},1,'player-1');
  for(let i=0;i<15;i++)ecosystem.tick([{id:'player-1',x:0,y:65,z:0,yaw:0,pitch:0,health:20,dead:false,gameMode:'survival',dimension:'overworld'}],18000,'normal');
  expect(cow.position.z).toBeLessThan(-2.5);
});

it('hits an adult cow on a one-block step with ordinary session attack inputs and eventually produces meat',()=>{
  const session=new ConsoleSession(createConsoleWorld({name:'Cow input fixture',seed:'cow-step',mode:'survival',difficulty:'normal',settings:{flat:true}},'cow-step',1));
  const p=session.players[0];p.physics.teleport(.5,65,.5);
  for(let x=-2;x<=2;x++)for(let z=-4;z<=-1;z++)session.world.setBlock(x,65,z,Block.Grass);
  // A real back wall keeps the frightened animal within melee range while the
  // separate open-ground regression verifies that panic itself moves it.
  for(let x=-2;x<=2;x++)for(let y=66;y<=68;y++)session.world.setBlock(x,y,-3,Block.Stone);
  const cow=session.ecosystem.mobs.spawnMob('cow',.5,66,-1.5);cow.onGround=true;
  session.setOverlay('playing');
  const idle={...NO_INPUT,mine:false,use:false};
  for(let attack=0;attack<12&&cow.alive;attack++){
    const eye=p.physics.getEyePosition(),dx=cow.position.x-eye.x,dz=cow.position.z-eye.z,dy=cow.position.y+.65-eye.y;
    p.physics.setRotation(Math.atan2(-dx,-dz),Math.atan2(dy,Math.hypot(dx,dz)));
    session.tick([idle]);session.tick([{...idle,mine:true}]);
    for(let t=0;t<11;t++)session.tick([idle]);
  }
  expect(cow.health).toBe(0);
  expect(session.drops.some(drop=>drop.stack.item==='raw_beef')).toBe(true);
});
