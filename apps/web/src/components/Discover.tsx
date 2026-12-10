import { Sparkle, StarFour, MaskHappy } from '@phosphor-icons/react';
import { dailyVibe } from '../lib/dailyVibe';
import { MOOD_META, ZODIAC_META } from '../lib/constants';
import { icon } from '../lib/icons';
import { useComposer } from '../store/composer';

/**
 * Today's featured zodiac + mood pairing. Deterministic for the day, so it is
 * the same everywhere without a server, and it doubles as a one-tap way to start
 * composing if you have no idea what to pick.
 */
export function VibeOfTheDay({ onUse }: { onUse: () => void }) {
  const vibe = dailyVibe();
  const setZodiac = useComposer((state) => state.setZodiac);
  const setMood = useComposer((state) => state.setMood);

  function useThis() {
    // Seed the composer with the day's pairing, but leave the track and note
    // for the user — those are the personal parts. The parent owns the scroll
    // to the form: this card can sit far down the page, and scrolling to
    // itself would not move the user toward the thing they just filled in.
    setZodiac(vibe.zodiac);
    setMood(vibe.mood);
    onUse();
  }

  return (
    <section
      aria-labelledby="vibe-of-day-heading"
      className="relative overflow-hidden rounded-[1.5rem] border border-white/80 bg-white/65 p-5 text-ink shadow-[0_8px_30px_rgba(28,25,26,0.06)] backdrop-blur-xl sm:p-8"
    >
      {/* A corner of crimson light, the only glow this card spends. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(158,27,50,0.28), transparent 70%)' }}
      />
      <div className="relative flex flex-wrap items-center justify-between gap-4 sm:gap-6">
        <div>
          <p className="flex items-center gap-2 font-mono text-[10px] tracking-widest text-ink/55 uppercase">
            <Sparkle size={13} weight="light" />
            Vibe of the day
          </p>
          <h2 id="vibe-of-day-heading" className="mt-2 font-serif text-xl font-bold sm:text-2xl">
            {ZODIAC_META[vibe.zodiac].label} energy, {MOOD_META[vibe.mood].label.toLowerCase()} mood
          </h2>
          <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-ink/70 sm:text-sm">
            {ZODIAC_META[vibe.zodiac].blurb} {MOOD_META[vibe.mood].blurb}
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {[ZODIAC_META[vibe.zodiac].icon, MOOD_META[vibe.mood].icon].map((name) => {
            // Resolved inside the map callback, matching how Pickers looks
            // icons up: the registry returns stable references, so this is not
            // re-creating a component on every render.
            const Mark = icon(name);
            return (
              <div
                key={name}
                className="flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-field sm:h-14 sm:w-14"
              >
                {Mark ? <Mark size={26} weight="light" className="h-5 w-5 sm:h-[26px] sm:w-[26px]" /> : null}
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={useThis}
        className="relative mt-5 inline-flex min-h-10 items-center gap-2 rounded-full bg-crimson px-5 py-2 text-sm font-semibold text-white shadow-[0_10px_25px_rgba(158,27,50,0.22)] transition-colors hover:bg-crimson-hover sm:mt-6 sm:py-2.5"
      >
        <MaskHappy size={15} weight="light" />
        Start with this vibe
        <StarFour size={13} weight="light" className="text-white" />
      </button>
    </section>
  );
}
