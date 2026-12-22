import { sendGAEvent } from '@next/third-parties/google';

// Never derive an event name from text, form data, a URL or a user identifier.
const EVENT = /^(?:cta|seen|ref|view|art|play|ui|community|depth|visible|media)_[a-z0-9_]+$/;
const PRIVATE_KEY = /^(?:sync|session_id|token|access_token|auth|key|code|email|password|room|room_code|invite|uid)$/i;

export function sensitiveURL(value: string) {
  if (!value) return false;
  const url = new URL(value);
  return /(?:^|\/)admin(?:\/|$)/i.test(url.pathname)
    || Array.from(url.searchParams.keys()).some(key => PRIVATE_KEY.test(key))
    || /(?:token|sync|password|session_id)=/i.test(url.hash);
}

export function validAction(name: string) {
  return EVENT.test(name) && name.length <= 40;
}

// This check runs before mounting the Google tag, including for payment returns
// where the application may already have removed a query from the address bar.
export function measurementAllowed() {
  if (typeof window === 'undefined') return false;
  try {
    const prefs = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (prefs.globalPrivacyControl || prefs.doNotTrack === '1') return false;
    const original = window.performance.getEntriesByType?.('navigation')[0]?.name;
    return !sensitiveURL(location.href) && !sensitiveURL(original || '') && !sensitiveURL(document.referrer);
  } catch {
    return false;
  }
}

let state: 'initial' | 'active' | 'stopped' = 'initial';
const initial: string[] = [];

// A child can reach a milestone before the tag's initial effect (fast iframes).
// Buffer only fixed labels in memory and only until the first mount.
export function recordAction(name: string) {
  if (state === 'stopped' || !validAction(name) || !measurementAllowed()) return;
  if (state === 'initial') {
    if (initial.length < 12 && !initial.includes(name)) initial.push(name);
    return;
  }
  try {
    const referrer = document.referrer ? new URL(document.referrer).origin + '/' : '';
    sendGAEvent('event', name, {
      page_location: location.origin + location.pathname,
      page_referrer: referrer,
    });
  } catch {
    // A blocked tag must not affect the underlying action.
  }
}

export function startActions() {
  state = 'active';
  initial.splice(0).forEach(recordAction);
  return () => { state = 'stopped'; };
}
