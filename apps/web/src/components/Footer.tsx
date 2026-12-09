import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="border-t border-line bg-paper px-6 py-3.5 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] text-ink-faint">
        <p>© TeaMusic. All rights reserved.</p>

        {/*
          The reference footer lists four links; only these two have a
          destination, and a link that goes nowhere is worse than a short row.
        */}
        {/* The negative vertical margin gives each link a 44px tap area without
            making the compact row any taller. */}
        <nav className="-my-2.5 flex items-center gap-4">
          <Link
            to="/browse"
            className="inline-flex min-h-11 items-center transition-colors hover:text-ink"
          >
            Latest whispers
          </Link>
          <a
            href="https://saweria.co/lazycodix"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center transition-colors hover:text-ink"
          >
            Support
          </a>
        </nav>
      </div>
    </footer>
  );
}
