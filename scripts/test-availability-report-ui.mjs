import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const { createServer } = await import(pathToFileURL(require.resolve('vite')));
const server = await createServer({root:fileURLToPath(new URL('../frontend', import.meta.url)),server:{host:'127.0.0.1',port:0}});
let browser;
try {
  await server.listen(); const base=`http://127.0.0.1:${server.httpServer.address().port}`;
  browser=await puppeteer.launch({executablePath:process.env.BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage(); const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  await page.evaluateOnNewDocument(()=>{localStorage.setItem('JenAcademia.user',JSON.stringify({id:999,role:'admin',firstName:'Admin',profileCompleted:true,status:'active',isSuperAdmin:true}));localStorage.setItem('jen-academia.session-token','test');});
  await page.setRequestInterception(true);
  page.on('request',request=>{
    const url=new URL(request.url()); if(!url.pathname.startsWith('/api/')) return url.origin===base || ['data:','blob:'].includes(url.protocol) ? request.continue() : request.abort();
    const headers={'access-control-allow-origin':base,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,OPTIONS','content-type':'application/json'};
    if(request.method()==='OPTIONS') return request.respond({status:204,headers});
    let body={};
    if(url.pathname==='/api/admin/availability-report') body={pendingRequests:2,days:[{date:'2027-01-01',teachers:1,morning:1,afternoon:0,evening:0}],schedules:[{teacher_id:3,teacher_name:'Sample Teacher',available_date:'2027-01-01',start_time:'09:00',end_time:'12:00',approved_minutes:180,timezone:'Asia/Manila'}]};
    else if(url.pathname==='/api/admin/reports') body={reports:{}};
    else if(url.pathname==='/api/admin/users') body=[];
    else if(url.pathname==='/api/courses') body={courses:[]};
    else if(url.pathname==='/api/users/999') body={user:{id:999,role:'admin',profileCompleted:true,status:'active'}};
    return request.respond({status:200,headers,body:JSON.stringify(body)});
  });
  await page.goto(`${base}/AdminDashboard?tab=reports`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Teacher availability'));
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Teacher availability').click());
  await page.waitForFunction(()=>document.body.textContent.includes('Sample Teacher'));
  assert.match(await page.$eval('#availability-report-title',el=>el.textContent),/Teacher availability/);
  assert.match(await page.evaluate(()=>document.body.textContent),/Asia\/Manila/);
  assert.match(await page.evaluate(()=>document.body.textContent),/Pending requests/);
  assert.equal(await page.$('[aria-label="Report filters"]'),null);
  assert.deepEqual(errors,[]);
  console.log('Availability report displays coverage, request counts and teacher time zones.');
} finally {if(browser) await browser.close(); await server.close();}
