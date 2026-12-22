'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { ArrowLeft } from 'lucide-react';
import LocaleSwitcher from '@/components/LocaleSwitcher';
import { useLayoutConfig } from '@/lib/layout/context';
import styles from './GlobalNav.module.css';

const GAME_ROUTES = [
  '/arena',
  '/minecraft-board',
  '/minecraft-world',
  '/minecraft',
  '/tower-defense',
  '/echoes',
  '/chapter',
  '/stories',
];

export default function GlobalNav() {
  const { showNav } = useLayoutConfig();
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations('nav');

  // Strip locale prefix to get the route path
  const localePattern = new RegExp(`^/(${routing.locales.join('|')})(?=/|$)`);
  const routePath = pathname.replace(localePattern, '') || '/';

  // Check if current page is a fullscreen game page
  const isGamePage = GAME_ROUTES.some(
    (route) => routePath === route || routePath.startsWith(route + '/')
  );

  if (!showNav) {
    return null;
  }

  // Show back button on game pages instead of nav
  if (isGamePage) {
    return (
      <button data-ga-cta="nav_back" className={styles.backButton} onClick={() => router.push('/')}>
        <ArrowLeft size={14} />
        {t('lobby')}
      </button>
    );
  }

  const isActive = (path: string) =>
    routePath === path ? styles.navLinkActive : '';

  return (
    <nav className={styles.navbar}>
      <div className={styles.navInner}>
        <button data-ga-cta="nav_logo" className={styles.navLogo} onClick={() => router.push('/')}>
          azuretier<span className={styles.navLogoAccent}>.net</span>
        </button>

        <div className={styles.navLinks}>
          <button
            data-ga-cta="nav_games"
            className={`${styles.navLink} ${isActive('/games')}`}
            onClick={() => router.push('/games')}
          >
            {t('games')}
          </button>
          <button
            data-ga-cta="nav_wiki"
            className={`${styles.navLink} ${isActive('/wiki')}`}
            onClick={() => router.push('/wiki')}
          >
            {t('wiki')}
          </button>
          <button
            data-ga-cta="nav_updates"
            className={`${styles.navLink} ${isActive('/updates')}`}
            onClick={() => router.push('/updates')}
          >
            {t('updates')}
          </button>
          <button
            data-ga-cta="nav_shop"
            className={`${styles.navLink} ${isActive('/shop')}`}
            onClick={() => router.push('/shop')}
          >
            {t('shop')}
          </button>
          <button
            data-ga-cta="nav_loyalty"
            className={`${styles.navLink} ${isActive('/loyalty')}`}
            onClick={() => router.push('/loyalty')}
          >
            {t('loyalty')}
          </button>
          <button
            data-ga-cta="nav_settings"
            className={`${styles.navLink} ${isActive('/settings')}`}
            onClick={() => router.push('/settings')}
          >
            {t('settings')}
          </button>

          <div className={styles.navDivider} />

          <LocaleSwitcher />
        </div>
      </div>
    </nav>
  );
}
