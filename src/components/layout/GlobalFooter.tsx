'use client';

import { useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useLayoutConfig } from '@/lib/layout/context';
import styles from './GlobalFooter.module.css';

export default function GlobalFooter() {
  const { showFooter } = useLayoutConfig();
  const t = useTranslations();
  const router = useRouter();
  const pathname = usePathname();

  if (!showFooter || pathname !== '/') return null;

  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <span className={styles.copyright}>{t('footer.copyright')}</span>
        <div className={styles.footerLinks}>
          <button data-ga-cta="footer_wiki" className={styles.footerLink} onClick={() => router.push('/wiki')}>
            Wiki
          </button>
          <button data-ga-cta="footer_updates" className={styles.footerLink} onClick={() => router.push('/updates')}>
            Updates
          </button>
          <a
            data-ga-cta="footer_portfolio"
            className={styles.footerLink}
            href="https://azuret.me/"
            target="_blank"
            rel="noopener"
            referrerPolicy="strict-origin"
          >
            azuret.me
          </a>
          <a
            data-ga-cta="footer_github"
            className={styles.footerLink}
            href="https://github.com/Azuretier"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
