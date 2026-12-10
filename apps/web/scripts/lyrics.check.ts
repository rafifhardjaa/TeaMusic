import assert from 'node:assert/strict';
import { activeIndexAt, cleanTrackTitle, offsetFromTap, parseLyrics } from '../src/lib/lyrics';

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

// A known preview offset replaces the guess: the clip is at 40s, so line 0 is
// due immediately and line 1 after one second.
assert.equal(activeIndexAt(preview, 0, 30_000, 40_000), 0);
assert.equal(activeIndexAt(preview, 1_200, 30_000, 40_000), 1);
// An explicit zero means the preview really does start at the top of the song,
// even though the first line is late.
assert.equal(activeIndexAt(preview, 0, 30_000, 0), 0);
assert.equal(activeIndexAt(preview, 41_500, 30_000, 0), 1);

const plain = parseLyrics({ syncedLyrics: '', plainLyrics: 'a\n\n b ' });
assert.deepEqual(plain, [
  { timeMs: null, text: 'a' },
  { timeMs: null, text: 'b' },
]);
assert.equal(activeIndexAt(plain, 50_000, 200_000), -1);

assert.deepEqual(parseLyrics(null), []);

// Tapping the line at 40s after 5s of a mid-song preview puts the clip's
// origin at the midpoint of that line's window (40..41s), minus the elapsed 5s.
assert.equal(offsetFromTap(preview, 0, 5_000), 35_500);
// The last line has no next timestamp, so its window is two seconds long.
assert.equal(offsetFromTap(preview, 1, 500), 41_500);
assert.equal(offsetFromTap(plain, 0, 500), null);

assert.equal(cleanTrackTitle('Supernatural (feat. Someone)'), 'Supernatural');
assert.equal(cleanTrackTitle('Love Story - Remastered'), 'Love Story');
assert.equal(cleanTrackTitle('  Plain Title  '), 'Plain Title');

console.log('lyrics check passed');
