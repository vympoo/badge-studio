import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {resolve} from 'node:path'
import {mkdirSync,mkdtempSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fresh} from '../core.mjs'

mkdirSync('.checks',{recursive:true})
const dir=mkdtempSync(resolve('.checks','migration-'))
process.env.BADGE_IGNORE_ENV='1'
process.env.BADGE_DATA=dir
process.env.BADGE_MODE='local'
process.env.BADGE_PORT='14885'
const {openStore,file}=await import('../store.mjs')
const {reserve}=await import('../auth.mjs')
test('обновление v1 → v2 с проверенной копией, сохранение версий и сеансов',()=>{
  const db=new DatabaseSync(file)
  db.exec(`CREATE TABLE works(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,revision INTEGER NOT NULL,updated INTEGER NOT NULL);
    CREATE TABLE versions(work INTEGER REFERENCES works(id),rev INTEGER,stamp INTEGER NOT NULL,content TEXT NOT NULL,PRIMARY KEY(work,rev));
    CREATE TABLE sessions(hash TEXT PRIMARY KEY,expires INTEGER NOT NULL);
    INSERT INTO works VALUES(1,'project','Тест',2,1);
    INSERT INTO sessions VALUES('fixture',9999999999999);
    PRAGMA user_version=1;`)
  for(let n=1;n<=2;n++)db.prepare('INSERT INTO versions VALUES(1,?,?,?)').run(n,n,JSON.stringify({...fresh(),title:'Тест '+n}))
  db.close()
  const migrated=openStore()
  assert.equal(migrated.prepare('PRAGMA user_version').get().user_version,2)
  assert.equal(migrated.prepare('SELECT owner FROM works').get().owner,1)
  assert.equal(migrated.prepare('SELECT owner FROM sessions').get().owner,1)
  assert.equal(migrated.prepare('SELECT count(*) n FROM versions').get().n,2)
  migrated.close()
  openStore().close()
  const folder=resolve(dir,'pre-migration')
  assert.equal(readdirSync(folder).length,1)
  const copy=new DatabaseSync(resolve(folder,readdirSync(folder)[0]),{readOnly:true})
  assert.equal(copy.prepare('PRAGMA user_version').get().user_version,1)
  assert.equal(copy.prepare('SELECT count(*) n FROM sessions').get().n,0)
  assert.equal(copy.prepare('SELECT count(*) n FROM versions').get().n,2)
  copy.close()
  execFileSync(process.execPath,['backup.mjs'])
})
test('суточные квоты сохраняются после закрытия SQLite без обращения к провайдеру',()=>{
  let db=openStore()
  for(let i=0;i<30;i++)assert(reserve(db,1))
  db.close()
  db=openStore()
  assert(!reserve(db,1))
  for(let owner=2;owner<=7;owner++){
    db.prepare("INSERT INTO users VALUES (?,?, '', '')").run(owner,'account'+owner)
    for(let i=0;i<(owner===7?20:30);i++)assert(reserve(db,owner))
  }
  assert(!reserve(db,7))
  db.close()
})
