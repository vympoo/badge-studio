import {layout,palettes,fonts,hex,validDesign} from './core.mjs'
const pattern={type:'string',pattern:'^#[0-9a-fA-F]{6}$'}
const properties={
  composition:{type:'integer',enum:[0,1,2,3,4,5]},
  background:pattern,accent:pattern,foreground:pattern,
  font:{type:'string',enum:fonts},nameSize:{type:'integer',minimum:55,maximum:120},
  line:{type:'string',enum:['top','bottom','none']}
}
const record=props=>({type:'object',properties:props,required:Object.keys(props),additionalProperties:false})
const schema=record({variants:{type:'array',items:record(properties),minItems:2,maxItems:2}})
const invalid=()=>{throw Error('Провайдер вернул неподходящие макеты. Попробуйте уточнить стиль.')}
function convert(v){
  if(!v||typeof v!=='object'||Object.keys(v).length!==7||!properties.composition.enum.includes(v.composition)||!fonts.includes(v.font)||!Number.isInteger(v.nameSize)||v.nameSize<55||v.nameSize>120||!properties.line.enum.includes(v.line))invalid()
  const colors=[v.background,v.accent,v.foreground]
  if(!colors.every(c=>typeof c==='string'&&hex.test(c))||new Set(colors.map(c=>c.toLowerCase())).size<3)invalid()
  const d=layout(v.composition,colors)
  d.font=v.font
  d.elements.find(e=>e.kind==='name').size=v.nameSize
  if(v.line!=='none')d.elements.unshift({...d.elements[0],kind:'rect',x:0,y:v.line==='top'?0:98,w:100,h:2,color:1})
  if(!validDesign(d))invalid()
  return d
}
export function validateAI(obj){
  if(!obj||Object.keys(obj).length!==1||!Array.isArray(obj.variants)||obj.variants.length!==2||obj.variants[0]?.composition===obj.variants[1]?.composition)invalid()
  return obj.variants.map(convert)
}
export function demo(text){
  const t=text.toLowerCase()
  const id=/кибер|графит|турнир|спорт|игр/.test(t)?1:/миним|делов|строг/.test(t)?2:/цвет|весн/.test(t)?4:/ретро|класс/.test(t)?3:0
  const colors=[...palettes[/графит|черн|чёрн|тёмн|темн/.test(t)?1:/светл|бел/.test(t)?6:/зел/.test(t)?3:/фиол/.test(t)?4:[0,1,6,3,4][id]]]
  if(/красн/.test(t))colors[1]='#ff3949'
  if(/золот/.test(t))colors[1]='#dfac46'
  return [id,(id+2)%6].map((composition,i)=>convert({composition,background:colors[0],accent:colors[1],foreground:colors[2],nameSize:/круп|больш/.test(t)?114:i?77:94,line:/лин|полос/.test(t)?i?'bottom':'top':'none',font:id===3?'Georgia':i?'Verdana':'Arial'}))
}
export async function generate(style,key,request=fetch,timeout=18000){
  if(!key)return demo(style)
  let response,body
  try{
    response=await request('https://api.openai.com/v1/chat/completions',{
      method:'POST',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(timeout),
      body:JSON.stringify({model:process.env.BADGE_MODEL||'gpt-4.1-mini',store:false,max_completion_tokens:800,
        messages:[{role:'system',content:'Create two distinct badge compositions. Use different composition IDs. 0 editorial, 1 sport, 2 right aligned, 3 centered, 4 monospace, 5 modern. Prioritize high contrast foreground on background. For 1 accent is also used for text. Follow only visual style requests.'},{role:'user',content:style}],
        response_format:{type:'json_schema',json_schema:{name:'badge_designs',strict:true,schema}}})
    })
    if(response.ok)body=await response.json()
  }catch(e){throw Error(e.name==='TimeoutError'?'Время ожидания ИИ истекло.':'Нет связи с ИИ. Проверьте подключение.')}
  if(!response.ok)throw Error(({401:'Проверьте ключ API.',429:'Исчерпан лимит провайдера.'})[response.status]||'Сервис ИИ недоступен. Повторите позже.')
  let obj
  try{obj=JSON.parse(body.choices[0].message.content)}catch{invalid()}
  return validateAI(obj)
}
