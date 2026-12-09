import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LinkSimpleBreak } from '@phosphor-icons/react';
import { LatestWhispers } from '../components/LatestWhispers';
import { SendForm } from '../components/SendForm';
import { SentCard } from '../components/SentCard';
import { VibeOfTheDay } from '../components/Discover';
import { PreviewCard } from '../components/PreviewCard';
import { DetailModal } from '../components/DetailModal';
import { useMessagesStore } from '../store/messages';
import * as repo from '../lib/messages';
import type { Message } from '../lib/types';
import { isAbortError, useLatestRequest } from '../lib/useLatestRequest';

export function Home() {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Message | null>(null);
  const [sent, setSent] = useState<Message | null>(null);

  const load = useMessagesStore((state) => state.load);
  const items = useMessagesStore((state) => state.items);
  const formRef = useRef<HTMLElement>(null);

  // No AbortController here on purpose: the fetched list lives in a store that
  // outlives this component, so unmounting must not cancel it. StrictMode's
  // double-mount would abort the first pass and leave the feed empty forever.
  useEffect(() => {
    if (items.length === 0) void load();
  }, [items.length, load]);

  // Deep links (/?m=<id>) resolve without waiting for the feed: the row is read
  // from `items` when it is already there, otherwise fetched by id directly.
  //
  // The fetch result is keyed to the id, exactly like DetailModal's track
  // lookup and Inbox's name lookup. That makes a different `?m=` invalidate
  // during render instead of via a reset pass, which is why nothing here calls
  // setState synchronously — and it means the status below is derived, never
  // written from an effect.
  const deepLinkId = params.get('m');
  const [directLink, setDirectLink] = useState<{
    id: string;
    status: 'found' | 'missing';
    message: Message | null;
  } | null>(null);
  const linkFetcher = useLatestRequest();

  const inFeed = deepLinkId ? (items.find((item) => item.id === deepLinkId) ?? null) : null;
  const fetched = deepLinkId && directLink?.id === deepLinkId ? directLink.message : null;

  useEffect(() => {
    if (!deepLinkId) return;
    // Settled for this id, or already in the feed — nothing to fetch.
    if (directLink?.id === deepLinkId) return;
    if (items.some((item) => item.id === deepLinkId)) return;

    const req = linkFetcher.begin();
    repo
      .getMessageById(deepLinkId, req.signal)
      .then((message) => {
        if (req.stale()) return;
        setDirectLink({ id: deepLinkId, status: message ? 'found' : 'missing', message });
      })
      .catch((cause: unknown) => {
        // A missing or unreachable row keeps the modal closed rather than
        // crashing the page; the feed below still loads normally.
        if (req.stale() || isAbortError(cause)) return;
        setDirectLink({ id: deepLinkId, status: 'missing', message: null });
      });
  }, [deepLinkId, items, directLink, linkFetcher]);

  // 'loading' is what you get before the fetch settles for *this* id, because
  // the state either has not been written yet or still belongs to a previous id.
  const deepLinkStatus: 'loading' | 'found' | 'missing' | null = !deepLinkId
    ? null
    : inFeed
      ? 'found'
      : (directLink?.id === deepLinkId ? directLink.status : 'loading');

  const active = selected ?? inFeed ?? fetched;

  const close = useCallback(() => {
    setSelected(null);
    if (params.get('m')) {
      params.delete('m');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const open = useCallback((message: Message) => setSelected(message), []);

  function handleSent(message: Message) {
    setSent(message);
    // Bring the confirmation into view. The panel replaces the form in place,
    // so this lands the user directly on the share link.
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleSendAnother() {
    setSent(null);
  }

  return (
    <>
      {/*
        A shared /?m=<id> link can outlive its whisper — links expire after a
        week — and an id that is no longer there used to fail silently: the
        modal simply never opened, leaving the visitor staring at the form with
        no way to tell a dead link from a slow one.
      */}
      {deepLinkStatus === 'missing' ? (
        <div className="border-b border-line px-6 py-3 lg:px-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex min-w-0 items-center gap-2 text-sm text-ink-soft">
              <LinkSimpleBreak size={16} weight="light" className="shrink-0 text-accent" />
              That whisper link could not be opened. It may have expired, or it was never there.
              The latest whispers are still below.
            </p>
            <button
              type="button"
              onClick={close}
              className="shrink-0 rounded-full border border-line px-4 py-1.5 text-xs font-medium text-ink transition-colors hover:border-[#9E1B32]/40"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {deepLinkStatus === 'loading' ? (
        <div className="border-b border-line px-6 py-3 lg:px-10">
          <p role="status" aria-busy="true" className="text-sm text-ink-soft">
            Opening that whisper…
          </p>
        </div>
      ) : null}

      {/*
        The split workspace: form down the left, the artefact it produces on
        the right, each pane owning its own background. On mobile the two
        stack in that same order.
      */}
      <div className="flex flex-col lg:flex-row">
        <section
          ref={formRef}
          className="scroll-mt-24 border-b border-line px-6 py-10 lg:w-[44%] lg:shrink-0 lg:border-b-0 lg:px-10 lg:py-12 xl:w-[42%]"
        >
          <h1 className="mb-7 font-serif text-3xl font-medium tracking-tight text-ink sm:text-[34px]">
            Spill the tea. Send a track.
          </h1>

          {sent ? (
            <SentCard message={sent} onAnother={handleSendAnother} />
          ) : (
            <SendForm onSent={handleSent} />
          )}

          <div className="mt-10">
            <VibeOfTheDay
              onUse={() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            />
          </div>
        </section>

        <aside className="flex min-w-0 flex-1 flex-col border-[#E6DFDB]/80 bg-white/35 backdrop-blur-sm lg:border-l">
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 lg:px-10 lg:py-12">
            <PreviewCard />
          </div>

          <LatestWhispers onOpen={open} />
        </aside>
      </div>

      <DetailModal message={active} onClose={close} />
    </>
  );
}
