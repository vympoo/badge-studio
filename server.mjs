import http from 'node:http'
import {readFileSync} from 'node:fs'
import {isIP} from 'node:net'
import {execFile} from 'node:child_process'
import {validDesign,validProject} from './core.mjs'
import {generate} from './ai.mjs'
import {port,origin,openStore,production,mode} from './store.mjs'
import {cookieHeader,authenticate,session,issue,allow,hash,token,reserve} from './auth.mjs'
const host=new URL(origin).host
const key=process.env.BADGE_AI==='on'?process.env.OPENAI_API_KEY?.trim():''
let db
const sql=q=>db.prepare(q)
let ticket=production?null:token(),deadline=Date.now()+600000
const staticFiles=new Map(['index.html','script.js','styles.css','core.mjs','render.mjs','favicon.svg','example.csv'].map(f=>['/'+f,readFileSync(f)]))
const mime={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',svg:'image/svg+xml',csv:'text/csv'}
function fail(code,message){throw Object.assign(new Error(message),{status:code})}
async function payload(req,max){
  if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')fail(403,'Проверьте адрес студии')
  let n=0,parts=[]
  for await(const part of req){n+=part.length;if(n>max)fail(413,'Слишком большой запрос');parts.push(part)}
  try{return JSON.parse(Buffer.concat(parts))}catch{fail(400,'Ошибка JSON')}
}
function save(owner,{id,revision,kind,title,content}){
  if(!['project','template'].includes(kind)||typeof title!=='string'||!title.trim()||title.length>64||!(kind==='project'?validProject(content)&&content.title===title:validDesign(content)))fail(400,'Проверьте поля, размеры и макет')
  if(content.logo){
    const buf=Buffer.from(content.logo.slice(22),'base64')
    if(buf.length<45||buf.toString('ascii',12,16)!=='IHDR'||[16,20].some(i=>!buf.readUInt32BE(i)||buf.readUInt32BE(i)>512))fail(400,'Некорректный логотип')
  }
  const now=Date.now()
  db.exec('BEGIN IMMEDIATE')
  try{
    if(id==null){
      if(production&&sql('SELECT count(*) n FROM works WHERE owner=?').get(owner).n>=200)fail(409,'Достигнут лимит 200 работ на аккаунт')
      id=sql('INSERT INTO works(kind,title,revision,updated,owner) VALUES(?,?,0,?,?)').run(kind,title,now,owner).lastInsertRowid
      revision=0
    }
    if(!Number.isSafeInteger(id)||!sql('SELECT id FROM works WHERE id=? AND owner=?').get(id,owner))fail(404,'Работа не найдена')
    if(!Number.isSafeInteger(revision)||!sql('UPDATE works SET revision=revision+1,title=?,updated=? WHERE id=? AND revision=? AND kind=? AND owner=?').run(title,now,id,revision,kind,owner).changes)fail(409,'Проект изменён в другой вкладке. Сохраните копию или откройте свежую версию.')
    revision++
    sql('INSERT INTO versions VALUES(?,?,?,?)').run(id,revision,now,JSON.stringify(content))
    sql('DELETE FROM versions WHERE work=? AND rev<=?').run(id,revision-20)
    if(production&&sql('SELECT sum(length(cast(content AS blob))) bytes FROM versions JOIN works ON works.id=versions.work WHERE works.owner=?').get(owner).bytes>104857600)fail(413,'Превышена квота в 100 МиБ с учётом версий')
    db.exec('COMMIT')
    return {id,revision}
  }catch(e){db.exec('ROLLBACK');throw e}
}
let authCount=0
const busy=new Set()
const server=http.createServer(async(req,res)=>{
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  function json(data,status=200){
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
    res.end(JSON.stringify(data))
  }
  try{
    if(req.headers.host!==host || (req.headers.origin&&req.headers.origin!==origin))fail(403,'Недопустимый адрес')
    const ip=req.headers['x-real-ip']
    if(production){
      if(req.headers['x-forwarded-proto']!=='https'||!isIP(ip||''))fail(403,'Требуется HTTPS через доверенный прокси')
      res.setHeader('Strict-Transport-Security','max-age=31536000')
      if(!allow('ip:'+ip,600))fail(429,'Слишком много запросов')
    }
    const path=req.url==='/'?'/index.html':req.url
    const get=req.method==='GET',post=req.method==='POST'
    if(get&&staticFiles.has(path)){
      res.writeHead(200,{'Content-Type':mime[path.split('.').pop()]+'; charset=utf-8'})
      return res.end(staticFiles.get(path))
    }
    if(get&&path==='/health')return json({ok:!!sql('SELECT count(*) n FROM works').get()})
    if(post&&path==='/api/login'){
      if(production&&(!allow('login:'+ip,10,600000)||!allow('total-login',60)||authCount>=2))fail(429,'Слишком много попыток. Повторите позже.')
      const login=await payload(req,1024)
      let owner=1
      if(production){
        if(authCount>=2)fail(429,'Повторите вход через несколько секунд')
        authCount++
        try{owner=await authenticate(db,login)}finally{authCount--}
        if(!owner)fail(401,'Проверьте логин и пароль')
      }else{
        if(!ticket||login?.ticket!==ticket||Date.now()>deadline)fail(403,'Ссылка устарела. Перезапустите студию.')
        ticket=null
      }
      issue(db,req,res,owner)
      return json({ok:true})
    }
    if(!path.startsWith('/api/'))fail(404,'Нет страницы')
    const current=session(db,req)
    const context=current&&production?hash('context:'+current.hash):undefined
    if(get&&path==='/api/session')return json({active:!!current,mode,context,login:production?current?.login:undefined})
    if(!current||production&&req.headers['x-studio-context']!==context)fail(401,production?'Сеанс завершён. Войдите заново.':'Запустите Start.cmd и откройте ссылку из его окна.')
    const owner=current.owner
    if(post&&path==='/api/logout'){
      await payload(req,512)
      res.setHeader('Set-Cookie',cookieHeader(''))
      sql('DELETE FROM sessions WHERE hash=?').run(current.hash)
      return json({ok:true})
    }
    if(get&&path==='/api/library')return json({ai:!!key,works:sql('SELECT id,kind,title,revision,updated FROM works WHERE owner=? ORDER BY updated DESC,id DESC').all(owner)})
    if(post&&path==='/api/save'){
      if(production&&!allow('save:'+owner,90))fail(429,'Частые сохранения. Повторите через минуту.')
      const body=await payload(req,1300000)
      if(session(db,req)?.hash!==current.hash)fail(401,'Сеанс истёк')
      return json(save(owner,body||{}))
    }
    const match=path.match(/^\/api\/work\/(\d+)(?:\/(\d+))?$/)
    if(get&&match){
      const w=sql('SELECT id,kind,title,revision,updated FROM works WHERE id=? AND owner=?').get(+match[1],owner)
      const row=w&&sql('SELECT content FROM versions WHERE work=? AND rev=?').get(w.id,match[2]?+match[2]:w.revision)
      if(!row)fail(404,'Версия не найдена')
      return json({...w,content:JSON.parse(row.content),versions:sql('SELECT rev,stamp FROM versions WHERE work=? ORDER BY rev DESC').all(w.id)})
    }
    if(post&&(path==='/api/ai'||path==='/api/demo')){
      if(path==='/api/ai'&&!key)fail(503,'Ключ не настроен. Обновите страницу для деморежима.')
      const body=await payload(req,2048)
      if(typeof body?.style!=='string'||!body.style.trim()||body.style.length>400||Object.keys(body).length!==1)fail(400,'Введите описание стиля до 400 знаков')
      if(session(db,req)?.hash!==current.hash)fail(401,'Сеанс истёк')
      if(busy.has(owner)||busy.size>=4||!allow('ai:'+owner,6))fail(429,'Лимит 6 запросов в минуту. Повторите позже.')
      if(path==='/api/ai'&&!reserve(db,owner))fail(429,'Дневной лимит ИИ исчерпан')
      busy.add(owner)
      try{return json({variants:await generate(body.style,path==='/api/ai'?key:'')})}
      catch(e){fail(502,e.message)}
      finally{busy.delete(owner)}
    }
    fail(404,'Нет маршрута')
  }catch(e){json({error:e.status?e.message:'Не удалось выполнить операцию. Проверьте хранилище.'},e.status||500)}
})
server.requestTimeout=25000
server.headersTimeout=10000
server.maxConnections=128
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Порт занят. Если студия уже открыта, используйте '+origin+' или завершите предыдущий запуск.':e.code);process.exitCode=1})
server.listen(port,'127.0.0.1',()=>{
  // Bind first. A second launcher must never migrate the database of a running server.
  db=openStore()
  if(production)return console.log('Badge Studio production · 127.0.0.1:'+port)
  const link=origin+'/#'+ticket
  console.log('Badge Studio · Одноразовый вход на 10 минут. Не передавайте ссылку.\n'+link)
  if(process.argv.includes('--open')&&process.platform==='win32'&&!process.env.BADGE_NO_OPEN)
    execFile('rundll32.exe',['url.dll,FileProtocolHandler',link],err=>{if(err)console.error('Откройте ссылку выше в браузере.')})
})
