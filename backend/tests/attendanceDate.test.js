import test from 'node:test';
import assert from 'node:assert/strict';

import { getDateRange, parseWorkDate } from '../utils/attendanceDate.js';
import Attendance from '../models/Attendance.js';
import AssignmentReservation from '../models/AssignmentReservation.js';

test('parseWorkDate accepts a real YYYY-MM-DD date', () => {
  assert.equal(parseWorkDate('2026-10-24')?.toISOString(), '2026-10-24T00:00:00.000Z');
});

test('parseWorkDate rejects malformed and impossible dates', () => {
  assert.equal(parseWorkDate('2026-2-24'), null);
  assert.equal(parseWorkDate('2026-02-30'), null);
  assert.equal(parseWorkDate('2026-13-01'), null);
});

test('getDateRange returns every inclusive day for a valid range', () => {
  assert.deepEqual(getDateRange('2026-10-24', '2026-10-26'), [
    '2026-10-24',
    '2026-10-25',
    '2026-10-26',
  ]);
});

test('getDateRange rejects reversed and oversized periods', () => {
  assert.equal(getDateRange('2026-10-26', '2026-10-24'), null);
  assert.equal(getDateRange('2026-01-01', '2027-01-02'), null);
});

test('attendance is unique per staff workday', () => {
  assert.ok(Attendance.schema.indexes().some(([keys, options]) =>
    keys.staff === 1 && keys.workDate === 1 && options.unique
  ));
});

test('active temporary assignment reservations prevent alternate date conflicts', () => {
  assert.ok(AssignmentReservation.schema.indexes().some(([keys, options]) =>
    keys.staff === 1 &&
    keys.workDate === 1 &&
    options.unique &&
    options.partialFilterExpression?.active === true
  ));
});
