import { createContext, useContext } from 'react';

export interface LikesValue {
  isLiked: (id: string) => boolean;
  getLikeCount: (id: string, fallbackCount: number) => number;
  toggleLike: (id: string, currentCount: number) => void;
}

export const LikesContext = createContext<LikesValue | null>(null);

export function useLikes(): LikesValue {
  const value = useContext(LikesContext);
  if (!value) throw new Error('useLikes must be used inside LikesProvider');
  return value;
}
