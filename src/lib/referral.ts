// Bounded labels only. Leave GA4's source, medium and page_referrer untouched.
const sources: Record<string, string> = {
  'x.com': 'ref_x',
  'twitter.com': 'ref_x',
  't.co': 'ref_x',
  'discord.com': 'ref_discord',
  'discord.gg': 'ref_discord',
  'discordapp.com': 'ref_discord',
  'github.com': 'ref_github',
  'google.com': 'ref_google',
  'google.co.jp': 'ref_google',
  'bing.com': 'ref_bing',
  'azuret.me': 'ref_azuret_me',
};

export function referralEvent(referrer: string, navigation?: NavigationTimingType) {
  if (!referrer || navigation === 'reload' || navigation === 'back_forward') return;
  try {
    const { protocol, hostname } = new URL(referrer);
    if (protocol !== 'https:' && protocol !== 'http:') return;
    for (const [domain, event] of Object.entries(sources)) {
      if (hostname === domain || hostname.endsWith('.' + domain)) return event;
    }
  } catch {
    // A missing or invalid referrer is not evidence of a particular source.
  }
}
