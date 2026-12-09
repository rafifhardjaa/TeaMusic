import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Pause, Play, SpotifyLogo } from '@phosphor-icons/react';
import { useMessagesStore } from '../store/messages';
import type { Message } from '../lib/types';
import { CoverArt } from './ui/CoverArt';

interface Props {
  onOpen: (message: Message) => void;
}

/** Six per row keeps the loop seamless on a 1280px band. */
const PER_ROW = 6;

/**
 * The home band. Two rows drift in opposite directions so a long feed reads as
 * one continuous strip instead of a row you have to drag. Each row is a copy of
 * its own list twice over: the track slides exactly one copy, which is what
 * makes the loop seamless. The second copy stays clickable, because it is the
 * one on screen for half the loop, but is hidden from assistive tech and the
 * tab order so each whisper is met once.
 */
export function LatestWhispers({ onOpen }: Props) {
  const items = useMessagesStore((state) => state.items);
  const [paused, setPaused] = useState(false);

  // Home only renders this band once the feed has settled and is non-empty.
  if (items.length === 0) return null;

  // Cycling rather than slicing means a short feed still fills the row.
  const rowOne = Array.from({ length: PER_ROW }, (_, i) => items[i % items.length]);
  const rowTwo = Array.from({ length: PER_ROW }, (_, i) => items[(i + PER_ROW) % items.length]);

  return (
    <section className="border-t border-line bg-paper">
      <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-3 px-5 pt-12 pb-8">
        <div>
          <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Latest Whispers
          </h2>
          <p className="mt-1 text-sm text-ink-soft">See what others are sending out.</p>
        </div>
        <div className="flex items-center gap-4">
          {/* Only meaningful while the strip is moving, so it disappears
              under prefers-reduced-motion rather than sitting there dead. */}
          <button
            type="button"
            onClick={() => setPaused((value) => !value)}
            aria-pressed={paused}
            className="hidden items-center gap-1.5 text-sm text-ink-soft transition-colors hover:text-accent motion-safe:inline-flex"
          >
            {paused ? <Play size={14} weight="fill" /> : <Pause size={14} weight="fill" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <Link
            to="/browse"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink underline underline-offset-4 transition-colors hover:text-accent"
          >
            See all whispers
            <ArrowRight size={14} weight="light" />
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-5 pb-14">
        <MarqueeRow
          items={rowOne}
          animationClass="motion-safe:animate-[whisper-marquee_75s_linear_infinite_reverse]"
          paused={paused}
          onOpen={onOpen}
        />
        <MarqueeRow
          items={rowTwo}
          animationClass="motion-safe:animate-[whisper-marquee_85s_linear_infinite]"
          paused={paused}
          onOpen={onOpen}
        />
      </div>
    </section>
  );
}

interface RowProps {
  items: Message[];
  /** Full class strings so Tailwind can see each animation at build time. */
  animationClass: string;
  paused: boolean;
  onOpen: (message: Message) => void;
}

function MarqueeRow({ items, animationClass, paused, onOpen }: RowProps) {
  return (
    <div className="group/marquee relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-linear-to-r from-paper to-transparent sm:w-28"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-linear-to-l from-paper to-transparent sm:w-28"
      />

      <div
        className={`flex w-max group-hover/marquee:[animation-play-state:paused] focus-within:[animation-play-state:paused] ${animationClass}`}
        style={paused ? { animationPlayState: 'paused' } : undefined}
      >
        <CardList items={items} onOpen={onOpen} />
        <CardList items={items} onOpen={onOpen} duplicate />
      </div>
    </div>
  );
}

function CardList({
  items,
  onOpen,
  duplicate = false,
}: {
  items: Message[];
  onOpen: (message: Message) => void;
  duplicate?: boolean;
}) {
  return (
    <ul
      className="flex shrink-0 gap-5 pr-5"
      {...(duplicate ? { 'aria-hidden': true } : {})}
    >
      {items.map((message, index) => (
        <li key={`${message.id}-${index}`} className="shrink-0">
          <WhisperCard message={message} onOpen={onOpen} duplicate={duplicate} />
        </li>
      ))}
    </ul>
  );
}

function WhisperCard({
  message,
  onOpen,
  duplicate = false,
}: {
  message: Message;
  onOpen: (message: Message) => void;
  duplicate?: boolean;
}) {
  return (
    <button
      type="button"
      tabIndex={duplicate ? -1 : 0}
      onClick={() => onOpen(message)}
      className="pointer-events-auto flex min-h-[232px] w-[320px] shrink-0 cursor-pointer flex-col justify-between gap-4 rounded-2xl border border-line bg-paper-alt p-5 text-left transition-colors hover:border-crimson"
    >
      <span className="inline-flex w-fit items-center rounded-full border border-line bg-field px-3 py-1 font-mono text-[11px] text-ink-soft">
        To: {message.recipient}
      </span>

      <span className="line-clamp-3 font-handwriting text-xl leading-relaxed text-ink">
        {message.message}
      </span>

      <span className="flex min-w-0 items-center gap-3">
        <CoverArt src={message.coverUrl} alt="" className="h-10 w-10 rounded-lg" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium text-ink">{message.trackName}</span>
          <span className="truncate text-xs text-ink-soft">{message.artistName}</span>
        </span>
        <SpotifyLogo size={18} weight="fill" aria-hidden className="shrink-0 text-ink-soft" />
      </span>
    </button>
  );
}
