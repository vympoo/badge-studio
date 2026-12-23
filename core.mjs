export const fields = ['name','role','org']
export const labels = {name:'Имя и фамилия',role:'Должность',org:'Организация',event:'Мероприятие',logo:'Логотип',number:'Номер',text:'Текст',rect:'Полоса',oval:'Эллипс',orbit:'Орбита',star:'Звезда',arch:'Арки',wave:'Волны',flower:'Цветок'}
export const palettes = [
  ['#f3e7d3','#aa552b','#2b211d'],['#1d2024','#f58659','#fff8ef'],
  ['#254b94','#a6cdf9','#f7f9ff'],['#123d35','#d2b27e','#f8eed8'],
  ['#ebdff4','#75487e','#341f3c'],['#aa4026','#ffbe84','#fff4e3'],
  ['#f7f6f3','#546781','#1d2630'],['#512331','#ffaf98','#fff3e5']
]
export const finishes={flat:'Однотонная',linen:'Льняная бумага',silk:'Сатин',metal:'Шлифованный металл',wash:'Цветовой переход'}
export const titles=['Эстамп','Модуль','Атлас','Салон','Регистр','Терракота']
export const presets=[0,1,2,3,6,5]
export function item(kind,x=10,y=45,w=40,h=10,color=2,size=36,text='',bold=false,align='left'){
  return {kind,x,y,w,h,color,size,text,bold,align}
}
// Preserve the exact structure of previously saved, locked designs.
export function legacyLayout(id,colors){
  const center=id===3 || id===4
  const accent=[0,1,3].includes(id)?1:2
  const deco=[
    [item('orbit',59,13,41,87,1)],
    [item('rect',0,0,3,100,1),item('wave',64,24,36,76,1)],
    [item('rect',0,0,100,3,1),item('rect',7,72,86,0.6,1)],
    [item('arch',0,0,100,100,1)],
    [item('flower',0,30,16,40,1),item('flower',84,30,16,40,1)],
    [item('star',70,37,30,45,1),item('rect',0,92,100,8,1)]
  ][id]
  return {colors:[...colors],font:id===3?'Georgia':'Arial',elements:[
    ...deco, item('logo',7,9,7,10,accent),item('event',16,9,60,10,2,35,'',true),
    item('number',78,9,15,10,2,24,'',false,'right'),
    item('name',center?14:7,id===2?26:29,center?72:id===2?86:60,id===2?40:38,2,id===2?80:100,'',true,center?'center':'left'),
    item('role',center?20:7,77,center?60:54,7,accent,32,'',true,center?'center':'left'),
    item('org',center?20:7,85,center?60:54,6,2,26,'',false,center?'center':'left')
  ]}
}
export function layout(id=0,colors=palettes[presets[id]]){
  const rule=(x,y,w,h=.5)=>item('rect',x,y,w,h,1)
  const field=(kind,x,y,w,h,size,bold=false,align='left',color=2)=>item(kind,x,y,w,h,color,size,'',bold,align)
  const logo=(x,y)=>item('logo',x,y,8,11,1)
  const [font,finish,...elements]=[
    ['Georgia','wash',rule(6,21,88),rule(6,76,88),
      field('event',6,6,55,12,37,true),logo(67,6),field('number',76,6,18,12,28,false,'right'),
      field('name',5.6,25,88,46,127),field('role',6,80,36,12,37,true),
      field('org',44,80,50,12,32,false,'right')],
    ['Arial','silk',rule(0,0,2,100),rule(7,20,23,1.3),logo(85,6),
      field('event',7,6,73,11,34,true),field('name',7,25,86,45,116,true),
      field('role',7,76,62,9,39,true),field('org',7,86,62,8,28),field('number',70,78,23,13,49,true,'right',1)],
    ['Verdana','wash',rule(0,73,100,.6),logo(8,7),
      field('number',18,6,25,13,32),field('event',44,6,49,13,35,true,'right'),
      field('name',7,23,86,44,100,true,'right'),field('role',7,77,86,8,34,true,'right'),
      field('org',7,86,86,8,27,false,'right')],
    ['Georgia','silk',rule(38,24,24),rule(38,69,24),logo(5,6),
      field('event',19,8,62,12,38,false,'center'),field('number',82,6,14,11,23,false,'right'),
      field('name',14,26,72,41,89,true,'center'),field('role',10,73,80,10,36,true,'center'),
      field('org',10,84,80,9,28,false,'center')],
    ['Courier New','linen',rule(6,6,88,1.5),rule(6,91,88,1.5),logo(86,10),
      field('number',6,10,23,11,34,true),field('event',30,10,55,11,29),
      field('name',6,25,88,40,101,true),field('role',6,69,88,9,33,true),field('org',6,79,88,8,28)],
    ['Arial','metal',rule(6,7,.7,86),logo(84,79),
      field('event',11,6,58,11,31),field('number',70,6,23,11,32,false,'right'),
      field('name',11,22,83,44,112,true),field('role',11,71,69,11,42,true),
      field('org',11,83,69,9,32)]
  ][id]
  return {colors:[...colors],font,elements,finish}
}
export function fresh(){
  return {title:'Дизайн-конференция',event:'Форма 2026',people:[{name:'Алиса Мирова',role:'Спикер',org:'Студия «Линия»'}],width:90,height:60,logo:'',preset:0,design:layout()}
}
export const hex=/^#[0-9a-f]{6}$/i
const keys=(x,names)=>x && typeof x==='object' && !Array.isArray(x) && Object.keys(x).length===names.length && names.every(n=>Object.hasOwn(x,n))
const str=(v,max=100)=>typeof v==='string' && v.length<=max && !/[\u0000-\u001f\ufffe\uffff]/.test(v) && v.isWellFormed()
const range=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max
export const fonts=['Arial','Georgia','Verdana','Courier New']
export function validDesign(d){
  return (keys(d,['colors','font','elements']) ||
    (keys(d,['colors','font','elements','finish']) && typeof d.finish==='string'&&Object.hasOwn(finishes,d.finish))) && Array.isArray(d.colors)&&d.colors.length===3&&d.colors.every(c=>typeof c==='string'&&hex.test(c))&&fonts.includes(d.font)
    &&Array.isArray(d.elements)&&range(d.elements.length,1,24)&&d.elements.some(e=>e?.kind==='name')&&d.elements.every(e=>
      keys(e,Object.keys(item('text'))) && Object.hasOwn(labels,e.kind)&&typeof e.kind==='string'&&range(e.x,0,99.5)&&range(e.y,0,99.5)&&range(e.w,0.5,100-e.x+1e-8)&&range(e.h,0.5,100-e.y+1e-8)&&
      [0,1,2].includes(e.color)&&range(e.size,8,180)&&str(e.text)&&typeof e.bold==='boolean'&&['left','center','right'].includes(e.align))
}
export function validProject(p){
  return keys(p,Object.keys(fresh()))&&str(p.title,64)&&str(p.event)&&typeof p.logo==='string'&&(!p.logo || (p.logo.length<500000 && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(p.logo)))&&
  [p.width,p.height].every(n=>Number.isInteger(n)&&range(n,40,180))&&Array.isArray(p.people)&&range(p.people.length,1,500)&&p.people.every(a=>keys(a,fields)&&fields.every(f=>str(a[f])))&&
  validDesign(p.design)&&Number.isInteger(p.preset)&&range(p.preset,-1,5)&&
  (p.preset===-1||JSON.stringify(p.design)===JSON.stringify((p.design.finish?layout:legacyLayout)(p.preset,p.design.colors)))
}
export function sheet(w,h){
  const cols=Math.floor(192/(w+2)),rows=Math.floor(279/(h+2))
  return {cols,rows,count:cols*rows,left:(210-cols*(w+2)+2)/2,top:(297-rows*(h+2)+2)/2}
}
export function parseCSV(source){
  if(source.length>524288)throw Error('CSV больше 512 КБ')
  const lines=source.replace(/^\uFEFF/,'').split(/\r\n?|\n/)
  const first=lines.shift()
  const sep=first.includes(';')?';':','
  const split=line=>{
    const result=[]
    let v='',q=false,end=false
    for(let i=0;i<line.length;i++){
      const c=line[i]
      if(q){
        if(c!=='"')v+=c
        else if(line[i+1]==='"'){v+=c;i++}
        else{q=false;end=true}
      }else if(c===sep){result.push(v.trim());v='';end=false}
      else if(c==='"'&&!v.trim()&&!end){v='';q=true}
      else if(c==='"'||(end&&c.trim()))return null
      else v+=c
    }
    return q?null:[...result,v.trim()]
  }
  const headers=split(first)?.map(s=>s.toLowerCase())||[]
  const positions=[['имя','фио','name'],['должность','роль','role','position'],['организация','org','organization','company']].map(a=>headers.findIndex(h=>a.includes(h)))
  if(positions[0]<0||positions[1]<0||headers.length!==new Set(headers).size)throw Error('Нужны заголовки «имя» и «должность». «Организация» необязательна. Проверьте кодировку и повторы.')
  const rows=[],errors=[]
  lines.forEach((line,i)=>{
    if(!line.trim())return
    if(rows.length+errors.length>=500)throw Error('Максимум 500 строк')
    const values=split(line)
    const cells=positions.map(index=>values?.[index]||'')
    const issue=!values?'Проверьте кавычки':values.length!==headers.length?'Число столбцов':!cells[0]?'Нет имени':cells.some(c=>!str(c))?'До 100 символов без управляющих знаков':''
    if(issue)errors.push('Строка '+(i+2)+' · '+issue)
    else rows.push(Object.fromEntries(fields.map((key,i)=>[key,cells[i]])))
  })
  if(!rows.length&&!errors.length)throw Error('Нет строк с данными')
  return {rows,errors}
}
