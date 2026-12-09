interface Props {
  trackId: string;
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
export function SpotifyEmbed({ trackId, className = '' }: Props) {
  return (
    <iframe
      title="Spotify player"
      src={`https://open.spotify.com/embed/track/${trackId}?utm_source=generator&theme=0`}
      className={`w-full rounded-xl ${className}`}
      style={{ height: 152 }}
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      loading="lazy"
    />
  );
}
