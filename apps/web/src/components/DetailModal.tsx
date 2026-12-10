import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  ArrowsInSimple,
  ArrowsOutSimple,
  DownloadSimple,
  Pause,
  Play,
  ShareNetwork,
} from '@phosphor-icons/react';
import { downloadStoryCard, shareMessage } from '../lib/share';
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
  const [busy, setBusy] = useState<'download' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  const stop = useAudioStore((state) => state.stop);
  const showToast = useToast((state) => state.show);

  const open = Boolean(message);
  const shareUrl = message ? `${window.location.origin}/?m=${message.id}` : '';

  // Opening the dialog takes over playback, so any row-level preview stops
  // first; closing drops the dialog's own clip through the card teardown.
  useEffect(() => {
    stop();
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

          <NowPlayingCard key={message.id} message={message} lines={lyricLines} />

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

          <div className="space-y-2 border-t border-line pt-6">
            <div className="flex flex-wrap gap-2">
              {/* Answer is the primary action: it turns a received whisper into
                  a new message. Share stays available beside it. */}
              <Button className="flex-1 sm:flex-none" onClick={handleVibeBack}>
                <ArrowCounterClockwise size={15} weight="light" />
                Answer with a track
              </Button>
              <Button
                className="flex-1 sm:flex-none"
                variant="secondary"
                onClick={() => void handleShare()}
              >
                <ShareNetwork size={15} weight="light" />
                Share
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className="flex-1 sm:flex-none"
                variant="secondary"
                onClick={() => void handleDownload()}
                disabled={busy !== null}
              >
                <DownloadSimple size={15} weight="light" />
                {busy === 'download' ? 'Rendering' : 'Download image'}
              </Button>
              <Button className="ml-auto" variant="ghost" onClick={onClose}>
                Close
              </Button>
            </div>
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

/** mm:ss for the preview scrubber. */
function clock(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

interface iTunesResult {
  previewUrl?: unknown;
}

function NowPlayingCard({ message, lines }: { message: Message; lines: LyricLine[] }) {
  const tint = useCoverColor(message.coverUrl);
  const background = tint ? darkenCover(tint) : FALLBACK_BG;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [previewSrc, setPreviewSrc] = useState(message.previewUrl.trim());
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [isPaused, setIsPaused] = useState(true);
  const [expanded, setExpanded] = useState(false);

  // Spotify dropped most preview URLs, but iTunes still carries a clip for
  // most catalogue tracks, so the modal asks iTunes before giving up.
  useEffect(() => {
    if (previewSrc) return;
    const controller = new AbortController();
    const title = message.trackName
      .replace(/\s*[([].*?[)\]]/g, '')
      .replace(/\s+-\s+.*$/, '')
      .trim();
    const term = `${title || message.trackName} ${message.artistName}`.trim();
    const params = new URLSearchParams({ term, entity: 'song', limit: '1' });

    fetch(`https://itunes.apple.com/search?${params}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { results?: iTunesResult[] } | null) => {
        const url = data?.results?.[0]?.previewUrl;
        if (typeof url === 'string' && url) setPreviewSrc(url);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [message.artistName, message.trackName, previewSrc]);

  // The clip loads paused and only starts on a click. Closing or unmounting
  // stops it and rewinds so the next open starts at 0:00.
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.pause();
      if (audio) audio.currentTime = 0;
    };
  }, []);

  function togglePlayback() {
    const audio = audioRef.current;
    if (!audio || !previewSrc) return;
    if (audio.paused) void audio.play().catch(() => {});
    else audio.pause();
  }

  function seekToSeconds(value: number) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = value;
    setPositionMs(value * 1000);
  }

  const durationSeconds = durationMs > 0 ? durationMs / 1000 : 30;
  const spotifyUrl = SPOTIFY_TRACK_ID.test(message.trackId)
    ? `https://open.spotify.com/track/${encodeURIComponent(message.trackId)}`
    : `https://open.spotify.com/search/${encodeURIComponent(`${message.trackName} ${message.artistName}`)}`;

  return (
    <div
      className="w-full overflow-hidden rounded-2xl border border-white/10 shadow-xl transition-colors duration-500"
      style={{ backgroundColor: background }}
    >
      <div className="p-3.5">
        <div className="flex items-center gap-3">
          <CoverArt src={message.coverUrl} alt="" className="h-14 w-14 shadow-md" rounded="rounded-xl" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-serif text-base text-white/90">{message.trackName}</p>
            <p className="truncate text-sm text-white/60">{message.artistName}</p>
            <span className="mt-1 inline-block rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium tracking-wider text-white/60 uppercase">
              30s Preview
            </span>
          </div>
          <a
            href={spotifyUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/75 transition-colors hover:bg-white/20 hover:text-white"
          >
            <ArrowSquareOut size={13} weight="bold" />
            <span className="hidden sm:inline">Open in Spotify</span>
          </a>
        </div>

        {previewSrc ? (
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlayback}
              aria-label={isPaused ? 'Play preview' : 'Pause preview'}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#4A1C28] shadow-md transition-transform hover:scale-105 active:scale-95"
            >
              {isPaused ? <Play size={18} weight="fill" /> : <Pause size={18} weight="fill" />}
            </button>
            <span className="w-9 shrink-0 text-right font-mono text-[11px] tabular-nums text-white/60">
              {clock(positionMs / 1000)}
            </span>
            <input
              type="range"
              min={0}
              max={durationSeconds}
              step={0.1}
              value={Math.min(positionMs / 1000, durationSeconds)}
              onChange={(event) => seekToSeconds(Number(event.target.value))}
              aria-label="Preview position"
              className="h-1.5 w-full flex-1 cursor-pointer accent-[#F2DCE0]"
            />
            <span className="w-9 shrink-0 font-mono text-[11px] tabular-nums text-white/60">
              {clock(durationSeconds)}
            </span>
          </div>
        ) : (
          <p className="mt-3 text-xs text-white/55">Preview unavailable. Open the track in Spotify.</p>
        )}

        <audio
          ref={audioRef}
          src={previewSrc || undefined}
          preload="metadata"
          playsInline
          onTimeUpdate={(event) => setPositionMs(event.currentTarget.currentTime * 1000)}
          onLoadedMetadata={(event) => {
            const value = event.currentTarget.duration;
            setDurationMs(Number.isFinite(value) ? value * 1000 : 0);
          }}
          onPlay={() => setIsPaused(false)}
          onPause={() => setIsPaused(true)}
          onEnded={(event) => {
            event.currentTarget.currentTime = 0;
            setIsPaused(true);
            setPositionMs(0);
          }}
        />
      </div>

      {lines.length ? (
        <div className="border-t border-white/10 px-5 pt-3.5 pb-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wider text-white/75 uppercase">
              Lyrics
            </span>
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

          <div
            className={`hide-scrollbar space-y-2 overflow-y-auto pr-1 ${
              expanded ? 'max-h-72' : 'max-h-[240px]'
            }`}
          >
            {lines.map((line, index) => (
              <p key={index} className="text-base leading-snug text-white/70 sm:text-lg">
                {line.text}
              </p>
            ))}
          </div>

          <p className="mt-2.5 text-[10px] font-medium text-white/45">Lyrics provided by LRCLIB</p>
        </div>
      ) : null}
    </div>
  );
}
