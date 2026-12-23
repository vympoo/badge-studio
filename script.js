import {fields,labels,layout,finishes,palettes,titles,item,fonts,fresh,sheet,parseCSV,validDesign} from './core.mjs'
import {draw,esc} from './render.mjs'
const $=id=>document.getElementById(id)
const paths={
  print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1',
  folder:'M2 6a2 2 0 012-2h5l3 3h8a2 2 0 012 2v10H2z',
  edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',
  cloud:'M7 18a5 5 0 010-10 6 6 0 0111 1 4.5 4.5 0 010 9M9 15l3 3 5-6',
  moon:'M20 15A9 9 0 019 4a9 9 0 1011 11Z',
  sun:'M16 12a4 4 0 11-8 0 4 4 0 018 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  image:'M3 3h18v18H3zM3 17l5-5 4 4 4-6 5 7M9 8a1 1 0 11-2 0 1 1 0 012 0',
  upload:'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',download:'M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M6 6l12 12M6 18 18 6',
  undo:'M9 5 3 11l6 6M3 11h11q7 0 7 8',redo:'M15 5l6 6-6 6m6-6H10q-7 0-7 8',
  flat:'M4 4h16v16H4z',box:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10',
  reset:'M4 10a8 8 0 118 10 8 8 0 01-7-4M4 4v6h6',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  fit:'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',size:'M2 6h20v12H2zM6 6v5m4-5v3m4-3v5m4-5v3',
  spark:'M10 3q1 9 9 10-8 1-9 9-1-8-9-9 8-1 9-10ZM19 2v6m-3-3h6',left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'
}
const icon=id=>`<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`
for(const el of document.querySelectorAll('[data-icon]')){
  if(el.title)el.setAttribute('aria-label',el.title)
  el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon))
}
const on=(id,fn)=>$(id).onclick=fn
const pressed=(id,v)=>$(id).setAttribute('aria-pressed',v)
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
let timer
function toast(msg){
  clearTimeout(timer)
  $('toast').textContent=msg;$('toast').hidden=false
  timer=setTimeout(()=>$('toast').hidden=true,4500)
}
function modal(title,html){
  $('caption').textContent=title;$('content').innerHTML=html;$('error').textContent=''
  if(!$('dialog').open)$('dialog').showModal()
  $('dialog').scrollTop=0
}
function close(){$('dialog').close()}
on('close',close)
function error(e){
  if($('dialog').open)$('error').textContent=e.message
  else toast(e.message)
}
let sessionContext,account
const tabs='BroadcastChannel' in window?new BroadcastChannel('studio-auth'):null
function lock(){
  clearTimeout(saveTimer)
  dirty=false;pending=null
  $('dialog').close()
  document.body.hidden=true
  location.reload()
}
if(tabs)tabs.onmessage=()=>{if(sessionContext)lock()}
async function api(route,data){
  let r
  const headers={}
  if(sessionContext)headers['X-Studio-Context']=sessionContext
  if(data)headers['Content-Type']='application/json'
  try{r=await fetch('/api/'+route,{headers,signal:AbortSignal.timeout(23000),...(data?{method:'POST',body:JSON.stringify(data)}:{})})}
  catch{throw Error('Нет связи со студией. Проверьте подключение.')}
  if(r.status===401&&sessionContext)lock()
  const obj=await r.json()
  if(!r.ok)throw Error(obj.error)
  return obj
}
let p=fresh(),idx=0,id=null,revision=0,selected=0,custom=false,volume=false,grid=false,zoom=1
let history=[],future=[],lastKey='',lastTime=0,saveTimer,pending,dirty=false,works=[],online=false,conflict=false
const snapshot=()=>({p:structuredClone(p),idx,selected,custom})
// Group consecutive keystrokes so undo operates on a word or a short edit.
function mark(key=''){
  if(!key||lastKey!==key||Date.now()-lastTime>650){
    history.push(snapshot())
    if(history.length>50)history.shift()
  }
  lastKey=key;lastTime=Date.now();future=[]
}
function change(fn,key='',full=true){
  mark(key);fn();changed()
  if(full)render()
  else {canvas();people()}
}
function changed(){
  dirty=true;clearTimeout(saveTimer)
  $('status').textContent='Сохранить'
  $('undo').disabled=!history.length;$('redo').disabled=!future.length
  if(!conflict)saveTimer=setTimeout(()=>save().catch(error),1100)
}
function travel(from,to){
  if(!from.length)return
  to.push(snapshot())
  ;({p,idx,selected,custom}=from.pop())
  lastKey='';changed();render()
}
on('undo',()=>travel(history,future))
on('redo',()=>travel(future,history))
async function save(force=false){
  clearTimeout(saveTimer)
  while(pending)await pending
  if(!dirty&&!force)return
  if(!p.title.trim()){$('status').textContent='Не сохранено';throw Error('Укажите название проекта')}
  dirty=false
  $('status').textContent='Сохраняю…'
  pending=api('save',{id,revision,kind:'project',title:p.title,content:p}).then(result=>{
    id=result.id;revision=result.revision
    if(!dirty)$('status').textContent='Сохранено'
  }).catch(e=>{
    dirty=true;conflict=e.message.includes('вкладке')
    $('status').textContent='Не сохранено'
    throw e
  }).finally(()=>pending=null)
  await pending
}
on('save',()=>save(true).then(()=>toast('Проект сохранён')).catch(error))
window.addEventListener('beforeunload',e=>{if(dirty||pending){e.preventDefault();e.returnValue=true}})
function load(work){
  clearTimeout(saveTimer)
  id=work?.id??null;revision=work?.revision??0;p=work?.content??fresh()
  history=[];future=[];lastKey='';idx=0;selected=0;custom=p.preset===-1;dirty=conflict=false
  $('status').textContent=id?'Сохранено':'Сохранить'
  zoom=1;volume=false;grid=false;render()
}
function list(){
  return api('library').then(result=>{
    works=result.works;online=result.ai;$('mode').textContent=online?'API':'Демо'
  })
}
const stamp=t=>new Date(t).toLocaleString('ru')
async function projects(){
  if(!conflict&&p.title.trim())await save()
  await list()
  modal(account?'Проекты · '+account:'Проекты',`<div class="row"><button id="new" class="primary">Новый проект</button><button id="copy">Сохранить копию</button></div>
    ${id?'<button id="versions">История текущего проекта</button>':''}
    <div class="list">${works.filter(w=>w.kind==='project').map(w=>`<button data-work="${w.id}">${esc(w.title)}<p>v${w.revision} · ${stamp(w.updated)}</p></button>`).join('')||'<p>Здесь появятся сохранённые проекты.</p>'}</div>
    <button id="logout">Выйти на этом устройстве</button>`)
  async function switchTo(work){
    if(!conflict&&p.title.trim())await save()
    else if(!confirm('Отменить несохранённые изменения в этой вкладке?'))return
    load(work?await api('work/'+work):null)
    if(!work){p.title='Новый проект';p.event='';p.people=[{name:'',role:'',org:''}];render()}
    close()
  }
  on('new',()=>switchTo().catch(error))
  document.querySelectorAll('[data-work]').forEach(el=>el.onclick=()=>switchTo(el.dataset.work).catch(error))
  on('copy',async()=>{
    try{
      if(pending)await pending
      const copy=structuredClone(p)
      copy.title=(copy.title.slice(0,54).toWellFormed()||'Проект')+' · копия'
      const saved=await api('save',{kind:'project',title:copy.title,content:copy})
      load({...saved,content:copy});close()
    }catch(e){error(e)}
  })
  on('logout',async()=>{
    try{
      if(conflict||!p.title.trim()){
        if(!confirm('Выйти без сохранения последних изменений?'))return
      }else await save()
      await api('logout',{})
      if(sessionContext)tabs?.postMessage('logout')
      lock()
    }catch(e){error(e)}
  })
  if(id)on('versions',async()=>{
    try{
      await save()
      const w=await api('work/'+id)
      modal('Версии проекта',`<p>Восстановление создаст новую версию. Текущая останется в истории.</p><div class="list">${w.versions.map(v=>`<button data-rev="${v.rev}" ${v.rev===revision?'disabled':''}>v${v.rev} · ${stamp(v.stamp)} ${v.rev===revision?'· текущая':'· восстановить'}</button>`).join('')}</div>`)
      document.querySelectorAll('[data-rev]').forEach(btn=>btn.onclick=async()=>{
        try{
          const old=await api('work/'+id+'/'+btn.dataset.rev)
          change(()=>{p=old.content;idx=selected=0;custom=p.preset===-1})
          await save();close();toast('Версия восстановлена')
        }catch(e){error(e)}
      })
    }catch(e){error(e)}
  })
}
on('projects',()=>projects().catch(error))
function theme(dark,persist=true){
  document.documentElement.classList.toggle('dark',dark)
  $('theme').innerHTML=icon(dark?'sun':'moon')
  if(persist)localStorage.setItem('studio-theme',dark?'dark':'light')
}
on('theme',()=>theme(!document.documentElement.classList.contains('dark')))
function panel(name){
  if(name!=='stage'&&matchMedia('(max-width:940px)').matches)zoom=1
  document.querySelector('main').dataset.panel=name
  document.querySelectorAll('[data-panel]:is(button)').forEach(b=>b.setAttribute('aria-pressed',b.dataset.panel===name))
}
document.querySelectorAll('button[data-panel]').forEach(b=>b.onclick=()=>panel(b.dataset.panel))
function people(){
  $('position').textContent=(idx+1)+' из '+p.people.length
  $('count').textContent=p.people.length
  $('page').textContent=(idx+1)+' / '+p.people.length
  $('prev').disabled=!idx;$('next').disabled=idx===p.people.length-1
  $('people').innerHTML=p.people.map((a,i)=>`<div class="person ${i===idx?'active':''}"><button class="line" data-person="${i}"><span class="avatar">${esc(a.name.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()||i+1)}</span><span>${esc(a.name||'Без имени')}<b>${esc(a.role)}</b></span></button><button class="square" data-remove="${i}" aria-label="Удалить участника ${i+1}">${icon('trash')}</button></div>`).join('')
}
function pick(i){
  idx=i;lastKey='';render()
}
on('people',e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.person)pick(+b.dataset.person)
  else change(()=>{
    const n=+b.dataset.remove
    p.people.splice(n,1)
    if(!p.people.length)p.people.push({name:'',role:'',org:''})
    idx=clamp(idx-(n<idx?1:0),0,p.people.length-1)
  })
})
on('prev',()=>pick(idx-1));on('next',()=>pick(idx+1))
on('add',()=>{
  if(p.people.length>=500)return toast('Максимум 500 участников')
  change(()=>{idx=p.people.push({name:'',role:'',org:''})-1})
  $('name').focus()
})
for(const key of ['title','event',...fields])$(key).oninput=e=>change(()=>{
  const data=fields.includes(key)?p.people[idx]:p
  data[key]=e.target.value.toWellFormed().replace(/[\u0000-\u001f]/g,' ')
},key,false)
function resize(){
  const box=$('work'),mobile=matchMedia('(max-width:940px)').matches
  const pad=mobile?(volume?61:46):volume?126:95
  const maxW=Math.min(790,box.clientWidth*(mobile?.89:.84))
  const w=Math.max(30,Math.min(maxW,(box.clientHeight-pad*2)*p.width/p.height))*(volume?.88:zoom)
  $('scene').style.width=w+'px';$('scene').style.height=w*p.height/p.width+'px'
  const offset=Math.max(mobile?40:volume?90:72,(box.clientHeight-w*p.height/p.width)/2-(mobile?5:16))
  box.style.setProperty('--offset',offset+'px')
  const viewport=$('viewport')
  viewport.classList.toggle('enlarged',zoom>1)
  if(viewport.dataset.zoom!==String(zoom)){
    viewport.scrollLeft=(viewport.scrollWidth-viewport.clientWidth)/2
    viewport.scrollTop=(viewport.scrollHeight-viewport.clientHeight)/2
    viewport.dataset.zoom=zoom
  }
  $('scale').textContent=Math.round(zoom*100)+'%'
  $('plus').disabled=volume||zoom>=1.5;$('minus').disabled=volume||zoom<=.5
}
new ResizeObserver(resize).observe($('work'))
function canvas(){
  const warnings=[]
  $('card').innerHTML=draw(p,idx,{interactive:custom&&!volume,selected,warnings})
  $('card').classList.toggle('grid',grid&&!volume)
  $('card').classList.toggle('turn',volume)
  const card=$('card')
  $('resetView').hidden=!volume
  if(volume){
    card.tabIndex=0
    card.setAttribute('role','group')
    card.setAttribute('aria-label','Ракурс бейджа. Перетащите или используйте стрелки. Home — сброс.')
    orient()
  }else{
    stopSpin()
    for(const attr of ['tabindex','role','aria-label'])card.removeAttribute(attr)
  }
  $('name').setAttribute('aria-invalid',String(!p.people[idx].name.trim()))
  $('warning').textContent=!p.people[idx].name.trim()?'Укажите имя':warnings.join(' · ')
  $('size').innerHTML=icon('size')+p.width+' × '+p.height+' мм ⌄'
  pressed('flat',!volume);pressed('volume',volume);pressed('grid',grid)
  $('grid').hidden=volume
  resize()
}
on('flat',()=>{volume=false;canvas()})
on('volume',()=>{volume=true;zoom=1;canvas();$('card').focus({preventScroll:true})})
let yaw=-21,pitch=8,spin=null
function orient(){
  const card=$('card')
  card.style.setProperty('--yaw',yaw+'deg')
  card.style.setProperty('--pitch',pitch+'deg')
  card.style.setProperty('--shine',(50-yaw*.75)+'%')
}
function resetView(){
  stopSpin()
  yaw=-21;pitch=8;orient()
}
function stopSpin(e){
  if(!spin||(e?.pointerId!=null&&spin.id!==e.pointerId))return
  const id=spin.id
  spin=null
  $('card').classList.remove('spinning')
  if($('card').hasPointerCapture(id))$('card').releasePointerCapture(id)
}
on('resetView',resetView)
$('card').onkeydown=e=>{
  if(!volume)return
  const step=e.shiftKey?15:5
  if(e.key==='Home'||e.key==='Enter')resetView()
  else if(e.key==='ArrowLeft')yaw-=step
  else if(e.key==='ArrowRight')yaw+=step
  else if(e.key==='ArrowDown')pitch-=step
  else if(e.key==='ArrowUp')pitch+=step
  else return
  e.preventDefault()
  yaw=clamp(yaw,-65,65);pitch=clamp(pitch,-42,42);orient()
}
$('card').onpointerup=stopSpin
$('card').onpointercancel=stopSpin
window.addEventListener('blur',()=>stopSpin())
on('grid',()=>{grid=!grid;canvas()})
on('plus',()=>{zoom=Math.min(1.5,Math.round(zoom*10+1)/10);resize()})
on('minus',()=>{zoom=Math.max(.5,Math.round(zoom*10-1)/10);resize()})
on('scale',()=>{zoom=1;resize()})
on('fit',()=>{zoom=1;volume=false;canvas()})
on('size',()=>{
  const formats=[[90,60],[85,55],[100,70],[105,74],[120,90],[60,90]]
  modal('Размер бейджа',`<div class="two">${formats.map(([w,h])=>`<button data-w="${w}" data-h="${h}">${w} × ${h} мм</button>`).join('')}</div><p>Свой формат · от 40 до 180 мм, целые числа</p><div class="two"><label>Ширина, мм<input id="width" type="number" min="40" max="180" value="${p.width}"></label><label>Высота, мм<input id="height" type="number" min="40" max="180" value="${p.height}"></label></div><button id="applySize" class="primary">Применить</button>`)
  document.querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>{$('width').value=b.dataset.w;$('height').value=b.dataset.h})
  on('applySize',()=>{
    const w=+$('width').value,h=+$('height').value
    if(![w,h].every(n=>Number.isInteger(n)&&n>=40&&n<=180))return error(Error('Укажите целые размеры от 40 до 180 мм'))
    change(()=>{p.width=w;p.height=h;zoom=1});close()
  })
})
function preview(design,person=fresh(),i=0){
  return '<span class="preview">'+draw({...person,design},i)+'</span>'
}
function designs(){
  pressed('library',!custom);pressed('custom',custom)
  $('templates').hidden=custom;$('builder').hidden=!custom
  if(!custom){
    $('templates').innerHTML=titles.map((t,i)=>`<button class="sample" data-preset="${i}" aria-pressed="${!!p.design.finish&&p.preset===i}">${preview(layout(i))}${t}</button>`).join('')+
    works.filter(w=>w.kind==='template').map(w=>`<button data-template="${w.id}" class="saved">${esc(w.title)}</button>`).join('')
  }else builder()
  const names=['Пергамент','Графит','Кобальт','Хвоя','Сирень','Терракота','Бумага','Вишня']
  $('palette').innerHTML=palettes.map(([a,b,c],i)=>`<button class="swatch" title="${names[i]}" aria-label="${names[i]}" aria-pressed="${p.design.colors.join()==palettes[i].join()}" data-palette="${i}" style="background:linear-gradient(110deg,${a} 49%,${b} 50% 75%,${c} 76%)"></button>`).join('')
}
function render(){
  for(const key of ['event','title'])$(key).value=p[key]
  for(const f of fields)$(f).value=p.people[idx][f]
  $('upload').innerHTML=p.logo?icon('trash')+'Удалить логотип':icon('image')+'Загрузить логотип'
  $('undo').disabled=!history.length;$('redo').disabled=!future.length
  people();canvas();designs()
}
on('library',()=>{custom=false;designs();canvas()})
on('custom',()=>{custom=true;volume=false;selected=p.design.elements.findIndex(e=>e.kind==='name');designs();canvas()})
on('templates',async e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.preset)change(()=>{p.preset=+b.dataset.preset;p.design=layout(p.preset);selected=0})
  else try{
    const w=await api('work/'+b.dataset.template)
    apply(w.content)
  }catch(err){error(err)}
})
on('palette',e=>{
  const b=e.target.closest('button')
  if(b)change(()=>p.design.colors=[...palettes[+b.dataset.palette]])
})
const options=(list,val)=>list.map(([k,v])=>`<option value="${k}" ${k===val?'selected':''}>${v}</option>`).join('')
const current=()=>p.design.elements[selected]
function edit(fn,key='',full=true){change(()=>{p.preset=-1;fn(current())},key,full)}
function builder(){
  const el=current(),els=p.design.elements
  const text=['event','name','role','org','text','number'].includes(el.kind)
  const addable=Object.entries(labels).filter(([k])=>['text','rect','oval','star','flower','wave','arch','orbit'].includes(k)||!els.some(e=>e.kind===k))
  $('builder').innerHTML=`
  <p>Редактируется копия. Перетаскивайте элементы или двигайте стрелками. Ширина макета — 900 единиц. Текст уменьшается до границ поля.</p>
  <div class="row">${['Фон','Акцент','Текст'].map((k,i)=>`<label>${k}<input type="color" data-color="${i}" value="${p.design.colors[i]}"></label>`).join('')}</div>
  <label>Шрифт<select id="font">${options(fonts.map(f=>[f,f]),p.design.font)}</select></label>
  ${p.design.finish?'<label>Текстура<select id="material">'+options(Object.entries(finishes),p.design.finish)+'</select></label>':''}
  <label>Элемент<select id="layer">${options(els.map((e,i)=>[i,(i+1)+' · '+labels[e.kind]]),selected)}</select></label>
  ${el.kind==='text'?'<label>Надпись<input id="literal" maxlength="100" value="'+esc(el.text)+'"></label>':''}
  ${text?'<div class="row"><label>Размер до, ед.<input id="sizeText" type="number" min="8" max="180" value="'+el.size+'"></label><label>Начертание<select id="weight">'+options([[true,'Жирный'],[false,'Обычный']],el.bold)+'</select></label></div><label>Выравнивание<select id="align">'+options([['left','Слева'],['center','По центру'],['right','Справа']],el.align)+'</select></label>':''}
  <label>Цвет элемента<select id="color">${options([[0,'Фон'],[1,'Акцент'],[2,'Текст']],el.color)}</select></label>
  <div class="two">${Object.entries({x:'X',y:'Y',w:'Ширина',h:'Высота'}).map(([k,v])=>`<label>${v}, %<input id="coord${k}" type="number" step="0.5" value="${el[k]}"></label>`).join('')}</div>
  <div class="row"><button class="wide" id="up" ${selected===els.length-1?'disabled':''}>Выше</button><button class="wide" id="down" ${!selected?'disabled':''}>Ниже</button><button class="wide" id="delete" ${el.kind==='name'?'disabled':''}>Удалить</button></div>
  <hr><label>Новый элемент<select id="kind">${options(addable,'text')}</select></label>
  <button class="wide soft" id="insert">Добавить элемент</button>
  <button class="wide primary" id="store">Сохранить шаблон</button>`
  $('layer').onchange=e=>{selected=+e.target.value;builder();canvas();$('layer').focus()}
  if($('material'))$('material').onchange=e=>edit(()=>p.design.finish=e.target.value)
  $('font').onchange=e=>edit(()=>p.design.font=e.target.value)
  $('color').onchange=e=>edit(a=>a.color=+e.target.value)
  document.querySelectorAll('[data-color]').forEach(b=>b.oninput=()=>edit(()=>p.design.colors[+b.dataset.color]=b.value,'color',false))
  if(text){
    $('weight').onchange=e=>edit(a=>a.bold=e.target.value==='true')
    $('align').onchange=e=>edit(a=>a.align=e.target.value)
    $('sizeText').onchange=e=>edit(a=>a.size=clamp(+e.target.value,8,180))
  }
  if($('literal'))$('literal').oninput=e=>edit(a=>a.text=e.target.value.toWellFormed(),'literal',false)
  for(const k of ['x','y','w','h'])$('coord'+k).onchange=e=>edit(a=>{
    const other={x:'w',y:'h',w:'x',h:'y'}[k]
    a[k]=clamp(Math.round(+e.target.value*10)/10,'wh'.includes(k)?.5:0,100-a[other])
  })
  for(const [key,d] of [['up',1],['down',-1]])on(key,()=>edit(()=>{els.splice(selected,1);selected+=d;els.splice(selected,0,el)}))
  on('delete',()=>edit(()=>{els.splice(selected,1);selected=Math.max(0,selected-1)}))
  on('insert',()=>{
    if(els.length>=24)return toast('Максимум 24 элемента')
    const kind=$('kind').value
    edit(()=>{selected=els.push(item(kind,10,19,32,10,1,38,kind==='text'?'Надпись':''))-1})
  })
  on('store',()=>{
    modal('Свой шаблон','<p>Сохраняется дизайн без списка, названия события и файла логотипа. Свои надписи останутся.</p><label>Название<input id="templateTitle" maxlength="40"></label><button id="storeNow" class="primary">Сохранить</button>')
    on('storeNow',async()=>{
      try{
        const title=$('templateTitle').value.trim()
        if(!title)throw Error('Введите название')
        await api('save',{kind:'template',title,content:p.design})
        await list();close();$('library').click();toast('Шаблон добавлен в библиотеку')
      }catch(e){error(e)}
    })
  })
}
function move(a,x,y){
  a.x=clamp(Math.round(x*10)/10,0,100-a.w);a.y=clamp(Math.round(y*10)/10,0,100-a.h)
}
let drag
$('card').onpointerdown=e=>{
  if(volume){
    if(spin||!e.isPrimary||e.button!==0)return
    spin={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch}
    $('card').setPointerCapture(e.pointerId)
    $('card').classList.add('spinning')
    return
  }
  const g=e.target.closest('[data-element]')
  if(!g||e.button!==0)return
  selected=+g.dataset.element
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,el:{...current()},box:$('card').getBoundingClientRect(),started:false}
  $('card').setPointerCapture(e.pointerId)
  builder();canvas()
}
$('card').onpointermove=e=>{
  if(spin&&e.pointerId===spin.id){
    if(e.pointerType==='mouse'&&!(e.buttons&1))return stopSpin(e)
    yaw=clamp(spin.yaw+(e.clientX-spin.x)*130/$('scene').clientWidth,-65,65)
    pitch=clamp(spin.pitch-(e.clientY-spin.y)*90/$('scene').clientHeight,-42,42)
    orient()
    return
  }
  if(!drag||e.pointerId!==drag.id)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!drag.started){
    if(Math.hypot(dx,dy)<3)return
    mark();drag.started=true;p.preset=-1
  }
  move(current(),drag.el.x+dx*100/drag.box.width,drag.el.y+dy*100/drag.box.height)
  canvas()
}
$('card').onlostpointercapture=e=>{
  stopSpin(e)
  if(!drag)return
  if(drag.started)changed()
  drag=null;builder()
  $('card').querySelector('[data-element="'+selected+'"]')?.focus({preventScroll:true})
}
document.addEventListener('keydown',e=>{
  if($('dialog').open||$('app').hidden)return
  const cmd=e.ctrlKey||e.metaKey
  if(cmd&&e.code==='KeyS'){e.preventDefault();$('save').click();return}
  if(e.target.matches('input,textarea,select'))return
  if(cmd&&['KeyZ','KeyY'].includes(e.code)){e.preventDefault();$(e.shiftKey||e.code==='KeyY'?'redo':'undo').click()}
  const g=e.target.closest('[data-element]')
  if(!g)return
  const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
  if(dir||['Enter',' '].includes(e.key)){
    e.preventDefault();selected=+g.dataset.element
    const step=e.shiftKey?5:.5
    if(dir)edit(a=>move(a,a.x+dir[0]*step,a.y+dir[1]*step),'arrow')
    else {canvas();builder()}
    $('card').querySelector('[data-element="'+selected+'"]').focus()
  }
})
function apply(design){
  if(!validDesign(design))throw Error('Некорректная структура шаблона')
  change(()=>{p.design=structuredClone(design);p.preset=-1;custom=true;selected=p.design.elements.findIndex(e=>e.kind==='name');volume=false})
  panel('right')
}
on('ai',()=>{
  modal('Дизайн с ИИ',`<p>${online?'OpenAI · отправится только описание стиля. Запрос может быть платным.':'Деморежим · локальный подбор по ключевым словам, без сети и списаний.'} Не вводите персональные данные.</p>
    <label>Опишите стиль<textarea id="prompt" maxlength="400" placeholder="Цвет, настроение, размер имени…">Киберспортивный турнир, графитовый фон, красная линия, крупное имя</textarea></label>
    <button class="primary" id="generate">Предложить два варианта</button><div class="two" id="variants"></div>`)
  on('generate',async e=>{
    const btn=e.currentTarget
    btn.disabled=true;btn.textContent='Подбираю…';$('error').textContent='';$('variants').replaceChildren()
    try{
      const {variants}=await api(online?'ai':'demo',{style:$('prompt').value.trim()})
      if(!btn.isConnected)return
      if(!Array.isArray(variants)||variants.length!==2||!variants.every(validDesign))throw Error('Не удалось проверить варианты')
      $('variants').innerHTML=variants.map((v,i)=>`<div>${preview(v,p,idx)}<button class="wide soft" data-option="${i}">Применить ${i+1}</button></div>`).join('')
      document.querySelectorAll('[data-option]').forEach(b=>b.onclick=async()=>{
        try{await save(true);apply(variants[+b.dataset.option]);close()}catch(e){error(e)}
      })
    }catch(e){if(btn.isConnected)error(e)}
    finally{btn.disabled=false;btn.textContent='Предложить два варианта'}
  })
})
on('upload',()=>p.logo?change(()=>p.logo=''):$('file').click())
$('file').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f)return
  const project=p
  try{
    if(f.size>2097152||!['image/png','image/jpeg','image/webp'].includes(f.type))throw Error('Загрузите PNG, JPG или WebP до 2 МБ')
    const data=new Uint8Array(await f.slice(0,12).arrayBuffer())
    if(!(data[0]===137&&data[1]===80||data[0]===255&&data[1]===216||String.fromCharCode(...data.slice(8))==='WEBP'))throw Error('Файл не похож на изображение')
    const img=await createImageBitmap(f)
    try{
      if(img.width*img.height>16000000||Math.max(img.width,img.height)>8192)throw Error('Логотип больше 16 Мп или 8192 пикселей по стороне')
      const scale=Math.min(1,320/Math.max(img.width,img.height))
      const c=document.createElement('canvas')
      c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale))
      const ctx=c.getContext('2d')
      ctx.drawImage(img,0,0,c.width,c.height)
      if(!ctx.getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0))throw Error('Логотип полностью прозрачен')
      const logo=c.toDataURL()
      if(logo.length>=500000)throw Error('Уменьшите изображение')
      if(project===p){
        if(!p.design.elements.some(a=>a.kind==='logo'))return toast('Сначала добавьте элемент «Логотип» в свой шаблон')
        change(()=>p.logo=logo)
      }
    }finally{img.close()}
  }catch(err){error(err.name==='Error'?err:Error('Изображение повреждено или не поддерживается'))}
}
on('csv',()=>{
  modal('Импорт участников','<p>CSV до 512 КБ · UTF-8 или Windows-1251 · до 500 участников. Заголовки «имя», «должность», «организация». Разделитель — запятая или точка с запятой.</p><a download href="example.csv">Скачать пример CSV</a><button class="primary" id="choose">Выбрать CSV</button><div id="report"></div>')
  on('choose',()=>$('csvfile').click())
})
$('csvfile').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f)return
  const report=$('report')
  report.replaceChildren();$('error').textContent=''
  try{
    if(f.size>524288)throw Error('CSV больше 512 КБ')
    const data=await f.arrayBuffer()
    let text
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(data)}catch{text=new TextDecoder('windows-1251').decode(data)}
    const {rows,errors}=parseCSV(text)
    if(!report.isConnected)return
    report.innerHTML=`<h3>Подходят · ${rows.length} &nbsp; Ошибки · ${errors.length}</h3>
      <div class="list">${errors.map(s=>'<b>'+s+'</b>').join('')}${rows.map(a=>'<p>'+fields.map(k=>esc(a[k])).join(' · ')+'</p>').join('')}</div>
      ${errors.length?'<p>Строки с ошибками будут пропущены.</p>':''}
      ${rows.length?'<div class="row"><button id="replace" class="primary">Заменить список</button><button id="append">Дополнить</button></div>':''}`
    if(rows.length)for(const mode of ['replace','append'])on(mode,()=>{
      const all=mode==='append'?[...p.people,...rows]:rows
      if(all.length>500)return error(Error('Список превысит 500 участников'))
      change(()=>{p.people=all;idx=0});close();toast('Добавлено участников · '+rows.length)
    })
  }catch(err){error(err)}
}
function download(blob,ext){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download='badge-'+(idx+1)+'.'+ext;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
on('export',()=>{
  modal('Экспорт бейджа','<p>Текущий участник · исходный макет без сетки и наклона. Для сохранения в PDF используйте «Печать».</p><div class="row"><button id="svg">SVG</button><button id="png">PNG · 300 пикс/дюйм</button></div>')
  const blob=new Blob([draw(p,idx)],{type:'image/svg+xml;charset=utf-8'})
  on('svg',()=>{download(blob,'svg');close()})
  on('png',async()=>{
    const url=URL.createObjectURL(blob)
    try{
      const img=new Image();img.src=url;await img.decode()
      const c=document.createElement('canvas')
      c.width=Math.round(p.width/25.4*300);c.height=Math.round(p.height/25.4*300)
      c.getContext('2d').drawImage(img,0,0,c.width,c.height)
      const png=await new Promise(resolve=>c.toBlob(resolve))
      if(!png)throw Error('PNG недоступен')
      download(png,'png');close()
    }catch{error(Error('Не удалось создать PNG'))}finally{URL.revokeObjectURL(url)}
  })
})
const pageCSS=document.createElement('style')
document.head.append(pageCSS)
function prepare(indices,a4,finish){
  const w=p.width,h=p.height,s=sheet(w,h),step=a4?s.count:1
  const W=a4?210:w,H=a4?297:h
  pageCSS.textContent='@page{size:'+W+'mm '+H+'mm;margin:0}'
  let html=''
  for(let i=0;i<indices.length;i+=step){
    html+='<div class="sheet" style="width:'+W+'mm;height:'+H+'mm">'
    indices.slice(i,i+step).forEach((n,k)=>{
      const x=a4?s.left+k%s.cols*(w+2):0,y=a4?s.top+Math.floor(k/s.cols)*(h+2):0
      html+='<div class="piece '+(a4?'cut':'')+'" style="left:'+x+'mm;top:'+y+'mm;width:'+w+'mm;height:'+h+'mm">'+draw(p,n,{finish})+'</div>'
    })
    html+='</div>'
  }
  $('sheets').innerHTML=html
}
window.onbeforeprint=()=>{if(!$('sheets').childElementCount)prepare([idx],false)}
window.onafterprint=()=>{$('sheets').replaceChildren();pageCSS.textContent=''}
on('print',()=>{
  const s=sheet(p.width,p.height)
  modal('Печать и PDF',`<label>Участники<select id="scope"><option value="one">Текущий · № ${idx+1}</option><option value="all">Все · ${p.people.length}</option></select></label>
    <label>Бумага<select id="paper"><option value="badge">Бейдж · ${p.width} × ${p.height} мм</option><option value="a4">A4 · ${s.cols} × ${s.rows} на листе</option></select></label>
    <label>Текстура<select id="texture"><option value="">Как в макете</option>${options(Object.entries(finishes),'')}</select></label>
    <div id="paperPreview" class="preview"></div>
    <b id="summary"></b><div class="list" id="issues"></div><p>В системном диалоге выберите «Сохранить как PDF» или принтер. Масштаб 100%, поля «Нет», без колонтитулов. Проверьте размер бумаги и включите фоновую графику.</p><button id="go" class="primary">Открыть печать</button>`)
  let indices
  function review(){
    indices=$('scope').value==='one'?[idx]:p.people.map((a,i)=>i)
    const a4=$('paper').value==='a4'
    $('paperPreview').innerHTML=draw(p,indices[0],{finish:$('texture').value||undefined})
    $('summary').textContent='Страниц · '+Math.ceil(indices.length/(a4?s.count:1))+'   /   Бейджей · '+indices.length
    const issues=[]
    let block=false
    for(const i of indices){
      const warnings=[]
      if(!p.people[i].name.trim()){warnings.push('Заполните имя');block=true}
      draw(p,i,{warnings})
      if(warnings.length)issues.push('<p>№ '+(i+1)+' · '+warnings.join(', ')+'</p>')
    }
    $('issues').innerHTML=issues.join('');$('go').disabled=block
  }
  $('texture').onchange=$('paper').onchange=$('scope').onchange=review;review()
  on('go',async()=>{
    $('go').disabled=true
    if(p.logo){
      const img=new Image();img.src=p.logo
      try{await img.decode()}catch{return error(Error('Не удалось прочитать логотип'))}
    }
    prepare(indices,$('paper').value==='a4',$('texture').value||undefined);close()
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    window.print()
  })
})
async function init(){
  theme(localStorage.getItem('studio-theme')!=='light',false)
  const ticket=location.hash.slice(1)
  if(ticket)historyReplace()
  let info=await api('session')
  if(info.mode==='local'&&ticket){
    await api('login',{ticket})
    info=await api('session')
  }
  if(!info.active){
    if(info.mode==='local'){
      $('message').textContent='Запустите Start.cmd и откройте ссылку из его окна.'
      return
    }
    $('message').textContent='Войдите в свою студию'
    $('signin').hidden=false
    $('username').focus()
    $('signin').onsubmit=async event=>{
      event.preventDefault()
      $('login').disabled=true
      try{
        await api('login',{login:$('username').value,password:$('password').value})
        tabs?.postMessage('login')
        location.reload()
      }catch(e){$('message').textContent=e.message}
      finally{$('password').value='';$('login').disabled=false}
    }
    return
  }
  sessionContext=info.context
  account=info.login
  if(sessionContext){
    const check=async()=>{
      try{if((await api('session')).context!==sessionContext)lock()}catch(e){error(e)}
    }
    window.addEventListener('pageshow',event=>{if(event.persisted)check()})
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()})
    setInterval(()=>{if(!document.hidden)check()},60000)
  }
  await list()
  const recent=works.find(w=>w.kind==='project')
  load(recent?await api('work/'+recent.id):null)
  panel('left');$('gate').hidden=true;$('app').hidden=false;resize()
}
function historyReplace(){window.history.replaceState(null,'','/')}
init().catch(e=>$('message').textContent=e.message)
