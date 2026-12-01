import test from "node:test";
import assert from "node:assert/strict";
import { fetchAdminReports, validateAdminReportRange } from "./adminReports.js";

test("admin report date range accepts valid calendar dates", () => {
  assert.equal(validateAdminReportRange("2024-02-29", "2024-03-01"), null);
});

test("admin report date range rejects impossible dates and malformed input", () => {
  assert.match(validateAdminReportRange("2025-02-29", "2025-03-01"), /valid start and end dates/);
  assert.match(validateAdminReportRange("2025/01/01", "2025-01-02"), /valid start and end dates/);
});

test("admin report date range rejects a start date after the end date", () => {
  assert.match(validateAdminReportRange("2025-02-02", "2025-02-01"), /on or before/);
});

test("admin reports returns summaries and row-level report data in a consistent shape", async () => {
  const resultRows = [
    [{ teacher_id: 1, teacher_name: "Teacher One", student_id: 2, student_name: "Student One" }],
    [{ student_id: 3, student_name: "Unassigned Student" }],
    [{ status: "completed", total: "4" }],
    [{ class_id: 5, class_date: "2025-01-02", status: "completed" }],
    [{ student_id: 2, student_name: "Student One", total_classes: "4", no_show: "0" }],
    [{ students: "1", total_classes: "4", no_show: "0" }],
    [{ package_id: 6, status: "active", classes_left: 2 }],
    [{ total: "1", active: "1", expired: "0", low_balance: "1" }],
    [{ role: "student", status: "active", profile_completed: 1, total: "1" }],
    [{ book_id: 7, title: "Book One", status: "active", lesson_count: "2", published_lesson_count: "1" }],
  ];
  const pool = {
    query: async () => [resultRows.shift(), []],
  };

  const reports = await fetchAdminReports(pool, { from: "2025-01-01", to: "2025-01-31" });

  assert.equal(reports.assignments[0].student_name, "Student One");
  assert.equal(reports.unassignedStudents[0].student_name, "Unassigned Student");
  assert.deepEqual(reports.classSummary, [{ status: "completed", total: 4 }]);
  assert.equal(reports.classes[0].class_id, 5);
  assert.equal(reports.studentEngagementSummary.totalClasses, 4);
  assert.equal(reports.packageSummary.lowBalance, 1);
  assert.equal(reports.accounts[0].profileCompleted, true);
  assert.equal(reports.library[0].lesson_count, 2);
  assert.equal(resultRows.length, 0);
});
