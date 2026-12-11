import { useTheme } from '../lib/theme';

interface Props {
  trackId: string;
  /** 152 for the full card, 80 for the compact bar in the live preview. */
  height?: number;
  /** Extra layout classes from the call site. */
  className?: string;
}

/**
 * Spotify's own player for one track.
 *
 * Most of the catalogue answers with `preview_url: null`, so this is the
 * primary playback path rather than a fallback: the 30 second clip cannot be
 * assumed to exist any more. The iframe is lazy, so a list of whispers does
 * not load a player for every card that happens to be mounted.
 *
 * The clipped wrapper and the inline canvas styles are what keep mobile
 * engines from showing a white seam at the corners: WebKit ignores a parent's
 * radius on an iframe layer, and Firefox paints an undeclared iframe canvas
 * white. `theme` follows the page so the embed's own surface matches.
 */
export function SpotifyEmbed({ trackId, height = 152, className = '' }: Props) {
  const { theme } = useTheme();
  const dark = theme === 'dark';
  const surface = dark ? '#191414' : '#F5F5F5';

  return (
    <div
      className={`spotify-embed relative isolate w-full overflow-hidden rounded-[12px] [transform:translateZ(0)] [-webkit-mask-image:-webkit-radial-gradient(white,black)] ${
        dark ? 'bg-[#191414]' : 'bg-[#F5F5F5]'
      } ${className}`}
    >
      <iframe
        title="Spotify player"
        src={`https://open.spotify.com/embed/track/${trackId}?utm_source=generator&theme=${dark ? 0 : 1}`}
        width="100%"
        height={height}
        className="block w-full rounded-[12px] border-0"
        style={{
          colorScheme: dark ? 'dark' : 'light',
          backgroundColor: surface,
          clipPath: 'inset(0 round 12px)',
          WebkitClipPath: 'inset(0 round 12px)',
        }}
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        loading="lazy"
      />
    </div>
  );
}
