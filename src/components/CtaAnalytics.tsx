'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { GoogleAnalytics } from '@next/third-parties/google';
import { referralEvent } from '../lib/referral';
import { measurementAllowed, recordAction, startActions } from '../lib/behavior';
import { observeBehavior } from '../lib/observeBehavior';

let checkedEntry = false;
const subscribe = () => () => {};
const serverSnapshot = () => false;

function Listeners({ path }: { path: string }) {
  useEffect(() => {
    const stop = startActions();
    if (!checkedEntry) {
      checkedEntry = true;
      const navigation = window.performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
      const event = referralEvent(document.referrer, navigation?.type);
      if (event) recordAction(event);
    }
    return stop;
  }, []);

  // Reset milestones on Next route changes. GA handles its own page_view.
  useEffect(() => observeBehavior(), [path]);
  return null;
}

export default function CtaAnalytics({ gaId }: { gaId: string }) {
  const path = usePathname();
  const enabled = useSyncExternalStore(subscribe, measurementAllowed, serverSnapshot);
  if (!enabled) return null;
  return <><GoogleAnalytics gaId={gaId} /><Listeners path={path} /></>;
}
