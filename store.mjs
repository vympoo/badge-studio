import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,existsSync,chmodSync} from 'node:fs'
import {resolve,dirname,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'

process.chdir(dirname(fileURLToPath(import.meta.url)))
if(existsSync('.env')&&!process.env.BADGE_IGNORE_ENV)process.loadEnvFile('.env')
const env=process.env
export const mode=env.BADGE_MODE??'local'
if(!['local','production'].includes(mode))throw Error('BADGE_MODE должен быть local или production')
export const production=mode==='production'
export const port=Number(env.BADGE_PORT||4173)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('BADGE_PORT должен быть от 1024 до 65535')
export const origin=production?env.BADGE_ORIGIN:'http://127.0.0.1:'+port
export const secret=production?env.BADGE_SESSION_SECRET:null
if(production){
  if(process.argv.includes('--open'))throw Error('Для production используйте node server.mjs')
  if(!origin||!origin.startsWith('https://')||new URL(origin).origin!==origin)throw Error('Укажите BADGE_ORIGIN вида https://studio.example.org без завершающего слеша')
  if(!env.BADGE_DATA||!isAbsolute(env.BADGE_DATA))throw Error('Укажите абсолютный BADGE_DATA')
  if(!/^[0-9a-f]{64}$/i.test(secret||'')||new Set(secret).size<8)throw Error('Укажите случайный BADGE_SESSION_SECRET из 64 hex-символов')
  if(process.platform!=='win32')process.umask(0o077)
}
export const dir=resolve(env.BADGE_DATA||'data')
export const file=resolve(dir,production?'studio-production.sqlite':'studio.sqlite')
export function snapshot(db,dest){
  mkdirSync(dest,{recursive:true,mode:0o700})
  const name=resolve(dest,mode+'-'+Date.now()+'-'+randomBytes(4).toString('hex')+'.sqlite')
  db.prepare('VACUUM INTO ?').run(name)
  const copy=new DatabaseSync(name)
  try{
    copy.exec('PRAGMA secure_delete=ON; DELETE FROM sessions; VACUUM;')
    if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||copy.prepare('PRAGMA foreign_key_check').get())throw Error('Копия не прошла проверку')
  }finally{copy.close()}
  return name
}
export function openStore(){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const db=new DatabaseSync(file)
  if(production&&process.platform!=='win32')chmodSync(file,0o600)
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;')
  const version=db.prepare('PRAGMA user_version').get().user_version
  if(version>2)throw Error('База создана более новой версией')
  if(version===1){
    if(production)throw Error('Старая база предназначена только для local')
    console.log('Копия перед обновлением',snapshot(db,resolve(dir,'pre-migration')))
  }
  if(version<2){
    db.exec('BEGIN IMMEDIATE')
    try{
      if(!version)db.exec(`
        CREATE TABLE works(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,revision INTEGER NOT NULL,updated INTEGER NOT NULL);
        CREATE TABLE versions(work INTEGER REFERENCES works(id),rev INTEGER,stamp INTEGER NOT NULL,content TEXT NOT NULL,PRIMARY KEY(work,rev));
        CREATE TABLE sessions(hash TEXT PRIMARY KEY,expires INTEGER NOT NULL);
      `)
      db.exec(`
        CREATE TABLE deployment(mode TEXT NOT NULL);
        CREATE TABLE users(id INTEGER PRIMARY KEY,login TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,digest TEXT NOT NULL);
        ALTER TABLE works ADD COLUMN owner INTEGER REFERENCES users(id);
        ALTER TABLE sessions ADD COLUMN owner INTEGER REFERENCES users(id);
        CREATE INDEX owner_list ON works(owner,updated DESC);
        CREATE INDEX user_sessions ON sessions(owner,expires);
        CREATE TABLE usage(day TEXT,owner INTEGER REFERENCES users(id),calls INTEGER NOT NULL,PRIMARY KEY(day,owner));
      `)
      db.prepare('INSERT INTO deployment VALUES (?)').run(mode)
      if(!production)db.exec(`
        INSERT INTO users VALUES (1,'local','','');
        UPDATE works SET owner=1;
        UPDATE sessions SET owner=1;
      `)
      db.exec(`
        CREATE TRIGGER require_owner BEFORE INSERT ON works WHEN NEW.owner IS NULL
          BEGIN SELECT RAISE(ABORT,'owner required'); END;
        CREATE TRIGGER immutable_owner BEFORE UPDATE OF owner ON works
          BEGIN SELECT RAISE(ABORT,'immutable owner'); END;
        PRAGMA user_version=2;
        COMMIT;
      `)
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  if(db.prepare('SELECT mode FROM deployment').get()?.mode!==mode)throw Error('Режим не совпадает с базой')
  return db
}
