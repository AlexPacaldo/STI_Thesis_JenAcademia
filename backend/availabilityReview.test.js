import test from 'node:test';
import assert from 'node:assert/strict';
import { submitAvailabilityRequest, validAvailabilityTime } from './availabilityReview.js';

test('availability times reject invalid hours and minutes', () => {
  assert.equal(validAvailabilityTime('09:30'), true);
  assert.equal(validAvailabilityTime('23:59:00'), true);
  for (const value of ['24:00', '08:60', '7:5', '', null]) assert.equal(validAvailabilityTime(value), false);
});

test('submitting an unavailable day does not retain old hours', async () => {
  let args;
  await submitAvailabilityRequest({query: async (_sql, values) => { args = values; }}, 7, '2027-02-12', 'unavailable', '09:00', '17:00', '12:00', '13:00');
  assert.deepEqual(args, [7, '2027-02-12', 'unavailable', null, null, null, null]);
});
