'use client';

import { useSyncExternalStore } from 'react';

// Only the source class crosses domains. Never copy an arbitrary query,
// personal identifier or referrer URL into another site's campaign.
export function cameFromX(landing: string, referrer: string): boolean {
  try {
    const source = new URL(landing).searchParams.get('utm_source')?.toLowerCase();
    if (source) return ['x', 'x.com', 'twitter', 'twitter.com', 't.co'].includes(source);
    return !!referrer && /(^|\.)(x\.com|twitter\.com|t\.co)$/.test(new URL(referrer).hostname);
  } catch {
    return false;
  }
}

function entryFromX() {
  const navigation = performance.getEntriesByType?.('navigation')[0];
  return cameFromX(navigation?.name || location.href, document.referrer);
}

// Browser navigation entries are immutable during client-side route changes.
const subscribe = () => () => {};
const serverSnapshot = () => false;

export function useSiteLink(placement: 'footer_portfolio') {
  const viaX = useSyncExternalStore(subscribe, entryFromX, serverSnapshot);
  const campaign = viaX ? 'site_link_via_x' : 'site_link';
  return `https://azuret.me/?utm_source=azuretier.net&utm_medium=referral&utm_campaign=${campaign}&utm_content=${placement}`;
}
