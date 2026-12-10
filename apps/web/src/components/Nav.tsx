import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Coffee, Heart, List, Moon, Sun, X } from '@phosphor-icons/react';
import { useTheme } from '../lib/theme';

const LINKS = [
  { to: '/', label: 'Create' },
  { to: '/browse', label: 'Browse' },
  // `/to` has no place in the reference's three links, but it is the only way
  // into an inbox by name, so dropping it would strand a real feature.
  { to: '/to', label: 'Whispers' },
  { to: '/history', label: 'History' },
];

export function Nav() {
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const barRef = useRef<HTMLElement>(null);

  // Route changes close the menu, including browser back/forward while it is
  // open. Adjusted during render rather than in an effect: comparing the path
  // against the last one seen is the React-sanctioned "adjust state when a
  // prop changes" pattern, and it skips the extra effect-driven re-render an
  // effect would cost on every navigation.
  const [lastPath, setLastPath] = useState(location.pathname);
  if (location.pathname !== lastPath) {
    setLastPath(location.pathname);
    setOpen(false);
  }

  // Escape and taps outside the bar close it too. A menu with no outside-click
  // dismissal traps the page behind a panel the user may not connect to the
  // button that opened it.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  // Full-bleed bar (border spans the viewport), matching the split workspace
  // below it. Below md the links collapse into a dropdown under the bar: the
  // bar is sticky, so the panel rides the same sticky stack and needs no
  // overlay.
  return (
    <nav ref={barRef} className="sticky top-0 z-50 border-b border-line/80 bg-paper/75 backdrop-blur-xl">
      <div className="flex w-full items-center justify-between gap-4 px-6 py-4 lg:px-10">
        <NavLink to="/" className="min-w-0">
          <span className="block font-serif text-2xl leading-none font-bold tracking-tight text-ink">
            TeaMusic.
          </span>
          <span className="mt-1 hidden font-mono text-[11px] tracking-wide text-ink-soft sm:block">
            [ Say Te Amo with a track. ]
          </span>
        </NavLink>

        <div className="flex shrink-0 items-center gap-2 sm:gap-6">
          <div className="hidden items-center gap-8 text-sm font-medium md:flex">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                // `end` only for the root: `/` would otherwise match every route
                // as a prefix. `/to` must stay lit while on `/to/:name`, so it
                // keeps prefix matching.
                end={link.to === '/'}
                className={({ isActive }) =>
                  `transition-colors ${isActive ? 'font-semibold text-ink' : 'text-ink-soft hover:text-ink'}`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </div>

          <a
            href="https://saweria.co/lazycodix"
            target="_blank"
            rel="noreferrer"
            aria-label="Donate"
            className="flex items-center gap-2 rounded-full border border-line bg-surface/75 px-3 py-1.5 text-xs font-medium text-ink backdrop-blur-md transition-colors hover:border-crimson/50 sm:px-4"
          >
            <Heart size={14} weight="fill" className="text-crimson" />
            {/* Below sm the label would crowd the theme and menu buttons. */}
            <span className="hidden sm:inline">Donate</span>
            <Coffee size={14} weight="light" className="hidden text-ink-soft sm:block" />
          </a>

          <button
            type="button"
            onClick={toggle}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface/75 text-ink-soft backdrop-blur-md transition-colors hover:border-crimson/50 hover:text-ink"
            aria-label="Toggle theme"
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? (
              <Sun size={18} weight="light" aria-hidden />
            ) : (
              <Moon size={18} weight="light" aria-hidden />
            )}
          </button>

          <button
            type="button"
            className="-mr-2 rounded-full p-2 text-ink transition-colors hover:bg-surface/70 md:hidden"
            aria-expanded={open}
            aria-controls="nav-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((value) => !value)}
          >
            {/*
              Both glyphs share one box so the swap cross-fades with a quarter
              turn instead of popping between two frames.
            */}
            <span className="relative block h-6 w-6">
              <List
                size={24}
                className={`absolute inset-0 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                  open ? 'rotate-90 opacity-0' : 'rotate-0 opacity-100'
                }`}
              />
              <X
                size={24}
                className={`absolute inset-0 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                  open ? 'rotate-0 opacity-100' : '-rotate-90 opacity-0'
                }`}
              />
            </span>
          </button>
        </div>
      </div>

      {/*
        The panel stays mounted so its height can animate: the grid-rows
        0fr/1fr trick slides it open in place, while `visibility` — which the
        transition holds until the collapse finishes — keeps the closed links
        out of the tab order. Unmounting on close (the old {open && ...})
        gave the menu a hard pop with no transition to hang the easing on.
      */}
      <div
        id="nav-menu"
        className={`grid transition-[grid-template-rows,visibility] duration-300 ease-out motion-reduce:transition-none md:hidden ${
          open ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'
        }`}
      >
        <div className="overflow-hidden">
          <div className="flex w-full flex-col border-t border-line px-6">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `border-b border-line/60 py-3.5 text-sm font-medium transition-colors last:border-b-0 ${
                    isActive ? 'text-ink' : 'text-ink-soft hover:text-ink'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </div>
        </div>
      </div>
    </nav>
  );
}
