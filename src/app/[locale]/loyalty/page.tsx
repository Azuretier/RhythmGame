import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import LoyaltyDashboard from '@/components/loyalty/LoyaltyDashboard';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'loyalty' });

  const title = t('meta.title');
  const description = t('meta.description');

  return buildPageMetadata({
    locale,
    path: '/loyalty',
    title,
    description,
  });
}

export default function LoyaltyPage() {
  return <LoyaltyDashboard />;
}
