/**
 * The visitor's own liked ids, kept on this device because the product has no
 * accounts. Both operations fail closed: a corrupted value or a full storage
 * quota must not break liking for the rest of the session.
 */
const STORAGE_KEY = 'teamusic_liked_ids';

type Readable = Pick<Storage, 'getItem'>;
type Writable = Pick<Storage, 'setItem'>;

export function readLikedIds(storage?: Readable): Set<string> {
  try {
    const raw = (storage ?? localStorage).getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((value): value is string => typeof value === 'string'));
  } catch {
    return new Set();
  }
}

export function writeLikedIds(ids: Set<string>, storage?: Writable): void {
  try {
    (storage ?? localStorage).setItem(STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Blocked or over quota: the in-memory set still carries this session.
  }
}
