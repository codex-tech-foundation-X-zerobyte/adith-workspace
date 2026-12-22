import { test } from 'node:test';
import assert from 'node:assert/strict';
// Node 24 strips types, so the real helpers are tested directly.
const { parseYouTubeVideoId, parseWatchHtml, parseChannelLiveHtml } = await import('../src/lib/youtubeLive.ts');

test('watch link parsing', () => {
  assert.equal(parseYouTubeVideoId('https://www.youtube.com/watch?v=abcDEF123_-'), 'abcDEF123_-');
  assert.equal(parseYouTubeVideoId('https://youtu.be/abcDEF123_-?si=x'), 'abcDEF123_-');
  assert.equal(parseYouTubeVideoId('https://www.youtube.com/live/abcDEF123_-'), 'abcDEF123_-');
  assert.equal(parseYouTubeVideoId('https://evil.example/watch?v=abcDEF123_-'), null);
  assert.equal(parseYouTubeVideoId('not a link!!'), null);
});
test('live vs upcoming vs ended replay', () => {
  const head = '<meta name="title" content="ADITH test">';
  assert.equal(parseWatchHtml(head + '"isLiveNow":true,"isLiveContent":true', 'abcDEF123_-').live, true);
  assert.equal(parseWatchHtml(head + '"isLive":true,"isLiveContent":true', 'abcDEF123_-').live, true);
  assert.equal(parseWatchHtml(head + '"isUpcoming":true,"isLiveContent":true', 'abcDEF123_-').live, false);
  assert.equal(parseWatchHtml(head + '"isLiveContent":true', 'abcDEF123_-').live, false);
  assert.equal(parseWatchHtml(head, 'abcDEF123_-').live, false);
});
test('channel /live only when public live', () => {
  const live = '<link rel="canonical" href="https://www.youtube.com/watch?v=abcDEF123_-"><meta name="title" content="Opening">"isLiveNow":true';
  assert.deepEqual(parseChannelLiveHtml(live), { live: true, videoId: 'abcDEF123_-', title: 'Opening' });
  assert.equal(parseChannelLiveHtml('<link rel="canonical" href="https://www.youtube.com/@ADITHtech">').live, false);
});
