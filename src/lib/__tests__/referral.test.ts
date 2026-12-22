import assert from 'node:assert/strict';
import { test } from 'vitest';
import { referralEvent } from '../referral';

test('groups recognized external origins without exposing paths or queries', () => {
  for (const [host, expected] of Object.entries({
    'azuret.me': 'ref_azuret_me',
    'www.azuret.me': 'ref_azuret_me',
    'x.com': 'ref_x', 't.co': 'ref_x', 'mobile.twitter.com': 'ref_x',
    'discord.gg': 'ref_discord', 'discord.com': 'ref_discord',
    'github.com': 'ref_github', 'www.google.co.jp': 'ref_google',
    'www.google.com': 'ref_google', 'www.bing.com': 'ref_bing',
  })) {
    assert.equal(referralEvent('https://' + host + '/path?private=1', 'navigate'), expected);
  }
});

test('does not guess missing, internal, unsupported or lookalike sources', () => {
  for (const value of [
    '', 'broken', 'https://azuretier.net/', 'https://notx.com/', 'https://x.com.example.org',
    'https://unknown.example/?source=x.com', 'https://github.com@example.org/', 'ftp://t.co/a',
  ]) assert.equal(referralEvent(value), undefined);
});

test('does not count reloads or history traversal as new referrals', () => {
  assert.equal(referralEvent('https://t.co/', 'reload'), undefined);
  assert.equal(referralEvent('https://t.co/', 'back_forward'), undefined);
});
