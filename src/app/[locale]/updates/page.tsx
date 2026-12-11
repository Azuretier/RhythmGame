import { Metadata } from 'next';
import { getMessages } from 'next-intl/server';
import UpdatesPage from '@/components/main/UpdatesPage';
import { buildPageMetadata } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const messages = await getMessages({ locale });
  const updates = (messages as Record<string, Record<string, string>>).updates;

  const title = `${updates?.pageTitle || 'Development Updates'} | RHYTHMIA - Azuretier`;
  const description = updates?.pageSubtitle || 'Follow the latest changes and improvements to RHYTHMIA';

  return buildPageMetadata({
    locale,
    path: '/updates',
    title,
    description,
  });
}

export default function UpdatesRoute() {
  return <UpdatesPage />;
}
