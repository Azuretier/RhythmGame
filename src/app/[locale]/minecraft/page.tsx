import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';
import MinecraftTitleClient from './MinecraftTitleClient';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;

  const titles: Record<string, string> = {
    ja: 'Minecraft Console Inspired Web | Azuretier',
    en: 'Minecraft Console Inspired Web | Azuretier',
  };

  const descriptions: Record<string, string> = {
    ja: 'Console Edition風の操作画面を備えた独自のブラウザーゲーム。探索、採掘、建築、クラフトとワールド保存に対応。公式の移植ではありません。',
    en: 'An independent browser voxel game with console-inspired menus, exploration, mining, building, crafting and local world saves. Not an official Minecraft port.',
  };

  return buildPageMetadata({
    locale,
    path: '/minecraft',
    title: titles[locale] || titles.en,
    description: descriptions[locale] || descriptions.en,
  });
}

export default function MinecraftTitlePage() {
  return <MinecraftTitleClient />;
}
