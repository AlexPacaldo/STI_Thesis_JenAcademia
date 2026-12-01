const REPORT_ROW_LIMIT = 5000;

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateAdminReportRange(from, to) {
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
    return "Provide valid start and end dates in YYYY-MM-DD format.";
  }
  if (from > to) return "The start date must be on or before the end date.";
  return null;
}

/**
 * Fetches the row-level data used by the admin's filterable reports.
 * Date filters apply to class activity, student engagement, and packages created
 * in the selected period. Assignment, account, and library reports are current
 * snapshots.
 */
export async function fetchAdminReports(pool, { from, to }) {
  const dateParams = [from, to];
  const rowLimit = REPORT_ROW_LIMIT + 1;
  const [
    assignmentResult,
    unassignedResult,
    classSummaryResult,
    classRowsResult,
    engagementResult,
    engagementSummaryResult,
    packageResult,
    packageSummaryResult,
    accountSummaryResult,
    libraryResult,
  ] = await Promise.all([
    pool.query(
      `SELECT t.user_id AS teacher_id,
              CONCAT(t.first_name, ' ', t.last_name) AS teacher_name,
              s.user_id AS student_id,
              CASE WHEN s.user_id IS NULL THEN NULL
                   ELSE CONCAT(s.first_name, ' ', s.last_name) END AS student_name,
              c.course_name,
              sp.proficiency_level
       FROM users t
       LEFT JOIN (
         SELECT profile.assigned_teacher_id, profile.user_id, profile.course_id, profile.proficiency_level
         FROM student_profiles profile
         JOIN users active_student ON active_student.user_id = profile.user_id
                                  AND active_student.role = 'student'
                                  AND active_student.status = 'active'
       ) sp ON sp.assigned_teacher_id = t.user_id
       LEFT JOIN users s ON s.user_id = sp.user_id
       LEFT JOIN courses c ON c.course_id = sp.course_id
       WHERE t.role = 'teacher' AND t.status = 'active'
       ORDER BY t.last_name, t.first_name, s.last_name, s.first_name`
    ),
    pool.query(
      `SELECT s.user_id AS student_id,
              CONCAT(s.first_name, ' ', s.last_name) AS student_name,
              c.course_name,
              t.user_id AS previous_teacher_id,
              CASE WHEN t.user_id IS NULL THEN NULL
                   ELSE CONCAT(t.first_name, ' ', t.last_name) END AS previous_teacher_name
       FROM users s
       LEFT JOIN student_profiles sp ON sp.user_id = s.user_id
       LEFT JOIN users t ON t.user_id = sp.assigned_teacher_id
       LEFT JOIN courses c ON c.course_id = sp.course_id
       WHERE s.role = 'student'
         AND s.status = 'active'
         AND (sp.assigned_teacher_id IS NULL OR t.user_id IS NULL OR t.status <> 'active')
       ORDER BY s.last_name, s.first_name`
    ),
    pool.query(
      `SELECT status, COUNT(*) AS total
       FROM classes
       WHERE scheduled_date BETWEEN ? AND ?
       GROUP BY status`,
      dateParams
    ),
    pool.query(
      `SELECT c.class_id,
              DATE_FORMAT(c.scheduled_date, '%Y-%m-%d') AS class_date,
              TIME_FORMAT(c.start_time, '%H:%i') AS start_time,
              c.class_name,
              c.status,
              CONCAT(t.first_name, ' ', t.last_name) AS teacher_name,
              CONCAT(s.first_name, ' ', s.last_name) AS student_name,
              COALESCE(cal.verification_status, 'not_submitted') AS verification_status
       FROM classes c
       JOIN users t ON t.user_id = c.teacher_id
       JOIN users s ON s.user_id = c.student_id
       LEFT JOIN class_attendance_logs cal ON cal.class_id = c.class_id
       WHERE c.scheduled_date BETWEEN ? AND ?
       ORDER BY c.scheduled_date DESC, c.start_time DESC, c.class_id DESC
       LIMIT ?`,
      [...dateParams, rowLimit]
    ),
    pool.query(
      `SELECT s.user_id AS student_id,
              CONCAT(s.first_name, ' ', s.last_name) AS student_name,
              CONCAT(t.first_name, ' ', t.last_name) AS teacher_name,
              COUNT(*) AS total_classes,
              SUM(c.status = 'completed') AS completed,
              SUM(c.status = 'scheduled') AS scheduled,
              SUM(c.status = 'cancelled') AS cancelled,
              SUM(c.status = 'no-show') AS no_show
       FROM classes c
       JOIN users s ON s.user_id = c.student_id
       JOIN users t ON t.user_id = c.teacher_id
       WHERE c.scheduled_date BETWEEN ? AND ?
       GROUP BY s.user_id, s.first_name, s.last_name, t.user_id, t.first_name, t.last_name
       ORDER BY total_classes DESC, s.last_name, s.first_name
       LIMIT ?`,
      [...dateParams, rowLimit]
    ),
    pool.query(
      `SELECT COUNT(DISTINCT student_id) AS students,
              COUNT(*) AS total_classes,
              SUM(status = 'no-show') AS no_show
       FROM classes
       WHERE scheduled_date BETWEEN ? AND ?`,
      dateParams
    ),
    pool.query(
      `SELECT p.package_id,
              CONCAT(s.first_name, ' ', s.last_name) AS student_name,
              CASE WHEN t.user_id IS NULL THEN NULL
                   ELSE CONCAT(t.first_name, ' ', t.last_name) END AS teacher_name,
              p.status,
              p.total_classes,
              p.classes_used,
              p.classes_left,
              p.class_duration,
              DATE_FORMAT(p.expires_at, '%Y-%m-%d') AS expires_at,
              DATE_FORMAT(p.created_at, '%Y-%m-%d') AS created_at
       FROM student_class_packages p
       JOIN users s ON s.user_id = p.student_id
       LEFT JOIN student_profiles sp ON sp.user_id = s.user_id
       LEFT JOIN users t ON t.user_id = sp.assigned_teacher_id
       WHERE p.created_at >= CONCAT(?, ' 00:00:00')
         AND p.created_at < DATE_ADD(CONCAT(?, ' 00:00:00'), INTERVAL 1 DAY)
       ORDER BY p.created_at DESC, p.package_id DESC
       LIMIT ?`,
      [...dateParams, rowLimit]
    ),
    pool.query(
      `SELECT COUNT(*) AS total,
              SUM(status = 'active') AS active,
              SUM(status = 'expired') AS expired,
              SUM(status = 'active' AND classes_left <= 2) AS low_balance
       FROM student_class_packages
       WHERE created_at >= CONCAT(?, ' 00:00:00')
         AND created_at < DATE_ADD(CONCAT(?, ' 00:00:00'), INTERVAL 1 DAY)`,
      dateParams
    ),
    pool.query(
      `SELECT role, status, profile_completed, COUNT(*) AS total
       FROM users
       GROUP BY role, status, profile_completed
       ORDER BY role, status, profile_completed`
    ),
    pool.query(
      `SELECT b.book_id,
              b.title,
              b.status,
              c.course_name,
              COUNT(l.lesson_id) AS lesson_count,
              SUM(CASE WHEN l.is_published = 1 THEN 1 ELSE 0 END) AS published_lesson_count
       FROM books b
       LEFT JOIN courses c ON c.course_id = b.course_id
       LEFT JOIN lessons l ON l.book_id = b.book_id
       GROUP BY b.book_id, b.title, b.status, c.course_name
       ORDER BY b.status, c.course_name, b.title`
    ),
  ]);

  const classRows = classRowsResult[0];
  const engagementRows = engagementResult[0];
  const packageRows = packageResult[0];

  return {
    assignments: assignmentResult[0],
    unassignedStudents: unassignedResult[0],
    classSummary: classSummaryResult[0].map((row) => ({
      status: row.status,
      total: Number(row.total || 0),
    })),
    classes: classRows.slice(0, REPORT_ROW_LIMIT),
    classesTruncated: classRows.length > REPORT_ROW_LIMIT,
    studentEngagement: engagementRows.slice(0, REPORT_ROW_LIMIT),
    studentEngagementTruncated: engagementRows.length > REPORT_ROW_LIMIT,
    studentEngagementSummary: {
      students: Number(engagementSummaryResult[0][0]?.students || 0),
      totalClasses: Number(engagementSummaryResult[0][0]?.total_classes || 0),
      noShow: Number(engagementSummaryResult[0][0]?.no_show || 0),
    },
    packages: packageRows.slice(0, REPORT_ROW_LIMIT),
    packagesTruncated: packageRows.length > REPORT_ROW_LIMIT,
    packageSummary: {
      total: Number(packageSummaryResult[0][0]?.total || 0),
      active: Number(packageSummaryResult[0][0]?.active || 0),
      expired: Number(packageSummaryResult[0][0]?.expired || 0),
      lowBalance: Number(packageSummaryResult[0][0]?.low_balance || 0),
    },
    accounts: accountSummaryResult[0].map((row) => ({
      role: row.role,
      status: row.status,
      profileCompleted: Boolean(row.profile_completed),
      total: Number(row.total || 0),
    })),
    library: libraryResult[0].map((row) => ({
      ...row,
      lesson_count: Number(row.lesson_count || 0),
      published_lesson_count: Number(row.published_lesson_count || 0),
    })),
    rowLimit: REPORT_ROW_LIMIT,
  };
}
