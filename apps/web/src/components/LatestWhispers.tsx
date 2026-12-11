import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play } from '@phosphor-icons/react';
import { useMessagesStore } from '../store/messages';
import type { Message } from '../lib/types';
import { CoverArt } from './ui/CoverArt';
import { LikeButton } from './ui/LikeButton';

interface Props {
  onOpen: (message: Message) => void;
}

/** Six per copy keeps the loop longer than the pane on a wide screen. */
const PER_ROW = 6;

/**
 * The lower stage of the workspace. One row drifts slowly, so the strip reads
 * as continuous without stealing the eye from the preview above it. The track
 * holds two copies of the list and slides exactly one, which is what makes the
 * loop seamless. The second copy stays clickable, because it is the one on
 * screen for half the loop, but is hidden from assistive tech and the tab order
 * so each whisper is met once.
 */
export const LatestWhispers = memo(function LatestWhispers({ onOpen }: Props) {
  const items = useMessagesStore((state) => state.items);
  const status = useMessagesStore((state) => state.status);
  const error = useMessagesStore((state) => state.error);
  const [paused, setPaused] = useState(false);

  // Cycling rather than slicing means a short feed still fills the row.
  const row = useMemo(
    () =>
      items.length > 0 ? Array.from({ length: PER_ROW }, (_, i) => items[i % items.length]) : [],
    [items],
  );

  return (
    <section className="relative border-t border-line px-6 py-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-mono text-[11px] tracking-[0.2em] text-ink-soft uppercase">
          Latest Whispers
        </h2>
        <div className="flex items-center gap-3">
          {/* Only meaningful while the strip is moving, so it disappears
              under prefers-reduced-motion rather than sitting there dead. */}
          {status === 'ready' && row.length > 0 ? (
            <button
              type="button"
              onClick={() => setPaused((value) => !value)}
              aria-pressed={paused}
              className="hidden items-center gap-1.5 text-[11px] text-ink-soft transition-colors hover:text-ink motion-safe:inline-flex"
            >
              {paused ? <Play size={12} weight="fill" /> : <Pause size={12} weight="fill" />}
              {paused ? 'Resume' : 'Pause'}
            </button>
          ) : null}
          <Link
            to="/browse"
            className="text-xs text-ink-soft transition-colors hover:text-ink"
          >
            See all whispers
          </Link>
        </div>
      </div>

      {status === 'idle' || status === 'loading' ? <RowSkeleton /> : null}

      {status === 'ready' && row.length > 0 ? (
        <div className="group/marquee relative isolate overflow-hidden [contain:layout_paint]">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-linear-to-r from-paper to-transparent"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-linear-to-l from-paper to-transparent"
          />

          <div
            className="flex w-max [transform:translate3d(0,0,0)] will-change-transform [backface-visibility:hidden] group-hover/marquee:[animation-play-state:paused] focus-within:[animation-play-state:paused] motion-safe:animate-[whisper-marquee_30s_linear_infinite]"
            style={paused ? { animationPlayState: 'paused' } : undefined}
          >
            <CardList items={row} onOpen={onOpen} />
            <CardList items={row} onOpen={onOpen} duplicate />
          </div>
        </div>
      ) : null}

      {status === 'ready' && row.length === 0 ? (
        <p className="text-sm text-ink-soft">
          Nothing sent yet. Be the first — compose a track and it will appear here.
        </p>
      ) : null}

      {status === 'error' ? (
        <p className="text-sm text-accent">{error ?? 'Could not load the feed.'}</p>
      ) : null}
    </section>
  );
});

/** Memoised: pausing the strip re-renders the row, not its twelve cards. */
const CardList = memo(function CardList({
  items,
  onOpen,
  duplicate = false,
}: {
  items: Message[];
  onOpen: (message: Message) => void;
  duplicate?: boolean;
}) {
  return (
    <ul className="flex shrink-0 gap-3 pr-3" {...(duplicate ? { 'aria-hidden': true } : {})}>
      {items.map((message, index) => (
        <li key={`${message.id}-${index}`} className="shrink-0">
          <WhisperCard message={message} onOpen={onOpen} duplicate={duplicate} />
        </li>
      ))}
    </ul>
  );
});

const WhisperCard = memo(function WhisperCard({
  message,
  onOpen,
  duplicate = false,
}: {
  message: Message;
  onOpen: (message: Message) => void;
  duplicate?: boolean;
}) {
  return (
    <div className="group relative flex min-h-[148px] w-[300px] shrink-0 flex-col gap-2.5 rounded-xl border border-line bg-surface/95 p-3.5 shadow-[0_6px_20px_rgba(28,25,26,0.05)] transition-colors hover:border-crimson/50 sm:w-[320px]">
      <button
        type="button"
        tabIndex={duplicate ? -1 : 0}
        onClick={() => onOpen(message)}
        aria-label={`Open the whisper to ${message.recipient}`}
        className="absolute inset-0 rounded-xl"
      />

      <div className="pointer-events-none relative flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-mono text-[10px] tracking-wider text-ink-soft uppercase">
          To: {message.recipient}
        </span>
        <LikeButton
          id={message.id}
          count={message.likesCount}
          tabIndex={duplicate ? -1 : undefined}
          className="pointer-events-auto"
        />
      </div>

      <div className="pointer-events-none relative flex flex-1 flex-col justify-between gap-2.5">
        <span className="line-clamp-2 font-handwriting text-lg leading-snug text-ink">
          {message.message}
        </span>

        <span className="flex min-w-0 items-center gap-2">
          <CoverArt src={message.coverUrl} alt="" className="h-8 w-8 rounded-md" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-xs font-medium text-ink">{message.trackName}</span>
            <span className="truncate text-[10px] text-ink-soft">{message.artistName}</span>
          </span>
        </span>
      </div>
    </div>
  );
});

/** Static on purpose: a shimmer would compete with the preview above it. */
function RowSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden" role="status" aria-busy="true">
      <span className="sr-only">Loading the latest whispers</span>
      {[0, 1, 2].map((slot) => (
        <div
          key={slot}
          aria-hidden
          className="h-[148px] w-[300px] shrink-0 rounded-xl border border-line bg-paper-alt sm:w-[320px]"
        />
      ))}
    </div>
  );
}
