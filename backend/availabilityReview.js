export function validAvailabilityTime(value) {
  const match = /^(\d{1,2}):(\d{2})(?::[0-5]\d)?$/.exec(String(value || ''));
  return Boolean(match && Number(match[1]) < 24 && Number(match[2]) < 60);
}

export async function submitAvailabilityRequest(db, teacherId, date, status, start, end, breakStart, breakEnd) {
  await db.query(`INSERT INTO teacher_availability_requests (teacher_id, available_date, status, start_time, end_time, break_start, break_end, review_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending') ON DUPLICATE KEY UPDATE status=VALUES(status), start_time=VALUES(start_time), end_time=VALUES(end_time), break_start=VALUES(break_start), break_end=VALUES(break_end), review_status='pending', review_note=NULL, reviewed_by=NULL, reviewed_at=NULL, version=version+1`,
    [teacherId, date, status, status === 'available' ? start : null, status === 'available' ? end : null, status === 'available' ? breakStart || null : null, status === 'available' ? breakEnd || null : null]);
}
