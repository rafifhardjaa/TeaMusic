#!/usr/bin/env bun
/**
 * Rewrites whispers written before the Spotify switch.
 *
 * Rows from the old provider keep an iTunes id, and older Spotify rows still
 * carry a 30 second preview. Both are matched by track and artist and updated
 * to a Spotify id with no clip.
 *
 * Run with the service role key in the environment:
 *   bun apps/api/scripts/migrate-itunes-to-spotify.ts --dry-run
 *   bun apps/api/scripts/migrate-itunes-to-spotify.ts
 */

interface MessageRow {
  id: string;
  track_id: string;
  track_name: string;
  artist_name: string;
  cover_url: string | null;
  preview_url: string | null;
}

interface SpotifyTrack {
  id: string;
  album?: { images?: { url?: string }[] };
}

const NUMERIC_ID = /^\d+$/;
const PAGE_SIZE = 1000;
const ROW_DELAY_MS = 250;
const SUPABASE_SELECT = 'id,track_id,track_name,artist_name,cover_url,preview_url';

type LegacyCandidate = Pick<MessageRow, 'track_id' | 'preview_url'>;

/** A numeric track id is an iTunes id; a clip means the row predates the switch. */
export function isLegacy(row: LegacyCandidate): boolean {
  return NUMERIC_ID.test(row.track_id) || Boolean(row.preview_url?.trim());
}

/** Spotify matches the fielded query first, then the plain one. */
export function queriesFor(trackName: string, artistName: string): [string, string] {
  return [`track:${trackName} artist:${artistName}`, `${trackName} ${artistName}`];
}

function required(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  console.error(`Missing ${names.join(' or ')}. Set it in the environment, or in apps/api/.env.local.`);
  process.exit(1);
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function readRows(baseUrl: string, key: string): Promise<MessageRow[]> {
  const rows: MessageRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const response = await fetch(
      `${baseUrl}/rest/v1/messages?select=${SUPABASE_SELECT}&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` } },
    );
    if (!response.ok) {
      throw new Error(`Reading messages failed: ${response.status} ${await response.text()}`);
    }
    const batch = (await response.json()) as MessageRow[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
  }
}

async function spotifyToken(clientId: string, clientSecret: string): Promise<string> {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!response.ok) throw new Error(`Spotify token request failed: ${response.status}`);

  const payload = (await response.json()) as { access_token?: string };
  if (!payload.access_token) throw new Error('Spotify token response had no access_token');
  return payload.access_token;
}

async function findTrack(
  token: string,
  trackName: string,
  artistName: string,
): Promise<SpotifyTrack | null> {
  for (const query of queriesFor(trackName, artistName)) {
    const url = new URL('https://api.spotify.com/v1/search');
    url.searchParams.set('type', 'track');
    url.searchParams.set('limit', '1');
    url.searchParams.set('q', query);

    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`Spotify search failed: ${response.status}`);

    const payload = (await response.json()) as { tracks?: { items?: SpotifyTrack[] } };
    const match = payload.tracks?.items?.[0];
    if (match) return match;
  }
  return null;
}

async function patchRow(
  baseUrl: string,
  key: string,
  row: MessageRow,
  track: SpotifyTrack,
): Promise<void> {
  const response = await fetch(`${baseUrl}/rest/v1/messages?id=eq.${encodeURIComponent(row.id)}`, {
    method: 'PATCH',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      track_id: track.id,
      cover_url: track.album?.images?.[0]?.url || row.cover_url,
      preview_url: null,
    }),
  });
  if (!response.ok) {
    throw new Error(`Update ${row.id} failed: ${response.status} ${await response.text()}`);
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const baseUrl = required('SUPABASE_URL', 'VITE_SUPABASE_URL').replace(/\/+$/, '');
  const serviceKey = required('SUPABASE_SERVICE_ROLE_KEY');
  const clientId = required('SPOTIFY_CLIENT_ID');
  const clientSecret = required('SPOTIFY_CLIENT_SECRET');

  const rows = await readRows(baseUrl, serviceKey);
  const legacy = rows.filter(isLegacy);
  console.log(`${rows.length} rows, ${legacy.length} need migration${dryRun ? ' (dry run)' : ''}.`);

  const token = await spotifyToken(clientId, clientSecret);
  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  for (const [index, row] of legacy.entries()) {
    const label = `${row.track_name} - ${row.artist_name}`;
    try {
      const match = await findTrack(token, row.track_name, row.artist_name);
      if (!match) {
        skipped += 1;
        console.log(`skip   ${row.id}  ${label}`);
      } else if (dryRun) {
        migrated += 1;
        console.log(`would  ${row.id}  ${label} -> ${match.id}`);
      } else {
        await patchRow(baseUrl, serviceKey, row, match);
        migrated += 1;
        console.log(`ok     ${row.id}  ${label} -> ${match.id}`);
      }
    } catch (error) {
      failed += 1;
      console.log(`fail   ${row.id}  ${label}: ${describe(error)}`);
    }

    if (index < legacy.length - 1) await Bun.sleep(ROW_DELAY_MS);
  }

  console.log(
    `\n${dryRun ? 'Dry run' : 'Done'}: ${migrated} migrated, ${skipped} skipped, ${failed} failed.`,
  );
  if (failed > 0) process.exitCode = 1;
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(describe(error));
    process.exit(1);
  });
}
