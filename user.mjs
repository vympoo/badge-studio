import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {openStore,production} from './store.mjs'
import {token,normalize,loginValid,passwordValid,digest} from './auth.mjs'
const [action,name]=process.argv.slice(2)
const login=normalize(name)
if(!production||!['create','reset'].includes(action)||!loginValid(login))throw Error('Production: node user.mjs create|reset LOGIN (3–48 латинских букв, цифр, . _ -)')
async function readPassword(){
  if(process.stdin.isTTY){
    const rl=createInterface({input:process.stdin,output:new Writable({write(chunk,enc,done){done()}}),terminal:true,historySize:0})
    try{
      process.stderr.write('Пароль (ввод скрыт): ')
      const first=await rl.question('')
      process.stderr.write('\nПовторите пароль: ')
      if(await rl.question('')!==first)throw Error('Пароли различаются')
      process.stderr.write('\n')
      return first
    }finally{rl.close()}
  }
  let value=''
  process.stdin.setEncoding('utf8')
  for await(const chunk of process.stdin){
    value+=chunk
    if(value.length>130)throw Error('Слишком длинный пароль')
  }
  return value.replace(/\r?\n$/,'')
}
const password=await readPassword()
if(!passwordValid(password))throw Error('Пароль должен содержать от 14 до 128 символов без переводов строки')
const salt=token(),passwordHash=(await digest(password,salt)).toString('hex')
const db=openStore()
db.exec('BEGIN IMMEDIATE')
try{
  if(action==='create'){
    if(!db.prepare('INSERT OR IGNORE INTO users(login,salt,digest) VALUES (?,?,?)').run(login,salt,passwordHash).changes)throw Error('Логин занят')
  }else{
    if(!db.prepare('UPDATE users SET salt=?,digest=? WHERE login=?').run(salt,passwordHash,login).changes)throw Error('Нет пользователя')
    db.prepare('DELETE FROM sessions WHERE owner=(SELECT id FROM users WHERE login=?)').run(login)
  }
  db.exec('COMMIT')
  console.log(action==='create'?'Пользователь создан':'Пароль изменён, сеансы отозваны')
} catch(e){db.exec('ROLLBACK');throw e}finally{db.close()}
