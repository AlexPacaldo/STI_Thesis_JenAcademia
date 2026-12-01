import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE_URL } from '../utils/api.js';
import { STUDENT_CRITERIA_OPTIONS, TEACHER_CRITERIA_OPTIONS, filterOptionsForCourses, criteriaWithCustom, toCriteriaSlug, CUSTOM_OPTION_VALUE, WEEKDAY_CHOICES, PREFERRED_PERIODS } from '../utils/matchingCriteria.js';
import './Application.css';

const countries = ['Australia','Canada','China','India','Indonesia','Japan','Malaysia','Philippines','Singapore','South Korea','Thailand','United Arab Emirates','United Kingdom','United States','Vietnam'];
const emptyCriteria = () => ({ learningGoal: [], focusArea: [], learningStyle: [], pace: [] });
const emptyForm = () => ({ firstName:'', lastName:'', email:'', country:'', birthDate:'', courseId:'', classesAvailed:'', classDuration:'', courseIds:[], specialization:[], teachingStyle:[], idealStudentPace:[], experienceYears:'', bio:'', teachesChildren:false, aiCriteria:emptyCriteria(), preferredSchedule:{days:[], period:''} });
const studentSteps = [
  ['details', 'About you', 'Tell us a little about yourself. A parent or guardian can help you fill this in.'],
  ['course', 'Choose a course', 'Which course would you like to take? Pick one.'],
  ['package', 'Choose your classes', 'How many classes would you like, and how long should each class be?'],
  ['learningGoal', 'What do you want to learn?', 'Pick everything that sounds right for you. You can skip this if you are not sure.'],
  ['focusArea', 'What would you like to practise?', 'Pick the things you want help with. You can choose more than one.'],
  ['learningStyle', 'How do you like to learn?', 'Choose the activities you enjoy. You can skip this if you are not sure.'],
  ['pace', 'How fast do you like to learn?', 'Choose what feels comfortable for you.'],
  ['schedule', 'When can you have class?', 'This is optional. Pick both the days and a time of day, or leave both blank.'],
  ['review', 'Check your answers', 'Take a look before you send your application. You can go back to change anything.'],
];
const teacherSteps = [
  ['details', 'Your details', 'Tell us a little about yourself so we can contact you.'],
  ['course', 'Courses you teach', 'Choose all courses you can teach.'],
  ['specialization', 'Your specializations', 'Choose the areas you teach. Select all that apply.'],
  ['teachingStyle', 'Your teaching style', 'How do you like to teach? Select all that apply.'],
  ['idealStudentPace', 'Student pace', 'Which learning paces do you work best with? Select all that apply.'],
  ['experience', 'Your teaching experience', 'Tell us about your experience and the students you teach.'],
  ['review', 'Review your application', 'Check your answers before submitting. You can go back to make changes.'],
];

export default function Application({ role: fixedRole }) {
  const [selectedRole, setRole] = useState('student');
  const role = fixedRole || selectedRole;
  const [courses, setCourses] = useState([]);
  const [coursesError, setCoursesError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [otherAnswers, setOtherAnswers] = useState({});
  const [step, setStep] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [resumeStatus, setResumeStatus] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const headingRef = useRef(null);
  useEffect(() => { fetch(`${API_BASE_URL}/api/courses`).then(r => { if (!r.ok) throw Error(); return r.json(); }).then(data => setCourses(data.courses || [])).catch(() => setCoursesError('Courses could not be loaded. Please refresh the page.')); }, []);
  useEffect(() => { headingRef.current?.focus(); }, [step, submitted]);
  const set = (key, value) => setForm(f => ({...f, [key]:value}));
  const toggle = (values, value) => values.includes(value) ? values.filter(v => v !== value) : [...values, value];
  const selectedIds = role === 'student' ? [form.courseId] : form.courseIds;
  const names = courses.filter(c => selectedIds.includes(String(c.course_id))).map(c => c.course_name);
  const fields = role === 'student' ? STUDENT_CRITERIA_OPTIONS : TEACHER_CRITERIA_OPTIONS;
  const steps = role === 'student' ? studentSteps : teacherSteps;
  const [key, title, description] = steps[step];
  const isLast = step === steps.length - 1;
  const missingRequired = (key === 'details' && ['firstName', 'lastName', 'email', 'birthDate', 'country'].some(field => !String(form[field]).trim()))
    || (key === 'course' && (!courses.length || !!coursesError || !selectedIds.some(Boolean)))
    || (key === 'package' && (!form.classesAvailed || !form.classDuration))
    || (key === 'experience' && form.experienceYears === '')
    || (role === 'student' && form.aiCriteria[key]?.includes(CUSTOM_OPTION_VALUE) && !toCriteriaSlug(otherAnswers[key]));
  const selectedLabels = (field, values) => (values || []).map(value => value === CUSTOM_OPTION_VALUE ? `Other: ${otherAnswers[field]}` : (fields[field] || []).find(option => option[0] === value)?.[1] || value).join(', ') || 'Not selected';
  function changeRole(value) { setRole(value); setForm(emptyForm()); setOtherAnswers({}); setStep(0); setMessage(''); }
  function back() { setMessage(''); setStep(current => Math.max(0, current - 1)); }
  async function readResume(event) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setResumeStatus('');
    if (!/\.(pdf|docx|txt)$/i.test(file.name) || file.size > 8 * 1024 * 1024) {
      setResumeStatus('Please choose a PDF, DOCX, or TXT file no larger than 8 MB.');
      input.value = '';
      return;
    }
    setResumeBusy(true);
    try {
      const data = new FormData();
      data.append('resume', file);
      data.append('availableCourseNames', JSON.stringify(courses.map(course => course.course_name)));
      const response = await fetch(`${API_BASE_URL}/api/applications/parse-resume`, { method: 'POST', body: data });
      const parsed = await response.json();
      if (!response.ok) throw new Error(parsed.message || 'Could not read your resume.');
      const ids = (parsed.courses || []).map(name => courses.find(course => course.course_name.trim().toLowerCase() === name.trim().toLowerCase())?.course_id).filter(id => id != null).map(String);
      setForm(previous => {
        const fill = (current, value) => String(current ?? '').trim() ? current : value ?? '';
        const union = (current, incoming) => [...new Set([...current, ...(incoming || [])])];
        return {...previous, firstName:fill(previous.firstName, parsed.firstName), lastName:fill(previous.lastName, parsed.lastName), email:fill(previous.email, parsed.email), birthDate:fill(previous.birthDate, parsed.birthday), country:fill(previous.country, parsed.country), courseIds:union(previous.courseIds, ids), specialization:union(previous.specialization, parsed.specialization), teachingStyle:union(previous.teachingStyle, parsed.teachingStyle), idealStudentPace:union(previous.idealStudentPace, parsed.idealStudentPace), experienceYears:fill(previous.experienceYears, parsed.experienceYears == null ? '' : String(parsed.experienceYears)), bio:fill(previous.bio, parsed.bio)};
      });
      setResumeStatus('Resume read. Please check your details and suggested answers in the following steps.');
    } catch (error) {
      setResumeStatus(error.message || 'Could not read your resume. You can fill in the form yourself.');
    } finally { setResumeBusy(false); input.value = ''; }
  }
  async function next(e) {
    e.preventDefault(); setMessage('');
    if (key === 'course' && !selectedIds.filter(Boolean).length) { setMessage('Please choose a course before continuing.'); return; }
    if (key === 'schedule' && Boolean(form.preferredSchedule.days.length) !== Boolean(form.preferredSchedule.period)) { setMessage('Choose at least one day and a time of day, or leave both blank.'); return; }
    if (role === 'student' && form.aiCriteria[key]?.includes(CUSTOM_OPTION_VALUE) && !toCriteriaSlug(otherAnswers[key])) { setMessage('Please describe your other choice using letters or numbers.'); return; }
    if (!isLast) { setStep(current => current + 1); return; }
    setBusy(true);
    try {
      const aiCriteria = Object.fromEntries(Object.entries(form.aiCriteria).map(([field, values]) => [field, criteriaWithCustom(values, values.includes(CUSTOM_OPTION_VALUE) ? otherAnswers[field] : '')]));
      const allowedSpecializations = new Set(filterOptionsForCourses(TEACHER_CRITERIA_OPTIONS.specialization, names).map(([value]) => value));
      const response = await fetch(`${API_BASE_URL}/api/applications`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...form, specialization:form.specialization.filter(value => allowedSpecializations.has(value)), aiCriteria, role}) });
      const result = await response.json(); if (!response.ok) throw Error(result.message || 'Submission failed.');
      setSubmitted(true);
    } catch (err) { setMessage(err.message || 'Could not submit the application.'); } finally { setBusy(false); }
  }
  return <main className="application-page">
    <header className="application-header"><Link className="application-back" to="/">Back to home</Link><div className="application-eyebrow">JEN ACADEMIA <span> / </span> APPLICATION</div><h1>{role === 'teacher' ? 'Teacher application' : 'Student application'}</h1><p>{role === 'student' ? "Let's take this one step at a time." : 'Complete a few short steps to tell us about your teaching.'} An administrator will review your application and contact you.</p></header>
    {submitted ? <section className="application-success" role="status"><div className="application-success-icon" aria-hidden="true"><i className="bi bi-check2" /></div><h2 ref={headingRef} tabIndex={-1}>All done!</h2><p>Your application has been sent. An administrator will review it and contact you about what happens next.</p><Link className="application-home-link" to="/">Back to home</Link></section> : <>
      {!fixedRole && <label className="application-role">Applying as <select value={role} onChange={e => changeRole(e.target.value)}><option value="student">Student</option><option value="teacher">Teacher</option></select></label>}
      <div className="application-progress" aria-label={`Step ${step + 1} of ${steps.length}`}><div className="application-progress-copy"><span>Step {step + 1} of {steps.length}</span><span>{Math.round(((step + 1) / steps.length) * 100)}%</span></div><div className="application-progress-track"><span style={{width:`${((step + 1) / steps.length) * 100}%`}} /></div></div>
      <form onSubmit={next}>
        <section className="application-step" aria-labelledby="application-step-heading"><div className="application-step-icon" aria-hidden="true"><i className={`bi ${key === 'review' ? 'bi-check2-circle' : key === 'details' ? 'bi-person' : key === 'schedule' ? 'bi-calendar3' : key === 'course' ? 'bi-book' : 'bi-stars'}`} /></div><h2 id="application-step-heading" ref={headingRef} tabIndex={-1}>{title}{key === 'course' && <span className="application-required" aria-hidden="true"> *</span>}</h2><p className="application-step-description">{description}</p>{['details', 'course', 'package', 'experience'].includes(key) && <p className="application-required-note"><span className="application-required" aria-hidden="true">*</span> Required</p>}
          {message && <p role="alert" className="application-message">{message}</p>}
          {key === 'details' && <>{role === 'teacher' && <div className="application-resume"><label htmlFor="application-resume">Fill in using your resume <span className="application-optional">Optional</span></label><p>Upload a PDF, DOCX or TXT file (up to 8 MB). We’ll suggest answers for you to review.</p><input id="application-resume" type="file" accept=".pdf,.docx,.txt" disabled={resumeBusy || !courses.length} onChange={readResume} />{resumeBusy ? <p role="status">Reading your resume...</p> : resumeStatus && <p role="status">{resumeStatus}</p>}</div>}<div className="application-grid">{[['firstName','First name','text'],['lastName','Last name','text'],['email','Email address','email'],['birthDate','Date of birth','date']].map(([field,label,type]) => <label key={field}><span>{label} <span className="application-required" aria-hidden="true">*</span></span><input required maxLength={field === 'email' ? 254 : 100} type={type} value={form[field]} onChange={e => set(field,e.target.value)} /></label>)}<label><span>Country <span className="application-required" aria-hidden="true">*</span></span><select required value={form.country} onChange={e => set('country',e.target.value)}><option value="">Choose your country</option>{countries.map(c => <option key={c}>{c}</option>)}</select></label></div></>}
          {key === 'course' && <fieldset><legend className="application-sr-only">{role === 'student' ? 'Choose a course (required)' : 'Choose at least one course (required)'}</legend>{coursesError ? <p role="alert">{coursesError}</p> : !courses.length ? <p role="status">Loading courses...</p> : courses.map(c => { const id=String(c.course_id); return <label className="application-choice" key={id}><input type={role === 'student' ? 'radio':'checkbox'} name="course" checked={selectedIds.includes(id)} onChange={() => setForm(f => ({...f, courseId:role === 'student' ? id : '', courseIds:role === 'teacher' ? toggle(f.courseIds,id) : [], specialization:role === 'student' ? [] : f.specialization, aiCriteria:emptyCriteria()}))} />{c.course_name}</label>; })}</fieldset>}
          {key === 'package' && <div className="application-grid"><label><span>Number of classes <span className="application-required" aria-hidden="true">*</span></span><select required value={form.classesAvailed} onChange={e => set('classesAvailed',e.target.value)}><option value="">Choose number of classes</option><option value="10">10 classes</option><option value="15">15 classes</option><option value="20">20 classes</option></select></label><label><span>Length of each class <span className="application-required" aria-hidden="true">*</span></span><select required value={form.classDuration} onChange={e => set('classDuration',e.target.value)}><option value="">Choose class length</option><option value="25">25 minutes</option><option value="50">50 minutes</option></select></label></div>}
          {fields[key] && <fieldset><legend className="application-sr-only">{title}</legend>{filterOptionsForCourses(fields[key],names).map(([value,label]) => {const values=role === 'student' ? form.aiCriteria[key] : form[key]; return <label className="application-choice" key={value}><input type="checkbox" checked={values.includes(value)} onChange={() => role === 'student' ? set('aiCriteria',{...form.aiCriteria,[key]:toggle(values,value)}) : set(key,toggle(values,value))} />{label}</label>; })}{role === 'student' && <><label className="application-choice"><input type="checkbox" checked={form.aiCriteria[key].includes(CUSTOM_OPTION_VALUE)} onChange={() => set('aiCriteria',{...form.aiCriteria,[key]:toggle(form.aiCriteria[key],CUSTOM_OPTION_VALUE)})} />Others</label>{form.aiCriteria[key].includes(CUSTOM_OPTION_VALUE) && <label className="application-other"><span>Tell us more <span className="application-required" aria-hidden="true">*</span></span><input required maxLength={80} value={otherAnswers[key] || ''} onChange={e => setOtherAnswers(prev => ({...prev, [key]:e.target.value}))} placeholder="Type your answer" /></label>}</>}</fieldset>}
          {key === 'experience' && <div className="application-stack"><label><span>Years of teaching experience <span className="application-required" aria-hidden="true">*</span></span><input required type="number" min="0" max="99" value={form.experienceYears} onChange={e => set('experienceYears',e.target.value)} /></label><label>About your teaching <span className="application-optional">Optional</span><textarea maxLength="2000" value={form.bio} onChange={e => set('bio',e.target.value)} /></label><label className="application-choice"><input type="checkbox" checked={form.teachesChildren} onChange={e => set('teachesChildren',e.target.checked)} />I teach children</label></div>}
          {key === 'schedule' && <div className="application-stack"><fieldset><legend>Days you are free</legend>{WEEKDAY_CHOICES.map(([value,label]) => <label className="application-choice" key={value}><input type="checkbox" checked={form.preferredSchedule.days.includes(value)} onChange={() => set('preferredSchedule',{...form.preferredSchedule,days:toggle(form.preferredSchedule.days,value)})} />{label}</label>)}</fieldset><label>Time of day<select value={form.preferredSchedule.period} onChange={e => set('preferredSchedule',{...form.preferredSchedule,period:e.target.value})}><option value="">Choose a time</option>{PREFERRED_PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label></div>}
          {key === 'review' && <dl className="application-review"><div><dt>Name</dt><dd>{form.firstName} {form.lastName}</dd></div><div><dt>Email</dt><dd>{form.email}</dd></div><div><dt>Date of birth</dt><dd>{form.birthDate}</dd></div><div><dt>Country</dt><dd>{form.country}</dd></div><div><dt>{role === 'student' ? 'Course' : 'Courses'}</dt><dd>{names.join(', ')}</dd></div>{role === 'student' ? <><div><dt>Class package</dt><dd>{form.classesAvailed} classes, {form.classDuration} minutes each</dd></div><div><dt>Learning goals</dt><dd>{selectedLabels('learningGoal',form.aiCriteria.learningGoal)}</dd></div><div><dt>Practice areas</dt><dd>{selectedLabels('focusArea',form.aiCriteria.focusArea)}</dd></div><div><dt>Learning style</dt><dd>{selectedLabels('learningStyle',form.aiCriteria.learningStyle)}</dd></div><div><dt>Learning pace</dt><dd>{selectedLabels('pace',form.aiCriteria.pace)}</dd></div><div><dt>Preferred time</dt><dd>{form.preferredSchedule.days.length ? `${form.preferredSchedule.days.map(day => WEEKDAY_CHOICES.find(([value]) => value === day)?.[1]).join(', ')} / ${PREFERRED_PERIODS.find(period => period.value === form.preferredSchedule.period)?.label}` : 'Not selected'}</dd></div></> : <><div><dt>Specializations</dt><dd>{selectedLabels('specialization',form.specialization)}</dd></div><div><dt>Teaching style</dt><dd>{selectedLabels('teachingStyle',form.teachingStyle)}</dd></div><div><dt>Student pace</dt><dd>{selectedLabels('idealStudentPace',form.idealStudentPace)}</dd></div><div><dt>Experience</dt><dd>{form.experienceYears} years</dd></div><div><dt>Teaches children</dt><dd>{form.teachesChildren ? 'Yes' : 'No'}</dd></div><div><dt>About your teaching</dt><dd>{form.bio || 'Not provided'}</dd></div></>}</dl>}
        </section>
        <div className="application-submit"><button type="button" className="application-secondary" onClick={back} disabled={step === 0 || busy}>Back</button><div className="application-next-actions">{key === 'schedule' && <button type="button" className="application-secondary" disabled={busy} onClick={() => { set('preferredSchedule', {days:[], period:''}); setMessage(''); setStep(current => current + 1); }}>Skip</button>}<button type="submit" disabled={busy || resumeBusy || missingRequired}>{busy ? 'Sending...' : isLast ? 'Send application' : 'Next'}</button></div></div>
      </form>
    </>}
  </main>;
}
