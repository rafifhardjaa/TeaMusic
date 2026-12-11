import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { apiUrl } from '../lib/api';
import { readLikedIds, writeLikedIds } from '../lib/likedIds';
import { LikesContext, type LikesValue } from './likesContext';

/**
 * One source of truth for likes across every card and the detail dialog.
 *
 * The server owns the counter, but the visitor should never wait for it: the
 * heart flips and the count moves immediately, then reconciles with the RPC's
 * answer. A failure puts both back. `inFlightIds` is the per-message lock that
 * makes a rapid double-click one request instead of two racing deltas.
 */
export function LikesProvider({ children }: { children: ReactNode }) {
  const [likedIds, setLikedIds] = useState<Set<string>>(() => readLikedIds());
  const [countOverrides, setCountOverrides] = useState<Record<string, number>>({});
  const inFlightIds = useRef(new Set<string>());

  useEffect(() => {
    writeLikedIds(likedIds);
  }, [likedIds]);

  const setLiked = useCallback((id: string, liked: boolean) => {
    setLikedIds((previous) => {
      const next = new Set(previous);
      if (liked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const isLiked = useCallback((id: string) => likedIds.has(id), [likedIds]);

  const getLikeCount = useCallback(
    (id: string, fallbackCount: number) => countOverrides[id] ?? fallbackCount,
    [countOverrides],
  );

  const toggleLike = useCallback(
    (id: string, currentCount: number) => {
      if (inFlightIds.current.has(id)) return;

      const wasLiked = likedIds.has(id);
      const previousOverride = countOverrides[id];
      const nextLiked = !wasLiked;
      const optimisticCount = Math.max(0, (previousOverride ?? currentCount) + (nextLiked ? 1 : -1));

      inFlightIds.current.add(id);
      setLiked(id, nextLiked);
      setCountOverrides((previous) => ({ ...previous, [id]: optimisticCount }));

      void (async () => {
        try {
          const response = await fetch(apiUrl(`/api/messages/${encodeURIComponent(id)}/like`), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action: nextLiked ? 'like' : 'unlike' }),
          });
          if (!response.ok) throw new Error(`like request failed: ${response.status}`);

          const payload: unknown = await response.json();
          const serverCount = Number((payload as { likes_count?: unknown } | null)?.likes_count);
          if (!Number.isFinite(serverCount)) throw new Error('like response had no count');

          setCountOverrides((previous) => ({ ...previous, [id]: Math.max(0, serverCount) }));
        } catch {
          setLiked(id, wasLiked);
          setCountOverrides((previous) => {
            const next = { ...previous };
            if (previousOverride === undefined) delete next[id];
            else next[id] = previousOverride;
            return next;
          });
        } finally {
          inFlightIds.current.delete(id);
        }
      })();
    },
    [countOverrides, likedIds, setLiked],
  );

  const value = useMemo<LikesValue>(
    () => ({ isLiked, getLikeCount, toggleLike }),
    [getLikeCount, isLiked, toggleLike],
  );

  return <LikesContext.Provider value={value}>{children}</LikesContext.Provider>;
}
