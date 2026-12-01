import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const server = await createServer({ root: fileURLToPath(new URL('../frontend', import.meta.url)), server: { host:'127.0.0.1', port:0 } });
let browser;
try {
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await puppeteer.launch({ executablePath: process.env.BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args:['--no-sandbox','--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  const errors = []; const sent = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/api/')) return url.origin === base || ['data:', 'blob:'].includes(url.protocol) ? request.continue() : request.abort();
    const headers = { 'access-control-allow-origin':base, 'access-control-allow-headers':'content-type', 'access-control-allow-methods':'GET,POST,OPTIONS', 'content-type':'application/json' };
    if (request.method() === 'OPTIONS') return request.respond({ status:204, headers });
    if (url.pathname === '/api/applications') { sent.push(JSON.parse(request.postData())); return request.respond({ status:201, headers, body:JSON.stringify({ message:'Submitted' }) }); }
    return request.respond({ status:200, headers, body:JSON.stringify({ courses:[{course_id:1,course_name:'Conversational English'}] }) });
  });
  async function click(label) { await page.evaluate(text => { const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === text); if (!button) throw Error(`Missing ${text}`); button.click(); }, label); }
  async function step(title) { await page.waitForFunction(text => document.querySelector('#application-step-heading')?.textContent.replace(/\s*\*$/, '') === text, {}, title); }
  async function details() {
    const inputs = await page.$$('input:not([type=file])');
    await inputs[0].type('Test'); await inputs[1].type('Applicant'); await inputs[2].type('test@example.invalid');
    await page.evaluate(() => { const input = document.querySelector('input[type=date]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '2000-01-01'); input.dispatchEvent(new Event('input', {bubbles:true})); input.dispatchEvent(new Event('change', {bubbles:true})); });
    await page.select('select', 'Philippines'); await click('Next');
  }
  await page.goto(`${base}/apply/student`, {waitUntil:'domcontentloaded'}); await step('About you'); await details(); await step('Choose a course');
  assert.equal(await page.$eval('button[type=submit]', e => e.disabled), true);
  await page.click('input[type=radio]'); await click('Next'); await step('Choose your classes');
  await page.select('select', '15'); const selects = await page.$$('select'); await selects[1].select('25'); await click('Next'); await step('What do you want to learn?');
  await page.click('input[type=checkbox]'); await click('Next'); await step('What would you like to practise?'); await click('Back'); await step('What do you want to learn?');
  assert.equal(await page.$eval('input[type=checkbox]', e => e.checked), true); await click('Next'); await click('Next'); await step('How do you like to learn?'); await click('Next'); await click('Next'); await step('When can you have class?'); await click('Next'); await step('Check your answers');
  await click('Send application'); await page.waitForFunction(() => document.querySelector('.application-success h2')?.textContent === 'All done!');
  assert.equal(sent[0].role,'student'); assert.equal(sent[0].classesAvailed,'15'); assert.equal(sent[0].classDuration,'25'); assert.equal(sent[0].aiCriteria.learningGoal.length,1);
  await page.goto(`${base}/apply/teacher`, {waitUntil:'domcontentloaded'}); await step('Your details'); await details(); await step('Courses you teach'); await page.click('input[type=checkbox]'); await click('Next'); await step('Your specializations'); await click('Next'); await click('Next'); await click('Next'); await step('Your teaching experience');
  await page.type('input[type=number]', '4'); await click('Next'); await step('Review your application'); await click('Send application'); await page.waitForFunction(() => document.querySelector('.application-success h2')?.textContent === 'All done!');
  assert.equal(sent[1].role,'teacher'); assert.deepEqual(sent[1].courseIds,['1']); assert.equal(sent[1].experienceYears,'4'); assert.deepEqual(errors, []);
  console.log('Student and teacher application steps, back navigation, validation, and submitted matching data passed.');
} finally { if (browser) await browser.close(); await server.close(); }
