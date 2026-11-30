import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE_URL } from '../utils/api.js';
import { STUDENT_CRITERIA_OPTIONS, TEACHER_CRITERIA_OPTIONS, filterOptionsForCourses, WEEKDAY_CHOICES, PREFERRED_PERIODS } from '../utils/matchingCriteria.js';
import './Application.css';

const countries = ['Australia','Canada','China','India','Indonesia','Japan','Malaysia','Philippines','Singapore','South Korea','Thailand','United Arab Emirates','United Kingdom','United States','Vietnam'];
const emptyCriteria = () => ({ learningGoal: [], focusArea: [], learningStyle: [], pace: [] });
export default function Application({ role: fixedRole }) {
  const [selectedRole, setRole] = useState('student');
  const role = fixedRole || selectedRole;
  const [courses, setCourses] = useState([]);
  const [form, setForm] = useState({ firstName:'', lastName:'', email:'', country:'', birthDate:'', courseId:'', classesAvailed:'', classDuration:'', courseIds:[], specialization:[], teachingStyle:[], idealStudentPace:[], experienceYears:'', bio:'', teachesChildren:false, aiCriteria:emptyCriteria(), preferredSchedule:{days:[], period:''} });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch(`${API_BASE_URL}/api/courses`).then(r => { if (!r.ok) throw Error(); return r.json(); }).then(data => setCourses(data.courses || [])).catch(() => setMessage('Courses could not be loaded. Please refresh the page.')); }, []);
  const set = (key, value) => setForm(f => ({...f, [key]:value}));
  const toggle = (values, value) => values.includes(value) ? values.filter(v => v !== value) : [...values, value];
  const selectedIds = role === 'student' ? [form.courseId] : form.courseIds;
  const names = courses.filter(c => selectedIds.includes(String(c.course_id))).map(c => c.course_name);
  const fields = role === 'student' ? STUDENT_CRITERIA_OPTIONS : TEACHER_CRITERIA_OPTIONS;
  const labels = { learningGoal:'Learning goals', focusArea:'Areas to improve', learningStyle:'Preferred learning style', pace:'Preferred pace', specialization:'Specialization', teachingStyle:'Teaching style', idealStudentPace:'Student pace you work best with' };
  async function submit(e) {
    e.preventDefault(); setMessage(''); setBusy(true);
    if (role === 'student' && Boolean(form.preferredSchedule.days.length) !== Boolean(form.preferredSchedule.period)) { setMessage('Select both preferred days and a time of day, or leave both blank.'); setBusy(false); return; }
    try {
      const response = await fetch(`${API_BASE_URL}/api/applications`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...form, role}) });
      const result = await response.json(); if (!response.ok) throw Error(result.message || 'Submission failed.');
      setMessage(result.message); setForm({ firstName:'', lastName:'', email:'', country:'', birthDate:'', courseId:'', classesAvailed:'', classDuration:'', courseIds:[], specialization:[], teachingStyle:[], idealStudentPace:[], experienceYears:'', bio:'', teachesChildren:false, aiCriteria:emptyCriteria(), preferredSchedule:{days:[],period:''} });
    } catch (err) { setMessage(err.message || 'Could not submit the application.'); } finally { setBusy(false); }
  }
  return <main className="application-page"><header className="application-header"><Link className="application-back" to="/">← Back to home</Link><div className="application-eyebrow">JEN ACADEMIA <span> / </span> APPLICATION</div><h1>{fixedRole === 'teacher' ? 'Teacher application' : fixedRole === 'student' ? 'Student application' : 'Apply to JEN Academia'}</h1><p>Tell us about yourself. An administrator will review your application and contact you about the next steps. This does not create an account.</p></header>
    {message && <p role="status" className="application-message">{message}</p>}
    <form onSubmit={submit}>
      {!fixedRole && <label>Applying as <select value={role} onChange={e => {setRole(e.target.value); set('courseId',''); setForm(f => ({...f, courseIds:[], specialization:[], teachingStyle:[], idealStudentPace:[], aiCriteria:emptyCriteria()}));}}><option value="student">Student</option><option value="teacher">Teacher</option></select></label>}
      <fieldset className="application-details"><legend>Personal information</legend><p>Tell us how to reach you and identify your application.</p><div className="application-grid">{[['firstName','First name','text'],['lastName','Last name','text'],['email','Email','email'],['birthDate','Date of birth','date']].map(([key,label,type]) => <label key={key}>{label}<input required maxLength={key === 'email' ? 254 : 100} type={type} value={form[key]} onChange={e => set(key,e.target.value)} /></label>)}
      <label>Country<select required value={form.country} onChange={e => set('country',e.target.value)}><option value="">Select country</option>{countries.map(c => <option key={c}>{c}</option>)}</select></label></div></fieldset>
      <fieldset><legend>{role === 'student' ? 'Course' : 'Courses you can teach'}</legend>{courses.map(c => { const id=String(c.course_id); return <label className="application-choice" key={id}><input type={role === 'student' ? 'radio':'checkbox'} name="course" checked={selectedIds.includes(id)} onChange={() => { setForm(f => ({...f, courseId:role === 'student' ? id : '', courseIds:role === 'teacher' ? toggle(f.courseIds,id) : [], specialization:[], aiCriteria:emptyCriteria()})); }} />{c.course_name}</label>; })}</fieldset>
      {role === 'student' && <fieldset><legend>Class package</legend><p>Choose the package you would like. The administrator will review it with your application.</p><div className="application-grid"><label>Number of classes<select required value={form.classesAvailed} onChange={e => set('classesAvailed',e.target.value)}><option value="">Select number of classes</option><option value="10">10 classes</option><option value="15">15 classes</option><option value="20">20 classes</option></select></label><label>Class duration<select required value={form.classDuration} onChange={e => set('classDuration',e.target.value)}><option value="">Select class duration</option><option value="25">25 minutes</option><option value="50">50 minutes</option></select></label></div></fieldset>}
      {Object.entries(fields).map(([key, options]) => <fieldset key={key}><legend>{labels[key]}</legend>{filterOptionsForCourses(options,names).map(([value,label]) => {const values=role === 'student' ? form.aiCriteria[key] : form[key]; return <label className="application-choice" key={value}><input type="checkbox" checked={values.includes(value)} onChange={() => role === 'student' ? set('aiCriteria',{...form.aiCriteria,[key]:toggle(values,value)}) : set(key,toggle(values,value))} />{label}</label>; })}{!names.length && <p>Select a course to see options.</p>}</fieldset>)}
      {role === 'teacher' ? <><label>Years of teaching experience<input required type="number" min="0" max="99" value={form.experienceYears} onChange={e => set('experienceYears',e.target.value)} /></label><label>About your teaching<textarea maxLength="2000" value={form.bio} onChange={e => set('bio',e.target.value)} /></label><label className="application-choice"><input type="checkbox" checked={form.teachesChildren} onChange={e => set('teachesChildren',e.target.checked)} />I teach children</label></> : <fieldset><legend>Preferred class time (optional)</legend>{WEEKDAY_CHOICES.map(([value,label]) => <label className="application-choice" key={value}><input type="checkbox" checked={form.preferredSchedule.days.includes(value)} onChange={() => set('preferredSchedule',{...form.preferredSchedule,days:toggle(form.preferredSchedule.days,value)})} />{label}</label>)}<label>Time of day<select value={form.preferredSchedule.period} onChange={e => set('preferredSchedule',{...form.preferredSchedule,period:e.target.value})}><option value="">No preference</option>{PREFERRED_PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label><p>Your trial evaluator will record your proficiency scores separately.</p></fieldset>}
      <div className="application-submit"><p>Review your details before submitting.</p><button disabled={busy || !selectedIds.filter(Boolean).length}>{busy ? 'Submitting…' : 'Submit application'}</button></div>
    </form></main>;
}
