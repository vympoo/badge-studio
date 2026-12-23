import {mkdirSync,copyFileSync,writeFileSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(dirname(fileURLToPath(import.meta.url)))
const files=['index.html','favicon.svg','styles.css','script.js','core.mjs','render.mjs','server.mjs','store.mjs','user.mjs','auth.mjs','Caddyfile.example','ai.mjs','backup.mjs','example.csv','.env.example','Start.cmd','README.md']
for(const file of files)if(file.endsWith('.js')||file.endsWith('.mjs'))execFileSync(process.execPath,['--check',file])
const dir='dist/Badge-Studio-'+new Date().toISOString().replace(/[-:.]/g,'')
mkdirSync(dir,{recursive:true})
const hashes=files.map(file=>{
  copyFileSync(file,dir+'/'+file)
  return createHash('sha256').update(readFileSync(dir+'/'+file)).digest('hex')+'  '+file
})
writeFileSync(dir+'/SHA256SUMS.txt',hashes.join('\n')+'\n')
console.log(dir)
