const {chromium}=require('playwright')
const {spawn,spawnSync,execFileSync}=require('node:child_process')
const {randomBytes}=require('node:crypto')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const http=require('node:http'),https=require('node:https')
const {DatabaseSync}=require('node:sqlite')
const {once}=require('node:events')
const checks=path.resolve('.checks')
fs.mkdirSync(checks,{recursive:true})
const dir=fs.mkdtempSync(path.join(checks,'prod-'))
const random=()=>randomBytes(32).toString('hex')
const cwd=process.env.TEST_BUILD||process.cwd()
const port=17000+Math.floor(Math.random()*1000)
const origin='https://127.0.0.1:'+(port+1000)
const env={...process.env,BADGE_IGNORE_ENV:'1',BADGE_MODE:'production',BADGE_DATA:dir,BADGE_ORIGIN:origin,BADGE_SESSION_SECRET:random(),BADGE_AI:'off',BADGE_PORT:String(port)}
const opts={env,cwd,windowsHide:true}
const openssl=process.env.OPENSSL||'C:/Program Files/Git/usr/bin/openssl.exe'
// Generate a disposable certificate in memory, never add it to a trust store.
const pem=execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-keyout','-','-out','-'],{windowsHide:true,stdio:['ignore','pipe','ignore']}).toString()
const proxy=https.createServer({key:pem,cert:pem},(req,res)=>{
  const r=http.request({hostname:'127.0.0.1',port,path:req.url,method:req.method,
    headers:{...req.headers,'x-real-ip':'127.0.0.1','x-forwarded-proto':'https'}},response=>{
      res.writeHead(response.statusCode,response.headers)
      response.pipe(res)
    })
  r.on('error',()=>{res.writeHead(502);res.end()})
  req.pipe(r)
})
let server,b
async function start(){
  server=spawn(process.execPath,['server.mjs'],opts)
  server.stderr.pipe(process.stderr)
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('start failed')),6000)
    server.stdout.once('data',d=>{clearTimeout(timer);assert.match(String(d),/production/);resolve()})
  })
}
async function stop(){
  if(server?.exitCode===null&&server.signalCode===null){
    server.kill()
    await once(server,'exit')
  }
}
function cli(args,input){
  return execFileSync(process.execPath,args,{...opts,input,stdio:['pipe','pipe','pipe']})
}
const accounts=['test-one','test-two'].map(login=>({login,password:random()}))
const errors=[]
async function login(a){
  const page=await b.newPage({ignoreHTTPSErrors:true,viewport:{width:1280,height:800}})
  await page.route(/^https?:/,r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.setDefaultTimeout(5000)
  await page.goto(origin)
  await page.waitForSelector('#signin:not([hidden])')
  if(a===accounts[0])await page.screenshot({path:path.join(checks,'login.png')})
  await page.fill('#username',a.login);await page.fill('#password',a.password)
  await page.press('#password','Enter')
  await page.waitForSelector('#card>svg')
  const cookie=(await page.context().cookies())[0]
  assert(cookie.httpOnly&&cookie.secure&&cookie.sameSite==='Strict'&&cookie.name.startsWith('__Host-'))
  const req=page.context().request
  const info=await (await req.get(origin+'/api/session')).json()
  assert.equal(info.login,a.login)
  const headers={'X-Studio-Context':info.context,origin}
  const get=route=>req.get(origin+'/api/'+route,{headers})
  const post=(route,data)=>req.post(origin+'/api/'+route,{headers,data})
  const list=async()=> (await (await get('library')).json()).works
  return {page,get,post,list}
}
async function save(p,title){
  await p.fill('#title',title)
  await p.press('#title','Control+s')
  await p.waitForFunction(()=>document.querySelector('#status').textContent==='Сохранено')
}
;(async()=>{
try{
  for(const bad of [{BADGE_ORIGIN:'http://example.test'},{BADGE_SESSION_SECRET:''},{BADGE_DATA:'relative'},{BADGE_MODE:'invalid'}]){
    const result=spawnSync(process.execPath,['server.mjs'],{...opts,env:{...env,...bad},timeout:3000})
    assert.equal(result.status,1)
  }
  for(const a of accounts)cli(['user.mjs','create',a.login],a.password)
  await start()
  proxy.listen(port+1000,'127.0.0.1');await once(proxy,'listening')
  assert.equal((await fetch('http://127.0.0.1:'+port+'/health')).status,403)
  b=await chromium.launch({channel:'msedge'})
  const guest=await b.newContext({ignoreHTTPSErrors:true})
  const request=guest.request
  assert.equal((await request.get(origin+'/health')).status(),200)
  assert.equal((await request.get(origin+'/api/library')).status(),401)
  assert.equal((await request.post(origin+'/api/login',{headers:{origin},data:{login:accounts[0].login,password:random()}})).status(),401)
  const a=await login(accounts[0])
  assert.deepEqual(await a.list(),[])
  const p=a.page
  await p.click('#csv')
  await p.setInputFiles('#csvfile',{name:'list.csv',mimeType:'text/csv',buffer:Buffer.from('имя;должность;организация\nТест Альфа;Эксперт;Круг\nТест Бета;Гость;Линия')})
  await p.click('#replace')
  await save(p,'Первый проект')
  await save(p,'Вторая версия')
  await p.click('#custom');await p.click('#store')
  await p.fill('#templateTitle','Личный шаблон');await p.click('#storeNow')
  await p.waitForSelector('#dialog',{state:'hidden'})
  const works=await a.list(),id=works.find(w=>w.kind==='project').id
  assert.equal(works.length,2)
  const other=await login(accounts[1])
  assert.deepEqual(await other.list(),[])
  const q=other.page
  assert.doesNotMatch(await q.innerText('body'),/Личный шаблон|Тест Альфа/)
  await q.fill('#name','Тест Омега')
  await save(q,'Другой проект')
  assert.deepEqual((await other.list()).map(w=>w.title),['Другой проект'])
  const otherId=(await other.list())[0].id
  for(const work of works){
    assert.equal((await other.get('work/'+work.id)).status(),404)
    assert.equal((await other.get('work/'+work.id+'/1')).status(),404)
  }
  assert.equal((await a.get('work/'+otherId)).status(),404)
  const own=await (await other.get('work/'+otherId)).json()
  assert.equal((await other.post('save',{...own,id,revision:2})).status(),404)
  assert.equal((await (await a.get('work/'+id)).json()).title,'Вторая версия')
  console.log('HTTPS, login, cookies, CSV, two owner libraries, access checks OK')
  await stop();await start()
  await p.reload();await p.waitForSelector('#card>svg')
  assert.equal(await p.inputValue('#title'),'Вторая версия')
  await p.click('#projects');await p.click('#versions')
  await p.locator('[data-rev]').last().click()
  await p.waitForSelector('#dialog',{state:'hidden'})
  assert.equal(await p.inputValue('#title'),'Первый проект')
  assert.equal(await p.innerText('#count'),'2')
  await p.click('#ai');await p.click('#generate')
  await p.waitForSelector('[data-option]')
  assert.equal(await p.locator('[data-option]').count(),2)
  await p.click('[data-option="0"]')
  await p.waitForSelector('#dialog',{state:'hidden'})
  await p.click('#export')
  const [download]=await Promise.all([p.waitForEvent('download'),p.click('#svg')])
  const svg=fs.readFileSync(await download.path(),'utf8')
  assert.match(svg,/Альфа/);assert.doesNotMatch(svg,/Омега/)
  await p.evaluate(()=>{window.print=()=>window.called=true})
  await p.click('#print');await p.click('#go');await p.waitForFunction(()=>window.called)
  const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true})
  const box=pdf.toString('latin1').match(/MediaBox\s*\[0 0 ([.\d]+) ([.\d]+)\]/)
  const sizes=box.slice(1).map(x=>+(x*25.4/72).toFixed(2))
  assert(Math.abs(sizes[0]-90)<.5&&Math.abs(sizes[1]-60)<.5)
  console.log('Restart, restore, demo, SVG, PDF mm',sizes)
  for(let i=0;i<5;i++)assert.equal((await a.post('demo',{style:'акцент'})).status(),200)
  assert.equal((await a.post('demo',{style:'акцент'})).status(),429)
  assert.equal((await other.post('demo',{style:'акцент'})).status(),200)
  await q.click('#projects');await q.click('#logout');await q.waitForSelector('#signin:not([hidden])')
  assert.equal((await other.get('library')).status(),401)
  cli(['backup.mjs'])
  const backups=path.join(dir,'backups')
  const copy=new DatabaseSync(path.join(backups,fs.readdirSync(backups)[0]),{readOnly:true})
  assert.equal(copy.prepare('SELECT count(*) n FROM sessions').get().n,0)
  assert.equal(copy.prepare('SELECT count(distinct owner) n FROM works').get().n,2)
  copy.close()
  cli(['user.mjs','reset',accounts[0].login],random())
  assert.equal((await a.get('library')).status(),401)
  assert.deepEqual(errors,[])
  console.log('Independent limits, logout, backup, password reset, console OK')
}finally{
  await b?.close()
  proxy.close();proxy.closeAllConnections();await stop()
}
})()
