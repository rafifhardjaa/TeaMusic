import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DownloadSimple, MagicWand, ShareNetwork } from '@phosphor-icons/react';
import { searchTracks } from '../lib/api';
import { MOOD_META, ZODIAC_META, mixQuery } from '../lib/constants';
import { downloadStoryImage, shareStoryImage } from '../lib/share';
import { useToast } from '../store/toast';
import { useComposer } from '../store/composer';
import type { Message, Track } from '../lib/types';
import { StoryCard } from './StoryCard';
import { TrackRow } from './TrackPicker';
import { SpotifyEmbed } from './SpotifyEmbed';

/** How many candidates the mixer offers. Spotify caps a search at 10. */
const MIX_CANDIDATES = 6;

/**
 * The live preview: the draft rendered as the recipient will see it, with a
 * spinning record and the chosen track. Every field updates as you type, which
 * is the whole point of the panel.
 *
 * Export runs on the draft rather than a saved row, so the card can be grabbed
 * before sending. It reuses the same StoryCard and share helpers as the send
 * confirmation, so both paths produce the same image.
 */
export function PreviewCard() {
  const recipient = useComposer((state) => state.recipient);
  const message = useComposer((state) => state.message);
  const track = useComposer((state) => state.track);
  const setTrack = useComposer((state) => state.setTrack);
  const zodiac = useComposer((state) => state.zodiac);
  const mood = useComposer((state) => state.mood);
  const showToast = useToast((state) => state.show);

  const [mixing, setMixing] = useState(false);
  const [exporting, setExporting] = useState(false);
  // Candidates are keyed to the pairing that produced them, so changing either
  // input invalidates the list during render rather than through a reset effect.
  const [mixState, setMixState] = useState<{ key: string; tracks: Track[] }>({ key: '', tracks: [] });
  const storyRef = useRef<HTMLDivElement>(null);

  const mixKey = zodiac && mood ? `${zodiac}:${mood}` : '';
  const candidates = mixState.key === mixKey ? mixState.tracks : [];

  const draft: Message | null = track
    ? {
        id: 'draft',
        recipient: recipient.trim() || 'Someone',
        message: message.trim(),
        trackId: track.id,
        trackName: track.name,
        artistName: track.artist,
        coverUrl: track.coverUrl,
        previewUrl: track.previewUrl ?? '',
        zodiac,
        mood,
        createdAt: new Date(0).toISOString(),
      }
    : null;

  /**
   * The mixer: a real Spotify search built from the sign and the mood, not an
   * invented profile. The user picks from the hits, so the result is a track
   * they can actually send.
   */
  async function handleMix() {
    if (!zodiac || !mood) {
      showToast('Select a zodiac and a mood to mix.');
      return;
    }

    setMixing(true);
    try {
      const tracks = await searchTracks(mixQuery(zodiac, mood), MIX_CANDIDATES);
      if (tracks.length === 0) {
        showToast('Nothing came back for that pairing. Try another mood.');
        return;
      }
      setMixState({ key: mixKey, tracks });
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The mixer is unavailable');
    } finally {
      setMixing(false);
    }
  }

  async function handleDownload() {
    if (!draft) {
      showToast('Choose a track first.');
      return;
    }
    if (!storyRef.current) return;

    setExporting(true);
    try {
      const result = await downloadStoryImage(storyRef.current, draft);
      showToast(result === 'downloaded' ? 'Story card saved' : 'Could not render the story card');
    } finally {
      setExporting(false);
    }
  }

  async function handleShare() {
    if (!draft) {
      showToast('Choose a track first.');
      return;
    }
    if (!storyRef.current) return;

    setExporting(true);
    try {
      const result = await shareStoryImage(storyRef.current, draft);
      if (result === 'failed') showToast('Could not share the story card');
      else if (result === 'downloaded') showToast('Story card saved');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="w-full">
      <p className="mb-4 text-center font-mono text-[11px] tracking-[0.22em] text-ink-soft uppercase">
        Your story card preview
      </p>

      <div className="mx-auto flex w-full max-w-[430px] flex-col items-center rounded-2xl border border-line bg-paper-alt px-8 py-9 text-center shadow-2xl">
        {/*
          The only moving part of the card. The disc turns while a track is on
          it; the centre label counter-rotates so the title stays readable, and
          both stop under prefers-reduced-motion.
        */}
        <div
          aria-hidden
          className={`relative h-44 w-44 shrink-0 rounded-full border border-[#3A242A] bg-[radial-gradient(circle,#1c1618_0%,#0c090a_100%)] shadow-[0_0_30px_rgba(158,27,50,0.3)] sm:h-48 sm:w-48 ${
            track ? 'motion-safe:animate-[spin_6s_linear_infinite]' : ''
          }`}
        >
          <div
            className="absolute inset-0 rounded-full"
            style={{
              backgroundImage:
                'repeating-radial-gradient(circle at center, rgba(255,255,255,0.05) 0 1px, transparent 1px 3px)',
            }}
          />
          <div className="absolute inset-0 rounded-full bg-[conic-gradient(from_45deg,transparent_0%,rgba(255,255,255,0.08)_25%,transparent_50%,rgba(255,255,255,0.06)_75%,transparent_100%)]" />
          <div
            className={`absolute top-1/2 left-1/2 flex h-24 w-24 -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full border border-crimson/40 bg-[#2A1016] px-3 ${
              track ? 'motion-safe:animate-[spin_6s_linear_infinite_reverse]' : ''
            }`}
          >
            <span className="line-clamp-3 font-serif text-[11px] leading-tight text-ink">
              {track ? track.name : 'TeaMusic.'}
            </span>
          </div>
        </div>

        <p className="mt-7 font-mono text-[10px] tracking-[0.18em] text-ink-soft uppercase">
          To: <span className="text-ink">{recipient.trim() || 'Someone'}</span>
        </p>

        <p className="mt-3 font-handwriting text-2xl leading-snug text-ink sm:text-[26px]">
          {message.trim() ? (
            <>
              <span className="mr-1 font-serif text-[#C83E53]">“</span>
              {message.trim()}
              <span className="ml-1 font-serif text-[#C83E53]">”</span>
            </>
          ) : (
            'Write a message to see it here...'
          )}
        </p>
      </div>

      <div className="mx-auto mt-3 w-full max-w-[430px] rounded-2xl border border-line bg-paper-alt p-3 shadow-lg">
        <div className="flex items-center justify-between gap-2 px-1 pb-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {zodiac ? <Tag>{ZODIAC_META[zodiac].label}</Tag> : null}
            {mood ? <Tag>{MOOD_META[mood].label}</Tag> : null}
          </div>
          <button
            type="button"
            onClick={() => void handleMix()}
            disabled={mixing}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium text-ink-soft transition-colors hover:text-ink disabled:opacity-50"
          >
            <MagicWand size={13} weight="light" />
            {mixing ? 'Mixing' : 'Mix'}
          </button>
        </div>

        {track ? (
          <SpotifyEmbed trackId={track.id} height={80} />
        ) : (
          <div className="flex items-center gap-3 rounded-xl border border-line/60 bg-field/50 p-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-field">
              <MagicWand size={16} weight="light" className="text-ink-soft" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-ink">No track selected</span>
              <span className="truncate text-xs text-ink-soft">
                {zodiac && mood
                  ? `${ZODIAC_META[zodiac].label} + ${MOOD_META[mood].label}`
                  : 'Search a song or mix a vibe'}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={exporting}
          className="flex items-center gap-2 rounded-xl border border-line bg-paper-alt px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-crimson disabled:opacity-50"
        >
          <DownloadSimple size={15} weight="light" />
          Download story card
        </button>
        <button
          type="button"
          onClick={() => void handleShare()}
          disabled={exporting}
          className="flex items-center gap-2 rounded-xl border border-line bg-paper-alt px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-crimson disabled:opacity-50"
        >
          <ShareNetwork size={15} weight="light" />
          Share
        </button>
      </div>

      {candidates.length > 0 ? (
        <div className="mx-auto mt-4 w-full max-w-[430px] overflow-hidden rounded-xl border border-line bg-paper-alt">
          <ul className="hide-scrollbar max-h-52 divide-y divide-line overflow-y-auto">
            {candidates.map((candidate) => (
              <TrackRow
                key={candidate.id}
                track={candidate}
                onSelect={(picked) => {
                  setTrack(picked);
                  setMixState({ key: '', tracks: [] });
                }}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {/* Offscreen export target, same parking as the send confirmation. */}
      {draft ? <StoryCard message={draft} ref={storyRef} /> : null}
    </div>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-md border border-line bg-field px-2.5 py-0.5 font-mono text-[10px] tracking-wider text-ink-soft uppercase">
      {children}
    </span>
  );
}
