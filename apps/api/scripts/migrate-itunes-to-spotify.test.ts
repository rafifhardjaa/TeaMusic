import { expect, test } from 'bun:test';
import { isLegacy, queriesFor } from './migrate-itunes-to-spotify';

test('isLegacy catches numeric ids and rows that still carry a clip', () => {
  expect(isLegacy({ track_id: '1603171870', preview_url: null })).toBe(true);
  expect(isLegacy({ track_id: '4cOdK2wGLETKBW3PvgPWqT', preview_url: 'https://p.scdn.co/x' })).toBe(
    true,
  );
  expect(isLegacy({ track_id: '4cOdK2wGLETKBW3PvgPWqT', preview_url: null })).toBe(false);
  expect(isLegacy({ track_id: '4cOdK2wGLETKBW3PvgPWqT', preview_url: '   ' })).toBe(false);
});

test('queriesFor tries the fielded query first', () => {
  expect(queriesFor('Out of Time', 'The Weeknd')).toEqual([
    'track:Out of Time artist:The Weeknd',
    'Out of Time The Weeknd',
  ]);
});
