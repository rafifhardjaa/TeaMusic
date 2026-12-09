import assert from 'node:assert/strict';

/**
 * Server-side Spotify check. Mocks the token endpoint and the Web API so the
 * token cache, the 401 refresh, the null lookup and the 429 refusal are pinned
 * without real credentials.
 *
 * Run: bun run check:spotify
 */

process.env.SPOTIFY_CLIENT_ID = 'client';
process.env.SPOTIFY_CLIENT_SECRET = 'secret';
process.env.APP_ENV = 'test';

const { createApp } = await import('../apps/api/src/app');

const ITEM = {
  id: '1',
  name: 'Motion Sickness',
  artists: [{ name: 'Phoebe Bridgers' }],
  album: {
    name: 'Stranger in the Alps',
    images: [{ url: 'https://i.scdn.co/image/x' }],
  },
  duration_ms: 232_000,
  preview_url: 'https://p.scdn.co/clip',
  external_urls: { spotify: 'https://open.spotify.com/track/1' },
};

let tokenCalls = 0;
let nextStatus = 200;

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = String(input);

  if (url === 'https://accounts.spotify.com/api/token') {
    tokenCalls += 1;
    return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
  }

  if (nextStatus === 401) {
    nextStatus = 200;
    return new Response('{}', { status: 401 });
  }
  if (nextStatus === 429) {
    nextStatus = 200;
    return new Response('{}', { status: 429, headers: { 'retry-after': '7' } });
  }
  if (url.includes('/tracks/missing')) return new Response('{}', { status: 404 });
  if (url.includes('/search')) {
    return new Response(JSON.stringify({ tracks: { items: [ITEM] } }), { status: 200 });
  }
  if (url.includes('/tracks/')) return new Response(JSON.stringify(ITEM), { status: 200 });
  return new Response('{}', { status: 404 });
}) as typeof fetch;

const app = createApp();
const get = (path: string) => app.handle(new Request(`http://localhost${path}`));

const health = (await (await get('/api/health')).json()) as { provider: string };
assert.equal(health.provider, 'spotify');
console.log('ok  health reports spotify');

const found = (await (await get('/api/tracks/search?q=test&limit=12')).json()) as {
  tracks: Array<Record<string, unknown>>;
};
assert.equal(found.tracks[0]?.track_id, '1');
assert.equal(found.tracks[0]?.artist_name, 'Phoebe Bridgers');
assert.equal(found.tracks[0]?.preview_url, 'https://p.scdn.co/clip');
assert.equal(tokenCalls, 1);
console.log('ok  search maps Spotify to the normalized payload');

await get('/api/tracks/search?q=again');
assert.equal(tokenCalls, 1, 'a second search must reuse the cached token');
console.log('ok  token is cached across requests');

nextStatus = 401;
const looked = (await (await get('/api/tracks/1')).json()) as { track: Record<string, unknown> | null };
assert.equal(looked.track?.track_id, '1');
assert.equal(tokenCalls, 2, 'a 401 must force one fresh token');
console.log('ok  a 401 refreshes the token once and retries');

const missing = (await (await get('/api/tracks/missing')).json()) as { track: unknown };
assert.equal(missing.track, null);
console.log('ok  an unknown id answers a null track');

nextStatus = 429;
const throttled = await get('/api/tracks/search?q=busy');
assert.equal(throttled.status, 429);
assert.match(await throttled.text(), /rate-limiting/);
console.log('ok  a 429 becomes a readable refusal');

console.log('\nspotify.ts check passed');
