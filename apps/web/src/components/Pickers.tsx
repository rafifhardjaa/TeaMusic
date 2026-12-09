import { gsap } from '../lib/gsap';
import { MOOD_META, ZODIAC_META } from '../lib/constants';
import { useComposer } from '../store/composer';
import { MOODS, ZODIAC_SIGNS, type Mood, type ZodiacSign } from '../lib/types';

/** Shared pop used whenever a picker option is chosen, as in the prototype. */
function pop(node: HTMLElement) {
  gsap.fromTo(node, { scale: 0.97 }, { scale: 1, duration: 0.3, ease: 'power2.out' });
}

/** One pill treatment for both fieldsets, so the two rows read as one form. */
function pillClass(active: boolean) {
  return `min-h-11 shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors sm:min-h-0 ${
    active
      ? 'border-crimson bg-crimson text-white shadow-[0_10px_25px_rgba(158,27,50,0.22)]'
      : 'border-[#E4DDD9] bg-white/60 text-[#4A4245] backdrop-blur-md hover:border-[#C9BFC3] hover:bg-white'
  }`;
}

interface RailProps {
  /** Gone with the mixer: nothing downstream caches a pairing any more. */
  onChange?: () => void;
}

export function ZodiacRail({ onChange }: RailProps) {
  const zodiac = useComposer((state) => state.zodiac);
  const setZodiac = useComposer((state) => state.setZodiac);

  function choose(sign: ZodiacSign, node: HTMLElement) {
    setZodiac(zodiac === sign ? null : sign);
    onChange?.();
    pop(node);
  }

  // min-w-0 overrides the UA stylesheet's min-inline-size: min-content on
  // fieldset, which would otherwise let the pill row widen past its column.
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 block text-xs font-medium text-ink/80">Their Zodiac</legend>

      <div className="flex flex-wrap gap-2">
        {ZODIAC_SIGNS.map((sign) => {
          const active = zodiac === sign;
          return (
            <button
              key={sign}
              type="button"
              aria-pressed={active}
              onClick={(event) => choose(sign, event.currentTarget)}
              className={pillClass(active)}
            >
              {ZODIAC_META[sign].label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function MoodGrid({ onChange }: RailProps) {
  const mood = useComposer((state) => state.mood);
  const setMood = useComposer((state) => state.setMood);

  function choose(option: Mood, node: HTMLElement) {
    setMood(mood === option ? null : option);
    onChange?.();
    pop(node);
  }

  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 block text-xs font-medium text-ink/80">Your Mood</legend>

      <div className="flex flex-wrap gap-2">
        {MOODS.map((option) => {
          const active = mood === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={(event) => choose(option, event.currentTarget)}
              className={pillClass(active)}
            >
              {MOOD_META[option].label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
