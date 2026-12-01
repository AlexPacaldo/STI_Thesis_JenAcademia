// Exercises the real request upsert against a connection-local temporary table.
// No persistent application rows or tables are modified.
import assert from 'node:assert/strict';
import mysql from '../backend/node_modules/mysql2/promise.js';
import { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } from '../backend/dbConfig.js';
import { submitAvailabilityRequest } from '../backend/availabilityReview.js';

const db = await mysql.createConnection({host:DB_HOST,port:DB_PORT,user:DB_USER,password:DB_PASSWORD,database:DB_NAME});
try {
  await db.query(`CREATE TEMPORARY TABLE teacher_availability_requests (request_id INT AUTO_INCREMENT PRIMARY KEY, teacher_id INT NOT NULL, available_date DATE NOT NULL, status VARCHAR(16) NOT NULL, start_time TIME NULL, end_time TIME NULL, break_start TIME NULL, break_end TIME NULL, review_status VARCHAR(20) NOT NULL, review_note VARCHAR(500) NULL, reviewed_by INT NULL, reviewed_at DATETIME NULL, version INT NOT NULL DEFAULT 1, UNIQUE KEY (teacher_id,available_date)) ENGINE=InnoDB`);
  await submitAvailabilityRequest(db, 1, '2027-01-15', 'available', '09:00', '17:00', null, null);
  await db.query("UPDATE teacher_availability_requests SET review_status='changes_requested',review_note='Try Tuesday',reviewed_by=10,reviewed_at=NOW()");
  await submitAvailabilityRequest(db, 1, '2027-01-15', 'unavailable', null, null, null, null);
  const [[row]] = await db.query('SELECT review_status,review_note,reviewed_by,reviewed_at,version,start_time,end_time FROM teacher_availability_requests');
  assert.equal(row.review_status,'pending'); assert.equal(row.version,2); assert.equal(row.review_note,null); assert.equal(row.reviewed_by,null); assert.equal(row.reviewed_at,null); assert.equal(row.start_time,null); assert.equal(row.end_time,null);
  console.log('Availability resubmission resets review state and increments its version.');
} finally { await db.end(); }
