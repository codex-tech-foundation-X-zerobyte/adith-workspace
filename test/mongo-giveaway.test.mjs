import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  sanitizeLogValue,
  mongoDualWriteEnabled,
  hashEmailRef,
  buildGiveawayEventDoc,
  buildLeaderboardDoc,
} from '../src/lib/mongo-giveaway-core.ts';

test('disabled by default; requires flag true AND uri', () => {
  assert.equal(mongoDualWriteEnabled({}), false);
  assert.equal(mongoDualWriteEnabled({ MONGODB_DUAL_WRITE: 'false', MONGODB_URI: 'mongodb+srv://x' }), false);
  assert.equal(mongoDualWriteEnabled({ MONGODB_DUAL_WRITE: 'true' }), false);
  assert.equal(mongoDualWriteEnabled({ MONGODB_DUAL_WRITE: 'true', MONGODB_URI: '' }), false);
  assert.equal(mongoDualWriteEnabled({ MONGODB_DUAL_WRITE: 'true', MONGODB_URI: 'mongodb+srv://x' }), true);
});

test('sanitiser strips PII/secrets recursively incl. image', () => {
  const out = sanitizeLogValue({
    event: 'proof_submitted', name: 'Ada', email: 'a@b.c', phone: '080',
    password: 'p', secret: 's', token: 't', amount: 1000, reference: 'r',
    card: '4111', nin: '1', bvn: '2', authorization: 'Bearer x', api_key: 'k',
    image: 'data:image/png;base64,xx',
    metadata: { task_id: 'follow', points: 50, nested: { winner_email: 'w@b.c', apiKey: 'k2', ok: 1 } },
  });
  assert.deepEqual(out, { event: 'proof_submitted', metadata: { task_id: 'follow', points: 50, nested: { ok: 1 } } });
});

test('hashed email ref is sha256 of normalised email, no email leaked', () => {
  const expected = `sha256:${createHash('sha256').update('ada@example.com').digest('hex')}`;
  assert.equal(hashEmailRef('  Ada@Example.COM '), expected);
  assert.ok(!hashEmailRef('ada@example.com').includes('ada'));
});

test('giveaway event doc: hashed ref only, metadata sanitised', () => {
  const now = new Date('2026-12-16T00:00:00Z');
  const doc = buildGiveawayEventDoc('proof_submitted', 'Ada@Example.com',
    { task_id: 'follow', points: 50, image: 'data:image/png;base64,xx', name: 'Ada', email: 'ada@example.com' }, now);
  assert.deepEqual(doc, {
    event: 'proof_submitted',
    user_ref: hashEmailRef('ada@example.com'),
    metadata: { task_id: 'follow', points: 50 },
    source: 'adith-workspace',
    schema_version: 1,
    created_at: now,
  });
  assert.ok(!JSON.stringify(doc).includes('ada@example.com'));
  for (const ev of ['join', 'play', 'win']) {
    assert.equal(buildGiveawayEventDoc(ev, 'a@b.c', { game: 'spin', result: 'won' }).event, ev);
  }
});

test('leaderboard doc: hashed ref + points only', () => {
  const now = new Date('2026-12-16T00:00:00Z');
  assert.deepEqual(buildLeaderboardDoc('Ada@Example.com', 123.9, now), {
    user_ref: hashEmailRef('ada@example.com'),
    points: 123,
    source: 'adith-workspace',
    schema_version: 1,
    updated_at: now,
  });
  assert.equal(buildLeaderboardDoc('a@b.c', -5).points, 0);
});
