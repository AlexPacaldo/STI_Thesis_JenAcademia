import { useEffect, useState } from 'react';
import axios from 'axios';
import styles from '../assets/AdminDashboard.module.css';
import { API_BASE_URL } from '../utils/api.js';

function readableDate(value) {
  return new Date(`${value}T12:00:00Z`).toLocaleDateString(undefined, {timeZone:'UTC', weekday:'short', month:'short', day:'numeric'});
}

export default function AvailabilityReport({ onNavigateToTab }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    axios.get(`${API_BASE_URL}/api/admin/availability-report`)
      .then(response => { if (!cancelled) setData(response.data); })
      .catch(() => { if (!cancelled) { setData(null); setError('Could not load availability. Please try again.'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [refresh]);
  return <section className={styles.adminReportBody} aria-labelledby="availability-report-title">
    <div className={styles.adminReportHeading}>
      <div><h3 id="availability-report-title">Teacher availability</h3><p>Approved schedules for the next 14 days</p></div>
      <button type="button" className={styles.secondaryBtn} onClick={() => onNavigateToTab?.('availabilityReview')}>Review requests</button>
    </div>
    {loading && <p role="status" className={styles.adminReportState}>Loading availability...</p>}
    {error && <div role="alert" className={styles.adminReportError}><strong>{error}</strong><button type="button" className={styles.secondaryBtn} onClick={() => setRefresh(value => value + 1)}>Try again</button></div>}
    {!loading && !error && data && <>
      <div className={styles.adminReportSummary}>
        <div className={styles.adminReportSummaryItem}><span>Days with approved times</span><strong>{data.days.filter(day => day.teachers > 0).length}</strong></div>
        <div className={styles.adminReportSummaryItem}><span>Days without approved times</span><strong>{data.days.filter(day => day.teachers === 0).length}</strong></div>
        <div className={styles.adminReportSummaryItem}><span>Pending requests</span><strong>{data.pendingRequests}</strong></div>
      </div>
      <p className={styles.availabilityReportNote}>Counts group each teacher’s approved hours by their own local date and time zone. Morning is 12 a.m.–12 p.m., afternoon 12–5 p.m., and evening 5 p.m.–12 a.m. A count means some availability in that period, not continuous or bookable coverage; breaks are excluded, but existing bookings are not. Past schedules are not retained for historical reporting.</p>
      <div className={styles.adminReportTableWrap}><table className={styles.adminReportTable}><thead><tr><th scope="col">Date</th><th scope="col">Teachers</th><th scope="col">Morning</th><th scope="col">Afternoon</th><th scope="col">Evening</th></tr></thead><tbody>{data.days.map(day => <tr key={day.date}><td>{readableDate(day.date)}</td>{['teachers','morning','afternoon','evening'].map(key => <td key={key}><span className={day[key] === 0 ? styles.availabilityReportGap : ''}>{day[key] === 0 ? 'None' : day[key]}</span></td>)}</tr>)}</tbody></table></div>
      <h4 className={styles.availabilityReportDetailHeading}>Approved hours by teacher</h4>
      {data.schedules.length ? <div className={styles.adminReportTableWrap}><table className={styles.adminReportTable}><thead><tr><th scope="col">Teacher</th><th scope="col">Date</th><th scope="col">Hours</th><th scope="col">Break</th><th scope="col">Available time</th><th scope="col">Time zone</th></tr></thead><tbody>{data.schedules.map(row => <tr key={`${row.teacher_id}-${row.available_date}`}><td>{row.teacher_name}</td><td>{readableDate(row.available_date)}</td><td>{row.start_time}–{row.end_time}</td><td>{row.break_start && row.break_end ? `${row.break_start}–${row.break_end}` : 'None'}</td><td>{Math.floor(row.approved_minutes / 60)}h {row.approved_minutes % 60}m</td><td>{row.timezone || 'Asia/Manila'}</td></tr>)}</tbody></table></div> : <p className={styles.adminReportState}>No approved hours in the next 14 days.</p>}
    </>}
  </section>;
}
