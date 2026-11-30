import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidApplicationPackage } from './applicationPackage.js';

test('student applications accept only offered class packages', () => {
  for (const count of ['10', '15', '20']) for (const duration of ['25', '50']) assert.equal(isValidApplicationPackage(count, duration), true);
  for (const [count, duration] of [['', '50'], ['10', ''], ['99', '25'], ['10', '60'], [10, 25]]) assert.equal(isValidApplicationPackage(count, duration), false);
});
