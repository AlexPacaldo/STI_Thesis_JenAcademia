const PERIODS = [
  { key: 'morning', start: 0, end: 12 * 60 },
  { key: 'afternoon', start: 12 * 60, end: 17 * 60 },
  { key: 'evening', start: 17 * 60, end: 24 * 60 },
];

function minutes(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || ''));
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function availableMinutes(start, end, breakStart, breakEnd, periodStart, periodEnd) {
  const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
  let total = overlap(start, end, periodStart, periodEnd);
  if (breakStart != null && breakEnd != null && breakEnd > breakStart) {
    total -= overlap(Math.max(start, breakStart), Math.min(end, breakEnd), periodStart, periodEnd);
  }
  return Math.max(0, total);
}

export function buildAvailabilityReport(rows, startDate, pendingRequests) {
  const dates = Array.from({length: 14}, (_, index) => {
    const date = new Date(`${startDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
  const buckets = new Map(dates.map(date => [date, {date, teachers:new Set(), morning:new Set(), afternoon:new Set(), evening:new Set()}]));
  const schedules = [];
  for (const row of rows) {
    const bucket = buckets.get(row.available_date);
    const start = minutes(row.start_time), end = minutes(row.end_time);
    if (!bucket || start == null || end == null || end <= start) continue;
    const breakStart = minutes(row.break_start), breakEnd = minutes(row.break_end);
    const total = availableMinutes(start, end, breakStart, breakEnd, 0, 1440);
    if (!total) continue;
    bucket.teachers.add(String(row.teacher_id));
    for (const period of PERIODS) if (availableMinutes(start, end, breakStart, breakEnd, period.start, period.end) > 0) bucket[period.key].add(String(row.teacher_id));
    schedules.push({ ...row, approved_minutes: total });
  }
  return {
    startDate, pendingRequests: Number(pendingRequests || 0), schedules,
    days: [...buckets.values()].map(({date, teachers, morning, afternoon, evening}) => ({date, teachers:teachers.size, morning:morning.size, afternoon:afternoon.size, evening:evening.size})),
  };
}

export async function fetchAvailabilityReport(pool) {
  const [[clock]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today");
  const [rows] = await pool.query(`SELECT a.teacher_id, CONCAT(u.first_name, ' ', u.last_name) AS teacher_name, u.timezone,
    DATE_FORMAT(a.available_date, '%Y-%m-%d') AS available_date,
    TIME_FORMAT(a.start_time, '%H:%i') AS start_time, TIME_FORMAT(a.end_time, '%H:%i') AS end_time,
    TIME_FORMAT(a.break_start, '%H:%i') AS break_start, TIME_FORMAT(a.break_end, '%H:%i') AS break_end
    FROM teacher_availability a JOIN users u ON u.user_id=a.teacher_id
    WHERE a.status='available' AND u.role='teacher' AND u.status='active' AND u.profile_completed=TRUE
    AND a.available_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 13 DAY)
    ORDER BY a.available_date, u.last_name, u.first_name`);
  const [[pending]] = await pool.query("SELECT COUNT(*) AS total FROM teacher_availability_requests WHERE review_status='pending' AND available_date >= CURDATE()");
  return buildAvailabilityReport(rows, clock.today, pending.total);
}
