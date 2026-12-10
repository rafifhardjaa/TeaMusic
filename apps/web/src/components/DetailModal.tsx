import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  ArrowsInSimple,
  ArrowsOutSimple,
  DownloadSimple,
  InstagramLogo,
  PlayCircle,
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
    const params = new URLSearchParams({ track_name: trackName, artist_name: artistName });

    fetch(`https://lrclib.net/api/get?${params}`, { signal: req.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { syncedLyrics?: unknown; plainLyrics?: unknown } | null) => {
        if (req.stale()) return;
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

  async function handleDownload() {
    if (!message || !storyRef.current) return;
    setBusy('download');
    setFeedback(null);
    try {
      await downloadStoryCard(storyRef.current, message.recipient);
      setFeedback('Image saved');
    } catch {
      setFeedback('Could not render the image');
    } finally {
      setBusy(null);
    }
  }

  async function handleShareStory() {
    if (!message || !storyRef.current) return;
    setBusy('share');
    setFeedback(null);
    try {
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

          {/* Zero-footprint clip: the 1920px export card must not add scroll
              height inside the dialog (or the page behind it). */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed top-0 left-0 -z-50 h-0 w-0 overflow-hidden opacity-0"
          >
            <StoryCard key={message.id} ref={storyRef} message={message} />
          </div>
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
  // The anchor is only read after a playback_update seeds it, so a zero start
  // keeps Date.now out of render and stays stable across StrictMode passes.
  const syncAnchorRef = useRef({ basePositionMs: 0, wallTimeMs: 0 });
  const [positionMs, setPositionMs] = useState(0);
  const [isPaused, setIsPaused] = useState(true);
  const [manualLineIndex, setManualLineIndex] = useState<number | null>(null);
  const [hasPlayback, setHasPlayback] = useState(false);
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
      if (typeof payload?.position !== 'number') return;

      // A fresh position re-anchors the clock and retakes any tapped line.
      syncAnchorRef.current = { basePositionMs: payload.position, wallTimeMs: Date.now() };
      setPositionMs(payload.position);
      setIsPaused(
        typeof payload.isPaused === 'boolean' ? payload.isPaused : Boolean(payload.isPaused),
      );
      setManualLineIndex(null);
      setHasPlayback(true);
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [canEmbed, message.id, sendPlay]);

  // The last line due at the wall-clock position, defaulting to the first.
  let syncedActiveIndex = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const at = lines[i]?.timeMs;
    if (at !== null && at !== undefined && at <= positionMs) syncedActiveIndex = i;
  }
  const activeLine = manualLineIndex ?? syncedActiveIndex;

  // Spotify throttles playback_postMessages, so between them the anchor is
  // advanced by wall-clock time. A new message re-anchors it, which keeps the
  // highlight drift-free without accumulating timer error.
  useEffect(() => {
    if (isPaused || !hasSyncedLyrics) return;
    const timer = setInterval(() => {
      const { basePositionMs, wallTimeMs } = syncAnchorRef.current;
      setPositionMs(basePositionMs + (Date.now() - wallTimeMs));
    }, 100);
    return () => clearInterval(timer);
  }, [isPaused, hasSyncedLyrics]);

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
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="shrink-0 text-[11px] font-bold tracking-wider text-white/75 uppercase">
              Lyrics
            </span>

            {isPaused ? (
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium tracking-normal text-white/60 normal-case">
                <PlayCircle
                  size={13}
                  weight="fill"
                  className="shrink-0 animate-pulse text-white/75"
                />
                <span className="truncate">
                  {hasSyncedLyrics
                    ? hasPlayback
                      ? 'Tap play above to sync lyrics'
                      : 'Starting playback...'
                    : 'Tap play above to listen'}
                </span>
              </span>
            ) : hasSyncedLyrics ? (
              <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium tracking-normal text-white/70 normal-case">
                <Waveform size={13} className="text-white/80" />
                Synced
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              aria-expanded={expanded}
              aria-label={expanded ? 'Collapse lyrics' : 'Expand lyrics'}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/25 text-white/90 transition-colors hover:bg-black/40"
            >
              {expanded ? (
                <ArrowsInSimple size={14} weight="bold" />
              ) : (
                <ArrowsOutSimple size={14} weight="bold" />
              )}
            </button>
          </div>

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
                  onClick={() => setManualLineIndex(index)}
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

