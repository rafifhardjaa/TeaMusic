import { Elysia, t, type ElysiaAdapter } from 'elysia';
import { config } from './config';
import { ZODIAC_SIGNS, MOODS } from './domain';
import { imageRoutes } from './image';
import { logBreadcrumb, logError } from './log';
import { checkRateLimit } from './rateLimit';
import {
  SpotifyError,
  lookupSpotifyTrack,
  previewOffsetMs,
  searchSpotifyTracks,
} from './spotify';

/**
 * What this API carries: the static surface (health, zodiac/mood metadata),
 * the cover-art proxy canvas export needs, and the error sink the browser
 * reports crashes to.
 *
 * Track search and lookup DO live here: the Spotify client secret must stay on
 * the server, and one cached Client Credentials token serves every visitor.
 * The preview start offset rides along for the same reason: only the server
 * can read the Embed page and the clip's ID3 tag. See `src/spotify.ts` and
 * `apps/web/src/lib/api.ts`.
 *
 * Message persistence is likewise absent: the browser talks to Supabase
 * directly with the publishable key, per ARCHITECTURE.md ("Supabase handles
 * direct data insertion and retrieval").
 *
 * The same app object serves both deployments: `src/index.ts` builds it for
 * Bun (local development, anything that runs a process), `src/worker.ts` for
 * Cloudflare Workers. Nothing below may assume which one it is.
 */

/**
 * CORS for the one case that needs it: a deploy where the frontend and this API
 * are on different origins (Vercel on teamusic.my.id, this API on
 * api.teamusic.my.id). During development the Vite proxy makes everything
 * same-origin, so these headers change nothing locally.
 *
 * Exactly one origin is echoed back — the configured ALLOWED_ORIGIN, never
 * `*` and never a reflected unknown Origin. A request without an Origin header
 * (curl, server-to-server) is not a CORS request and gets no headers at all.
 */
/**
 * A browser lowercases the host of an Origin header; an env file is typed by
 * hand and may arrive with a capital, a trailing slash or a stray space. The
 * comparison normalizes the configured value once per value seen — re-derived
 * only when a deploy reconfigures it — so a deploy does not fail closed for a
 * reason nobody would think to check. The echoed origin stays exactly what the
 * browser sent, which is what the spec asks for.
 */
const corsHeaders = (origin: string): Record<string, string> => ({
  'access-control-allow-origin': origin,
  vary: 'Origin',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
});

/** Any RFC 4122 shape, version digits included: the database is the judge. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Builds the app. Called exactly once per process (Bun) or per Worker isolate
 * (Cloudflare). On Workers that call happens at module scope — workerd permits
 * code generation while a module evaluates and rejects it once requests are in
 * flight — which is *before* wrangler's `[vars]` exist. Nothing below may read
 * `config` at build time; the origin check reads it per request instead, after
 * `reconfigure()` has swapped the deploy's values in.
 */
export function createApp(adapter?: ElysiaAdapter) {
  // Memo rather than a factory-time capture: the configured origin is not
  // known yet when this app is compiled, and reconfiguring it later must
  // reach the running app without rebuilding the routing table.
  let normalizedOrigin = '';
  let seenOrigin = '';
  const allowedOrigin = (): string => {
    if (seenOrigin !== config.allowedOrigin) {
      seenOrigin = config.allowedOrigin;
      normalizedOrigin = (config.allowedOrigin.trim().replace(/\/+$/, '') || '').toLowerCase();
    }
    return normalizedOrigin;
  };

  return new Elysia(adapter ? { adapter } : {})
    .onRequest(async ({ request, set }) => {
      const origin = request.headers.get('origin');
      const allowed = origin !== null && origin.toLowerCase() === allowedOrigin();

      // Preflight is answered here with no body: routing past this point would
      // 404 an OPTIONS request, and the browser needs the 204 to proceed.
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: allowed && origin !== null ? corsHeaders(origin) : { vary: 'Origin' },
        });
      }

      if (allowed && origin !== null) {
        Object.assign(set.headers, corsHeaders(origin));
      }

      /*
        Abuse control for the routes that cost something, before any handler
        runs — a limited request never reaches the proxy or the error sink.
        The preflight above returns first, so an OPTIONS never spends a Redis
        round trip. `cf-connecting-ip` is Cloudflare's view of the client; a
        Bun dev process has no such header and shares one bucket, which is
        irrelevant locally, where the limiter is typically off anyway.
      */
      const limited = await checkRateLimit(new URL(request.url).pathname, request.headers.get('cf-connecting-ip'));
      if (limited) {
        const headers: Record<string, string> = {
          'content-type': 'application/json; charset=utf-8',
          'retry-after': String(limited.retryAfterSec),
        };
        // A Response returned from here replaces the `set.headers` assigned
        // above wholesale, so the CORS pair is re-attached by hand — a
        // browser must be able to read the 429 it caused.
        if (allowed && origin !== null) Object.assign(headers, corsHeaders(origin));
        return new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429, headers });
      }
    })
    /**
     * Nothing that describes this process — a raw exception, a provider's status
     * text, a stack — reaches a client unless the deploy has explicitly turned
     * detail on. Anything unhandled is an "Internal Server Error", full stop.
     */
    .onError(({ code, error, set }) => {
      if (code === 'VALIDATION') {
        set.status = 422;
        return { error: 'Invalid request' };
      }
      if (code === 'NOT_FOUND') {
        set.status = 404;
        return { error: 'Not found' };
      }
      if (error instanceof SpotifyError) {
        set.status = error.status;
        // The upstream status is a detail about someone else's infrastructure;
        // the message names what the caller can do about it.
        return { error: error.message };
      }

      set.status = 500;
      if (config.debug) {
        logError(`[${code}]`, error);
        return { error: error instanceof Error ? error.message : 'Internal error' };
      }
      return { error: 'Internal Server Error' };
    })
    .use(imageRoutes)

    .get('/api/health', () => ({ ok: true, provider: 'spotify' as const }))

    .get('/api/meta', () => ({ zodiac: ZODIAC_SIGNS, moods: MOODS, provider: 'spotify' as const }))

    /**
     * Track catalog, proxied here so the Spotify client secret never reaches a
     * browser and so one shared token serves every visitor.
     */
    .get(
      '/api/tracks/search',
      async ({ query }) => {
        const tracks = await searchSpotifyTracks(query.q, query.limit ?? 12);
        return { tracks };
      },
      {
        query: t.Object({
          q: t.String({ minLength: 1, maxLength: 200 }),
          limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50 })),
        }),
      },
    )

    .get(
      '/api/tracks/:id',
      async ({ params }) => {
        const track = await lookupSpotifyTrack(params.id);
        return { track };
      },
      { params: t.Object({ id: t.String({ minLength: 1, maxLength: 64 }) }) },
    )

    /**
     * Absolute position where the 30 second preview starts, in milliseconds.
     * Null means the preview carries no tag and the client must align by hand.
     * A track id is immutable, so the answer is cacheable for a day.
     */
    .get(
      '/api/preview-offset',
      async ({ query, set }) => {
        set.headers['cache-control'] = 'public, max-age=86400';
        const offsetMs = await previewOffsetMs(query.id);
        return { offsetMs };
      },
      { query: t.Object({ id: t.String({ pattern: '^[0-9A-Za-z]{22}$' }) }) },
    )

    /**
     * One like or unlike per request. The browser owns the optimistic state;
     * this route is the only writer, and it holds the service-role key so the
     * database never has to expose an UPDATE policy to the publishable key.
     *
     * The RPC returns the new count, or null when the id does not exist — the
     * one case that has to stay distinguishable from "0 likes".
     */
    .post(
      '/api/messages/:id/like',
      async ({ params, body, set }) => {
        if (!UUID.test(params.id)) {
          set.status = 400;
          return { error: 'Invalid message id' };
        }

        const action = (body as { action?: unknown } | null | undefined)?.action;
        if (action !== 'like' && action !== 'unlike') {
          set.status = 400;
          return { error: 'Invalid action' };
        }

        if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
          set.status = 503;
          return { error: 'Likes are unavailable' };
        }

        let response: Response;
        try {
          response = await fetch(`${config.supabaseUrl}/rest/v1/rpc/toggle_message_like`, {
            method: 'POST',
            headers: {
              apikey: config.supabaseServiceRoleKey,
              authorization: `Bearer ${config.supabaseServiceRoleKey}`,
              'content-type': 'application/json',
            },
            body: JSON.stringify({
              target_id: params.id,
              delta: action === 'like' ? 1 : -1,
            }),
          });
        } catch {
          set.status = 502;
          return { error: 'Like service unavailable' };
        }

        if (!response.ok) {
          set.status = 502;
          return { error: 'Like service unavailable' };
        }

        const result: unknown = await response.json().catch(() => null);
        if (result === null) {
          set.status = 404;
          return { error: 'Message not found' };
        }

        const likesCount = Number(result);
        if (!Number.isFinite(likesCount)) {
          set.status = 502;
          return { error: 'Like service unavailable' };
        }

        set.headers['cache-control'] = 'no-store';
        return { id: params.id, likes_count: likesCount };
      },
      {
        params: t.Object({ id: t.String({ maxLength: 64 }) }),
        // Any action value is accepted by the parser and judged by hand, so an
        // unknown action is a 400 instead of Elysia's default 422.
        body: t.Optional(t.Object({ action: t.Optional(t.Any()) })),
      },
    )

    /**
     * Receives errors the browser caught but React swallowed. Without this the
     * only record of a production crash is someone's local console, which is
     * never read.
     *
     * Two tiers, because "never log anything" and "log everything" are both
     * wrong. The breadcrumb is always on: one line, no stack, every field
     * sanitized first — a timestamp, which part of the app, which route, and a
     * message stripped of paths, tokens and variable values. That is what a
     * production deploy records. The stacks behind it are debug-only, because
     * they name files on a machine and describe how it is put together.
     *
     * Deliberately open: no auth, because the browser has none to present. The
     * validators cap every field, so the worst case is a few hundred bytes of
     * log noise from anyone who finds the endpoint.
     */
    .post(
      '/api/errors',
      async ({ body }) => {
        logBreadcrumb({ where: body.where, name: body.name, message: body.message, href: body.href });
        logError(`[client:${body.where}] ${body.name}: ${body.message}`);
        if (body.stack) logError(body.stack);
        if (body.componentStack) logError(body.componentStack);
        logError(`  at ${body.href} (${body.at})`);
        return { ok: true };
      },
      {
        body: t.Object({
          message: t.String({ maxLength: 1000 }),
          name: t.String({ maxLength: 200 }),
          stack: t.Optional(t.String({ maxLength: 8000 })),
          componentStack: t.Optional(t.String({ maxLength: 8000 })),
          where: t.String({ maxLength: 200 }),
          href: t.String({ maxLength: 2000 }),
          at: t.String({ maxLength: 40 }),
        }),
      },
    );
}
