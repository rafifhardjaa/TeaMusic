export type LyricLine = { timeMs: number | null; text: string };

/** Below this duration Spotify is serving the 30 second preview. */
const PREVIEW_MS = 35_000;

/** A preview that starts after the first line is due needs the clock shifted. */
const LATE_FIRST_LINE_MS = 30_000;

/**
 * LRCLIB answers with timed lines when it has them. Anything else falls back to
 * plain text, and an answer with neither yields no lines so the card can hide
 * the section.
 */
export function parseLyrics(data: { syncedLyrics?: unknown; plainLyrics?: unknown } | null): LyricLine[] {
  const synced = typeof data?.syncedLyrics === 'string' ? data.syncedLyrics : '';
  const timed: LyricLine[] = [];

  for (const raw of synced.split('\n')) {
    const match = /^\[(\d{2}):(\d{2}\.\d{2,3})\]\s*(.*)$/.exec(raw.trim());
    if (!match) continue;
    const [, minutes, seconds, text] = match;
    if (!minutes || !seconds || !text?.trim()) continue;
    timed.push({
      timeMs: Number(minutes) * 60_000 + Math.round(parseFloat(seconds) * 1000),
      text: text.trim(),
    });
  }

  timed.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0));
  if (timed.length) return timed;

  const plain = typeof data?.plainLyrics === 'string' ? data.plainLyrics : '';
  return plain
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((text) => ({ timeMs: null, text }));
}

/**
 * Index of the last line due at `position`, or -1 when the lines carry no
 * timestamps. A 30 second preview starts partway into the song, so a first line
 * past the end of the clip would otherwise pin the highlight to it forever.
 *
 * `offsetMs` is the full-song position a preview starts at. When it is known it
 * replaces the guess below; an explicit 0 also turns the guess off.
 */
export function activeIndexAt(
  lines: LyricLine[],
  position: number,
  duration: number,
  offsetMs?: number,
): number {
  const first = lines.findIndex((line) => line.timeMs !== null);
  if (first < 0) return -1;

  const start = lines[first]?.timeMs ?? 0;
  const offset =
    offsetMs ?? (duration > 0 && duration <= PREVIEW_MS && start > LATE_FIRST_LINE_MS ? start : 0);
  const current = position + offset;

  let index = first;
  for (let i = first; i < lines.length; i += 1) {
    const at = lines[i]?.timeMs;
    if (at === null || at === undefined || at > current) break;
    index = i;
  }
  return index;
}

/**
 * Full-song position a preview starts at, from the line a listener tapped while
 * it played. The tapped line is somewhere inside its own window, so its midpoint
 * is the best estimate; the caller's ±1s controls absorb the remainder.
 */
export function offsetFromTap(lines: LyricLine[], index: number, positionMs: number): number | null {
  const line = lines[index];
  const time = line?.timeMs;
  if (time === null || time === undefined) return null;

  const next = lines[index + 1]?.timeMs;
  const windowEnd = next !== null && next !== undefined && next > time ? next : time + 2000;
  return Math.max(0, Math.round((time + windowEnd) / 2 - positionMs));
}

/**
 * iTunes titles carry "(feat. …)", "[Remix]" and "- Remastered" tails that
 * LRCLIB's exact lookup does not index.
 */
export function cleanTrackTitle(title: string): string {
  return title
    .replace(/\s*[([].*?[)\]]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .trim() || title;
}
