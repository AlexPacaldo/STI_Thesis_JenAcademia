import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const server = await createServer({ root:fileURLToPath(new URL('../frontend', import.meta.url)), server:{host:'127.0.0.1', port:0} });
let browser;
try {
  await server.listen(); const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await puppeteer.launch({ executablePath:process.env.BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args:['--no-sandbox','--disable-dev-shm-usage'] });
  const page = await browser.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
  const role = process.env.SETUP_TEST_ROLE || 'student';
  const user = {id:999, firstName:'Test', lastName:'Applicant', email:'test@example.invalid', role, country:'Philippines', timezone:'Asia/Manila', profileCompleted:false, passwordChanged:false, studentSetupStatus:1, profileImageUrl:'', status:'active'};
  await page.evaluateOnNewDocument(value => { localStorage.setItem('JenAcademia.user', JSON.stringify(value)); localStorage.setItem('jen-academia.session-token', 'isolated-test'); }, user);
  let bodySent;
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/api/')) return url.origin === base || ['data:','blob:'].includes(url.protocol) ? request.continue() : request.abort();
    const headers = {'access-control-allow-origin':base,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,PUT,POST,OPTIONS','content-type':'application/json'};
    if (request.method() === 'OPTIONS') return request.respond({status:204,headers});
    let body = {};
    if (url.pathname === '/api/users/999/initial-password') { bodySent = JSON.parse(request.postData()); user.passwordChanged = true; body = {message:'Password updated.'}; }
    else if (url.pathname === '/api/users/999/student-setup') { user.studentSetupStatus = 2; user.profileCompleted = true; body = {message:'Setup complete.'}; }
    else if (url.pathname === '/api/users/999') body = {user};
    else if (url.pathname === '/api/users/999/line') body = {linked:false,setupRequired:true,configured:true,webhookConfigured:true};
    return request.respond({status:200,headers,body:JSON.stringify(body)});
  });
  await page.goto(`${base}/account`, {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#student-setup-title')?.textContent === 'Set your password');
  assert.equal(await page.$$eval('input[type=password]', nodes => nodes.length),2);
  assert.equal(await page.evaluate(() => document.body.textContent.includes('Temporary password')),false);
  const inputs = await page.$$('input[type=password]'); await inputs[0].type('newpassword123'); await inputs[1].type('newpassword123');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Set password').click());
  await page.waitForFunction(() => document.querySelector('#student-setup-title')?.textContent === 'Add a profile picture');
  if (role === 'teacher') {
    assert.equal(await page.evaluate(() => document.body.textContent.includes('Connect LINE')), false);
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Skip and finish').click());
    await page.waitForFunction(() => document.body.textContent.includes('You can head to your dashboard'));
    assert.equal(user.studentSetupStatus, 2);
  } else {
    await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Skip for now').click());
    await page.waitForFunction(() => document.querySelector('#student-setup-title')?.textContent === 'Connect LINE');
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Finish setup').disabled), true);
  }
  assert.deepEqual(bodySent,{next:'newpassword123'}); assert.deepEqual(errors,[]);
  console.log(`${role} first-time setup requires a new password and allows skipping the picture${role === 'student' ? ', with LINE required' : ''}.`);
} finally { if (browser) await browser.close(); await server.close(); }
