import {promisify} from 'node:util'
import {randomBytes,scrypt,timingSafeEqual,createHmac,createHash} from 'node:crypto'
import {secret,production,port} from './store.mjs'
const derive=promisify(scrypt)
export const token=()=>randomBytes(32).toString('hex')
export const normalize=v=>typeof v==='string'?v.trim().toLowerCase():''
export const loginValid=v=>/^[a-z0-9][a-z0-9_.-]{2,47}$/.test(v)
export const passwordValid=v=>typeof v==='string'&&v.length>=14&&v.length<=128&&!/[\r\n\0]/.test(v)
export const digest=(password,salt)=>derive(password,Buffer.from(salt,'hex'),64,{N:131072,r:8,p:1,maxmem:160*1024*1024})
const dummySalt=token()
export async function authenticate(db,body){
  const login=normalize(body?.login)
  if(!loginValid(login)||!passwordValid(body?.password))return
  const user=db.prepare('SELECT id,salt,digest FROM users WHERE login=?').get(login)
  const result=await digest(body.password,user?.salt||dummySalt)
  if(timingSafeEqual(result,user?Buffer.from(user.digest,'hex'):Buffer.alloc(64))&&user){
    return db.prepare('SELECT id FROM users WHERE id=? AND digest=?').get(user.id,user.digest)?.id
  }
}
export const hash=s=>(production?createHmac('sha256',secret):createHash('sha256')).update(s).digest('hex')
const cookieName=production?'__Host-badge':'studio_'+port
const age=production?43200:604800
const options=production?'Path=/; Secure; HttpOnly; SameSite=Strict':'Path=/api; HttpOnly; SameSite=Strict'
export const cookieHeader=v=>cookieName+'='+v+'; '+options+'; Max-Age='+(v?age:0)
export function session(db,req){
  const raw=req.headers.cookie?.match(new RegExp('(?:^|; *)'+cookieName+'=([0-9a-f]{64})(?:;|$)'))?.[1]
  if(!raw)return
  return db.prepare('SELECT s.owner,s.hash,u.login FROM sessions s JOIN users u ON u.id=s.owner WHERE s.hash=? AND s.expires>?').get(hash(raw),Date.now())
}
export function issue(db,req,res,owner){
  const prior=session(db,req),raw=token()
  db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(Date.now(),prior?.hash||'')
  db.prepare('DELETE FROM sessions WHERE owner=? AND hash NOT IN (SELECT hash FROM sessions WHERE owner=? ORDER BY expires DESC LIMIT 7)').run(owner,owner)
  db.prepare('INSERT INTO sessions(hash,expires,owner) VALUES(?,?,?)').run(hash(raw),Date.now()+age*1000,owner)
  res.setHeader('Set-Cookie',cookieHeader(raw))
}
// Single-process throttles. Paid daily limits are persisted separately in SQLite.
const limits=new Map()
export function allow(key,count,interval=60000){
  const now=Date.now()
  let group=limits.get(key)
  if(!group||group.end<=now){
    if(limits.size>=10000){
      for(const [k,v] of limits)if(v.end<=now)limits.delete(k)
      if(limits.size>=10000)return false
    }
    group={end:now+interval,n:0}
    limits.set(key,group)
  }
  return ++group.n<=count
}
export function reserve(db,owner){
  const day=new Date().toISOString().slice(0,10)
  db.prepare('DELETE FROM usage WHERE day<?').run(day)
  return db.prepare(`INSERT INTO usage(day,owner,calls)
    SELECT ?,?,1 WHERE (SELECT coalesce(sum(calls),0) FROM usage WHERE day=?)<200
    ON CONFLICT(day,owner) DO UPDATE SET calls=calls+1 WHERE calls<30`).run(day,owner,day).changes===1
}
