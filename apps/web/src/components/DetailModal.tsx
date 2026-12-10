import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  ArrowsInSimple,
  ArrowsOutSimple,
  Crosshair,
  DownloadSimple,
  InstagramLogo,
  Minus,
  PlayCircle,
  Plus,
  ShareNetwork,
  Waveform,
} from '@phosphor-icons/react';
import { downloadStoryCard, shareMessage, shareStoryImage } from '../lib/share';
import { useCoverColor } from '../lib/coverColor';
import { useToast } from '../store/toast';
import { MOOD_META, ZODIAC_META } from '../lib/constants';
import { timeAgo } from '../lib/format';
import { applyPageSeo, messageSeo, routeSeo } from '../lib/seo';
import { startVibeBack } from '../lib/vibeBack';
import { useLatestRequest } from '../lib/useLatestRequest';
import { parseLyrics, type LyricLine } from '../lib/lyrics';
import { useAudioStore } from '../store/audio';
import type { Message } from '../lib/types';
import { StoryCard } from './StoryCard';
import { Button } from './ui/Button';
import { MetaLabel } from './ui/Card';
import { Modal } from './ui/Modal';
import { CoverArt } from './ui/CoverArt';
import { PreviewToggle } from './PreviewControls';

const HEADING_ID = 'detail-modal-heading';

/**
 * Spotify track ids are 22 base62 characters. Rows written before the provider
 * moved still hold an iTunes id, and Spotify answers those embeds with "Page
 * not available", so they keep their stored 30 second clip instead.
 */
const SPOTIFY_TRACK_ID = /^[0-9A-Za-z]{22}$/;

interface Props {
  message: Message | null;
  onClose: () => void;
}

export function DetailModal({ message, onClose }: Props) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  const stop = useAudioStore((state) => state.stop);
  const showToast = useToast((state) => state.show);

  const open = Boolean(message);
  const shareUrl = message ? `${window.location.origin}/?m=${message.id}` : '';

  useEffect(() => {
    if (!open) stop();
  }, [open, stop]);

  // The store owns one detached <audio>, not a node inside the dialog, so the
  // teardown has to be delegated to it. This runs on unmount as well as on
  // close, which covers the case where the page drops the whole subtree.
  useEffect(() => stop, [stop]);

  // The tab follows the card: an open message is a shareable URL of its own,
  // so the head describes it for as long as the dialog is up, and the cleanup
  // puts back the route it was opened from. Both Home's `?m=` deep link and
  // the Browse picker render this component, which is why the rewrite lives
  // here instead of in either caller.
  const { pathname } = useLocation();
  useEffect(() => {
    if (!message) return;
    applyPageSeo(messageSeo(message));
    return () => applyPageSeo(routeSeo(pathname));
  }, [message, pathname]);

  /*
   * LRCLIB answers by track and artist, so the result is keyed by that pair:
   * reopening the same whisper reuses the lines, and a different one cannot
   * show the previous lyrics while its own request is in flight. A miss is
   * ordinary and renders nothing.
   */
  const lyricsFetcher = useLatestRequest();
  const [lyrics, setLyrics] = useState<{ key: string; lines: LyricLine[] } | null>(null);
  const trackName = message?.trackName ?? '';
  const artistName = message?.artistName ?? '';
  const lyricsKey = trackName && artistName ? `${trackName}\u0000${artistName}` : '';

  useEffect(() => {
    if (!lyricsKey) return;

    const req = lyricsFetcher.begin();
    const key = lyricsKey;
    // iTunes titles carry "(feat. …)", "[Remix]" and "- Remastered" tails that
    // LRCLIB's exact lookup does not match, so the query uses the bare title.
    const cleanTitle =
      trackName
        .replace(/\s*[([].*?[)\]]/g, '')
        .replace(/\s+-\s+.*$/, '')
        .trim() || trackName;
    const params = new URLSearchParams({ track_name: cleanTitle, artist_name: artistName });

    type LyricsPayload = { syncedLyrics?: unknown; plainLyrics?: unknown } | null;
    const searchFallback = async (miss: LyricsPayload): Promise<LyricsPayload> => {
      const response = await fetch(`https://lrclib.net/api/search?${params}`, {
        signal: req.signal,
      });
      if (!response.ok) return miss;
      const list: unknown = await response.json();
      if (!Array.isArray(list)) return miss;
      const match = list.find(
        (item): item is { syncedLyrics: string } =>
          typeof item?.syncedLyrics === 'string' && item.syncedLyrics.trim().length > 0,
      );
      return match ?? miss;
    };

    fetch(`https://lrclib.net/api/get?${params}`, { signal: req.signal })
      .then(async (response) => {
        const data: LyricsPayload = response.ok ? await response.json() : null;
        const synced = typeof data?.syncedLyrics === 'string' && data.syncedLyrics.trim();
        return synced ? data : await searchFallback(data);
      })
      .catch((error: unknown) => {
        if (req.stale() || (error instanceof DOMException && error.name === 'AbortError')) {
          return null;
        }
        return searchFallback(null);
      })
      .then((data) => {
        if (!data || req.stale()) return;
        const lines = parseLyrics(data);
        if (lines.length) setLyrics({ key, lines });
      })
      .catch(() => {
        // Aborts and misses both leave the card out of the layout.
      });
  }, [artistName, lyricsFetcher, lyricsKey, trackName]);

  const lyricLines = lyrics?.key === lyricsKey ? lyrics.lines : [];

  async function handleShare() {
    if (!message) return;
    setFeedback(null);
    const result = await shareMessage(message, shareUrl);
    if (result === 'copied') {
      showToast('Link copied to clipboard!');
    } else if (result === 'failed') {
      setFeedback('Could not share');
    }
  }

  /**
   * Closes the loop: prefills the composer with this track and the opposite
   * mood, then returns to the form. Sender is never stored, so the answer is
   * anonymous too — the user picks a new recipient in the form.
   */
  function handleVibeBack() {
    if (!message) return;
    startVibeBack(message);
    stop();
    onClose();
    navigate('/');
  }

  /**
   * The 1920px export card is mounted only while an export runs, so it cannot
   * cost the page a paint while someone scrolls. One frame is enough for React
   * to mount it before the capture reads the node.
   */
  const mountForExport = () => new Promise<void>((resolve) => setTimeout(resolve, 120));

  async function handleDownload() {
    if (!message) return;
    setBusy('download');
    setFeedback(null);
    await mountForExport();
    try {
      if (!storyRef.current) throw new Error('missing export card');
      await downloadStoryCard(storyRef.current, message.recipient);
      setFeedback('Image saved');
    } catch {
      setFeedback('Could not render the image');
    } finally {
      setBusy(null);
    }
  }

  async function handleShareStory() {
    if (!message) return;
    setBusy('share');
    setFeedback(null);
    await mountForExport();
    try {
      if (!storyRef.current) throw new Error('missing export card');
      const result = await shareStoryImage(storyRef.current, message);
      if (result === 'downloaded') {
        showToast('Story card saved — upload to Instagram Story and add the song sticker');
      } else if (result === 'failed') {
        setFeedback('Could not share the image');
      }
    } finally {
      setBusy(null);
    }
  }

  const canEmbed = message ? SPOTIFY_TRACK_ID.test(message.trackId) : false;

  return (
    <Modal open={open} onClose={onClose} labelledBy={HEADING_ID}>
      {message ? (
        <div className="space-y-7">
          <div className="pr-8">
            <MetaLabel>{timeAgo(message.createdAt)}</MetaLabel>
            <h2 id={HEADING_ID} className="mt-2 font-serif text-3xl leading-tight text-ink">
              A song for {message.recipient}
            </h2>
            <p className="mt-3 font-handwriting text-2xl leading-snug text-ink">
              “{message.message}”
            </p>
          </div>

          <NowPlayingCard key={message.id} message={message} lines={lyricLines} canEmbed={canEmbed} />

          {message.zodiac || message.mood ? (
            <div className="flex flex-wrap items-center gap-2">
              {message.zodiac ? (
                <span className="rounded-full border border-line px-3 py-1 text-xs text-ink-soft">
                  {ZODIAC_META[message.zodiac].label}
                </span>
              ) : null}
              {message.mood ? (
                <span className="rounded-full border border-line px-3 py-1 text-xs text-ink-soft">
                  {MOOD_META[message.mood].label}
                </span>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 border-t border-line pt-6">
            {/* The reply action is the primary one: it is what turns a received
                whisper into a new message. Share and download stay secondary. */}
            <Button onClick={handleVibeBack}>
              <ArrowCounterClockwise size={15} weight="light" />
              Answer with a track
            </Button>
            <Button variant="secondary" onClick={() => void handleShare()}>
              <ShareNetwork size={15} weight="light" />
              Share
            </Button>
            <Button variant="secondary" onClick={() => void handleShareStory()} disabled={busy !== null}>
              <InstagramLogo size={15} weight="light" />
              {busy === 'share' ? 'Preparing' : 'Share to Story'}
            </Button>
            <Button variant="secondary" onClick={() => void handleDownload()} disabled={busy !== null}>
              <DownloadSimple size={15} weight="light" />
              {busy === 'download' ? 'Rendering' : 'Download image'}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </div>

          {feedback ? <MetaLabel className="block">{feedback}</MetaLabel> : null}

          {/* Zero-footprint clip, mounted only during an export: the 1920px
              card must not add scroll height or a background paint while the
              dialog is open. */}
          {busy ? (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed top-0 left-0 -z-50 h-0 w-0 overflow-hidden opacity-0 [contain:layout_paint]"
            >
              <StoryCard key={message.id} ref={storyRef} message={message} />
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

/** 50% keeps white text clear of the tint while the hue still reads. */
function darkenCover(hex: string): string {
  const channel = (offset: number) =>
    Math.round(parseInt(hex.slice(offset, offset + 2), 16) * 0.5)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

const FALLBACK_BG = '#4A1C28';

function NowPlayingCard({
  message,
  lines,
  canEmbed,
}: {
  message: Message;
  lines: LyricLine[];
  canEmbed: boolean;
}) {
  const tint = useCoverColor(message.coverUrl);
  const background = tint ? darkenCover(tint) : FALLBACK_BG;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const lyricsContainerRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLButtonElement>(null);
  // Spotify throttles its clock, so each reported position becomes a wall-clock
  // anchor that is advanced locally between updates. A zero start is a real
  // start, which is what keeps the first line from freezing.
  const syncAnchorRef = useRef({ basePositionMs: 0, wallTimeMs: 0 });
  const [positionMs, setPositionMs] = useState(0);
  const [isPaused, setIsPaused] = useState(true);
  const [manualLineIndex, setManualLineIndex] = useState<number | null>(null);
  const [manualOffsetMs, setManualOffsetMs] = useState(0);
  const [isPreviewClip, setIsPreviewClip] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const hasSyncedLyrics = lines.some((line) => line.timeMs !== null);
  const sendPlay = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      { command: 'play' },
      'https://open.spotify.com',
    );
  }, []);

  // Spotify posts readiness and its clock on this channel. Origin is the trust
  // boundary; the payload arrives either bare or nested, and sometimes as JSON.
  useEffect(() => {
    if (!canEmbed) return;

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://open.spotify.com') return;

      let raw: unknown = event.data;
      if (typeof raw === 'string') {
        try {
          raw = JSON.parse(raw);
        } catch {
          return;
        }
      }
      type PlaybackPayload = {
        type?: unknown;
        position?: unknown;
        duration?: unknown;
        isPaused?: unknown;
      };
      const data = raw as { type?: unknown; payload?: PlaybackPayload } | null;
      const payload: PlaybackPayload | null = data?.payload ?? (data as PlaybackPayload | null);
      const type = data?.type ?? payload?.type;

      if (type === 'ready') {
        sendPlay();
        return;
      }
      if (type !== 'playback_update') return;

      setIsPaused(Boolean(payload?.isPaused));

      // Some clients post seconds instead of milliseconds. A duration below
      // 1000 can only be seconds, so both fields are scaled together.
      let position = typeof payload?.position === 'number' ? payload.position : null;
      let duration = typeof payload?.duration === 'number' ? payload.duration : null;
      if (duration !== null && duration > 0 && duration < 1000) {
        duration *= 1000;
        if (position !== null) position *= 1000;
      }
      if (duration !== null) {
        setIsPreviewClip(duration > 0 && duration <= 31_000);
      }
      if (position !== null) {
        syncAnchorRef.current = { basePositionMs: position, wallTimeMs: Date.now() };
        setPositionMs(position);
      }
      setManualLineIndex(null);
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [canEmbed, message.id, sendPlay]);

  // A manual offset lets a tap lock the list to the line that is actually
  // audible, which matters when a 30 second preview starts mid-song.
  const effectivePositionMs = Math.max(0, positionMs + manualOffsetMs);

  // The last line due at the effective position. Before the first timestamp the
  // first line is highlighted as soon as playback has started, so the list
  // never sits entirely dim while the clock runs.
  let syncedActiveIndex = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const at = lines[i]?.timeMs;
    if (at !== null && at !== undefined && at <= effectivePositionMs) syncedActiveIndex = i;
  }
  if (syncedActiveIndex === -1 && !isPaused && lines.length > 0) syncedActiveIndex = 0;
  const activeLine = manualLineIndex ?? syncedActiveIndex;

  const readAnchor = useCallback(() => {
    const { basePositionMs, wallTimeMs } = syncAnchorRef.current;
    if (!wallTimeMs) return;
    setPositionMs(Math.max(0, basePositionMs + (Date.now() - wallTimeMs)));
  }, []);

  // Spotify throttles playback_postMessages, so between them the anchor is
  // advanced by wall-clock time. A new message re-anchors it, which keeps the
  // highlight drift-free without accumulating timer error.
  useEffect(() => {
    if (isPaused) return;
    const tick = () => readAnchor();
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [isPaused, readAnchor]);

  // Mobile browsers throttle timers in a backgrounded tab, so the clock is
  // re-read from the anchor the moment the page comes back to the foreground.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') readAnchor();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [readAnchor]);

  // Scroll only the lyrics container so the surrounding modal never shifts.
  useEffect(() => {
    const container = lyricsContainerRef.current;
    const activeEl = activeLineRef.current;
    if (!container || !activeEl || isPaused || !hasSyncedLyrics) return;
    const targetScrollTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, targetScrollTop), behavior: 'smooth' });
  }, [activeLine, isPaused, hasSyncedLyrics]);

  return (
    <div
      className="w-full overflow-hidden rounded-2xl border border-white/10 shadow-xl transition-colors duration-500"
      style={{ backgroundColor: background }}
    >
      {canEmbed ? (
        <iframe
          ref={frameRef}
          title="Spotify player"
          src={`https://open.spotify.com/embed/track/${encodeURIComponent(message.trackId)}?utm_source=generator&autoplay=1&theme=0`}
          width="100%"
          height={80}
          className="block border-0"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          onLoad={sendPlay}
        />
      ) : (
        // A legacy iTunes id has no Spotify embed, so its identity and clip stay.
        <div className="flex items-center gap-4 p-3">
          <CoverArt src={message.coverUrl} alt="" className="h-16 w-16" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-serif text-base text-white/90">{message.trackName}</p>
            <p className="truncate text-sm text-white/60">{message.artistName}</p>
          </div>
          {message.previewUrl ? (
            <PreviewToggle id={message.trackId} previewUrl={message.previewUrl} size={17} />
          ) : null}
        </div>
      )}

      {lines.length ? (
        <div className="border-t border-white/10 px-5 pt-3.5 pb-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-[11px] font-bold tracking-wider text-white/75 uppercase">
                Lyrics
              </span>
              {!isPaused && hasSyncedLyrics ? (
                <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium tracking-normal text-white/70 normal-case">
                  <Waveform size={13} className="text-white/80" />
                  Synced
                </span>
              ) : (
                <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium tracking-normal text-white/60 normal-case">
                  <PlayCircle
                    size={13}
                    weight="fill"
                    className="shrink-0 animate-pulse text-white/75 motion-reduce:animate-none"
                  />
                  Paused
                </span>
              )}
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setManualOffsetMs((value) => value - 500)}
                aria-label="Shift lyrics half a second earlier"
                title="Shift lyrics half a second earlier"
                className="flex h-10 items-center gap-0.5 rounded-full bg-black/25 px-2 text-[10px] font-medium text-white/80 transition-colors hover:bg-black/40 md:h-6 md:px-1.5"
              >
                <Minus size={11} weight="bold" />
                0.5s
              </button>
              <button
                type="button"
                onClick={() => setManualOffsetMs((value) => value + 500)}
                aria-label="Shift lyrics half a second later"
                title="Shift lyrics half a second later"
                className="flex h-10 items-center gap-0.5 rounded-full bg-black/25 px-2 text-[10px] font-medium text-white/80 transition-colors hover:bg-black/40 md:h-6 md:px-1.5"
              >
                <Plus size={11} weight="bold" />
                0.5s
              </button>
              {manualOffsetMs !== 0 ? (
                <button
                  type="button"
                  onClick={() => setManualOffsetMs(0)}
                  className="flex h-10 items-center rounded-full bg-black/25 px-2 text-[10px] font-medium text-white/80 transition-colors hover:bg-black/40 md:h-6 md:px-1.5"
                >
                  Reset
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
                aria-label={expanded ? 'Collapse lyrics' : 'Expand lyrics'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/25 text-white/90 transition-colors hover:bg-black/40 md:h-7 md:w-7"
              >
                {expanded ? (
                  <ArrowsInSimple size={14} weight="bold" />
                ) : (
                  <ArrowsOutSimple size={14} weight="bold" />
                )}
              </button>
            </div>
          </div>

          {hasSyncedLyrics && isPreviewClip ? (
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-white/55">
              <Crosshair size={12} className="shrink-0" />
              30s preview — tap the current lyric line to sync
            </p>
          ) : null}

          <div
            ref={lyricsContainerRef}
            className={`hide-scrollbar space-y-2 overflow-y-auto pr-1 ${
              expanded ? 'max-h-72' : 'max-h-[240px]'
            }`}
          >
            {lines.map((line, index) => {
              const active = index === activeLine;
              return (
                <button
                  key={index}
                  type="button"
                  ref={active ? activeLineRef : undefined}
                  onClick={() => {
                    if (line.timeMs !== null) {
                      setManualOffsetMs(line.timeMs - positionMs);
                    } else {
                      setManualLineIndex(index);
                    }
                  }}
                  className={`block w-full cursor-pointer text-left font-sans text-base leading-snug tracking-tight transition-colors duration-200 sm:text-lg ${
                    active
                      ? 'origin-left scale-[1.01] font-semibold text-white'
                      : 'text-white/55 hover:text-white/85'
                  }`}
                >
                  {line.text}
                </button>
              );
            })}
          </div>

          <p className="mt-2.5 text-[10px] font-medium text-white/45">Lyrics provided by LRCLIB</p>
        </div>
      ) : null}
    </div>
  );
}

