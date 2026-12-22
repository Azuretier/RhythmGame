import { test } from 'vitest';
import { measurementAllowed, sensitiveURL, validAction } from '../behavior';
import assert from 'node:assert/strict';

test('declines collection during SSR and flags private URLs before tag startup', () => {
  assert.equal(measurementAllowed(), false);
  for (const path of ['?sync=example', '?shop=success&session_id=example', '?%74oken=value',
    'en/admin/dashboard', '#access_token=key', '?ROOM_CODE=private', '?email=test']) {
    assert(sensitiveURL('https://example.org/' + path), path);
  }
  assert(!sensitiveURL('https://example.org/'));
  assert(!sensitiveURL('https://example.org/wiki#tutorials'));
});

test('rejects invalid, oversized and unrecognized event labels', () => {
  for (const label of ['ref_x', 'cta_hero_play', 'seen_home_nutrition', 'depth_75',
    'visible_30s', 'art_archive_ready', 'play_solo_start', 'community_like_success']) {
    assert(validAction(label));
  }
  for (const label of ['event', 'email_private', 'cta_', 'ui_A', 'ui_' + 'a'.repeat(38),
    'ui_/path?code=private', 'ui_a@example.org', 'ui_free text']) {
    assert(!validAction(label));
  }
});
