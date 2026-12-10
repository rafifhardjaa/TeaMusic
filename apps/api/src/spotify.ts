import { config } from './config';

/**
 * Spotify Web API access, behind this API. The browser never sees the client
 * secret, and the search result is normalized into the snake_case shape the
 * client already persists.
 */

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_BASE = 'https://api.spotify.com/v1';
const MARKET = 'US';

/** Spotify /search rejects more than 10 items per type. */
const SEARCH_LIMIT_MAX = 10;

export interface SpotifyTrack {
  track_id: string;
  track_name: string;
  artist_name: string;
  album: string;
  genre: string;
  cover_url: string;
  preview_url: string | null;
  duration_ms: number;
  external_url: string;
}

interface SpotifyItem {
  id: string;
  name: string;
  artists: Array<{ name: string }>;
  album: { name: string; images: Array<{ url: string }> };
  duration_ms: number;
  preview_url: string | null;
  external_urls?: { spotify?: string };
}

/**
 * Carries the upstream status so the route layer can answer with the same one
 * instead of collapsing every failure into a 500.
 */
export class SpotifyError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'SpotifyError';
    this.status = status;
  }
}

interface CachedToken {
  value: string;
  /** Epoch ms after which the token is treated as spent. */
  expiresAt: number;
}

/**
 * Module scope keeps one token per isolate, so a search keystroke does not
 * hit the token endpoint. A cold isolate simply asks once.
 */
let cached: CachedToken | null = null;

async function accessToken(): Promise<string> {
  if (cached && Date.now() < cached.expiresAt) return cached.value;

  if (!config.spotifyClientId || !config.spotifyClientSecret) {
    throw new SpotifyError('Spotify is not configured on this API.', 503);
  }

  const basic = btoa(`${config.spotifyClientId}:${config.spotifyClientSecret}`);
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      authorization: `Basic ${basic}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!response.ok) {
    throw new SpotifyError('Spotify rejected the app credentials.', 502);
  }

  const payload = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!payload.access_token || !payload.expires_in) {
    throw new SpotifyError('Spotify returned an incomplete token.', 502);
  }

  // Expire a minute early so a token never dies mid-request.
  cached = {
    value: payload.access_token,
    expiresAt: Date.now() + Math.max(0, payload.expires_in - 60) * 1000,
  };
  return cached.value;
}

async function spotifyRequest<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${await accessToken()}` },
    });

    // The cached token was revoked or aged out between our check and the call.
    if (response.status === 401 && attempt === 0) {
      cached = null;
      continue;
    }
    if (response.status === 429) {
      const retry = response.headers.get('retry-after');
      throw new SpotifyError(
        `Spotify is rate-limiting this app. Try again in ${retry ? `${retry}s` : 'a minute'}.`,
        429,
      );
    }
    if (!response.ok) {
      throw new SpotifyError(`Spotify request failed with status ${response.status}`, response.status);
    }
    return (await response.json()) as T;
  }

  throw new SpotifyError('Spotify request failed.', 502);
}

function toTrack(item: SpotifyItem): SpotifyTrack {
  return {
    track_id: item.id,
    track_name: item.name,
    artist_name: item.artists.map((artist) => artist.name).join(', '),
    album: item.album.name,
    // Track objects carry no genre; artists do, at the cost of another call.
    genre: '',
    cover_url: item.album.images[0]?.url ?? '',
    preview_url: item.preview_url ?? null,
    duration_ms: item.duration_ms,
    external_url: item.external_urls?.spotify ?? '',
  };
}

export async function searchSpotifyTracks(query: string, limit: number): Promise<SpotifyTrack[]> {
  const capped = Math.min(SEARCH_LIMIT_MAX, Math.max(1, Math.round(limit)));
  const payload = await spotifyRequest<{ tracks?: { items?: SpotifyItem[] } }>('/search', {
    q: query,
    type: 'track',
    limit: String(capped),
    market: MARKET,
  });
  return (payload.tracks?.items ?? []).map(toTrack);
}

/**
 * Where inside the track the anonymous preview begins.
 *
 * The Web API returns `preview_url: null` for most tracks, so the clip address
 * only exists in the Embed page. The clip itself is a literal excerpt, and the
 * Embed clock is relative to it. Lyrics are timed against the full track, so
 * the lyric component needs this number or the highlight sits minutes behind.
 *
 * Some preview MP3s carry an ID3 GEOB `metadata.json` whose `start_time` is the
 * absolute position; it lives in the first bytes, so one ranged request is
 * enough. Older previews carry no tag, and there is no reliable substitute:
 * answer null and let the client fall back to a manual alignment.
 */
const EMBED_TRACK_URL = 'https://open.spotify.com/embed/track/';
const PREVIEW_TAG_BYTES = 98_304;
const OFFSET_CACHE_MAX = 200;
const offsetCache = new Map<string, number | null>();

export async function previewOffsetMs(trackId: string): Promise<number | null> {
  if (offsetCache.has(trackId)) return offsetCache.get(trackId) ?? null;

  const offset = await readPreviewOffset(trackId);

  if (offsetCache.size >= OFFSET_CACHE_MAX) {
    const oldest = offsetCache.keys().next().value;
    if (oldest !== undefined) offsetCache.delete(oldest);
  }
  offsetCache.set(trackId, offset);
  return offset;
}

async function readPreviewOffset(trackId: string): Promise<number | null> {
  try {
    const embed = await fetch(`${EMBED_TRACK_URL}${encodeURIComponent(trackId)}`, {
      headers: { 'user-agent': 'Mozilla/5.0' },
    });
    if (!embed.ok) return null;

    const html = await embed.text();
    const clip = /https:\/\/p\.scdn\.co\/mp3-preview\/[A-Za-z0-9]+/.exec(html)?.[0];
    if (!clip) return null;

    const audio = await fetch(clip, {
      headers: { range: `bytes=0-${PREVIEW_TAG_BYTES - 1}` },
    });
    if (!audio.ok) return null;

    // The tag is plain JSON inside the ID3 frame; latin1 round-trips every
    // byte, and `TextDecoder` exists in both Bun and Workers.
    const text = new TextDecoder('latin1').decode(await audio.arrayBuffer());
    const seconds = Number(/"start_time"\s*:\s*([0-9]+(?:\.[0-9]+)?)/.exec(text)?.[1]);
    return Number.isFinite(seconds) ? Math.round(seconds * 1000) : null;
  } catch {
    return null;
  }
}

/** A track Spotify does not know answers 404, which is a final "no track". */
export async function lookupSpotifyTrack(id: string): Promise<SpotifyTrack | null> {
  try {
    const item = await spotifyRequest<SpotifyItem>(`/tracks/${encodeURIComponent(id)}`, {
      market: MARKET,
    });
    return toTrack(item);
  } catch (error) {
    if (error instanceof SpotifyError && error.status === 404) return null;
    throw error;
  }
}
