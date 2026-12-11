import assert from 'node:assert/strict';
import { readLikedIds, writeLikedIds } from '../src/lib/likedIds';

/**
 * Self-check for the device-local liked ids.
 *
 * Two failures are silent in the browser: a corrupted value that throws and
 * takes the provider down with it, and a blocked write (private mode, full
 * quota) that surfaces as an unhandled error in a click handler. Both are
 * driven here with fake storage, no DOM.
 *
 * Run: bun run check:likes
 */

function reader(value: string | null) {
  return { getItem: () => value };
}

assert.deepEqual([...readLikedIds(reader(null))], [], 'no stored value is an empty set');
assert.deepEqual([...readLikedIds(reader('not json'))], [], 'malformed JSON is ignored');
assert.deepEqual([...readLikedIds(reader('{"a":1}'))], [], 'a non-array value is ignored');
assert.deepEqual(
  [...readLikedIds(reader('["a",1,"b",null]'))],
  ['a', 'b'],
  'only string ids survive a mixed array',
);
console.log('ok  reads tolerate missing, malformed and mixed values');

const written: Record<string, string> = {};
writeLikedIds(new Set(['a', 'b']), {
  setItem: (key, value) => {
    written[key] = value;
  },
});
assert.deepEqual(Object.keys(written), ['teamusic_liked_ids'], 'the documented key is used');
assert.deepEqual(JSON.parse(written.teamusic_liked_ids ?? ''), ['a', 'b']);
console.log('ok  writes the documented key and JSON array');

assert.doesNotThrow(() =>
  writeLikedIds(new Set(['a']), {
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  }),
);
console.log('ok  a blocked write does not throw');

console.log('\nliked ids check passed');
