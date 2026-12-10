import { forwardRef } from 'react';
import type { Message } from '../lib/types';
import { MOOD_META, ZODIAC_META } from '../lib/constants';
import { snippet } from '../lib/format';
import { CoverArt } from './ui/CoverArt';

interface Props {
  message: Message;
}

/** Official Spotify mark, inlined so the export needs no external asset. */
const SPOTIFY_MARK =
  'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z';

/**
 * The export target. Rendered at a fixed 9:16 in pixels because html-to-image
 * captures the node at its intrinsic size rather than its responsive one, and
 * it forwards its ref so the caller can hand html-to-image the card itself.
 *
 * Callers mount this inside a fixed, zero-size, overflow-hidden wrapper, so
 * the 1920px-tall card never contributes to document scroll height. The root
 * itself must stay `relative` (never also `fixed`): a fixed root escapes the
 * wrapper's clip.
 */
export const StoryCard = forwardRef<HTMLDivElement, Props>(function StoryCard(
  { message },
  ref,
) {
  const zodiac = message.zodiac ? ZODIAC_META[message.zodiac].label : '';
  const mood = message.mood ? MOOD_META[message.mood].label : '';

  return (
    <div
      ref={ref}
      className="pointer-events-none relative flex h-[1920px] w-[1080px] flex-col items-center overflow-hidden bg-[#F7F5F2] pt-32 pb-32 text-[#1C191A] opacity-100 select-none"
      style={{ width: 1080, height: 1920 }}
    >
      {/* Soft crimson and rose aura behind the centre. */}
      <div
        aria-hidden
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: 1400,
          height: 1400,
          background:
            'radial-gradient(circle, rgba(158, 27, 50, 0.14) 0%, rgba(229, 169, 180, 0.18) 38%, rgba(247, 245, 242, 0) 75%)',
        }}
      />

      {/* Top header, inside the safe zone. */}
      <div className="z-10 flex w-full items-center justify-between px-20">
        <h1 className="font-serif font-bold tracking-tight italic" style={{ fontSize: 52 }}>
          TeaMusic.
        </h1>
        <div className="flex gap-4">
          {zodiac ? (
            <span
              className="rounded-full border border-[#E4DDD9] bg-white/75 px-6 py-2 font-mono tracking-widest text-[#574F52] uppercase"
              style={{ fontSize: 24 }}
            >
              {zodiac}
            </span>
          ) : null}
          {mood ? (
            <span
              className="rounded-full border border-[#E4DDD9] bg-white/75 px-6 py-2 font-mono tracking-widest text-[#574F52] uppercase"
              style={{ fontSize: 24 }}
            >
              {mood}
            </span>
          ) : null}
        </div>
      </div>

      {/* Main message, vertically centred between header and widget. */}
      <div className="z-10 flex w-full flex-1 flex-col items-center justify-center px-24">
        <div
          className="mb-8 font-mono tracking-[0.2em] text-[#7D7377] uppercase"
          style={{ fontSize: 28 }}
        >
          A Song For
        </div>
        <h2 className="mb-12 font-serif font-bold" style={{ fontSize: 120 }}>
          {message.recipient}
        </h2>

        <p className="font-handwriting w-[90%] text-center leading-tight" style={{ fontSize: 80 }}>
          <span className="mr-2 font-serif text-[#9E1B32]" style={{ fontSize: 90 }}>
            “
          </span>
          {snippet(message.message)}
          <span className="ml-2 font-serif text-[#9E1B32]" style={{ fontSize: 90 }}>
            ”
          </span>
        </p>
      </div>

      {/* Frosted glass music widget. */}
      <div className="z-10 mb-36 flex w-[860px] items-center gap-10 rounded-[40px] border border-white bg-white/80 p-8 shadow-[0_24px_60px_rgba(28,25,26,0.08)]">
        <CoverArt
          src={message.coverUrl}
          alt=""
          className="h-44 w-44 border border-black/10"
          rounded="rounded-[24px]"
          viaProxy
        />
        <div className="flex min-w-0 flex-1 flex-col justify-center overflow-hidden">
          <h3 className="truncate font-bold leading-tight" style={{ fontSize: 48 }}>
            {message.trackName}
          </h3>
          <p className="mt-2 truncate text-[#574F52]" style={{ fontSize: 34 }}>
            {message.artistName}
          </p>
          <div className="mt-3 flex items-center gap-3 text-[#1C191A]/80">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={SPOTIFY_MARK} />
            </svg>
            <span style={{ fontSize: 28 }}>Spotify</span>
          </div>
        </div>
        <div
          aria-hidden
          className="mr-6 flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#9E1B32] shadow-lg"
        >
          <div className="ml-2 h-0 w-0 border-t-[12px] border-t-transparent border-l-[20px] border-l-white border-b-[12px] border-b-transparent" />
        </div>
      </div>

      {/* Clean watermark, pinned above the safe-zone edge. */}
      <div
        className="absolute bottom-16 z-10 font-mono tracking-[0.22em] text-[#7D7377] lowercase"
        style={{ fontSize: 24 }}
      >
        teamusic.my.id
      </div>
    </div>
  );
});
