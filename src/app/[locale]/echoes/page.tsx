import { Metadata } from 'next';
import EchoesPageClient from './EchoesPageClient';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;

  const titles: Record<string, string> = {
    ja: 'Echoes of Elysium | RHYTHMIA - Azuretier',
    en: 'Echoes of Elysium | RHYTHMIA - Azuretier',
    th: 'Echoes of Elysium | RHYTHMIA - Azuretier',
    es: 'Echoes of Elysium | RHYTHMIA - Azuretier',
    fr: 'Echoes of Elysium | RHYTHMIA - Azuretier',
  };

  const descriptions: Record<string, string> = {
    ja: 'Echoes of Elysium — RHYTHMIAの新しいゲームモードを体験しよう。',
    en: 'Echoes of Elysium — Experience a new game mode in RHYTHMIA.',
    th: 'Echoes of Elysium — สัมผัสโหมดเกมใหม่ใน RHYTHMIA',
    es: 'Echoes of Elysium — Experimenta un nuevo modo de juego en RHYTHMIA.',
    fr: 'Echoes of Elysium — Découvrez un nouveau mode de jeu dans RHYTHMIA.',
  };

  return buildPageMetadata({
    locale,
    path: '/echoes',
    title: titles[locale] || titles.en,
    description: descriptions[locale] || descriptions.en,
  });
}

export default function EchoesPage() {
  return <EchoesPageClient />;
}
