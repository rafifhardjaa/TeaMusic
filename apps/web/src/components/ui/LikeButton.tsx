import { Heart } from '@phosphor-icons/react';
import { useLikes } from '../../store/likesContext';

interface Props {
  id: string;
  count: number;
  className?: string;
  tabIndex?: number;
}

/**
 * The one like affordance. It stops both the click and the key press from
 * reaching the card behind it, so liking a whisper never also opens it.
 */
export function LikeButton({ id, count, className = '', tabIndex }: Props) {
  const { isLiked, getLikeCount, toggleLike } = useLikes();
  const liked = isLiked(id);
  const total = getLikeCount(id, count);

  return (
    <button
      type="button"
      tabIndex={tabIndex}
      aria-pressed={liked}
      aria-label={`${liked ? 'Unlike' : 'Like'} this whisper${total > 0 ? `, ${total} likes` : ''}`}
      title={liked ? 'Unlike this whisper' : 'Like this whisper'}
      onClick={(event) => {
        event.stopPropagation();
        toggleLike(id, count);
      }}
      onKeyDown={(event) => event.stopPropagation()}
      className={`group inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full border border-transparent px-2 transition-colors sm:h-8 sm:min-w-8 ${
        liked ? 'hover:bg-crimson/10' : 'hover:border-line'
      } ${className}`}
    >
      <Heart
        size={15}
        weight={liked ? 'fill' : 'regular'}
        aria-hidden
        className={`transition-colors ${
          liked
            ? 'text-[#9E1B32] dark:text-[#B8253F]'
            : 'text-ink-soft group-hover:text-accent'
        }`}
      />
      {total > 0 ? (
        <span className="text-[11px] font-medium text-ink tabular-nums">{total}</span>
      ) : null}
    </button>
  );
}
