import { Metadata } from 'next';
import Tetris99Game from '@/components/tetris99/Tetris99GameProper';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;

  const titles: Record<string, string> = {
    ja: 'TETRIS 99 スタイル | RHYTHMIA - Azuretier',
    en: 'Tetris 99 Style | RHYTHMIA - Azuretier',
  };

  const descriptions: Record<string, string> = {
    ja: '98体のCPUライバルと戦うTetris 99スタイルのバトルロイヤル。バッジ、ターゲティング、お邪魔ラインに対応。',
    en: 'A Tetris 99-style battle royale with 98 CPU rivals, badges, targeting modes, and incoming garbage pressure.',
  };

  return buildPageMetadata({
    locale,
    path: '/tetris-99',
    title: titles[locale] || titles.en,
    description: descriptions[locale] || descriptions.en,
  });
}

export default function Tetris99Page() {
  return <Tetris99Game />;
}
