import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Size = 'sm' | 'md';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  active: boolean;
  size?: Size;
  children: ReactNode;
}

const BASE = 'inline-flex items-center gap-1.5 rounded-full border font-medium transition-colors';

const SIZES: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs',
  // The pickers sit in a form. With no hover affordance a 44px target is the
  // one thing that keeps them honest on a phone.
  md: 'min-h-11 shrink-0 px-3.5 py-1.5 text-xs sm:min-h-0',
};

const ACTIVE = 'border-crimson bg-crimson text-white shadow-[0_10px_25px_rgba(158,27,50,0.22)]';
const INACTIVE = 'border-line bg-surface/85 text-ink-soft hover:border-ink-faint/40 hover:bg-surface';

/** One pill for every mood and zodiac filter, active or not. */
export function FilterPill({ active, size = 'sm', className = '', children, ...rest }: Props) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`${BASE} ${SIZES[size]} ${active ? ACTIVE : INACTIVE} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
