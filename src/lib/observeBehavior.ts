import { recordAction } from './behavior';

const ID = /^[a-z][a-z0-9_]{0,31}$/;
const EXCLUDED = '[data-ga-private], [contenteditable]:not([contenteditable="false"]), form, input, textarea, [role="textbox"], [inert], :disabled, [aria-disabled="true"]';
const CONTROL = '[data-ga-cta],[data-ga-action],a[href],button,summary,[role="button"],[role="tab"],[role="switch"]';

function privateView() {
  // The address can remain unchanged while a private app occupies the page.
  const tab = document.querySelector<HTMLElement>('[data-ga-tab]')?.dataset.gaTab;
  return !!tab && !['home', 'links', 'profiles', 'h'].includes(tab)
    || /^\/(?:e|english|l|lol-memo|n|nutrition|workout)(?:\/|$)/.test(location.pathname);
}

function available(target: EventTarget | null): target is Element {
  return target instanceof Element && !target.closest(EXCLUDED) && !privateView();
}

// Capture before React changes the target. A labelled action takes precedence
// over fallback controls. Never read a label, destination string or form value.
function activation(event: MouseEvent) {
  if (!available(event.target)) return;
  const el = event.target.closest(CONTROL);
  if (!el || (event.type === 'auxclick' && (event.button !== 1 || !el.matches('a[href]')))) return;
  const id = el.getAttribute('data-ga-cta');
  if (id !== null) {
    if (ID.test(id)) recordAction('cta_' + id);
    return;
  }
  if (el.closest('[data-ga-explicit], [role="dialog"], [aria-modal="true"]')) return;
  const action = el.getAttribute('data-ga-action');
  if (action !== null) {
    if (ID.test(action)) recordAction('ui_' + action);
    return;
  }
  if (el instanceof HTMLAnchorElement) {
    if (el.hasAttribute('download')) recordAction('ui_download');
    else if (el.origin !== location.origin) recordAction('ui_external_link');
    else recordAction(el.hash && el.pathname === location.pathname ? 'ui_anchor' : 'ui_internal_link');
  } else if (el.matches('summary')) {
    recordAction(el.closest('details')?.open ? 'ui_collapse' : 'ui_expand');
  } else if (el.matches('[role="tab"]')) recordAction('ui_tab');
  else if (el.matches('[role="switch"]')) recordAction('ui_toggle');
  else recordAction('ui_button');
}

function media(event: Event) {
  const el = event.target;
  if (!available(el) || !(el instanceof HTMLMediaElement) || el.autoplay) return;
  if (event.type === 'pause' && el.ended) return;
  recordAction('media_' + event.type);
}

function fullscreen() {
  if (!privateView()) recordAction(document.fullscreenElement ? 'ui_fullscreen_enter' : 'ui_fullscreen_exit');
}

// Count a labelled control once after one continuous second at least 50% in
// view. Avoid attributing impressions to a covered button or a background tab.
function observeControls(seen: Set<string>) {
  if (!window.IntersectionObserver) return () => {};
  const waiting = new Map<Element, number>();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const el = entry.target;
      const id = el.getAttribute('data-ga-cta') || '';
      clearTimeout(waiting.get(el));
      waiting.delete(el);
      if (entry.intersectionRatio < 0.5 || !entry.isIntersecting || seen.has(id) || !ID.test(id)) continue;
      waiting.set(el, window.setTimeout(() => {
        waiting.delete(el);
        if (document.hidden || !el.isConnected || seen.has(id) || !available(el)) return;
        const box = el.getBoundingClientRect();
        const center = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (!center || !el.contains(center)) return;
        seen.add(id);
        observer.unobserve(el);
        recordAction('seen_' + id);
      }, 1000));
    }
  }, { threshold: 0.5 });
  const scan = () => document.querySelectorAll('[data-ga-cta]').forEach(el => observer.observe(el));
  scan();
  // Allow for lazy content and introductory transitions without observing
  // every mutation in animated pages or games.
  const rescan = window.setTimeout(scan, 1800);
  return () => {
    clearTimeout(rescan);
    observer.disconnect();
    waiting.forEach(timer => clearTimeout(timer));
  };
}

function observeView() {
  if (privateView() || document.querySelector('[data-ga-view="loading"]')) return () => {};
  const seen = new Set<string>();
  const thresholds = [10, 30, 60, 180];
  let foreground = 0;
  let since = 0;
  let timer = 0;
  let running = false;
  let stopObserving = () => {};
  let depth = 0;
  let frame = 0;

  function tick() {
    const elapsed = foreground + performance.now() - since;
    while (thresholds.length && elapsed >= thresholds[0] * 1000) {
      recordAction('visible_' + thresholds.shift() + 's');
    }
    if (thresholds.length) timer = window.setTimeout(tick, thresholds[0] * 1000 - elapsed);
  }
  function visibility() {
    if (running === !document.hidden) return;
    running = !document.hidden;
    if (running) {
      since = performance.now();
      stopObserving = observeControls(seen);
      tick();
    } else {
      foreground += performance.now() - since;
      clearTimeout(timer);
      stopObserving();
    }
  }
  function scroll(event: Event) {
    if (frame || !running) return;
    const el = event.target === document ? document.scrollingElement : event.target;
    if (!(el instanceof Element) || el.closest(EXCLUDED)) return;
    if (el !== document.scrollingElement && !el.matches('[data-ga-scroll], main')
      && (el.clientHeight < innerHeight * 0.65 || el.clientWidth < innerWidth * 0.5)) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const range = el.scrollHeight - el.clientHeight;
      if (range < 32 || !running) return;
      const percent = 100 * el.scrollTop / range;
      for (const n of [25, 50, 75, 90, 100]) {
        if (depth < n && (percent >= n || range - el.scrollTop < 1)) {
          depth = n;
          recordAction('depth_' + n);
        }
      }
    });
  }
  document.addEventListener('scroll', scroll, { capture: true, passive: true });
  document.addEventListener('visibilitychange', visibility);
  visibility();
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    stopObserving();
    document.removeEventListener('scroll', scroll, true);
    document.removeEventListener('visibilitychange', visibility);
  };
}

export function observeBehavior() {
  document.addEventListener('click', activation, true);
  document.addEventListener('auxclick', activation, true);
  document.addEventListener('fullscreenchange', fullscreen);
  const mediaEvents = ['play', 'pause', 'ended'] as const;
  mediaEvents.forEach(type => document.addEventListener(type, media, true));
  let cleanup = observeView();
  // Observe only the explicit tab/screen markers, never text or DOM content.
  const changes = new MutationObserver(() => {
    cleanup();
    cleanup = observeView();
  });
  changes.observe(document.body, { subtree: true, attributeFilter: ['data-ga-tab', 'data-ga-view'] });
  return () => {
    changes.disconnect();
    cleanup();
    document.removeEventListener('click', activation, true);
    document.removeEventListener('auxclick', activation, true);
    document.removeEventListener('fullscreenchange', fullscreen);
    mediaEvents.forEach(type => document.removeEventListener(type, media, true));
  };
}
