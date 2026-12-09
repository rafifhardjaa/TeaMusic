import assert from 'node:assert/strict';
import { getHealth, getTrack, searchTracks } from '../src/lib/api';
import type { Track } from '../src/lib/types';

/**
 * Self-check for the request layer and the getTrack cache.
 *
 * The cache has four branches where a mistake is silent: a wrongly cached null
 * reads as "no track" and kills preview playback, and a cached abort reads as
 * a permanently missing track after a single cancelled request. Both fail only
 * at runtime, in a browser, with no error — so they are pinned here instead.
 *
 * Run: bun run check:api
 */

const TRACK: Track = {
  id: '1',
  name: 'Motion Sickness',
  artist: 'Phoebe Bridgers',
  album: 'Stranger in the Alps',
  genre: '',
  coverUrl: 'https://i.scdn.co/image/cover',
  previewUrl: 'https://p.scdn.co/mp3-preview/clip',
  durationMs: 232_000,
  externalUrl: 'https://open.spotify.com/track/1',
};

/** What apps/api returns for a Spotify track. */
const DTO = {
  track_id: TRACK.id,
  track_name: TRACK.name,
  artist_name: TRACK.artist,
  album: TRACK.album,
  genre: TRACK.genre,
  cover_url: TRACK.coverUrl,
  preview_url: TRACK.previewUrl,
  duration_ms: TRACK.durationMs,
  external_url: TRACK.externalUrl,
};

type Reply = { ok: boolean; status: number; body: unknown };
let reply: Reply = { ok: true, status: 200, body: { track: DTO } };
let calls: string[] = [];

globalThis.fetch = (async (input: string) => {
  calls.push(input);
  if (reply.status === 0) throw new TypeError('connection refused');
  return {
    ok: reply.ok,
    status: reply.status,
    json: async () => {
      // Real response.json() rejects on a non-JSON body (e.g. index.html),
      // which is how the SPA-rewrite case arrives.
      if (reply.body === undefined) throw new SyntaxError('Unexpected token <');
      return reply.body;
    },
  } as Response;
}) as typeof fetch;

// 1. A hit is served from cache, not refetched.
assert.equal((await getTrack('1'))?.name, TRACK.name);
assert.equal((await getTrack('1'))?.name, TRACK.name);
assert.equal(calls.length, 1, 'second getTrack("1") should not hit the network');
assert.match(calls[0] ?? '', /\/api\/tracks\/1$/);
console.log('ok  hit is cached, no refetch');

// 2. A track the API answers as null is cached as null and not retried.
calls = [];
reply = { ok: true, status: 200, body: { track: null } };
assert.equal(await getTrack('gone'), null);
assert.equal(await getTrack('gone'), null);
assert.equal(calls.length, 1, 'a null lookup should be cached, not retried');
console.log('ok  null lookup is cached, not retried');

// 3. A transport failure is NOT cached: the next call must try again.
calls = [];
reply = { ok: true, status: 0, body: null };
await assert.rejects(() => getTrack('flaky'), /Cannot reach the API/);
assert.equal(calls.length, 1);
reply = { ok: true, status: 200, body: { track: DTO } };
assert.equal((await getTrack('flaky'))?.name, TRACK.name, 'a failed lookup must not poison the cache');
assert.equal(calls.length, 2);
console.log('ok  transport failure is not cached, later call succeeds');

// 3b. A rate-limit refusal is NOT cached either: it is about the moment, not
//     the track, and caching it would hide the track for the session.
calls = [];
reply = { ok: false, status: 429, body: { error: 'Spotify is rate-limiting this app.' } };
await assert.rejects(() => getTrack('throttled'), /rate-limiting/);
reply = { ok: true, status: 200, body: { track: DTO } };
assert.equal((await getTrack('throttled'))?.name, TRACK.name, 'a rate limit must not poison the cache');
console.log('ok  rate-limit refusal is not cached, later call succeeds');

// 4. Search maps the API shape and keeps tracks without a preview: Spotify
//    leaves preview_url null for most of the catalog, and a message can be
//    sent without a clip.
calls = [];
reply = {
  ok: true,
  status: 200,
  body: {
    tracks: [
      DTO,
      { ...DTO, track_id: '2', track_name: 'No Preview', preview_url: null },
    ],
  },
};
const found = await searchTracks('phoebe bridgers', 12);
assert.equal(found.length, 2, 'tracks without a preview are still returned');
assert.equal(found[0]?.name, TRACK.name);
assert.equal(found[1]?.previewUrl, null, 'a missing preview maps to null');
assert.match(calls[0] ?? '', /\/api\/tracks\/search\?/);
console.log('ok  search maps the DTO and keeps preview-less tracks');

// 5. A 2xx that is not JSON must not read as a healthy backend: a wrong
//    API_BASE_URL hits the SPA rewrite, which answers with index.html.
calls = [];
reply = { ok: true, status: 200, body: undefined };
await assert.rejects(() => getHealth(), /non-JSON/);
console.log('ok  non-JSON 2xx is rejected, not a fake success');

// 6. An abort propagates and is NOT cached as null.
globalThis.fetch = (async () => {
  throw new DOMException('Aborted', 'AbortError');
}) as typeof fetch;
await assert.rejects(
  () => getTrack('aborted'),
  (e: unknown) => e instanceof DOMException && e.name === 'AbortError',
);
calls = [];
globalThis.fetch = (async (input: string) => {
  calls.push(input);
  return { ok: true, status: 200, json: async () => ({ track: DTO }) } as Response;
}) as typeof fetch;
assert.equal((await getTrack('aborted'))?.name, TRACK.name, 'an abort must not be cached as a missing track');
assert.equal(calls.length, 1);
console.log('ok  abort propagates and is not cached');

console.log('\napi.ts cache check passed');
