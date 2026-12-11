import type { Metadata } from 'next';
import { SITE_URL } from '@/lib/seo';
import MinecraftPlayClient from './MinecraftPlayClient';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Minecraft Play | Azuretier',
  robots: {
    index: false,
    follow: false,
  },
};

export default function MinecraftPlayPage() {
  return <MinecraftPlayClient />;
}
