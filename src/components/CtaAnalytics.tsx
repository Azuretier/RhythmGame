'use client';

import { useEffect } from 'react';
import { sendGAEvent } from '@next/third-parties/google';
import { referralEvent } from '../lib/referral';

// Count a recognized external entry once per document, including in Strict Mode.
let checkedEntry = false;

function trackEntry() {
  if (checkedEntry) return;
  checkedEntry = true;
  try {
    const navigation = window.performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    const event = referralEvent(document.referrer, navigation?.type);
    if (event) sendGAEvent('event', event, {});
  } catch {
    // Analytics must not interfere with page interactions.
  }
}

// Only author-labelled controls are tracked. The event name is a built-in
// GA4 dimension, so it can be paired with session source / medium.
function trackCta(event: MouseEvent) {
  if (!(event.target instanceof Element)) return;
  const control = event.target.closest('[data-ga-cta]');
  if (!control || control.matches(':disabled, [aria-disabled="true"]')) return;
  if (event.type === 'auxclick' && (event.button !== 1 || !control.matches('a[href]'))) return;

  const id = control.getAttribute('data-ga-cta');
  if (!id || !/^[a-z][a-z0-9_]{0,31}$/.test(id)) return;
  try {
    // Do not send labels, form values, invite codes or custom URL parameters.
    sendGAEvent('event', `cta_${id}`, {});
  } catch {
    // A blocked analytics script must never interrupt navigation.
  }
}

export default function CtaAnalytics() {
  useEffect(() => {
    trackEntry();
    // Capture before a tab switch or route change replaces the control.
    document.addEventListener('click', trackCta, true);
    document.addEventListener('auxclick', trackCta, true);
    return () => {
      document.removeEventListener('click', trackCta, true);
      document.removeEventListener('auxclick', trackCta, true);
    };
  }, []);
  return null;
}
