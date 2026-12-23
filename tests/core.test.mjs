import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh,layout,validProject,validDesign,parseCSV,sheet} from '../core.mjs'
import {generate,validateAI,demo} from '../ai.mjs'
test('шесть фиксированных макетов и границы размера',()=>{
  for(let i=0;i<6;i++){
    const p={...fresh(),preset:i,design:layout(i)}
    assert(validProject(p))
    p.design.elements[0].x++
    assert(!validProject(p))
  }
  for(const width of [39,181,41.5,'90'])assert(!validProject({...fresh(),width}))
  for(const width of [40,180])assert(validProject({...fresh(),width}))
  assert(!validProject({...fresh(),people:Array(501).fill(fresh().people[0])}))
  assert(!validProject({...fresh(),event:'я'.repeat(101)}))
  assert(!validProject({...fresh(),logo:'data:image/svg+xml;base64,AAAA'}))
})
test('поля макета',()=>{
  for(const data of [{kind:'html'},{x:-1},{y:101},{w:0},{size:999},{onclick:'foo'},{text:'\n'},{color:'url()'}]){
    const d=layout();Object.assign(d.elements[0],data);assert(!validDesign(d))
  }
})
test('CSV с BOM, перестановкой колонок, кавычками, пустыми полями и ошибками',()=>{
  const r=parseCSV('\ufeffдолжность;имя;организация\r\n;Тест;"Клуб; ""А"""\nГость;;\nп;а\n"о;а;б')
  assert.deepEqual(r.rows,[{name:'Тест',role:'',org:'Клуб; "А"'}])
  assert.equal(r.errors.length,3)
  assert.equal(parseCSV('имя,роль\n"Тест, А",гость').rows[0].org,'')
  assert.throws(()=>parseCSV('abc\nfoo'))
  assert.throws(()=>parseCSV('имя,роль\n'+'а,б\n'.repeat(501)))
  assert.throws(()=>parseCSV('а'.repeat(524289)))
})
test('A4 с зазорами',()=>{
  assert.equal(sheet(90,60).count,8)
  for(let w=40;w<=180;w++)for(let h=40;h<=180;h++){
    const {rows,cols,left,top}=sheet(w,h)
    assert(rows&&cols&&left>=9&&top>=9&&left+cols*(w+2)-2<=201&&top+rows*(h+2)-2<=288)
  }
})
test('локальный ИИ без ключа не использует сеть',async()=>{
  let calls=0
  const v=await generate('графит красная линия','',()=>calls++)
  assert.equal(calls,0);assert(v.every(validDesign));assert.notDeepEqual(v[0],v[1])
  assert.equal(v[0].colors[1],'#ff3949')
  for(const s of ['класс','цвет','миним','турнир','синий'])assert(demo(s).every(validDesign))
})
const v={composition:0,background:'#000000',accent:'#123efe',foreground:'#ffffff',font:'Arial',nameSize:90,line:'top'}
test('проверка структурированного ответа, без данных проекта',async()=>{
  const variants=[v,{...v,composition:3}]
  const result=await generate('Стиль','test',async(url,opt)=>{
    assert(!opt.body.includes(fresh().people[0].name))
    assert.equal(JSON.parse(opt.body).messages[1].content,'Стиль')
    return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({variants})}}]})}
  })
  assert(result.every(validDesign))
  for(const patch of [{composition:3},{html:'foo'},{accent:'red'},{line:'side'},{nameSize:600}])assert.throws(()=>validateAI({variants:[{...v,...patch},variants[1]]}))
})
test('сбои ИИ',async()=>{
  for(const [mock,rx] of [[async()=>{throw Error('offline')},/связи/],[async()=>({ok:false,status:401}),/ключ/],[async()=>({ok:false,status:429}),/лимит/],[async()=>({ok:true,json:async()=>({})}),/макеты/]])await assert.rejects(generate('x','test',mock),rx)
  const hold=setTimeout(()=>{},500)
  try{await assert.rejects(generate('x','test',(_,opt)=>new Promise((resolve,reject)=>opt.signal.onabort=()=>reject(opt.signal.reason)),10),/истекло/)}finally{clearTimeout(hold)}
})
test('новые шаблоны без орнаментов и совместимость шести прежних структур',async()=>{
  const {legacyLayout,palettes,finishes}=await import('../core.mjs')
  for(let id=0;id<6;id++){
    const design=layout(id)
    assert(Object.hasOwn(finishes,design.finish))
    assert(design.elements.every(e=>['name','org','role','event','logo','number','rect'].includes(e.kind)))
    assert(!validDesign({...design,finish:'other'}))
    const old=legacyLayout(id,palettes[id])
    assert(validProject({...fresh(),preset:id,design:old}))
  }
})
