import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  DownloadSimple,
  MusicNotesSimple,
  ShareNetwork,
} from '@phosphor-icons/react';
import { downloadStoryCard, shareMessage } from '../lib/share';
import { useToast } from '../store/toast';
import { MOOD_META, ZODIAC_META } from '../lib/constants';
import { timeAgo } from '../lib/format';
import { applyPageSeo, messageSeo, routeSeo } from '../lib/seo';
import { startVibeBack } from '../lib/vibeBack';
import { useLatestRequest } from '../lib/useLatestRequest';
import { useAudioStore } from '../store/audio';
import type { Message } from '../lib/types';
import { StoryCard } from './StoryCard';
import { Button } from './ui/Button';
import { MetaLabel } from './ui/Card';
import { Modal } from './ui/Modal';
import { CoverArt } from './ui/CoverArt';
import { PreviewToggle } from './PreviewControls';
import { SpotifyEmbed } from './SpotifyEmbed';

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
   * reopening the same whisper reuses the text, and a different one cannot
   * show the previous lyrics while its own request is in flight. A miss is
   * ordinary and renders nothing.
   */
  const lyricsFetcher = useLatestRequest();
  const [lyrics, setLyrics] = useState<{ key: string; text: string } | null>(null);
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
      .then((data: { plainLyrics?: unknown } | null) => {
        if (req.stale()) return;
        const text = typeof data?.plainLyrics === 'string' ? data.plainLyrics.trim() : '';
        if (text) setLyrics({ key, text });
      })
      .catch(() => {
        // Aborts and misses both leave the box out of the layout.
      });
  }, [artistName, lyricsFetcher, lyricsKey, trackName]);

  const lyricText = lyrics?.key === lyricsKey ? lyrics.text : '';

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

  const canEmbed = message ? SPOTIFY_TRACK_ID.test(message.trackId) : false;
  const legacyPreview = message && !canEmbed ? message.previewUrl : '';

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

          <div className="space-y-2">
            {canEmbed ? (
              <SpotifyEmbed
                trackId={message.trackId}
                height={152}
                className="border border-[#2E1E22]"
              />
            ) : (
              // A legacy iTunes id has no Spotify embed, so its card and clip stay.
              <div className="flex items-center gap-4 rounded-2xl border border-line bg-paper-alt p-3">
                <CoverArt src={message.coverUrl} alt="" className="h-16 w-16" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-base text-ink">{message.trackName}</p>
                  <p className="truncate text-sm text-ink-soft">{message.artistName}</p>
                </div>
                {legacyPreview ? (
                  <PreviewToggle id={message.trackId} previewUrl={legacyPreview} size={17} />
                ) : null}
              </div>
            )}

            {lyricText ? (
              <div className="w-full rounded-xl border border-line bg-field/70 p-3.5 text-left">
                <div className="mb-2 flex items-center gap-1.5">
                  <MusicNotesSimple
                    size={12}
                    weight="light"
                    aria-hidden
                    className="text-ink-soft"
                  />
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                    Lyrics
                  </span>
                </div>
                <p
                  tabIndex={0}
                  className="max-h-24 overflow-y-auto pr-1 text-xs leading-relaxed whitespace-pre-line text-[#CFC3C6] [scrollbar-width:thin]"
                >
                  {lyricText}
                </p>
              </div>
            ) : null}
          </div>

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
            <Button variant="secondary" onClick={() => void handleDownload()} disabled={busy !== null}>
              <DownloadSimple size={15} weight="light" />
              {busy === 'download' ? 'Rendering' : 'Download image'}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </div>

          {feedback ? <MetaLabel className="block">{feedback}</MetaLabel> : null}

          <StoryCard key={message.id} ref={storyRef} message={message} shareUrl={shareUrl} />
        </div>
      ) : null}
    </Modal>
  );
}

