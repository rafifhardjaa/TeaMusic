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
 */
export function SpotifyEmbed({ trackId, height = 152, className = '' }: Props) {
  return (
    <iframe
      title="Spotify player"
      src={`https://open.spotify.com/embed/track/${trackId}?utm_source=generator&theme=0`}
      width="100%"
      height={height}
      className={`block w-full rounded-xl ${className}`}
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      loading="lazy"
    />
  );
}
