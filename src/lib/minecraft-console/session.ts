import { Block, type BlockId, type InventorySlot, type DamageSource } from '@/types/minecraft-switch';
import { Java118World, type RuntimeDimension } from '@/lib/minecraft-switch/world-gen/java118-world';
import { PlayerPhysics, type PhysicsInput } from '@/lib/minecraft-switch/physics';
import { InventoryManager, getMaxStackSize } from '@/lib/minecraft-switch/inventory';
import { SurvivalManager, FOOD_VALUES, type SurvivalState } from '@/lib/minecraft-switch/survival';
import { raycastBlock, getAdjacentPosition, getBreakTime, getBlockDrops, canPlaceBlock, type RaycastHit } from '@/lib/minecraft-switch/block-interaction';
import { TileEntityManager, ChestTileEntity, FurnaceTileEntity, createTileEntity, type TileEntity } from '@/lib/minecraft-switch/tile-entities';
import { browserWorldStore, type ConsoleWorldSave, type ConsolePlayerSave } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { getCraftingEngine } from '@/lib/minecraft-switch/crafting/crafting-engine';
import { blockItems, blockNames } from './catalog';
import { clickSlot, sameStack } from './slot-transfer';
import { acceptsSlot, validAddress, readSlot, writeSlot, quickMove, swapHotbar, type ContainerKind, type SlotAddress } from './container-actions';
import { ConsoleWorldSystems, type WorldSystemsSnapshot } from './world-systems';
import { WorldEcosystem } from './ecosystem';
import { calculateMeleeDamage, getAttackCooldownDamageMultiplier, getAttackCooldownProgress } from '@/lib/minecraft-switch/combat';
import { getBlockCollisionBoxes } from '@/lib/minecraft-switch/block-shapes';
import { collapseBrokenPortal, detectNetherFrame, igniteNetherPortal, tryActivateEndPortal, validateNetherPortal } from './portals';
import { prepareDimensionTravel } from './dimension-travel';

export const NO_INPUT: PhysicsInput = { forward:false,backward:false,left:false,right:false,jump:false,sneak:false,sprint:false,flyToggle:false };
export type GameOverlay = 'playing'|'pause'|'inventory'|'crafting'|'table'|'chest'|'furnace'|'death'|'settings';
export interface PlayerControls extends PhysicsInput {mine:boolean;use:boolean}
export interface WorldDrop {id:string;kind:'drop';x:number;y:number;z:number;vy:number;stack:InventorySlot;age:number;delay:number}
export interface SessionPlayer {
  id:string;physics:PlayerPhysics;inventory:InventoryManager;survival:SurvivalManager;experience:number;
  spawn:{x:number;y:number;z:number};target:RaycastHit|null;miningKey:string;miningTicks:number;miningProgress:number;
  thirdPerson:boolean;useLatch:boolean;mineLatch:boolean;attackTicks:number;fireTicks:number;dead:boolean;
}

/** Game state advances exactly once per 50 ms simulation tick, independently of React/rendering. */
export class ConsoleSession {
  readonly dimension:RuntimeDimension;
  readonly world:Java118World;
  readonly tiles = new TileEntityManager();
  readonly systems:ConsoleWorldSystems;
  readonly ecosystem:WorldEcosystem;
  readonly players:SessionPlayer[]=[];
  private dormantPlayers:ConsolePlayerSave[]=[];
  readonly drops:WorldDrop[]=[];
  readonly lightPositions = new Map<string,{x:number;y:number;z:number}>();
  overlay:GameOverlay='pause';
  overlayPlayer=0;
  openTile:TileEntity|null=null;
  cursor:InventorySlot|null=null;
  grid:(InventorySlot|null)[]=Array(9).fill(null);
  saveStatus:'idle'|'saving'|'saved'|'error'='idle';
  saveError='';
  message='';
  time:number;
  tickCount=0;
  generationMs=0;
  maxGenerationMs=0;
  private loadingQueue:[number,number][]=[];
  private savePromise:Promise<void>|null=null;
  private saveAgain=false;
  private dropSequence=0;
  private revision=0;
  private savedRevision=0;
  private travelPromise:Promise<void>|null=null;
  private transitioned=false;
  private exitPromise:Promise<void>|null=null;
  private exited=false;
  private portalCooldown=0;
  private readonly portalDwell=new Map<string,number>();
  onChange:()=>void=()=>{};
  onSound:(type:'break'|'place'|'hurt'|'craft'|'eat')=>void=()=>{};
  /** Set by the UI. Resolve after replacing this session; persistence already completed. */
  onTravel:((saved:ConsoleWorldSave)=>Promise<void>)|null=null;

  constructor(readonly saved:ConsoleWorldSave) {
    this.dimension=saved.players[0].dimension;
    const edits=this.dimension==='overworld'?saved.edits:saved.dimensionEdits?.[this.dimension]??[];
    this.world=new Java118World(saved.seed,{flat:saved.settings.flat,edits,dimension:this.dimension});
    const systemData=saved.pendingUpdates.find(d=>d.kind==='systems'&&this.ownsRecord(d));
    this.systems=new ConsoleWorldSystems(this.world,systemData?.data as WorldSystemsSnapshot|undefined);
    const cooldown=saved.pendingUpdates.find(d=>d.kind==='portal_cooldown'&&this.ownsRecord(d));
    this.portalCooldown=Number.isFinite(cooldown?.ticks)?Math.max(0,Number(cooldown?.ticks)):0;
    this.ecosystem=new WorldEcosystem(this.world,{
      onDrop:(item,count,pos)=>this.drop({item,count},pos.x,pos.y+.3,pos.z,0),
      onDamage:(id,amount,source)=>{const p=this.players.find(p=>p.id===id);if(p)this.damage(p,amount,source);},
      onExperience:(amount,pos)=>{const p=this.players.find(p=>Math.hypot(p.physics.x-pos.x,p.physics.z-pos.z)<16);if(p)p.experience+=amount;},
      onExplosion:(pos,power)=>{
        for(let x=Math.floor(pos.x-power);x<=pos.x+power;x++)for(let y=Math.floor(pos.y-power);y<=pos.y+power;y++)for(let z=Math.floor(pos.z-power);z<=pos.z+power;z++){
          const id=this.world.getBlock(x,y,z);if(Math.hypot(x+.5-pos.x,y+.5-pos.y,z+.5-pos.z)>power||id===Block.Bedrock||id===Block.Obsidian||this.tiles.hasTileEntity(x,y,z))continue;
          if(this.world.setBlock(x,y,z,Block.Air))this.systems.onBlockChanged(x,y,z,id);
        }
      },
    });
    this.ecosystem.restore(saved.entities.filter(e=>e.kind!=='drop'&&this.ownsRecord(e)));
    this.time=saved.time;
    this.tiles.deserialize(saved.facilities.filter(entry=>this.ownsRecord(entry)),createTileEntity);
    for(const data of saved.entities)if(data.kind==='drop'&&this.ownsRecord(data))this.drops.push(structuredClone(data) as unknown as WorldDrop);
    this.dropSequence=this.drops.length;
    const spawn=saved.players[0].position??(this.dimension==='overworld'?saved.players[0].spawnPoint:null)??this.world.findSpawnPoint();
    this.dormantPlayers=structuredClone(saved.players.slice(1));
    this.players.push(this.restorePlayer(saved.players[0],spawn,0));
    for(const [key,id] of edits)if(id===Block.Torch||id===Block.Glowstone||id===Block.Lava||id===Block.StillLava){const [x,y,z]=key.split(',').map(Number);this.lightPositions.set(key,{x,y,z});}
    if(this.players[0].dead)this.overlay='death';
    this.stream(3);
  }
  private ownsRecord(record:Record<string,unknown>){return (record.dimension??'overworld')===this.dimension;}
  private loadNeighborhood(position:{x:number;z:number}) {
    const cx=Math.floor(position.x/16),cz=Math.floor(position.z/16);
    for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++)this.world.loadChunk(cx+x,cz+z);
  }
  private positionClear(position:{x:number;y:number;z:number}) {
    const {x,y,z}=position;
    for(let bx=Math.floor(x-.3);bx<=Math.floor(x+.3);bx++)for(let by=Math.floor(y)-1;by<=Math.floor(y+1.8);by++)for(let bz=Math.floor(z-.3);bz<=Math.floor(z+.3);bz++) {
      if(by>=this.world.minY&&by<this.world.maxY&&!this.world.isBlockLoaded(bx,by,bz))return false;
      for(const box of getBlockCollisionBoxes(this.world.getBlock(bx,by,bz),this.world.getBlockState(bx,by,bz)))if(x+.3>bx+box[0]&&x-.3<bx+box[3]&&y+1.8>by+box[1]&&y<by+box[4]&&z+.3>bz+box[2]&&z-.3<bz+box[5])return false;
    }
    return true;
  }
  private restorePlayer(data:ConsolePlayerSave|undefined,fallback:{x:number;y:number;z:number},index:number):SessionPlayer {
    let position=data?.dimension===this.dimension&&data.position?data.position:fallback;
    this.loadNeighborhood(position);
    if(!this.positionClear(position))position=this.world.findSafeSpawnNear(fallback.x,fallback.z);
    const physics=new PlayerPhysics(this.world,{creativeMode:this.saved.mode==='creative'});
    physics.teleport(position.x,position.y,position.z);
    if(data?.position){physics.setRotation(data.position.yaw,data.position.pitch);}
    if(data?.velocity&&position===data.position){physics.vx=data.velocity.x;physics.vy=data.velocity.y;physics.vz=data.velocity.z;}
    physics.isFlying=this.saved.mode==='creative'&&(data?.flying??false);physics.airSupply=data?.airSupply??300;
    const inventory=new InventoryManager();if(data)inventory.deserialize(data.inventory);
    const survival=new SurvivalManager({difficulty:this.saved.difficulty,gameMode:this.saved.mode});
    if(data?.survival)survival.deserialize(data.survival as unknown as SurvivalState);
    else if(data){survival.health=data.health;survival.hunger=data.hunger;survival.saturation=data.saturation;survival.exhaustion=data.exhaustion??0;survival.invulnerabilityTicks=data.invulnerabilityTicks??0;}
    return {id:data?.id??`player-${index+1}`,physics,inventory,survival,experience:data?.experience??0,spawn:data?.spawnPoint??fallback,target:null,miningKey:'',miningTicks:0,miningProgress:0,thirdPerson:false,useLatch:index>0,mineLatch:index>0,attackTicks:100,fireTicks:data?.fireTicks??0,dead:data?.dead??survival.health<=0};
  }
  get active(){return this.players[this.overlayPlayer];}
  joinLocalPlayer(){
    if(this.players.length>=2||this.isBusy)return;
    const first=this.players[0],data=this.dormantPlayers.shift();
    try{this.players.push(this.restorePlayer(data,{x:first.physics.x+1,y:first.physics.y,z:first.physics.z},1));}
    catch(error){if(data)this.dormantPlayers.unshift(data);this.message=error instanceof Error?error.message:String(error);this.onChange();return;}
    if(this.players[1].dead)this.setOverlay('death',1);
    this.changed();
  }
  leaveLocalPlayer(){
    if(this.players.length<2||this.isBusy)return;
    this.setOverlay('pause',0);const second=this.snapshot().players[1];this.dormantPlayers=[second];this.players.pop();this.changed();
  }
  get dirty(){return this.revision!==this.savedRevision;}
  get isTraveling(){return this.travelPromise!==null||this.transitioned;}
  get isExiting(){return this.exitPromise!==null||this.exited;}
  get isBusy(){return this.isTraveling||this.isExiting;}
  changed(){this.revision++;this.onChange();}
  setOverlay(overlay:GameOverlay,player=0) {
    if(this.isBusy&&overlay!=='pause')return;
    if(this.overlay==='inventory'||this.overlay==='crafting'||this.overlay==='table'||this.overlay==='chest'||this.overlay==='furnace')this.returnTransientItems();
    this.overlay=overlay;this.overlayPlayer=player;
    for(const p of this.players){p.miningKey='';p.miningTicks=0;p.miningProgress=0;p.survival.cancelEating();p.useLatch=true;p.mineLatch=true;}
    if(overlay!=='furnace'&&overlay!=='chest')this.openTile=null;
    this.onChange();
  }
  returnTransientItems(){
    const p=this.active;
    for(const stack of [this.cursor,...this.grid])if(stack){const remaining=p.inventory.addStack(stack);if(remaining)this.drop({...stack,count:remaining},p.physics.x,p.physics.y+1,p.physics.z);}
    this.cursor=null;this.grid=Array(9).fill(null);this.changed();
  }
  direction(p:SessionPlayer){const cp=Math.cos(p.physics.pitch);return {x:-Math.sin(p.physics.yaw)*cp,y:Math.sin(p.physics.pitch),z:-Math.cos(p.physics.yaw)*cp};}
  stream(radius:number) {
    const wanted=new Map<string,[number,number]>();
    for(const p of this.players){const cx=Math.floor(p.physics.x/16),cz=Math.floor(p.physics.z/16);
      for(let d=0;d<=radius;d++)for(let x=-d;x<=d;x++)for(let z=-d;z<=d;z++)if(Math.max(Math.abs(x),Math.abs(z))===d)wanted.set(`${cx+x},${cz+z}`,[cx+x,cz+z]);}
    this.loadingQueue=[...wanted.entries()].filter(([,c])=>!this.world.hasChunk(...c)).map(([,c])=>c);
    for(const key of this.world.getLoadedChunkKeys())if(!wanted.has(key)){const [cx,cz]=key.split(',').map(Number);this.world.unloadChunk(cx,cz);}
  }
  generateNext(){
    const next=this.loadingQueue.shift();if(!next)return;
    const start=performance.now();this.world.loadChunk(...next);this.generationMs=performance.now()-start;this.maxGenerationMs=Math.max(this.maxGenerationMs,this.generationMs);
  }
  tick(controls:PlayerControls[]) {
    if(this.overlay!=='playing'||this.isBusy)return;
    if(this.portalCooldown>0)this.portalCooldown--;
    this.tickCount++;this.time=(this.time+1)%24000;this.revision++;
    this.saved.weather.remainingTicks=Math.max(0,this.saved.weather.remainingTicks-1);
    if(!this.saved.weather.remainingTicks){this.saved.weather.type=this.saved.weather.type==='clear'?'rain':'clear';this.saved.weather.remainingTicks=12000;}
    for(let i=0;i<this.players.length;i++){
      const p=this.players[i],input=controls[i]??{...NO_INPUT,mine:false,use:false};
      if(p.dead)continue;
      const prev={x:p.physics.x,y:p.physics.y,z:p.physics.z,onGround:p.physics.isOnGround};
      p.physics.update(.05,{...input,sprint:input.sprint&&p.survival.canSprint()});
      const eating=p.survival.isEating?p.survival.eatingItem:null;
      if(!input.use||p.inventory.getHeldItem()?.item!==eating)p.survival.cancelEating();
      const consuming=p.survival.isEating;
      p.survival.tick();
      if(consuming&&!p.survival.isEating){if(this.saved.mode!=='creative'){p.inventory.removeItem(p.inventory.getHotbarSlot(),1);const remainder=eating?.endsWith('stew')||eating==='beetroot_soup'?'bowl':eating==='honey_bottle'?'glass_bottle':null;if(remainder&&p.inventory.addItem(remainder,1))this.drop({item:remainder,count:1},p.physics.x,p.physics.y+1,p.physics.z);}this.onSound('eat');}
      p.attackTicks++;
      const fall=p.physics.consumeFallDamage();if(fall)this.damage(p,fall,'fall');
      if(p.physics.isInLava){this.damage(p,4,'lava');p.fireTicks=300;}
      if(p.physics.isInWater)p.fireTicks=0;
      if(p.fireTicks>0){p.fireTicks--;if(p.fireTicks%20===0)this.damage(p,1,'fire');}
      if(p.physics.isSubmerged()&&p.physics.airSupply<=0&&this.tickCount%20===0)this.damage(p,2,'drowning');
      if(p.physics.y < this.world.minY-64)this.damage(p,4,'void');
      const distance=Math.hypot(p.physics.x-prev.x,p.physics.z-prev.z);
      if(input.sprint||p.physics.isInWater)p.survival.addExhaustion(distance*(input.sprint?.1:.01));
      if(input.jump&&p.physics.vy>0&&prev.onGround&&!p.physics.isFlying)p.survival.addExhaustion(input.sprint?.2:.05);
      const eye=p.physics.getEyePosition(),direction=this.direction(p);
      p.target=raycastBlock([eye.x,eye.y,eye.z],[direction.x,direction.y,direction.z],this.saved.mode==='creative'?5:4.5,this.world);
      if(!input.mine)p.mineLatch=false;
      if(!input.use){p.useLatch=false;p.survival.cancelEating();}
      if(input.mine&&!p.mineLatch)this.mine(p);
      else{p.miningKey='';p.miningTicks=0;p.miningProgress=0;}
      if(input.use&&!p.useLatch){p.useLatch=true;this.use(i);}
      if(p.survival.isDead())this.die(i);
      if(!p.dead)this.checkPortal(p);
      if(this.isBusy)return;
    }
    // Loaded facilities tick in simulation time. Unloaded ones retain remaining progress.
    for(const tile of this.tiles.getAll())if(this.world.hasChunk(Math.floor(tile.x/16),Math.floor(tile.z/16)))tile.tick(1);
    this.systems.tick();
    this.ecosystem.tick(this.players.map(p=>({id:p.id,x:p.physics.x,y:p.physics.y,z:p.physics.z,yaw:p.physics.yaw,pitch:p.physics.pitch,health:p.survival.health,dead:p.dead,gameMode:this.saved.mode,dimension:this.dimension==='end'?'the_end':this.dimension,heldItem:p.inventory.getHeldItem()?.item})),this.time,this.saved.difficulty);
    this.tickDrops();
    if(this.tickCount%5===0)this.onChange();
  }
  private damage(p:SessionPlayer,amount:number,source:DamageSource){
    if(p.survival.damage(amount,source,false,false,p.inventory.getArmorDefense(),p.inventory.getArmorToughness())>0){this.onSound('hurt');p.inventory.damageArmor(amount);}
  }
  private checkPortal(p:SessionPlayer) {
    if(this.portalCooldown>0){this.portalDwell.delete(p.id);return;}
    const x=Math.floor(p.physics.x),z=Math.floor(p.physics.z);
    let contact:{x:number;y:number;z:number;block:number}|null=null;
    for(const y of [Math.floor(p.physics.y+.1),Math.floor(p.physics.y+1)]){
      const block=this.world.getBlock(x,y,z);
      if(block===Block.NetherPortal||block===Block.EndPortal){contact={x,y,z,block};break;}
    }
    if(!contact){this.portalDwell.delete(p.id);return;}
    if(contact.block===Block.NetherPortal&&!validateNetherPortal(this.world,contact.x,contact.y,contact.z)){this.portalDwell.delete(p.id);return;}
    const elapsed=(this.portalDwell.get(p.id)??0)+1;
    this.portalDwell.set(p.id,elapsed);
    const needed=contact.block===Block.EndPortal||this.saved.mode==='creative'?1:80;
    if(elapsed<needed)return;
    this.portalDwell.clear();
    const target:RuntimeDimension=contact.block===Block.EndPortal?(this.dimension==='end'?'overworld':'end'):(this.dimension==='nether'?'overworld':'nether');
    void this.requestTravel(target).catch(()=>{});
  }
  private mine(p:SessionPlayer){
    const weapon=p.inventory.getHeldItem();
    const damage=calculateMeleeDamage(weapon?.item??null,!p.physics.isOnGround&&p.physics.vy<0,weapon?.enchantments??[])*getAttackCooldownDamageMultiplier(getAttackCooldownProgress(p.attackTicks,weapon?.item??null));
    if(this.ecosystem.attack(p.physics.getEyePosition(),this.direction(p),damage,p.id,3)){
      p.attackTicks=0;p.mineLatch=true;p.miningKey='';p.miningTicks=0;p.miningProgress=0;
      if(this.saved.mode==='survival'){p.inventory.damageTool(p.inventory.getHotbarSlot(),1);p.survival.addExhaustion(.1);}this.onSound('hurt');return;
    }
    const hit=p.target;if(!hit)return;
    const key=`${hit.x},${hit.y},${hit.z}`;
    if(p.miningKey!==key){p.miningKey=key;p.miningTicks=0;}
    const id=this.world.getBlock(hit.x,hit.y,hit.z),held=p.inventory.getHeldItem();
    const ticks=this.saved.mode==='creative'?(id===Block.Bedrock?1:1):getBreakTime(id,held?.item??null,null,p.physics.isSubmerged(),p.physics.isOnGround);
    if(ticks<0)return;
    p.miningTicks++;p.miningProgress=Math.min(1,p.miningTicks/Math.max(1,ticks));
    if(p.miningTicks<ticks)return;
    if(!this.world.setBlock(hit.x,hit.y,hit.z,Block.Air))return;
    this.systems.onBlockChanged(hit.x,hit.y,hit.z,id);
    if(id===Block.Obsidian||id===Block.NetherPortal)for(const [dx,dy,dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]])for(const [px,py,pz] of collapseBrokenPortal(this.world,hit.x+dx,hit.y+dy,hit.z+dz))this.systems.onBlockChanged(px,py,pz,Block.NetherPortal);
    const tile=this.tiles.removeTileEntity(hit.x,hit.y,hit.z);
    if(tile instanceof ChestTileEntity){for(let j=0;j<tile.size;j++){const stack=tile.getSlot(j);if(stack)this.drop(stack,hit.x+.5,hit.y+.5,hit.z+.5);}}
    if(tile instanceof FurnaceTileEntity){for(const stack of [tile.inputSlot,tile.fuelSlot,tile.outputSlot])if(stack)this.drop(stack,hit.x+.5,hit.y+.5,hit.z+.5);p.experience+=tile.collectExperience();}
    if(this.saved.mode==='survival'){
      for(const result of getBlockDrops(id,held?.item??null))this.drop({item:result.itemId,count:result.count},hit.x+.5,hit.y+.4,hit.z+.5,0);
      p.inventory.damageTool(p.inventory.getHotbarSlot(),1);p.survival.addExhaustion(.005);
    }
    this.lightPositions.delete(key);p.miningTicks=0;p.miningKey='';p.miningProgress=0;
    if(this.saved.mode==='creative')p.mineLatch=true;
    this.onSound('break');this.changed();
  }
  use(index:number){
    if(this.isBusy)return;
    const p=this.players[index],hit=p.target,held=p.inventory.getHeldItem();
    if(held&&this.ecosystem.interact(p.physics.getEyePosition(),this.direction(p),held.item,3)){if(this.saved.mode==='survival')p.inventory.removeItem(p.inventory.getHotbarSlot(),1);this.changed();return;}
    if(held?.item==='bucket'){
      const eye=p.physics.getEyePosition(),d=this.direction(p);
      for(let t=0;t<4.5;t+=.1){const x=Math.floor(eye.x+d.x*t),y=Math.floor(eye.y+d.y*t),z=Math.floor(eye.z+d.z*t),id=this.world.getBlock(x,y,z);
        if(new Set<number>([Block.Water,Block.StillWater,Block.Lava,Block.StillLava]).has(id)){
          const result=this.systems.useBucket(x,y,z,null);if(result.changed){p.inventory.removeItem(p.inventory.getHotbarSlot(),1);const item=`${result.result}_bucket`;if(p.inventory.addItem(item,1))this.drop({item,count:1},p.physics.x,p.physics.y+1,p.physics.z);this.changed();}return;
        }if(id!==Block.Air)break;
      }
    }
    if(held&&FOOD_VALUES[held.item]&&p.survival.startEating(held.item))return;
    if(!hit)return;
    const target=this.world.getBlock(hit.x,hit.y,hit.z);
    if(held?.item==='flint_and_steel'){
      const position=getAdjacentPosition(hit.x,hit.y,hit.z,hit.face);
      const frame=detectNetherFrame(this.world,position.x,position.y,position.z);
      if(frame&&igniteNetherPortal(this.world,position.x,position.y,position.z)){
        for(const [x,y,z] of frame.interior)this.systems.onBlockChanged(x,y,z,Block.Air);
        if(this.saved.mode==='survival')p.inventory.damageTool(p.inventory.getHotbarSlot(),1);
        this.onSound('place');this.changed();
      }else{this.message='黒曜石の枠（内側2×3以上）を確認してください。';this.onChange();}
      return;
    }
    if((held?.item==='ender_eye'||held?.item==='eye_of_ender')&&target===Block.EndPortalFrame){
      const state=this.world.getBlockState(hit.x,hit.y,hit.z);
      if(state&4)return;
      this.world.setBlockState(hit.x,hit.y,hit.z,state|4);
      if(this.saved.mode==='survival')p.inventory.removeItem(p.inventory.getHotbarSlot(),1);
      for(const [x,y,z] of tryActivateEndPortal(this.world,hit.x,hit.y,hit.z))this.systems.onBlockChanged(x,y,z,Block.Air);
      this.onSound('place');this.changed();return;
    }
    if(!p.physics.isSneaking){
      if(this.systems.interact(hit.x,hit.y,hit.z)){this.changed();return;}
      if(target===Block.CraftingTable){this.setOverlay('table',index);return;}
      if(target===Block.Chest||target===Block.Furnace){
        let tile=this.tiles.getTileEntity(hit.x,hit.y,hit.z);
        if(!tile){tile=target===Block.Chest?new ChestTileEntity(hit.x,hit.y,hit.z):new FurnaceTileEntity(hit.x,hit.y,hit.z);this.tiles.addTileEntity(hit.x,hit.y,hit.z,tile);}
        this.setOverlay(target===Block.Chest?'chest':'furnace',index);this.openTile=tile;this.onChange();return;
      }
      if(target===Block.Bed){
        if(this.dimension!=='overworld'){this.message='この次元ではベッドを使用できません（爆発の再現は未実装）。';this.onChange();return;}
        p.spawn={x:hit.x+.5,y:hit.y+1,z:hit.z+.5};if(this.time>12500){this.time=0;this.saved.weather={type:'clear',remainingTicks:12000};}this.message='リスポーン地点を設定しました';this.changed();return;
      }
    }
    if(!held)return;
    let block=blockItems.get(held.item);
    if(held.item==='water_bucket')block=Block.StillWater;
    if(held.item==='lava_bucket')block=Block.StillLava;
    if(block===undefined||block===Block.Air||FOOD_VALUES[held.item])return;
    const pos=getAdjacentPosition(hit.x,hit.y,hit.z,hit.face);
    if(!this.world.hasChunk(Math.floor(pos.x/16),Math.floor(pos.z/16)))return;
    for(const other of this.players){const b=other.physics.getBoundingBox();if(pos.x+1>b.minX&&pos.x<b.maxX&&pos.y+1>b.minY&&pos.y<b.maxY&&pos.z+1>b.minZ&&pos.z<b.maxZ)return;}
    if(!canPlaceBlock(block as BlockId,pos.x,pos.y,pos.z,hit.face,this.world))return;
    const old=this.world.getBlock(pos.x,pos.y,pos.z);
    if(held.item==='water_bucket'||held.item==='lava_bucket'){
      if(!this.systems.useBucket(pos.x,pos.y,pos.z,held.item==='water_bucket'?'water':'lava').changed)return;
    }else{
      if(!this.world.setBlock(pos.x,pos.y,pos.z,block as BlockId))return;
      this.world.setBlockState(pos.x,pos.y,pos.z,((Math.round(p.physics.yaw/(Math.PI/2))%4)+4)%4);
      this.systems.onBlockChanged(pos.x,pos.y,pos.z,old);
    }
    if(this.saved.mode==='survival'){p.inventory.removeItem(p.inventory.getHotbarSlot(),1);if(held.item.endsWith('_bucket'))p.inventory.addItem('bucket',1);}
    if(block===Block.Torch||block===Block.Glowstone||block===Block.StillLava)this.lightPositions.set(`${pos.x},${pos.y},${pos.z}`,pos);
    this.onSound('place');this.changed();
  }
  drop(stack:InventorySlot,x:number,y:number,z:number,delay=10){this.drops.push({kind:'drop',id:`drop-${Date.now()}-${this.dropSequence++}`,x,y,z,vy:1.5,stack:structuredClone(stack),age:0,delay});}
  dropHeld(player=0,all=false){if(this.isBusy)return;const p=this.players[player],stack=p.inventory.dropItem(p.inventory.getHotbarSlot(),all);if(stack){const d=this.direction(p);this.drop(stack,p.physics.x+d.x,p.physics.y+1,p.physics.z+d.z,30);this.changed();}}
  private tickDrops(){
    for(let i=this.drops.length-1;i>=0;i--){
      const d=this.drops[i];if(!this.world.hasChunk(Math.floor(d.x/16),Math.floor(d.z/16)))continue;
      d.age++;d.delay=Math.max(0,d.delay-1);d.vy=Math.max(-20,d.vy-1.6);
      const ny=d.y+d.vy*.05,below=this.world.getBlock(Math.floor(d.x),Math.floor(ny-.1),Math.floor(d.z));
      if(below===Block.Air||below===Block.Water||below===Block.StillWater)d.y=ny;else{d.y=Math.floor(ny-.1)+1.15;d.vy=0;}
      if(d.age>=6000||d.y<this.world.minY-64){this.drops.splice(i,1);continue;}
      if(d.delay)continue;
      for(const p of this.players)if(!p.dead&&Math.hypot(p.physics.x-d.x,p.physics.y+.8-d.y,p.physics.z-d.z)<1.8){const left=p.inventory.addStack(d.stack);if(left===0)this.drops.splice(i,1);else d.stack.count=left;break;}
    }
  }
  private die(index:number){
    const p=this.players[index];if(p.dead)return;p.dead=true;
    if(!this.saved.settings.keepInventory){const inv=p.inventory.serialize();for(const stack of [...inv.main,...inv.armor,inv.offhand,...inv.craftingGrid])if(stack)this.drop(stack,p.physics.x,p.physics.y+1,p.physics.z,20);p.inventory.clear();p.experience=0;}
    this.setOverlay('death',index);this.changed();
  }
  respawn(){
    if(this.isBusy)return;
    if(this.dimension!=='overworld'){void this.requestTravel('overworld',{respawnPlayer:this.overlayPlayer}).catch(()=>{});return;}
    const p=this.active;let spawn=p.spawn;
    this.loadNeighborhood(spawn);
    if(!this.positionClear(spawn))spawn=this.world.findSafeSpawnNear(spawn.x,spawn.z);
    p.physics.teleport(spawn.x,spawn.y,spawn.z);p.survival.reset();p.dead=false;p.fireTicks=0;this.setOverlay('pause',this.overlayPlayer);this.changed();
  }
  selectSlot(slot:number,player=0){if(this.isBusy)return;this.players[player].inventory.setHotbarSlot((slot+9)%9);this.changed();}
  inventoryClick(container:ContainerKind,index:number,secondary=false){
    const address={container,index};
    if(this.isBusy||!validAddress(this,address))return;
    const value=readSlot(this,address);
    if(container==='furnace'&&index===2){
      if(!value||(this.cursor&&!sameStack(this.cursor,value)))return;
      const count=Math.min(secondary?Math.ceil(value.count/2):value.count,getMaxStackSize(value.item)-(this.cursor?.count??0));
      if(count<=0)return;
      this.cursor={...value,count:(this.cursor?.count??0)+count};
      writeSlot(this,address,value.count>count?{...value,count:value.count-count}:null);
      this.active.experience+=(this.openTile as FurnaceTileEntity).collectExperience();this.changed();return;
    }
    if(this.cursor&&!acceptsSlot(address,this.cursor))return;
    const result=clickSlot(value,this.cursor,secondary);
    this.cursor=result.cursor;writeSlot(this,address,result.slot);this.changed();
  }
  quickMove(container:ContainerKind,index:number){return quickMove(this,{container,index});}
  swapHotbar(address:SlotAddress,index:number){swapHotbar(this,address,index);}
  dropInventory(address:SlotAddress,all=false){
    if(this.isBusy||!validAddress(this,address))return;
    const stack=this.cursor??readSlot(this,address);if(!stack)return;
    const count=all?stack.count:1,remaining=stack.count-count;
    if(this.cursor)this.cursor=remaining?{...stack,count:remaining}:null;
    else {writeSlot(this,address,remaining?{...stack,count:remaining}:null);if(address.container==='furnace'&&address.index===2)this.active.experience+=(this.openTile as FurnaceTileEntity).collectExperience();}
    const p=this.active,d=this.direction(p);this.drop({...stack,count},p.physics.x+d.x,p.physics.y+1,p.physics.z+d.z,30);this.changed();
  }
  creativePick(item:string,single=false){if(this.saved.mode!=='creative'||this.isBusy)return;const inventory=new InventoryManager();inventory.addItem(item,single?1:getMaxStackSize(item));this.cursor=inventory.getSlot(0);this.changed();}
  creativeDiscard(address:SlotAddress){if(this.saved.mode!=='creative'||this.isBusy)return;if(this.cursor)this.cursor=null;else if(validAddress(this,address))writeSlot(this,address,null);this.changed();}
  craftRecipe(id:string){if(this.isBusy)return null;const result=getCraftingEngine().craftFromInventory(this.active.inventory,id,this.overlay==='table');if(result){this.onSound('craft');this.changed();}else{this.message='材料・空きスロット・作業台を確認してください';this.onChange();}return result;}
  craftGrid(toCursor=false){
    if(this.isBusy)return;
    const width=this.overlay==='table'?3:2, grid=this.grid.slice(0,width*width), engine=getCraftingEngine();
    const result=engine.getCraftResult(grid.map(slot=>slot?.item??null),width);if(!result)return;
    const output=new InventoryManager();output.addItem(result.item,result.count);const stack=output.getSlot(0)!;
    if(toCursor&&this.cursor&&(!sameStack(this.cursor,stack)||this.cursor.count+stack.count>getMaxStackSize(stack.item)))return;
    if(engine.craftGrid(this.active.inventory,grid,width,!toCursor)){
      if(toCursor)this.cursor={...stack,count:stack.count+(this.cursor?.count??0)};
      this.grid=Array(9).fill(null);grid.forEach((slot,index)=>this.grid[index]=slot);this.onSound('craft');this.changed();
    }
  }
  creativeItem(item:string){if(this.saved.mode!=='creative'||this.isBusy)return;this.active.inventory.addItem(item,getMaxStackSize(item));this.changed();}
  setMode(mode:'survival'|'creative'){if(this.isBusy)return;this.saved.mode=mode;for(const p of this.players){p.physics.setConfig({creativeMode:mode==='creative'});p.survival.setGameMode(mode);}this.changed();}
  snapshot():ConsoleWorldSave {
    this.returnTransientItems();
    const players:ConsolePlayerSave[]=this.players.map(p=>({id:p.id,position:{x:p.physics.x,y:p.physics.y,z:p.physics.z,yaw:p.physics.yaw,pitch:p.physics.pitch},velocity:{x:p.physics.vx,y:p.physics.vy,z:p.physics.vz},inventory:p.inventory.serialize(),health:p.survival.health,hunger:p.survival.hunger,saturation:p.survival.saturation,exhaustion:p.survival.exhaustion,experience:p.experience,spawnPoint:p.spawn,dimension:this.dimension,flying:p.physics.isFlying,airSupply:p.physics.airSupply,dead:p.dead,fireTicks:p.fireTicks,invulnerabilityTicks:p.survival.invulnerabilityTicks,survival:{...p.survival.serialize()}}));
    const edits=this.world.exportEdits();
    return {...this.saved,players:[...players,...structuredClone(this.dormantPlayers)],
      edits:this.dimension==='overworld'?edits:this.saved.edits,
      dimensionEdits:this.dimension==='overworld'?this.saved.dimensionEdits:{...this.saved.dimensionEdits,[this.dimension]:edits},
      facilities:[...this.saved.facilities.filter(entry=>!this.ownsRecord(entry)),...this.tiles.serialize().map(entry=>({...entry,dimension:this.dimension}))],
      entities:[...this.saved.entities.filter(entry=>!this.ownsRecord(entry)),...this.drops.map(d=>({...d,dimension:this.dimension})),...this.ecosystem.serialize().map(entry=>({...entry,dimension:this.dimension}))],
      pendingUpdates:[...this.saved.pendingUpdates.filter(entry=>!this.ownsRecord(entry)||!['systems','portal_cooldown'].includes(String(entry.kind))),{kind:'systems',dimension:this.dimension,data:this.systems.serialize()},{kind:'portal_cooldown',dimension:this.dimension,ticks:this.portalCooldown}],time:this.time};
  }
  /** The destination is committed before the UI replaces this frozen session. */
  requestTravel(target:RuntimeDimension,options:{respawnPlayer?:number}={}):Promise<void>{
    if(this.isExiting)return Promise.reject(new Error('保存して終了しています。'));
    if(this.travelPromise)return this.travelPromise;
    if(this.transitioned)return Promise.resolve();
    const handler=this.onTravel;
    if(!handler){this.message='次元移動の画面が接続されていません。';this.setOverlay('pause');return Promise.reject(new Error(this.message));}
    const previousOverlay=this.overlay,previousPlayer=this.overlayPlayer;
    this.setOverlay('pause');this.saveStatus='saving';this.saveError='';this.message='移動先を準備しています…';this.onChange();
    this.travelPromise=Promise.resolve().then(async()=>{
      let source:ConsoleWorldSave|undefined,committed=false,destinationRevision:number|undefined;
      try{
        if(this.savePromise)await this.savePromise;
        source=this.snapshot();
        const respawning=options.respawnPlayer===undefined?undefined:this.players[options.respawnPlayer];
        const destination=prepareDimensionTravel(source,target,respawning?{respawnAt:respawning.spawn}:{});
        if(respawning){
          const state=new SurvivalManager({difficulty:this.saved.difficulty,gameMode:this.saved.mode});state.reset();
          const player=destination.players.find(p=>p.id===respawning.id)!;
          Object.assign(player,{health:state.health,hunger:state.hunger,saturation:state.saturation,exhaustion:0,airSupply:300,dead:false,fireTicks:0,invulnerabilityTicks:0,survival:{...state.serialize()}});
        }
        await browserWorldStore.saveWorld(destination);committed=true;destinationRevision=destination.updatedAt;
        await handler(destination);
        this.transitioned=true;this.saveStatus='saved';this.message='';
      }catch(error){
        let rollbackError='';
        if(committed&&source)try{source.updatedAt=destinationRevision!;await browserWorldStore.saveWorld(source);this.saved.updatedAt=source.updatedAt;}catch(rollback){rollbackError=` / 移動元の復元にも失敗: ${rollback instanceof Error?rollback.message:String(rollback)}`;}
        this.saveStatus='error';this.saveError=(error instanceof Error?error.message:String(error))+rollbackError;this.message=this.saveError;this.portalCooldown=100;
        this.overlay=previousOverlay==='death'?'death':'pause';this.overlayPlayer=previousPlayer;
        throw error;
      }finally{this.travelPromise=null;this.onChange();}
    });
    return this.travelPromise;
  }
  waitForTravel():Promise<void>{return this.travelPromise??Promise.resolve();}
  /** Freeze only an explicit final save. Ordinary autosaves remain interactive. */
  saveAndExit():Promise<void>{
    if(this.exitPromise)return this.exitPromise;
    if(this.exited)return Promise.resolve();
    if(this.isTraveling)return Promise.reject(new Error('ディメンションを移動しています。'));
    this.setOverlay('pause');
    this.exitPromise=Promise.resolve().then(async()=>{
      try{await this.save();this.exited=true;}
      finally{this.exitPromise=null;this.onChange();}
    });
    this.onChange();return this.exitPromise;
  }
  async save(){
    if(this.transitioned||this.exited)return;
    if(this.travelPromise)return this.travelPromise;
    if(this.savePromise){this.saveAgain=true;return this.savePromise;}
    this.saveStatus='saving';this.saveError='';this.onChange();
    this.savePromise=(async()=>{
      do{this.saveAgain=false;const snapshot=this.snapshot(),revision=this.revision;await browserWorldStore.saveWorld(snapshot);this.saved.updatedAt=snapshot.updatedAt;this.savedRevision=revision;}while(this.saveAgain);
      this.saveStatus='saved';
    })().catch(error=>{this.saveStatus='error';this.saveError=error instanceof Error?error.message:String(error);throw error;}).finally(()=>{this.savePromise=null;this.onChange();});
    return this.savePromise;
  }
  getTargetName(player=0){const t=this.players[player].target;return t?blockNames.get(this.world.getBlock(t.x,t.y,t.z))??'block':'';}
}
