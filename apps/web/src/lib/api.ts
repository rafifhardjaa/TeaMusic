import { API_BASE_URL } from './env';
import type { ApiHealth, Track } from './types';
import { isAbortError } from './useLatestRequest';

/**
 * Absolute URL for an API path. Empty `API_BASE_URL` is the normal case — the
 * dev server proxies `/api`, and a same-origin deploy needs no prefix either.
 */
export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit & { signal?: AbortSignal }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiError('Cannot reach the API. Is apps/api running on port 8787?', 0);
  }

  const payload = (await response.json().catch(() => null)) as (T & { error?: string }) | null;

  if (!response.ok) {
    throw new ApiError(payload?.error ?? `Request failed with status ${response.status}`, response.status);
  }
  // A 2xx that is not JSON never comes from this API — the usual cause is a
  // wrong `VITE_API_BASE_URL` landing on the SPA rewrite, which answers any
  // path with `index.html`. Reading that as success would let the health
  // probe vouch for a backend that is not there.
  if (payload === null) {
    throw new ApiError('API answered with a non-JSON body. Check VITE_API_BASE_URL.', response.status);
  }
  return payload as T;
}

export function getHealth(signal?: AbortSignal): Promise<ApiHealth> {
  return request<ApiHealth>('/api/health', { signal });
}

/** What `apps/api` returns for a Spotify track. */
interface TrackDto {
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

function toTrack(item: TrackDto): Track {
  return {
    id: item.track_id,
    name: item.track_name,
    artist: item.artist_name,
    album: item.album,
    genre: item.genre,
    coverUrl: item.cover_url,
    previewUrl: item.preview_url,
    durationMs: item.duration_ms,
    externalUrl: item.external_url,
  };
}

function clampLimit(value: number, max: number): number {
  return Math.min(max, Math.max(1, Math.round(value)));
}

/**
 * Spotify marks `preview_url` deprecated and returns null for most catalog
 * tracks, so a clip is no longer a condition for sending. A track with no
 * preview still carries everything a message needs: id, name, artist, cover.
 */
export async function searchTracks(query: string, limit = 12, signal?: AbortSignal): Promise<Track[]> {
  const params = new URLSearchParams({
    q: query,
    limit: String(clampLimit(limit, 50)),
  });
  const payload = await request<{ tracks: TrackDto[] }>(`/api/tracks/search?${params}`, { signal });
  return payload.tracks
    .filter((item) => Boolean(item.track_id) && Boolean(item.cover_url))
    .map(toTrack)
    .slice(0, limit);
}

/**
 * Track lookups, keyed by Spotify id.
 *
 * A track id is immutable, so a hit cannot go stale within a session. This is
 * the app's only repeat traffic: the detail modal re-requests the same track on
 * every open, and seed hydration requests a few more.
 *
 * An id Spotify does not know answers 404, which the API turns into a null
 * track — as final as a hit, and cached as null for the same reason. Aborts,
 * transport failures and rate-limit refusals are never cached; they throw
 * before the cache is written.
 *
 * Insertion order doubles as recency: a cap that drops the oldest entry keeps
 * a long session from holding every track it ever opened.
 */
const TRACK_CACHE_MAX = 200;

const trackCache = new Map<string, Track | null>();

function setCachedTrack(id: string, track: Track | null): void {
  if (trackCache.size >= TRACK_CACHE_MAX) {
    const oldest = trackCache.keys().next().value;
    if (oldest !== undefined) trackCache.delete(oldest);
  }
  trackCache.set(id, track);
}

/**
 * Recovers a full track from a bare id. Messages only persist the id, so this
 * is how the detail modal gets hold of a preview URL.
 */
export async function getTrack(id: string, signal?: AbortSignal): Promise<Track | null> {
  if (trackCache.has(id)) return trackCache.get(id) ?? null;

  const payload = await request<{ track: TrackDto | null }>(`/api/tracks/${encodeURIComponent(id)}`, {
    signal,
  });
  const track = payload.track ? toTrack(payload.track) : null;
  setCachedTrack(id, track);
  return track;
}

/**
 * Absolute position where the 30 second preview starts, in milliseconds.
 * Null means Spotify's clip has no start tag; the caller falls back to manual
 * alignment. This is best-effort by design: a failed lookup must never stop a
 * preview from playing.
 */
export async function fetchPreviewOffset(trackId: string): Promise<number | null> {
  try {
    const payload = await request<{ offsetMs: number | null }>(
      `/api/preview-offset?id=${encodeURIComponent(trackId)}`,
    );
    return typeof payload.offsetMs === 'number' && Number.isFinite(payload.offsetMs)
      ? payload.offsetMs
      : null;
  } catch {
    return null;
  }
}
