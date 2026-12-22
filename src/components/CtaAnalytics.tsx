'use client';

import { useEffect } from 'react';
import { sendGAEvent } from '@next/third-parties/google';

// Only author-labelled controls are tracked. The event name is a built-in
// GA4 dimension, so it can be paired with session source and manual ad content.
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
