import type { Metadata } from "next";
import localFont from "next/font/local";
import React from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { routing } from '@/i18n/routing';

import Provider from '../provider';
import { VersionProvider } from '@/lib/version/context';
import { ProfileProvider } from '@/lib/profile/context';
import { SkinProvider } from '@/lib/skin/context';
import { UiThemeProvider } from '@/lib/theme/context';
import { GoogleSyncProvider } from '@/lib/google-sync/context';
import { SkillTreeProvider } from '@/lib/skill-tree/context';
import { ShapeProvider } from '@/lib/shape/context';
import { InventoryProvider } from '@/lib/inventory/context';
import { LayoutConfigProvider } from '@/lib/layout/context';
import { ShopProvider } from '@/lib/shop/context';
import GlobalNav from '@/components/layout/GlobalNav';
import GlobalFooter from '@/components/layout/GlobalFooter';
import { buildGameJsonLd, buildPageMetadata } from '@/lib/seo';

import CtaAnalytics from '@/components/CtaAnalytics';
import { GoogleAnalytics } from "@next/third-parties/google";

const geistSans = localFont({
    src: "../fonts/GeistVF.woff",
    variable: "--font-geist-sans",
    weight: "100 900",
});
const geistMono = localFont({
    src: "../fonts/GeistMonoVF.woff",
    variable: "--font-geist-mono",
    weight: "100 900",
});

type Props = {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
};

// Generate static params for all locales
export function generateStaticParams() {
    return routing.locales.map((locale) => ({ locale }));
}

// Generate localized metadata for SEO
export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({ locale, namespace: 'meta' });

    return buildPageMetadata({
        locale,
        title: t('title'),
        description: t('description'),
        keywords: t('keywords'),
        openGraphTitle: t('ogTitle'),
        openGraphDescription: t('ogDescription'),
    });
}

export default async function LocaleLayout({ children, params }: Props) {
    const { locale } = await params;

    // Provide all messages to the client side
    const messages = await getMessages();

    const gaId = process.env.NEXT_PUBLIC_GA_ID?.trim();

    const t = await getTranslations({ locale, namespace: 'meta' });
    const jsonLd = buildGameJsonLd(locale, t('description'));

    return (
        <html lang={locale} suppressHydrationWarning>
            <head>
                <meta name="theme-color" content="#ffbd43" />
                <link rel="icon" href="/favicon.ico" />
                {jsonLd.map((schema, i) => (
                    <script
                        key={i}
                        type="application/ld+json"
                        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
                    />
                ))}
                {/* eslint-disable-next-line @next/next/no-page-custom-font */}
                <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Zen+Kaku+Gothic+New:wght@300;400;700&display=swap" rel="stylesheet" />
            </head>
            <body className={`${geistSans.variable} ${geistMono.variable} antialiased`} style={{ overflowX: 'hidden' }} suppressHydrationWarning>
                <NextIntlClientProvider messages={messages}>
                    <UiThemeProvider>
                        <ShapeProvider>
                        <GoogleSyncProvider>
                            <ProfileProvider>
                                <SkinProvider>
                                    <SkillTreeProvider>
                                        <InventoryProvider>
                                          <ShopProvider>
                                            <VersionProvider>
                                                <LayoutConfigProvider>
                                                    <Provider>
                                                        <GlobalNav />
                                                        {children}
                                                        <GlobalFooter />
                                                    </Provider>
                                                </LayoutConfigProvider>
                                            </VersionProvider>
                                          </ShopProvider>
                                        </InventoryProvider>
                                    </SkillTreeProvider>
                                </SkinProvider>
                            </ProfileProvider>
                        </GoogleSyncProvider>
                        </ShapeProvider>
                    </UiThemeProvider>
                </NextIntlClientProvider>
                {gaId && <><GoogleAnalytics gaId={gaId} /><CtaAnalytics /></>}
            </body>
        </html>
    );
}
