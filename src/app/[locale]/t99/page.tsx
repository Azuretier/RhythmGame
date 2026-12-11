import { Metadata } from 'next';
import T99Game from '@/components/t99/T99Game';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;

  const titles: Record<string, string> = {
    ja: 'T99 ロワイヤル | Azuretier',
    en: 'T99 Royale | Azuretier',
  };

  const descriptions: Record<string, string> = {
    ja: '98人のライバルを相手に戦う、Nintendo Switch風のバトルロワイヤル落ち物パズルモード。',
    en: 'A Nintendo Switch inspired 99-player battle royale falling-block mode with targeting, garbage pressure, and simulated rivals.',
  };

  return buildPageMetadata({
    locale,
    path: '/t99',
    title: titles[locale] || titles.en,
    description: descriptions[locale] || descriptions.en,
  });
}

export default function T99Page() {
  return <T99Game />;
}
