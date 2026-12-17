import test from 'node:test';
import assert from 'node:assert/strict';
import { getReplacementResponseDeadline } from '../utils/replacementDeadline.js';

test('replacement deadline is exactly ten minutes after the creation timestamp', () => {
  const createdAt = new Date('2026-10-24T10:00:00.000Z');
  assert.equal(getReplacementResponseDeadline(createdAt).toISOString(), '2026-10-24T10:10:00.000Z');
});

test('replacement deadline rejects invalid creation timestamps', () => {
  assert.throws(() => getReplacementResponseDeadline('not a date'), TypeError);
});
