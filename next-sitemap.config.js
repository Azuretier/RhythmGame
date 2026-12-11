/** @type {import('next-sitemap').IConfig} */
const siteUrl = process.env.SITE_URL || 'https://azuretier.net';
const defaultLocale = 'ja';

const locales = [
  'ja', 'en', 'th', 'es', 'fr',
];

const routes = [
  '/',
  '/games',
  '/wiki',
  '/updates',
  '/loyalty',
  '/shop',
  '/settings',
  '/inventory',
  '/arena',
  '/minecraft',
  '/minecraft-board',
  '/minecraft-world',
  '/tower-defense',
  '/stories',
  '/chapter',
  '/echoes',
  '/t99',
  '/tetris-99',
];

function localizedPath(locale, route) {
  const cleanRoute = route === '/' ? '' : route;
  return locale === defaultLocale ? cleanRoute || '/' : `/${locale}${cleanRoute}`;
}

function priorityFor(route) {
  if (route === '/') return 1.0;
  if (route === '/games' || route === '/wiki') return 0.9;
  if (['/updates', '/tower-defense', '/minecraft', '/minecraft-board', '/minecraft-world'].includes(route)) {
    return 0.8;
  }
  return 0.7;
}

const localizedRoutes = new Set(
  locales.flatMap((locale) => routes.map((route) => localizedPath(locale, route))),
);

module.exports = {
  siteUrl,
  generateRobotsTxt: true,
  generateIndexSitemap: false,
  sitemapSize: 7000,

  exclude: [
    '/api/*',
    '/admin/*',
    '/images/*',
    '/minecraft/play*',
    '/*.png',
    '/*.jpg',
    '/net*',
  ],

  changefreq: 'weekly',
  priority: 0.7,

  additionalPaths: async () => {
    const lastmod = new Date().toISOString();

    return routes.flatMap((route) =>
      locales.map((locale) => ({
        loc: localizedPath(locale, route),
        changefreq: route === '/' || route === '/updates' ? 'daily' : 'weekly',
        priority: priorityFor(route),
        lastmod,
      })),
    );
  },

  transform: async (config, path) => {
    if (localizedRoutes.has(path) || path.includes('/minecraft/play')) return null;

    return {
      loc: path,
      changefreq: config.changefreq,
      priority: config.priority,
      lastmod: new Date().toISOString(),
    };
  },

  robotsTxtOptions: {
    policies: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/admin/', '/images/', '/minecraft/play', '/net*'],
      },
    ],
  },
};
