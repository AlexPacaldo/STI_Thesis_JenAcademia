import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const server = await createServer({ root:fileURLToPath(new URL('../frontend', import.meta.url)), server:{host:'127.0.0.1',port:0} });
let browser;
try {
  await server.listen();
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await puppeteer.launch({executablePath:process.env.BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page = await browser.newPage(); const errors = []; const sent = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.evaluateOnNewDocument(() => { localStorage.setItem('JenAcademia.user',JSON.stringify({id:999,firstName:'Admin',role:'admin',profileCompleted:true,passwordChanged:true,status:'active',isSuperAdmin:true})); localStorage.setItem('jen-academia.session-token','test'); });
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url=new URL(request.url());
    if (!url.pathname.startsWith('/api/')) return url.origin===base || ['data:','blob:'].includes(url.protocol) ? request.continue() : request.abort();
    const headers={'access-control-allow-origin':base,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
    if(request.method()==='OPTIONS') return request.respond({status:204,headers});
    let body={};
    if(url.pathname==='/api/admin/availability-requests') body={coverage:[],requests:[{request_id:12,version:3,teacher_id:2,first_name:'Sample',last_name:'Teacher',available_date:'2027-01-15',status:'available',start_time:'09:00',end_time:'12:00',timezone:'Asia/Manila',booked_count:0},{request_id:13,version:1,teacher_id:3,first_name:'Booked',last_name:'Teacher',available_date:'2027-01-16',status:'unavailable',timezone:'Asia/Manila',booked_count:1,booked_times:'10:00'}]};
    else if(url.pathname==='/api/admin/availability-requests/12/review') {sent.push(JSON.parse(request.postData())); body={message:'Saved'};}
    else if(url.pathname==='/api/users/999') body={user:{id:999,role:'admin',profileCompleted:true,status:'active'}};
    else if(url.pathname==='/api/admin/users') body=[];
    else if(url.pathname==='/api/courses') body={courses:[]};
    return request.respond({status:200,headers,body:JSON.stringify(body)});
  });
  await page.goto(`${base}/AdminDashboard?tab=availabilityReview`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => document.body.textContent.includes('Sample Teacher'));
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('article')].find(article => article.textContent.includes('Booked Teacher')).querySelector('button:last-child').disabled), true);
  await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim()==='Request a change').click());
  assert.match(await page.$eval('[role=alert]', el=>el.textContent),/reason/i);
  await page.type('textarea','Please consider Tuesday afternoon.');
  await page.evaluate(() => [...document.querySelectorAll('button')].find(button => button.textContent.trim()==='Request a change').click());
  await page.waitForFunction(() => !document.querySelector('[role=alert]'));
  assert.deepEqual(sent[0],{decision:'request_change',note:'Please consider Tuesday afternoon.',version:3});
  assert.deepEqual(errors,[]);
  console.log('Availability review requires a reason and submits the reviewed request version.');
} finally { if(browser) await browser.close(); await server.close(); }
