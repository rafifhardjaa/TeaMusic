import { Link } from 'react-router-dom';
import { ArrowRight } from '@phosphor-icons/react';
import { useMessagesStore } from '../store/messages';
import { timeAgo } from '../lib/format';
import type { Message } from '../lib/types';
import { CoverArt } from './ui/CoverArt';
import { MetaLabel } from './ui/Card';

interface Props {
  onOpen: (message: Message) => void;
}

/** A taste on the home page. /browse owns the whole feed. */
const PREVIEW_COUNT = 6;

export function LatestWhispers({ onOpen }: Props) {
  const items = useMessagesStore((state) => state.items);

  // Home only renders this band once the feed has settled and is non-empty.
  if (items.length === 0) return null;

  return (
    <section className="border-t border-line bg-paper">
      <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-3 px-5 pt-12 pb-6">
        <div>
          <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Latest Whispers
          </h2>
          <p className="mt-1 text-sm text-ink-soft">See what others are sending out.</p>
        </div>
        <Link
          to="/browse"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink underline underline-offset-4 transition-colors hover:text-accent"
        >
          See all whispers
          <ArrowRight size={14} weight="light" />
        </Link>
      </div>

      <div className="mx-auto max-w-7xl px-5 pb-12">
        {/*
          A manual scroller, not a loop: motion and tap targets do not mix, and
          a feed that never stops is a feed you cannot read. The region takes
          focus so arrow keys scroll it; the half-visible fourth card is the
          affordance that there is more.
        */}
        <div
          role="region"
          aria-label="Latest whispers"
          tabIndex={0}
          className="flex snap-x snap-mandatory gap-6 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.slice(0, PREVIEW_COUNT).map((message) => (
            <WhisperCard key={message.id} message={message} onOpen={onOpen} />
          ))}
        </div>
      </div>
    </section>
  );
}

function WhisperCard({ message, onOpen }: { message: Message; onOpen: (message: Message) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(message)}
      className="group flex w-[280px] shrink-0 snap-start flex-col gap-4 rounded-[1.5rem] border border-line bg-paper-alt p-5 text-left shadow-soft transition-colors duration-300 hover:border-accent sm:w-[340px] sm:gap-5 sm:p-6"
    >
      <MetaLabel>To: {message.recipient}</MetaLabel>

      <span className="block font-handwriting text-xl leading-relaxed text-ink sm:text-2xl">
        "{message.message}"
      </span>

      <div className="mt-auto h-px w-full bg-line/60" />

      <div className="-mx-2 flex items-center gap-4 rounded-xl p-2 transition-colors group-hover:bg-field/70">
        <CoverArt src={message.coverUrl} alt="" className="h-10 w-10 rounded-lg sm:h-12 sm:w-12" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold text-ink">{message.trackName}</span>
          <span className="mt-0.5 truncate text-xs text-ink-soft">{message.artistName}</span>
        </div>
        <span className="ml-auto shrink-0 font-mono text-[10px] text-ink-soft">
          {timeAgo(message.createdAt)}
        </span>
      </div>
    </button>
  );
}
