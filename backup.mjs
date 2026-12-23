import {DatabaseSync} from 'node:sqlite'
import {resolve} from 'node:path'
import {file,dir,snapshot,mode} from './store.mjs'
const db=new DatabaseSync(file,{readOnly:true})
if(db.prepare('PRAGMA user_version').get().user_version>=2&&db.prepare('SELECT mode FROM deployment').get().mode!==mode)throw Error('Режим не совпадает с базой')
console.log(snapshot(db,resolve(process.argv[2]||resolve(dir,'backups'))))
db.close()
