'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useLayoutConfig } from '@/lib/layout/context';
import { browserWorldStore, validateConsoleWorld } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { ConsoleSession, NO_INPUT, type PlayerControls } from '@/lib/minecraft-console/session';
import { VoxelRenderer } from '@/lib/minecraft-console/renderer';
import { readSettings, applyDeadzone, type ConsoleSettings, keyLabel } from '@/lib/minecraft-console/settings';
import { itemName } from '@/lib/minecraft-console/catalog';
import { SettingsPanel } from './SettingsPanel';
import { useMenuNavigation } from './useMenuNavigation';
import InventoryPanel, { Slot } from './InventoryPanel';
import CraftingPanel from './CraftingPanel';
import styles from './Game.module.css';

interface Metrics {elapsedSeconds:number;activeSeconds:number;frames:number;meanMs:number;p95Ms:number;maxMs:number;slowFrames:number;droppedSimulationMs:number;maxTickMs:number;maxDrawMs:number;chunks:number;geometries:number;triangles:number;maxMeshMs:number;maxGenerationMs:number;heapMB:number|null;gpu:string}

export default function ConsoleGame({worldId,tutorial=false}:{worldId:string|null;tutorial?:boolean}) {
  const router=useRouter(),host=useRef<HTMLDivElement>(null),menu=useRef<HTMLDivElement>(null);
  const {setFullscreen}=useLayoutConfig();
  useEffect(()=>{setFullscreen(true);return()=>setFullscreen(false);},[setFullscreen]);
  const game=useRef<ConsoleSession|null>(null),view=useRef<VoxelRenderer|null>(null);
  const [session,setSession]=useState<ConsoleSession|null>(null);
  const [loadRevision,setLoadRevision]=useState(0);
  const localPlayers=useRef(1);
  const [,render]=useState(0);
  const [error,setError]=useState(''),[loading,setLoading]=useState('セーブデータを読み込んでいます…');
  const [settings,setSettings]=useState<ConsoleSettings>(readSettings),settingsRef=useRef(settings);
  const [pad,setPad]=useState(false),[device,setDevice]=useState<'keyboard'|'gamepad'>('keyboard');
  const [debug,setDebug]=useState(false),[metrics,setMetrics]=useState<Metrics|null>(null);
  const keys=useRef(new Set<string>()),mouse=useRef({mine:false,use:false}),ignoreInputUntil=useRef(0);
  const audio=useRef<AudioContext|null>(null);
  const pause=useCallback(()=>{const s=game.current;if(!s)return;keys.current.clear();mouse.current={mine:false,use:false};if(s.overlay==='playing')s.setOverlay('pause');if(document.pointerLockElement)document.exitPointerLock();},[]);
  const closeMenu=useCallback(()=>{const s=game.current;if(s&&s.overlay!=='death')s.setOverlay('pause');},[]);
  useMenuNavigation(menu,closeMenu,session?.overlay??'loading',{enabled:!!session&&session.overlay!=='playing'&&!['settings','crafting','table','inventory','chest','furnace'].includes(session.overlay)});
  const resume=useCallback(()=>{
    const s=game.current;if(!s||s.isBusy)return;keys.current.clear();mouse.current={mine:false,use:false};ignoreInputUntil.current=performance.now()+180;s.setOverlay('playing');
    if(!audio.current)try{audio.current=new AudioContext();}catch{/* Audio optional. */}void audio.current?.resume();
    const canvas=view.current?.renderer.domElement;if(canvas){canvas.focus();try{canvas.requestPointerLock()?.catch(()=>{s.message='矢印キーで視点、Zで採掘、Fで使用できます。';s.onChange();});}catch{s.message='矢印キーで視点、Zで採掘、Fで使用できます。';}}
  },[]);
  const saveQuit=async()=>{const s=game.current;if(!s||s.isBusy)return;pause();try{await s.saveAndExit();router.push('/minecraft');}catch{/* Keep failed save in memory and release the exit guard. */}};
  const exportWorld=()=>{const s=game.current;if(!s||s.isBusy)return;try{const snapshot=s.snapshot();validateConsoleWorld(snapshot);const json=JSON.stringify(snapshot);if(new Blob([json]).size>128*1024*1024)throw new Error('エクスポートは128 MiBまでです。');const url=URL.createObjectURL(new Blob([json],{type:'application/json'})),anchor=document.createElement('a');anchor.href=url;anchor.download=`minecraft-${snapshot.id}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){s.saveError=e instanceof Error?e.message:String(e);s.onChange();}};
  const changeSettings=(next:ConsoleSettings)=>{setSettings(next);settingsRef.current=next;view.current?.applySettings(next);game.current?.stream(next.renderDistance);};

  useEffect(()=>{
    const keySet=keys.current; let disposed=false,frame=0,last=0,accumulator=0,lastUi=0,lastStream=0,started=0,lastDraw=0;
    const oldButtons:boolean[][]=[];let padWasConnected=false,padIds:number[]=[],locked=false,frames=0,totalFrameMs=0,maxFrame=0,slow=0,droppedMs=0,maxTickMs=0,maxDrawMs=0;
    const samples:number[]=[];
    const keydown=(e:KeyboardEvent)=>{
      const s=game.current;if(!s||s.isBusy||e.defaultPrevented)return;
      if(s.overlay!=='playing'){if(e.code===settingsRef.current.bindings.inventory&&!['pause','settings','death','crafting','table'].includes(s.overlay)){e.preventDefault();resume();}return;}
      if(e.code==='Escape'){e.preventDefault();pause();return;}e.preventDefault();setDevice('keyboard');keys.current.add(e.code);if(e.repeat)return;
      const b=settingsRef.current.bindings;
      if(e.code===b.inventory){keys.current.clear();mouse.current={mine:false,use:false};s.setOverlay('inventory');document.exitPointerLock();}
      else if(e.code===b.crafting){keys.current.clear();mouse.current={mine:false,use:false};s.setOverlay('crafting');document.exitPointerLock();}
      else if(e.code===b.drop)s.dropHeld(0,e.ctrlKey);else if(e.code===b.perspective)s.players[0].thirdPerson=!s.players[0].thirdPerson;
      else if(e.code==='F3')setDebug(v=>!v);else if(/^Digit[1-9]$/.test(e.code))s.selectSlot(Number(e.code.slice(-1))-1);
    };
    const keyup=(e:KeyboardEvent)=>{keys.current.delete(e.code);};
    const down=(e:MouseEvent)=>{const s=game.current;if(!s||s.overlay!=='playing'||e.target!==view.current?.renderer.domElement||performance.now()<ignoreInputUntil.current)return;e.preventDefault();setDevice('keyboard');if(e.button===0)mouse.current.mine=true;if(e.button===2)mouse.current.use=true;};
    const up=(e:MouseEvent)=>{if(e.button===0)mouse.current.mine=false;if(e.button===2)mouse.current.use=false;};
    const move=(e:MouseEvent)=>{if(game.current?.overlay!=='playing'||document.pointerLockElement!==view.current?.renderer.domElement)return;const p=game.current.players[0].physics,s=settingsRef.current,scale=.002*s.mouseSensitivity;p.setRotation(p.yaw-e.movementX*scale,p.pitch-e.movementY*scale*(s.invertY?-1:1));};
    const wheel=(e:WheelEvent)=>{if(game.current?.overlay==='playing'){e.preventDefault();game.current.selectSlot(game.current.players[0].inventory.getHotbarSlot()+(e.deltaY>0?1:-1));}};
    const pointerlock=()=>{const active=document.pointerLockElement===view.current?.renderer.domElement;if(locked&&!active)pause();locked=active;};
    const visibility=()=>{if(document.hidden)pause();};
    const beforeunload=(e:BeforeUnloadEvent)=>{if(game.current?.dirty){e.preventDefault();e.returnValue='';}};
    const fullscreen=()=>{if(!document.fullscreenElement)pause();};
    const context=(e:MouseEvent)=>{if((e.target as HTMLElement)?.closest('[data-minecraft-game]'))e.preventDefault();};
    const listeners:[EventTarget,string,EventListener,AddEventListenerOptions?][]=[
      [window,'keydown',keydown as EventListener],[window,'keyup',keyup as EventListener],[window,'mousedown',down as EventListener],[window,'mouseup',up as EventListener],
      [window,'mousemove',move as EventListener],[window,'wheel',wheel as EventListener,{passive:false}],[window,'blur',pause],[window,'beforeunload',beforeunload as EventListener],
      [document,'pointerlockchange',pointerlock],[document,'visibilitychange',visibility],[document,'fullscreenchange',fullscreen],[document,'contextmenu',context as EventListener],
    ];listeners.forEach(([target,event,fn,opts])=>target.addEventListener(event,fn,opts));
    const autosave=setInterval(()=>{const s=game.current;if(s&&!s.isBusy&&s.dirty&&!['inventory','crafting','table','chest','furnace'].includes(s.overlay))void s.save().catch(()=>{});},30000);
    function pollControls(dt:number):PlayerControls[]{
      const s=game.current!,pads=typeof navigator.getGamepads==='function'?[...navigator.getGamepads()].filter((p):p is Gamepad=>!!p&&p.connected):[];
      const nextIds=pads.map(p=>p.index);if(padIds.some(id=>!nextIds.includes(id))){pause();oldButtons.length=0;}padIds=nextIds;
      if(!!pads.length!==padWasConnected){if(padWasConnected&&!pads.length)pause();padWasConnected=!!pads.length;setPad(padWasConnected);}
      return s.players.map((p,i)=>{
        const input:PlayerControls={...NO_INPUT,mine:false,use:false},controller=pads[s.players.length>1?(pads.length>=2?i:i-1):0],opts=settingsRef.current;
        if(s.isBusy||s.overlay!=='playing'||performance.now()<ignoreInputUntil.current){oldButtons[i]=controller?.buttons.map(b=>b.pressed)??[];return input;}
        if(i===0){const b=opts.bindings,assigned=new Set(Object.values(b)),fallback=(code:string)=>!assigned.has(code)&&keys.current.has(code);for(const k of ['forward','backward','left','right','jump','sneak','sprint'] as const)input[k]=keys.current.has(b[k]);input.mine=mouse.current.mine||fallback('KeyZ');input.use=mouse.current.use||fallback('KeyF');p.physics.setRotation(p.physics.yaw+((fallback('ArrowLeft')?1:0)-(fallback('ArrowRight')?1:0))*dt*1.4,p.physics.pitch+((fallback('ArrowUp')?1:0)-(fallback('ArrowDown')?1:0))*dt*1.2);}
        if(controller){
          const axis=(n:number)=>applyDeadzone(controller.axes[n]??0,opts.deadzone),pressed=(n:number)=>controller.buttons[n]?.pressed??false,edge=(n:number)=>pressed(n)&&!oldButtons[i]?.[n];
          if(controller.buttons.some(b=>b.pressed)||controller.axes.some(a=>Math.abs(a)>opts.deadzone))setDevice('gamepad');
          input.forward ||=axis(1)<-.1;input.backward ||=axis(1)>.1;input.left ||=axis(0)<-.1;input.right ||=axis(0)>.1;
          input.jump ||=pressed(0);input.sneak ||=pressed(1);input.sprint ||=pressed(10);input.mine ||=pressed(7);input.use ||=pressed(6);
          p.physics.setRotation(p.physics.yaw-axis(2)*dt*2.4*opts.gamepadSensitivity,p.physics.pitch-axis(3)*dt*2*opts.gamepadSensitivity*(opts.invertY?-1:1));
          if(edge(9))pause();else if(edge(3)){s.setOverlay('inventory',i);document.exitPointerLock();}if(edge(4))s.selectSlot(p.inventory.getHotbarSlot()-1,i);if(edge(5))s.selectSlot(p.inventory.getHotbarSlot()+1,i);if(edge(2)){s.setOverlay('crafting',i);document.exitPointerLock();}if(edge(13))s.dropHeld(i);if(edge(11))p.thirdPerson=!p.thirdPerson;oldButtons[i]=controller.buttons.map(b=>b.pressed);
        }input.flyToggle=input.jump;return input;
      });
    }
    function loop(now:number){
      if(disposed||!game.current||!view.current)return;const s=game.current,v=view.current,delta=last?now-last:0;last=now;if(!started)started=now;
      if(s.overlay==='playing'){frames++;totalFrameMs+=delta;maxFrame=Math.max(maxFrame,delta);if(delta>50)slow++;samples.push(delta);if(samples.length>12000)samples.shift();accumulator+=Math.min(delta/1000,.25);droppedMs+=Math.max(0,delta-250);while(accumulator>=.05){const tickStart=performance.now();s.tick(pollControls(.05));maxTickMs=Math.max(maxTickMs,performance.now()-tickStart);accumulator-=.05;}}
      else{accumulator=0;pollControls(0);}
      if(now-lastStream>300){s.stream(settingsRef.current.renderDistance);lastStream=now;}s.generateNext();v.setFocus(Math.min(...s.players.map(p=>p.physics.y)));v.invalidate(s.world.consumeDirtyChunks());v.updateMeshes();
      s.players.forEach((p,i)=>{v.setTarget(i,s.overlay==='playing'?p.target:null);v.setHeldItem(i,p.inventory.getHeldItem()?.item??null);});
      const nearest=[...s.lightPositions.values()].sort((a,b)=>Math.hypot(a.x-s.players[0].physics.x,a.z-s.players[0].physics.z)-Math.hypot(b.x-s.players[0].physics.x,b.z-s.players[0].physics.z));v.updateLights(nearest.slice(0,8));
      if(s.overlay==='playing'||now-lastDraw>500){lastDraw=now;
        const drawStart=performance.now();
        v.updateEntities(s.drops.map(d=>({...d,item:d.stack.item})),s.ecosystem.getRenderMobs(),now/1000);
        v.render(s.players.map(p=>({x:p.physics.x,y:p.physics.y,z:p.physics.z,yaw:p.physics.yaw,pitch:p.physics.pitch,sneaking:p.physics.isSneaking,thirdPerson:p.thirdPerson})),s.time,s.saved.weather.type!=='clear');
        maxDrawMs=Math.max(maxDrawMs,performance.now()-drawStart);
      }
      if(now-lastUi>1000){lastUi=now;const sorted=[...samples].sort((a,b)=>a-b),stats=v.getStats(),memory=(performance as Performance&{memory?:{usedJSHeapSize:number}}).memory;setMetrics({elapsedSeconds:Math.round((now-started)/1000),activeSeconds:Math.round(totalFrameMs/1000),frames,meanMs:frames?Math.round(totalFrameMs/frames*100)/100:0,p95Ms:Math.round(sorted[Math.floor(sorted.length*.95)]??0),maxMs:Math.round(maxFrame),slowFrames:slow,droppedSimulationMs:Math.round(droppedMs),maxTickMs:Math.round(maxTickMs),maxDrawMs:Math.round(maxDrawMs),chunks:stats.chunks,geometries:stats.geometries,triangles:stats.triangles,maxMeshMs:Math.round(stats.maxMeshMs),maxGenerationMs:Math.round(s.maxGenerationMs),heapMB:memory?Math.round(memory.usedJSHeapSize/1024/1024):null,gpu:v.gpuName});}
      frame=requestAnimationFrame(loop);
    }
    async function start(){
      try{if(!worldId)throw new Error('ワールドを選択してください。タイトルから作成・読み込みできます。');const saved=await browserWorldStore.loadWorld(worldId);if(disposed)return;if(!saved)throw new Error('ワールドが見つかりません。');
        setLoading('地形と衝突判定を準備しています…');await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));if(disposed||!host.current)return;
        const s=new ConsoleSession(saved);game.current=s;s.onChange=()=>{if(!disposed)render(n=>n+1);};s.onSound=(type)=>{const ctx=audio.current;if(!ctx||ctx.state!=='running'||settingsRef.current.volume===0)return;const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='triangle';osc.frequency.setValueAtTime(type==='hurt'?95:type==='craft'?660:type==='eat'?220:150,ctx.currentTime);gain.gain.setValueAtTime(settingsRef.current.volume*.06,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.09);osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.1);osc.onended=()=>{osc.disconnect();gain.disconnect();};};
        s.onTravel=async()=>{localPlayers.current=s.players.length;pause();setSession(null);setLoading('ディメンションを読み込んでいます…');setLoadRevision(n=>n+1);};
        if(localPlayers.current>1)s.joinLocalPlayer();
        const v=new VoxelRenderer(host.current,s.world,settingsRef.current);view.current=v;s.stream(settingsRef.current.renderDistance);setSession(s);setLoading('');frame=requestAnimationFrame(loop);
      }catch(e){if(!disposed){setError(e instanceof Error?e.message:String(e));setLoading('');}}
    }void start();
    return()=>{disposed=true;cancelAnimationFrame(frame);clearInterval(autosave);listeners.forEach(([target,event,fn,opts])=>target.removeEventListener(event,fn,opts));if(document.pointerLockElement===view.current?.renderer.domElement)document.exitPointerLock();view.current?.dispose();view.current=null;game.current=null;keySet.clear();mouse.current={mine:false,use:false};void audio.current?.close();audio.current=null;};
  },[worldId,pause,resume,loadRevision]);

  const overlay=session?.overlay;
  const tutorialText=()=>{if(!session)return '';const inv=session.players[0].inventory;if(inv.hasItem('furnace'))return 'かまどを設置して精錬。Escから保存して終了できます。';if(inv.hasItem('cobblestone'))return '丸石を集めて石の道具・かまどを作りましょう。';if(inv.hasItem('wooden_pickaxe'))return '木のツルハシを選び、石を掘って丸石を集めます。';if(inv.hasItem('crafting_table'))return '作業台を設置して開く → 棒と板材で木のツルハシ。';if(inv.hasItem('oak_log')||inv.hasItem('oak_planks'))return 'C / Xで手持ちクラフト → 板材・棒・作業台を作ります。';return '原木に照準を合わせ、左クリック / RT / Zを押し続けて採取。WASD / 左スティックで移動。';};
  return <div className={styles.game} data-minecraft-game>
    <div ref={host} className={styles.viewport}/>
    {loading&&<div className={styles.loading}><h2>{loading}</h2><p>実際のデータを準備中</p></div>}
    {error&&<div className={styles.overlay}><div className={styles.panel}><h2>ワールドを開始できません</h2><p className={styles.error}>{error}</p><button onClick={()=>router.push('/minecraft')}>タイトルに戻る</button></div></div>}
    {session&&<>
      {session.players.map((p,i)=><div key={p.id} className={session.players.length>1?styles.splitHud:styles.hud} style={session.players.length>1?{top:`${i*50}%`}:undefined}>
        <div className={styles.crosshair}>+</div><div className={styles.status}>{session.saved.name} · {session.saved.mode} · {session.world.dimension}<br/>XYZ {p.physics.x.toFixed(1)} / {p.physics.y.toFixed(1)} / {p.physics.z.toFixed(1)}<br/>時刻 {Math.floor(session.time)} · {session.saved.weather.type}{p.physics.isFlying?' · 飛行':''}</div>
        {p.miningProgress>0&&<progress className={styles.mineProgress} aria-label="破壊進捗" max={1} value={p.miningProgress}/>}
        <div className={styles.targetName}>{itemName(session.getTargetName(i))}</div>
        <div className={styles.hotbarArea} style={{zoom:settings.uiScale}}><div className={styles.heldName}>{p.inventory.getHeldItem()?itemName(p.inventory.getHeldItem()!.item):'素手'}</div>
          {session.saved.mode==='survival'&&<div className={styles.bars}><span className={styles.health} aria-label={`体力 ${p.survival.health}`}>{'♥'.repeat(Math.ceil(p.survival.health/2))}{'♡'.repeat(10-Math.ceil(p.survival.health/2))}</span><span className={styles.hunger} aria-label={`満腹度 ${p.survival.hunger}`}>{'◆'.repeat(Math.ceil(p.survival.hunger/2))}{'◇'.repeat(10-Math.ceil(p.survival.hunger/2))}</span></div>}
          <div className={styles.experience} aria-label={`経験値 ${Math.floor(p.experience)}`}>経験値 {Math.floor(p.experience)}</div><div className={styles.hotbar}>{p.inventory.getHotbarContents().map((slot,j)=><Slot key={j} stack={slot} label={`ホットバー ${j+1}`} selected={p.inventory.getHotbarSlot()===j} onClick={()=>session.selectSlot(j,i)}/>)}</div>
        </div>
      </div>)}
      <div className={styles.saveStatus} role="status">{session.saveStatus==='saving'?'保存中…':session.saveStatus==='error'?'保存失敗':session.saveStatus==='saved'?(session.dirty?'前回保存済み · 変更あり':'保存済み'):'30秒ごとに自動保存'}</div>
      {tutorial&&overlay==='playing'&&<div className={styles.tutorial}>{tutorialText()}</div>}
      {overlay==='playing'&&<div className={styles.hintBar}>{device==='gamepad'?<span>A ジャンプ · B スニーク · RT 採掘 · LT 使用 · X クラフト · Y 持ち物 · ↓ 投棄 · Start ポーズ</span>:<span>WASD 移動 · Space ジャンプ · 左 採掘 / 右 使用 · {keyLabel(settings.bindings.inventory)} 持ち物 · {keyLabel(settings.bindings.crafting)} クラフト · Esc ポーズ</span>}<span>{pad?'ゲームパッド接続':'矢印 視点 · Z 採掘 · F 使用'} · F3 計測</span></div>}
      {debug&&metrics&&<pre className={styles.debug} data-minecraft-diagnostics>{JSON.stringify(metrics,null,2)}</pre>}
      {session.players.length>1&&<div className={styles.splitLine}/>}
      {session.isBusy&&<div className={styles.loading} role="status"><h2>{session.isExiting?'保存して終了しています…':'ディメンションを移動しています…'}</h2><p>保存の完了を待っています。</p></div>}
      {!session.isBusy&&overlay!=='playing'&&<div ref={menu} className={styles.overlay}>
        {overlay==='pause'&&<section className={styles.panel} aria-label="ポーズ"><h2>{session.saved.name}</h2><p>ポーズ中</p>{session.message&&<p role="status">{session.message}</p>}<button data-menu-focus onClick={resume}>ゲームを再開</button><button onClick={()=>session.setOverlay('inventory')}>持ち物</button><button onClick={()=>session.setOverlay('crafting')}>手持ちクラフト</button><button onClick={()=>session.setOverlay('settings')}>設定</button><button onClick={()=>void session.save().catch(()=>{})} disabled={session.saveStatus==='saving'}>ワールドを保存</button><button onClick={saveQuit} disabled={session.saveStatus==='saving'}>保存して終了</button><button onClick={exportWorld}>バックアップを書き出す</button><button onClick={()=>setDebug(v=>!v)}>性能計測 {debug?'非表示':'表示'}</button><label>モード<select value={session.saved.mode} onChange={e=>session.setMode(e.target.value as 'survival'|'creative')}><option value="survival">Survival</option><option value="creative">Creative</option></select></label><small>独自のブラウザー実装。Java 1.18の全仕様は未対応。<br/>マウス捕捉不可時: 矢印で視点 / Zで採掘 / Fで使用。<br/>Creative: Spaceを2回押して飛行、Shiftで下降。</small>{session.saveError&&<p className={styles.error}>{session.saveError}</p>}</section>}
        {overlay==='pause'&&<div style={{position:'absolute',bottom:12,right:12,maxWidth:300}}><button disabled={!pad&&session.players.length<2} onClick={()=>session.players.length===1?session.joinLocalPlayer():session.leaveLocalPlayer()}>{session.players.length===1?'2人画面分割に参加（ゲームパッド）':'2人目が退出・状態を保持'}</button><p>2人まで。キーボード＋パッド1台、またはパッド2台。メニュー中は全員ポーズ。</p></div>}
        {overlay==='settings'&&<SettingsPanel settings={settings} onChange={changeSettings} onBack={()=>session.setOverlay('pause')}/>}
        {['inventory','chest','furnace'].includes(overlay??'')&&<InventoryPanel session={session} uiScale={settings.uiScale} onClose={resume} onCraft={()=>session.setOverlay('crafting',session.overlayPlayer)}/>}
        {(overlay==='crafting'||overlay==='table')&&<CraftingPanel key={`${overlay}-${session.overlayPlayer}`} session={session} uiScale={settings.uiScale} onClose={resume}/>}
        {overlay==='death'&&<section className={styles.panel}><h2>力尽きました</h2><p>{session.saved.settings.keepInventory?'持ち物は保持されています。':'持ち物を死亡した場所に落としました。'}</p><button onClick={()=>session.respawn()}>リスポーン</button><button onClick={saveQuit}>保存して終了</button></section>}
      </div>}
    </>}
  </div>;
}



