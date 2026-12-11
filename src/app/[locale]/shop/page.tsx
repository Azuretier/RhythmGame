import { Metadata } from 'next';
import ShopPage from '@/components/shop/ShopPage';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;

  const title = locale === 'ja' ? 'ショップ — azuretier.net' : 'Shop — azuretier.net';
  const description = locale === 'ja'
    ? 'コスメアイテムでスタイルをカスタマイズ。永遠の結晶、バトルパス、プレミアムスキン。'
    : 'Customize your style with cosmetic items. Eternity Crystals, Battle Pass, Premium Skins.';

  return buildPageMetadata({
    locale,
    path: '/shop',
    title,
    description,
  });
}

export default function ShopRoute() {
  return <ShopPage />;
}
