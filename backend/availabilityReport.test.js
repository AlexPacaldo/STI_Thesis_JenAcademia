import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAvailabilityReport } from './availabilityReport.js';

test('coverage counts distinct teachers, excludes breaks, and includes empty dates', () => {
  const report = buildAvailabilityReport([
    {teacher_id:1, teacher_name:'One', available_date:'2027-01-01', start_time:'09:00', end_time:'18:00', break_start:'12:00', break_end:'17:00', timezone:'Asia/Manila'},
    {teacher_id:2, teacher_name:'Two', available_date:'2027-01-01', start_time:'13:00', end_time:'15:00', timezone:'Europe/London'},
    {teacher_id:3, teacher_name:'Invalid', available_date:'2027-01-01', start_time:'18:00', end_time:'09:00'},
  ], '2027-01-01', 4);
  assert.equal(report.days.length, 14);
  assert.deepEqual(report.days[0], {date:'2027-01-01', teachers:2, morning:1, afternoon:1, evening:1});
  assert.deepEqual(report.days[1], {date:'2027-01-02', teachers:0, morning:0, afternoon:0, evening:0});
  assert.equal(report.schedules[0].approved_minutes, 240);
  assert.equal(report.schedules.length, 2);
  assert.equal(report.pendingRequests, 4);
});

test('availability after midnight is counted in the morning period', () => {
  const report = buildAvailabilityReport([{teacher_id:4, available_date:'2027-01-01', start_time:'00:00', end_time:'02:00'}], '2027-01-01', 0);
  assert.equal(report.days[0].morning, 1);
});
