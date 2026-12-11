'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';

const ConsoleGame=dynamic(()=>import('@/components/minecraft-console/ConsoleGame'),{ssr:false});
function Play(){const params=useSearchParams();return <ConsoleGame worldId={params.get('world')} tutorial={params.get('tutorial')==='1'}/>;}
export default function MinecraftPlayClient(){return <Suspense fallback={<p>ワールドを読み込み中…</p>}><Play/></Suspense>;}
