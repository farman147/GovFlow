import test from 'node:test';
import assert from 'node:assert/strict';

import { queueDate } from '../utils/generateToken.js';

test('queueDate normalizes an instant to the configured work calendar date', () => {
  const localDate = new Date('2026-09-23T00:30:00+05:30');
  const result = queueDate(localDate);

  assert.equal(result.toISOString(), '2026-09-22T00:00:00.000Z');
});
