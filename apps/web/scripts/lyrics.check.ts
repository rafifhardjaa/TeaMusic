import assert from 'node:assert/strict';
import { activeIndexAt, parseLyrics } from '../src/lib/lyrics';

/**
 * Self-check for the LRC parse and the highlight clock.
 *
 * Both branches are silent when wrong: a bad regex leaves the card with no
 * lyrics at all, and an unmapped preview pins the highlight to line 0 while the
 * player runs. Neither throws, so they are pinned here.
 *
 * Run: bun run check:lyrics
 */

const timed = parseLyrics({
  syncedLyrics: '[ar:Test]\n[00:18.18]Yeah, yeah\n[00:20.82]Second\n[00:26.425]Third',
  plainLyrics: 'ignored when timed lines exist',
});

assert.equal(timed.length, 3);
assert.equal(timed[0]?.timeMs, 18_180);
assert.equal(timed[2]?.timeMs, 26_425);
assert.equal(activeIndexAt(timed, 0, 200_000), 0);
assert.equal(activeIndexAt(timed, 19_000, 200_000), 0);
assert.equal(activeIndexAt(timed, 27_000, 200_000), 2);

// A 30 second clip whose first line is due at 40s starts at that line, not at 0.
const preview = parseLyrics({ syncedLyrics: '[00:40.00]Late\n[00:41.00]Next' });
assert.equal(activeIndexAt(preview, 0, 30_000), 0);
assert.equal(activeIndexAt(preview, 1_500, 30_000), 1);

// A full track is read straight off its own clock.
assert.equal(activeIndexAt(preview, 0, 200_000), 0);

const plain = parseLyrics({ syncedLyrics: '', plainLyrics: 'a\n\n b ' });
assert.deepEqual(plain, [
  { timeMs: null, text: 'a' },
  { timeMs: null, text: 'b' },
]);
assert.equal(activeIndexAt(plain, 50_000, 200_000), -1);

assert.deepEqual(parseLyrics(null), []);

console.log('lyrics check passed');
