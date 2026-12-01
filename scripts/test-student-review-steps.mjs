import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const server = await createServer({ root:fileURLToPath(new URL('../frontend', import.meta.url)), server:{host:'127.0.0.1',port:0} });
let browser;
try {
  await server.listen(); const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await puppeteer.launch({executablePath:process.env.BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page = await browser.newPage(); const errors=[]; let requestBody;
  page.on('pageerror', error => errors.push(error.message));
  const user = {id:999,firstName:'Test',lastName:'Admin',role:'admin',profileCompleted:true,passwordChanged:true,status:'active',isSuperAdmin:true};
  await page.evaluateOnNewDocument(value => {localStorage.setItem('JenAcademia.user',JSON.stringify(value));localStorage.setItem('jen-academia.session-token','test-session');},user);
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url=new URL(request.url());
    if (!url.pathname.startsWith('/api/')) return url.origin===base || ['data:','blob:'].includes(url.protocol) ? request.continue() : request.abort();
    const headers={'access-control-allow-origin':base,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PATCH,PUT,OPTIONS','content-type':'application/json'};
    if (request.method()==='OPTIONS') return request.respond({status:204,headers});
    let body={};
    if(url.pathname==='/api/admin/applications') body=[{id:1,role:'student',created_at:'2026-12-01',payload:{firstName:'Sample',lastName:'Student',email:'sample@example.invalid',country:'Philippines',birthDate:'2001-01-01',courseId:'1',classesAvailed:'15',classDuration:'25',aiCriteria:{learningGoal:['conversation'],focusArea:['speaking'],learningStyle:['interactive'],pace:['balanced']},preferredSchedule:{days:['1'],period:'morning'}}}];
    else if(url.pathname==='/api/admin/users' && url.searchParams.get('role')==='teacher') body=[{user_id:2,first_name:'Sample',last_name:'Teacher',role:'teacher',status:'active'}];
    else if(url.pathname==='/api/admin/users') body=[];
    else if(url.pathname==='/api/users/999') body={user};
    else if(url.pathname==='/api/courses') body={courses:[{course_id:1,course_name:'Conversational English'}]};
    else if(url.pathname==='/api/teacher-courses') body={teacherCourses:[{teacher_id:2,course_id:1}]};
    else if(url.pathname==='/api/admin/recommend-teacher') {requestBody=JSON.parse(request.postData());body={teacher:{user_id:2,first_name:'Sample',last_name:'Teacher',assigned_student_count:0},rankedTeachers:[]};}
    else if(url.pathname==='/api/contract-reviews') body={reviews:[]};
    return request.respond({status:200,headers,body:JSON.stringify(body)});
  });
  async function click(label) {await page.waitForFunction(text=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===text),{},label); await page.evaluate(text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text).click(),label);}
  async function physicalClick(label) { const buttons = await page.$$('button'); for (const button of buttons) if ((await button.evaluate(node => node.textContent.trim())) === label) { await button.click(); return; } throw new Error(`Button not found: ${label}`); }
  await page.goto(`${base}/AdminDashboard?tab=applications`,{waitUntil:'domcontentloaded'});
  await click('Review application'); await page.waitForSelector('[aria-label="Student review progress"]');
  assert.match(await page.$eval('[aria-current=step]',e=>e.textContent),/Student information/);
  assert.equal(await page.$('#trial-class-notes'),null); await click('Continue'); await page.waitForSelector('#trial-class-notes');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Continue').disabled), true);
  await page.type('#trial-class-notes','The student speaks clearly.');
  await page.evaluate(()=>[...document.querySelectorAll('label')].find(label=>label.textContent.trim()==='Manual').click());
  for(const criterion of ['speakingPronunciation','readingComprehension','structure','sentenceGrammar','vocabulary']) await page.click(`input[name="level-score-${criterion}"][value="3"]`);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Continue').disabled), false);
  await physicalClick('Continue'); await page.waitForFunction(()=>document.body.textContent.includes('Ready to create the account'));
  assert.equal(await page.evaluate(() => document.body.textContent.includes('Find or select a teacher before creating the student account.')), false);
  await page.waitForFunction(()=>document.body.textContent.includes('Recommended teacher:'));
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Find a Teacher')), false);
  assert.equal(requestBody.criteria.learningGoal[0],'conversation'); assert.equal(requestBody.preferredSchedule.duration,25);
  await click('Back'); assert.equal(await page.$eval('#trial-class-notes',e=>e.value),'The student speaks clearly.'); assert.equal(await page.$eval('input[name="level-score-structure"][value="3"]',e=>e.checked),true);
  requestBody = null;
  await click('Continue'); await page.waitForFunction(()=>document.body.textContent.includes('Recommended teacher:'));
  assert.ok(requestBody);
  assert.match(await page.$eval('[aria-label="Review before creating the account"]',e=>e.textContent),/Sample Teacher/);
  assert.deepEqual(errors,[]); console.log('Three-step student review preserves assessment and matches using submitted preferences and duration.');
} finally {if(browser) await browser.close(); await server.close();}
