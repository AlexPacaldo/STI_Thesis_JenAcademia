import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import styles from "../assets/AdminDashboard.module.css";
import { API_BASE_URL } from "../utils/api.js";
import AvailabilityReport from './AvailabilityReport.jsx';

const API = API_BASE_URL;
const REPORT_TABS = [
  { id: "assignments", label: "Teacher assignments", icon: "bi-people" },
  { id: "availability", label: "Teacher availability", icon: "bi-calendar-week" },
  { id: "classes", label: "Class activity", icon: "bi-calendar2-check" },
  { id: "engagement", label: "Student engagement", icon: "bi-person-check" },
  { id: "packages", label: "Packages", icon: "bi-box-seam" },
  { id: "accounts", label: "Accounts", icon: "bi-person-lines-fill" },
  { id: "library", label: "Learning library", icon: "bi-book" },
];
const REPORT_TABLE_CLASSES = {
  assignments: styles.adminAssignmentTable,
  classes: styles.adminClassActivityTable,
  engagement: styles.adminEngagementTable,
  packages: styles.adminPackagesTable,
  accounts: styles.adminAccountsTable,
  library: styles.adminLibraryTable,
};
const NO_WRAP_REPORT_COLUMNS = new Set(["date", "time", "expires", "created"]);
const NUMERIC_REPORT_COLUMNS = new Set([
  "total",
  "completed",
  "scheduled",
  "cancelled",
  "noShow",
  "used",
  "remaining",
  "lessons",
  "published",
]);
const VERIFICATION_STATUS_PRESENTATION = {
  verified: {
    label: "Verified",
    icon: "bi-check-circle-fill",
    className: styles.adminReportBadgeSuccess,
  },
  needs_review: {
    label: "Needs review",
    icon: "bi-exclamation-circle-fill",
    className: styles.adminReportBadgeWarning,
  },
  not_submitted: {
    label: "Not submitted",
    icon: "bi-clock",
    className: styles.adminReportBadgeNeutral,
  },
  student_confirmed: {
    label: "Student confirmed",
    icon: "bi-person-check",
    className: styles.adminReportBadgeInfo,
  },
  in_progress: {
    label: "In progress",
    icon: "bi-hourglass-split",
    className: styles.adminReportBadgeInfo,
  },
  pending: {
    label: "Pending",
    icon: "bi-clock",
    className: styles.adminReportBadgeNeutral,
  },
  incomplete: {
    label: "Incomplete",
    icon: "bi-exclamation-triangle-fill",
    className: styles.adminReportBadgeWarning,
  },
  missing: {
    label: "Missing",
    icon: "bi-inbox",
    className: styles.adminReportBadgeNeutral,
  },
};
const REPORT_STATUS_PRESENTATION = {
  active: {
    label: "Active",
    icon: "bi-check-circle-fill",
    className: styles.adminReportBadgeSuccess,
  },
  completed: {
    label: "Completed",
    icon: "bi-check-circle-fill",
    className: styles.adminReportBadgeSuccess,
  },
  complete: {
    label: "Complete",
    icon: "bi-check-circle-fill",
    className: styles.adminReportBadgeSuccess,
  },
  scheduled: {
    label: "Scheduled",
    icon: "bi-clock",
    className: styles.adminReportBadgeInfo,
  },
  cancelled: {
    label: "Cancelled",
    icon: "bi-x-circle",
    className: styles.adminReportBadgeWarning,
  },
  "no-show": {
    label: "No-show",
    icon: "bi-person-x",
    className: styles.adminReportBadgeWarning,
  },
  expired: {
    label: "Expired",
    icon: "bi-clock-history",
    className: styles.adminReportBadgeWarning,
  },
  incomplete: {
    label: "Incomplete",
    icon: "bi-exclamation-triangle-fill",
    className: styles.adminReportBadgeWarning,
  },
  archived: {
    label: "Archived",
    icon: "bi-archive",
    className: styles.adminReportBadgeNeutral,
  },
  student: {
    label: "Student",
    icon: "bi-person",
    className: styles.adminReportBadgeInfo,
  },
  teacher: {
    label: "Teacher",
    icon: "bi-person-video3",
    className: styles.adminReportBadgeInfo,
  },
  admin: {
    label: "Admin",
    icon: "bi-shield-check",
    className: styles.adminReportBadgeInfo,
  },
};

function getVerificationPresentation(value) {
  const status = String(value || "").trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(VERIFICATION_STATUS_PRESENTATION, status)) {
    return VERIFICATION_STATUS_PRESENTATION[status];
  }
  if (!status) {
    return {
      label: "—",
      icon: "",
      className: styles.adminReportBadgeNeutral,
    };
  }
  return {
    label: status.replace(/[_-]+/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase()),
    icon: "bi-info-circle",
    className: styles.adminReportBadgeNeutral,
  };
}

function getReportStatusPresentation(value) {
  const status = String(value || "").trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(REPORT_STATUS_PRESENTATION, status)) {
    return REPORT_STATUS_PRESENTATION[status];
  }
  return {
    label: status.replace(/[_-]+/g, " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) || "—",
    icon: "",
    className: styles.adminReportBadgeNeutral,
  };
}

function getInitials(value) {
  const parts = String(value || "").trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function toLocalDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getDefaultRange() {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 29);
  return { from: toLocalDateInput(from), to: toLocalDateInput(to) };
}

function formatDate(value) {
  if (!value) return "—";
  const [year, month, day] = String(value).slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return String(value);
  return new Date(year, month - 1, day).toLocaleDateString();
}

function buildAssignments(reports) {
  const assignedRows = (reports?.assignments || []).map((row) => ({
    teacher: row.teacher_name || "Teacher",
    student: row.student_name || "No active students assigned",
    course: row.course_name || "—",
    proficiency: row.proficiency_level || "—",
    assignment: row.student_id ? "Assigned" : "No students",
    teacherId: row.teacher_id,
    studentId: row.student_id,
  }));
  const unassignedRows = (reports?.unassignedStudents || []).map((row) => ({
    teacher: "Unassigned",
    student: row.student_name,
    course: row.course_name || "—",
    proficiency: "—",
    assignment: row.previous_teacher_name
      ? `Former teacher: ${row.previous_teacher_name}`
      : "Needs assignment",
    teacherId: null,
    studentId: row.student_id,
  }));
  return [...assignedRows, ...unassignedRows];
}

function getReportRows(reportId, reports) {
  if (reportId === "assignments") return buildAssignments(reports);
  if (reportId === "classes") {
    return (reports?.classes || []).map((row) => ({
      date: row.class_date,
      time: row.start_time,
      className: row.class_name,
      teacher: row.teacher_name,
      student: row.student_name,
      status: row.status,
      verification: getVerificationPresentation(row.verification_status).label,
      verificationCode: row.verification_status,
    }));
  }
  if (reportId === "engagement") {
    return (reports?.studentEngagement || []).map((row) => ({
      student: row.student_name,
      teacher: row.teacher_name,
      total: Number(row.total_classes || 0),
      completed: Number(row.completed || 0),
      scheduled: Number(row.scheduled || 0),
      cancelled: Number(row.cancelled || 0),
      noShow: Number(row.no_show || 0),
    }));
  }
  if (reportId === "packages") {
    return (reports?.packages || []).map((row) => ({
      student: row.student_name,
      teacher: row.teacher_name || "Unassigned",
      status: row.status,
      total: Number(row.total_classes || 0),
      used: Number(row.classes_used || 0),
      remaining: Number(row.classes_left || 0),
      duration: `${row.class_duration} min`,
      expires: formatDate(row.expires_at),
      created: formatDate(row.created_at),
    }));
  }
  if (reportId === "accounts") {
    return (reports?.accounts || []).map((row) => ({
      role: row.role,
      status: row.status,
      profile: row.profileCompleted ? "Complete" : "Incomplete",
      total: row.total,
    }));
  }
  return (reports?.library || []).map((row) => ({
    book: row.title,
    course: row.course_name || "—",
    status: row.status,
    lessons: Number(row.lesson_count || 0),
    published: Number(row.published_lesson_count || 0),
  }));
}

function getColumns(reportId) {
  const columns = {
    assignments: [
      ["teacher", "Teacher"],
      ["student", "Student"],
      ["course", "Student course"],
      ["proficiency", "Level"],
      ["assignment", "Assignment"],
    ],
    classes: [
      ["date", "Date", formatDate],
      ["time", "Time"],
      ["className", "Class"],
      ["teacher", "Teacher"],
      ["student", "Student"],
      ["status", "Class status"],
      ["verification", "Attendance verification"],
    ],
    engagement: [
      ["student", "Student"],
      ["teacher", "Teacher"],
      ["total", "Classes"],
      ["completed", "Completed"],
      ["scheduled", "Scheduled"],
      ["cancelled", "Cancelled"],
      ["noShow", "No-show"],
    ],
    packages: [
      ["student", "Student"],
      ["teacher", "Assigned teacher"],
      ["status", "Package status"],
      ["total", "Total classes"],
      ["used", "Used"],
      ["remaining", "Remaining"],
      ["duration", "Class duration"],
      ["expires", "Expires"],
      ["created", "Created"],
    ],
    accounts: [
      ["role", "Role"],
      ["status", "Account status"],
      ["profile", "Profile setup"],
      ["total", "Accounts"],
    ],
    library: [
      ["book", "Book"],
      ["course", "Course"],
      ["status", "Book status"],
      ["lessons", "Lessons"],
      ["published", "Published lessons"],
    ],
  };
  return columns[reportId] || columns.assignments;
}

function getSummary(reportId, reports) {
  if (reportId === "assignments") {
    const assignments = reports?.assignments || [];
    const teacherIds = new Set(assignments.map((row) => row.teacher_id));
    const studentIds = new Set(
      assignments.map((row) => row.student_id).filter(Boolean)
    );
    return [
      { label: "Active teachers", value: teacherIds.size },
      { label: "Students assigned", value: studentIds.size },
      { label: "Students needing a teacher", value: reports?.unassignedStudents?.length || 0 },
    ];
  }
  if (reportId === "classes") {
    const counts = Object.fromEntries(
      (reports?.classSummary || []).map((item) => [item.status, Number(item.total || 0)])
    );
    return [
      { label: "Classes", value: Object.values(counts).reduce((sum, count) => sum + count, 0) },
      { label: "Completed", value: counts.completed || 0 },
      { label: "No-show", value: counts["no-show"] || 0 },
    ];
  }
  if (reportId === "engagement") {
    const summary = reports?.studentEngagementSummary || {};
    return [
      { label: "Students with classes", value: summary.students || 0 },
      { label: "Classes in period", value: summary.totalClasses || 0 },
      { label: "No-show classes", value: summary.noShow || 0 },
    ];
  }
  if (reportId === "packages") {
    const summary = reports?.packageSummary || {};
    return [
      { label: "Packages", value: summary.total || 0 },
      { label: "Active", value: summary.active || 0 },
      { label: "Low balance (≤2)", value: summary.lowBalance || 0 },
    ];
  }
  if (reportId === "accounts") {
    const rows = reports?.accounts || [];
    return [
      {
        label: "Active accounts",
        value: rows
          .filter((row) => row.status === "active")
          .reduce((sum, row) => sum + Number(row.total || 0), 0),
      },
      {
        label: "Incomplete profiles",
        value: rows
          .filter((row) => !row.profileCompleted)
          .reduce((sum, row) => sum + Number(row.total || 0), 0),
      },
      {
        label: "Archived accounts",
        value: rows
          .filter((row) => row.status === "archived")
          .reduce((sum, row) => sum + Number(row.total || 0), 0),
      },
    ];
  }
  const books = reports?.library || [];
  return [
    { label: "Books", value: books.length },
    { label: "Active books", value: books.filter((row) => row.status === "active").length },
    {
      label: "Active books without lessons",
      value: books.filter((row) => row.status === "active" && Number(row.lesson_count) === 0).length,
    },
  ];
}

function isTruncated(reportId, reports) {
  if (reportId === "classes") return reports?.classesTruncated;
  if (reportId === "engagement") return reports?.studentEngagementTruncated;
  if (reportId === "packages") return reports?.packagesTruncated;
  return false;
}

function describeReportsFailure(error) {
  const status = error?.response?.status;
  const serverMessage = String(error?.response?.data?.message || "").trim();

  if (!error?.response) {
    return {
      message: `No response from the reports API at ${API}.`,
      hint: `Browser network error${error?.code ? ` (${error.code})` : ""}. Check that the API is reachable and allows this site origin.`,
    };
  }
  if (status === 404) {
    return {
      message: "The connected backend does not have the reports endpoint.",
      hint: "Deploy the backend version that includes GET /api/admin/reports, then retry.",
    };
  }
  if (status === 401 || status === 403) {
    return {
      message: serverMessage || "This session cannot read admin reports.",
      hint: "Sign in again with an administrator account, then retry.",
    };
  }
  return {
    message: serverMessage || `The reports request failed with HTTP ${status}.`,
    hint: status >= 500 ? "Check the backend logs for the report query error." : "Check the request and retry.",
  };
}

export default function AdminReports({ onNavigateToTab }) {
  const defaults = getDefaultRange();
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [activeReport, setActiveReport] = useState("assignments");
  const [search, setSearch] = useState("");
  const [reports, setReports] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!from || !to || from > to) {
      setLoading(false);
      setReports(null);
      setError({
        message: "Choose a valid date range with the start on or before the end.",
        hint: "",
      });
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    setError("");
    axios
      .get(`${API}/api/admin/reports`, { params: { from, to } })
      .then((response) => {
        if (!cancelled) setReports(response.data?.reports || null);
      })
      .catch((requestError) => {
        if (cancelled) return;
        console.error("Could not load admin reports:", requestError);
        setReports(null);
        setError(describeReportsFailure(requestError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [from, to, retryCount]);

  const columns = getColumns(activeReport);
  const rows = useMemo(
    () => getReportRows(activeReport, reports),
    [activeReport, reports]
  );
  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query))
    );
  }, [rows, search]);
  const summary = getSummary(activeReport, reports);
  const reportTitle = REPORT_TABS.find((item) => item.id === activeReport)?.label || "Reports";

  return (
    <div className={styles.adminReports}>
      <header className={styles.adminReportsHeader}>
        <div>
          <span className={styles.adminReportsKicker}>Academy insights</span>
          <h2>Admin Reports</h2>
          <p>Explore teacher assignments, class activity, student engagement, packages, accounts, and learning resources.</p>
        </div>
      </header>

      {activeReport !== 'availability' && <section className={styles.adminReportsControls} aria-label="Report filters">
        <label>
          <span>From</span>
          <input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          <span>To</span>
          <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
        </label>
        <p>
          <i className="bi bi-info-circle" aria-hidden="true" />
          <span>
            Date range applies to class activity, student engagement, and packages created. Assignment,
            account, and library reports show current data.
          </span>
        </p>
      </section>}

      <nav className={styles.adminReportTabs} aria-label="Report type">
        {REPORT_TABS.map((tab) => (
          <button
            type="button"
            key={tab.id}
            className={activeReport === tab.id ? styles.adminReportTabActive : ""}
            aria-pressed={activeReport === tab.id}
            onClick={() => {
              setActiveReport(tab.id);
              setSearch("");
            }}
          >
            <i className={`bi ${tab.icon}`} aria-hidden="true" />
            {tab.label}
          </button>
        ))}
      </nav>

      {activeReport === 'availability' ? <AvailabilityReport onNavigateToTab={onNavigateToTab} /> : <section className={styles.adminReportBody} aria-labelledby="admin-report-title">
        <div
          className={`${styles.adminReportHeading} ${
            activeReport === "assignments" ? styles.adminReportHeadingWithAction : ""
          }`}
        >
          <div>
            <h3 id="admin-report-title">{reportTitle}</h3>
            <p>{filteredRows.length.toLocaleString()} {filteredRows.length === 1 ? "row" : "rows"}</p>
          </div>
          {activeReport === "assignments" && (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => onNavigateToTab?.("teacherCourses")}
            >
              Manage teacher courses
            </button>
          )}
          <label className={styles.adminReportSearch}>
            <i className="bi bi-search" aria-hidden="true" />
            <input
              type="search"
              aria-label={`Search ${reportTitle.toLowerCase()}`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search this report"
            />
          </label>
        </div>

        {error && (
          <div className={styles.adminReportError} role="alert">
            <div>
              <strong>{error.message}</strong>
              <p>{error.hint}</p>
            </div>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => setRetryCount((count) => count + 1)}
              disabled={loading}
            >
              Try again
            </button>
          </div>
        )}

        {!error && (
          <div className={styles.adminReportSummary}>
            {summary.map((item) => (
              <div className={styles.adminReportSummaryItem} key={item.label}>
                <span>{item.label}</span>
                <strong>{Number(item.value || 0).toLocaleString()}</strong>
              </div>
            ))}
          </div>
        )}

        {isTruncated(activeReport, reports) && (
          <p className={styles.adminReportNotice} role="status">
            Showing the first {Number(reports?.rowLimit || 5000).toLocaleString()} rows. Narrow the date range to view a smaller result set.
          </p>
        )}

        {loading && <p className={styles.adminReportState} role="status">Loading report data...</p>}

        {!loading && !error && (
          filteredRows.length ? (
            <div className={styles.adminReportTableWrap}>
              <table
                className={`${styles.adminReportTable} ${REPORT_TABLE_CLASSES[activeReport]}`}
              >
                <thead>
                  <tr>
                    {columns.map(([key, label]) => {
                      const className = [
                        NO_WRAP_REPORT_COLUMNS.has(key) ? styles.adminReportTableNoWrap : "",
                        NUMERIC_REPORT_COLUMNS.has(key) ? styles.adminReportTableNumeric : "",
                      ].filter(Boolean).join(" ");
                      return (
                        <th key={label} scope="col" className={className}>
                          {label}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row, index) => (
                    <tr key={`${row.studentId || row.teacherId || row.student || row.book || row.date || "row"}-${index}`}>
                      {columns.map(([key, label]) => {
                        const verification = key === "verification"
                          ? getVerificationPresentation(row.verificationCode)
                          : null;
                        const value = row[key] ?? "—";
                        const isPersonColumn = key === "teacher" || key === "student";
                        const personId = activeReport === "assignments"
                          ? (key === "teacher" ? row.teacherId : row.studentId)
                          : value !== "Unassigned" && value !== "—";
                        const status = ["status", "profile", "role"].includes(key)
                          ? getReportStatusPresentation(value)
                          : null;
                        const cellClassName = [
                          NO_WRAP_REPORT_COLUMNS.has(key) ? styles.adminReportTableNoWrap : "",
                          NUMERIC_REPORT_COLUMNS.has(key) ? styles.adminReportTableNumeric : "",
                        ].filter(Boolean).join(" ");

                        if (isPersonColumn) {
                          return (
                            <td key={key} className={cellClassName} data-label={label}>
                              {personId ? (
                                <span className={styles.adminReportPerson}>
                                  <span className={styles.adminReportAvatar} aria-hidden="true">
                                    {getInitials(value)}
                                  </span>
                                  <span className={styles.adminReportPersonName} title={value}>
                                    {value}
                                  </span>
                                </span>
                              ) : (
                                <span className={styles.adminReportEmptyPerson}>
                                  <i className="bi bi-person" aria-hidden="true" />
                                  <span>{value}</span>
                                </span>
                              )}
                            </td>
                          );
                        }
                        if (activeReport === "assignments" && key === "proficiency" && value !== "—") {
                          return (
                            <td key={key} className={cellClassName} data-label={label}>
                              <span className={`${styles.adminReportBadge} ${styles.adminReportBadgeInfo}`}>
                                {value}
                              </span>
                            </td>
                          );
                        }
                        if (activeReport === "assignments" && key === "assignment") {
                          const isAssigned = value === "Assigned";
                          return (
                            <td key={key} className={cellClassName} data-label={label}>
                              <span
                                className={`${styles.adminReportBadge} ${
                                  isAssigned ? styles.adminReportBadgeSuccess : styles.adminReportBadgeNeutral
                                }`}
                              >
                                <i
                                  className={`bi ${isAssigned ? "bi-check-circle-fill" : "bi-dash-circle"}`}
                                  aria-hidden="true"
                                />
                                {value}
                              </span>
                            </td>
                          );
                        }
                        if (status && value !== "—") {
                          return (
                            <td key={key} className={cellClassName} data-label={label}>
                              <span className={`${styles.adminReportBadge} ${status.className}`}>
                                {status.icon && (
                                  <i className={`bi ${status.icon}`} aria-hidden="true" />
                                )}
                                {status.label}
                              </span>
                            </td>
                          );
                        }
                        if (activeReport === "library" && key === "book") {
                          return (
                            <td key={key} className={cellClassName} data-label={label}>
                              <span className={styles.adminReportBook}>
                                <i className="bi bi-book" aria-hidden="true" />
                                <strong title={value}>{value}</strong>
                              </span>
                            </td>
                          );
                        }
                        return (
                          <td
                            key={key}
                            className={cellClassName}
                            data-label={label}
                          >
                            {verification && value !== "—" ? (
                              <span className={`${styles.adminReportBadge} ${verification.className}`}>
                                {verification.icon && (
                                  <i className={`bi ${verification.icon}`} aria-hidden="true" />
                                )}
                                {value}
                              </span>
                            ) : value}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={styles.adminReportState}>
              {reports ? "No records match this report and filter." : "No report data available."}
            </div>
          )
        )}
      </section>}
    </div>
  );
}
