import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';

export const SITE_URL = 'https://azuretier.net';
export const SITE_NAME = 'Azuretia';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/rhythmia.png`;
export const SEO_LOCALES = ['ja', 'en', 'th', 'es', 'fr'] as const;

export const OG_LOCALES: Record<string, string> = {
  ja: 'ja_JP',
  en: 'en_US',
  th: 'th_TH',
  es: 'es_ES',
  fr: 'fr_FR',
  ru: 'ru_RU',
  zh: 'zh_CN',
  pt: 'pt_BR',
  de: 'de_DE',
  ko: 'ko_KR',
  ar: 'ar',
  hi: 'hi_IN',
  it: 'it_IT',
  tr: 'tr_TR',
  nl: 'nl_NL',
  pl: 'pl_PL',
  vi: 'vi_VN',
  id: 'id_ID',
  uk: 'uk_UA',
  sv: 'sv_SE',
  cs: 'cs_CZ',
  ro: 'ro_RO',
  el: 'el_GR',
  he: 'he_IL',
  ms: 'ms_MY',
  fa: 'fa_IR',
};

export function getLocalePrefix(locale: string) {
  return locale === routing.defaultLocale ? '' : `/${locale}`;
}

export function getLocalizedPath(locale: string, path = '/') {
  const normalizedPath = path === '/' ? '' : path.startsWith('/') ? path : `/${path}`;
  return `${getLocalePrefix(locale)}${normalizedPath}` || '/';
}

export function getCanonicalUrl(locale: string, path = '/') {
  return `${SITE_URL}${getLocalizedPath(locale, path) === '/' ? '' : getLocalizedPath(locale, path)}`;
}

export function getLanguageAlternates(path = '/') {
  const languages = Object.fromEntries(
    SEO_LOCALES.map((locale) => [locale, getCanonicalUrl(locale, path)])
  ) as Record<string, string>;

  languages['x-default'] = getCanonicalUrl(routing.defaultLocale, path);
  return languages;
}

type PageMetadataOptions = {
  locale: string;
  path?: string;
  title: string;
  description: string;
  keywords?: string | string[];
  image?: string;
  openGraphTitle?: string;
  openGraphDescription?: string;
};

export function buildPageMetadata({
  locale,
  path = '/',
  title,
  description,
  keywords,
  image = DEFAULT_OG_IMAGE,
  openGraphTitle = title,
  openGraphDescription = description,
}: PageMetadataOptions): Metadata {
  const url = getCanonicalUrl(locale, path);
  const ogLocale = OG_LOCALES[locale] || OG_LOCALES.en;
  const isIndexedLocale = SEO_LOCALES.includes(locale as (typeof SEO_LOCALES)[number]);

  return {
    title,
    description,
    keywords,
    metadataBase: new URL(SITE_URL),
    alternates: {
      canonical: url,
      languages: getLanguageAlternates(path),
    },
    openGraph: {
      title: openGraphTitle,
      description: openGraphDescription,
      url,
      images: [{ url: image, width: 1200, height: 630 }],
      locale: ogLocale,
      alternateLocale: SEO_LOCALES
        .map((value) => OG_LOCALES[value])
        .filter((value) => value !== ogLocale),
      type: 'website',
      siteName: SITE_NAME,
    },
    twitter: {
      card: 'summary_large_image',
      site: '@Azuretier',
      title: openGraphTitle,
      description: openGraphDescription,
      images: [image],
    },
    robots: isIndexedLocale ? undefined : {
      index: false,
      follow: true,
    },
  };
}

export function buildGameJsonLd(locale: string, description: string) {
  const url = getCanonicalUrl(locale, '/');

  return [
    {
      '@context': 'https://schema.org',
      '@type': ['VideoGame', 'WebApplication'],
      name: 'RHYTHMIA',
      alternateName: ['Azuretia', 'azuretier.net'],
      url,
      image: DEFAULT_OG_IMAGE,
      description,
      inLanguage: SEO_LOCALES,
      applicationCategory: 'GameApplication',
      operatingSystem: 'Web Browser',
      browserRequirements: 'Requires JavaScript and a modern web browser',
      genre: ['Rhythm', 'Puzzle', 'Music', 'Falling Block'],
      gamePlatform: 'Web Browser',
      playMode: ['SinglePlayer', 'MultiPlayer', 'CoOp'],
      numberOfPlayers: {
        '@type': 'QuantitativeValue',
        minValue: 1,
        maxValue: 99,
      },
      author: {
        '@type': 'Person',
        name: 'Azuretier',
        url: SITE_URL,
      },
      publisher: {
        '@type': 'Person',
        name: 'Azuretier',
        url: SITE_URL,
      },
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      alternateName: 'azuretier.net',
      url: SITE_URL,
      inLanguage: SEO_LOCALES,
    },
  ];
}
