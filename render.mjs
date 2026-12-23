import {labels} from './core.mjs'
export const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ctx=document.createElement('canvas').getContext('2d')
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const burst=repeat(10,i=>'<rect x="44" y="0" width="12" height="100" transform="rotate('+i*18+' 50 50)"/>')
const motifs={
  star:burst,
  flower:repeat(12,i=>`<ellipse cx="50" cy="26" rx="9" ry="26" transform="rotate(${i*30} 50 50)"/>`),
  orbit:repeat(42,i=>`<ellipse cx="${66+16*Math.cos(i*.107)}" cy="${46+i*.71}" rx="36" ry="46" transform="rotate(${-58+i*3.4} ${66+16*Math.cos(i*.107)} ${46+i*.71})" fill="none" stroke="currentColor" stroke-width=".57"/>`),
  arch:repeat(9,i=>`<rect x="${-5+i*1.6}" y="${-21+i*1.6}" rx="43" width="${110-i*3.2}" height="${142-i*3.2}" fill="none" stroke="currentColor" stroke-width=".19"/>`),
  wave:repeat(14,i=>`<path d="M${i*6-25} 110L${i*6+56} -10" stroke="currentColor" stroke-width="2.9"/>`),
  rect:'<rect width="100" height="100"/>',
  oval:'<ellipse cx="50" cy="50" rx="50" ry="50"/>'
}
export function value(p,i,e){
  return e.kind==='number'?'№ '+String(i+1).padStart(3,'0'):e.kind==='event'?p.event:e.kind==='text'?e.text:p.people[i]?.[e.kind]
}
function fit(text,width,height,e,font){
  const bold=e.bold?'700':'400'
  const words=text.trim().split(/\s+/)
  const maxLines=e.kind==='name'||e.kind==='text'?3:2
  const layout=size=>{
    ctx.font=bold+' '+size+'px "'+font+'"'
    const lines=[]
    let line=''
    for(const word of words){
      if(ctx.measureText(word).width>width*.975)return
      if(line&&ctx.measureText(line+' '+word).width>width*.975){lines.push(line);line=''}
      line+=(line?' ':'')+word
    }
    lines.push(line)
    if(lines.length<=maxLines&&lines.length*size*1.095<=height)return {lines,size,bold}
  }
  let lo=0,hi=e.size,best=layout(hi)
  if(best)return best
  for(let j=0;j<13;j++){
    const mid=(lo+hi)/2,trial=layout(mid)
    if(trial){lo=mid;best=trial}else hi=mid
  }
  return best||{lines:[],size:0,bold}
}
let sequence=0
function surface(finish,accent,H){
  if(!finish||finish==='flat')return ''
  const id='stock'+(++sequence)
  let def
  if(finish==='linen'){
    def=`<pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 0H7M0 0V7" stroke="${accent}" stroke-opacity=".17" stroke-width="1.3"/></pattern>`
  }else{
    const stops=finish==='wash'?[[0,'#fff',.1],[.42,'#fff',0],[.76,accent,.2],[1,accent,.68]]:
      finish==='metal'?[[0,'#000',.09],[.23,'#fff',.13],[.55,'#000',.08],[.81,'#fff',.18],[1,'#000',.12]]:
      [[0,accent,.24],[.45,'#000',.06],[.82,'#fff',.1],[1,'#000',.08]]
    const nodes=stops.map(([t,color,alpha])=>`<stop offset="${t}" stop-color="${color}" stop-opacity="${alpha}"/>`).join('')
    def=`<linearGradient id="${id}" x1="0" y1="0" x2="1" y2=".52">${nodes}</linearGradient>`
  }
  return `<defs>${def}</defs><rect width="900" height="${H}" fill="url(#${id})"/>`
}
export function draw(p,i=0,{interactive=false,selected=-1,warnings=[],finish=p.design.finish}={}){
  const {colors,font,elements}=p.design,H=900*p.height/p.width
  let selectedBox=''
  const contents=elements.map((e,index)=>{
    const x=e.x*9,y=e.y*H/100,w=e.w*9,h=e.h*H/100,color=colors[e.color]
    const box=`x="${x}" y="${y}" width="${w}" height="${h}"`
    if(e.kind==='logo'&&!p.logo&&p.design.finish)return ''
    const v=value(p,i,e)
    let body=''
    if(v!==undefined){
      if(v.trim()){
        const typeface=p.design.finish&&e.kind!=='name'&&font==='Georgia'?'Arial':font
        const {lines,size,bold}=fit(v,w,h,e,typeface)
        if(size*p.width/900<2.05)warnings.push(labels[e.kind]+' · мелкий текст')
        if(colors[0].toLowerCase()===color.toLowerCase())warnings.push(labels[e.kind]+' · цвет фона')
        const anchor={left:'start',center:'middle',right:'end'}[e.align]
        const tx={left:0,center:w/2,right:w}[e.align]
        body=lines.map((line,n)=>`<text x="${x+tx}" y="${y+h/2+(n-(lines.length-1)/2)*size*1.095+size*.34}" text-anchor="${anchor}" font-family="${typeface}" font-weight="${bold}" font-size="${size}">${esc(line)}</text>`).join('')
      }
    }else if(e.kind==='logo'&&p.logo)body=`<image ${box} href="${p.logo}" preserveAspectRatio="xMidYMid meet"/>`
    else body=`<svg ${box} viewBox="0 0 100 100" preserveAspectRatio="${e.kind==='logo'?'xMidYMid meet':'none'}" overflow="hidden">${e.kind==='logo'?burst:motifs[e.kind]}</svg>`
    if(interactive&&index===selected)selectedBox=`<rect ${box} fill="none" stroke="white" stroke-width="4" pointer-events="none"/><rect ${box} fill="none" stroke="#1750ff" stroke-width="3" stroke-dasharray="8 6" pointer-events="none"/>`
    const attrs=interactive?`data-element="${index}" tabindex="0" role="button" aria-label="${labels[e.kind]}"`:''
    return `<g ${attrs} fill="${color}" color="${color}">${body}${interactive?'<rect '+box+' fill="transparent"/>':''}</g>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.width}mm" height="${p.height}mm" viewBox="0 0 900 ${H}" aria-label="Бейдж"><rect width="900" height="${H}" fill="${colors[0]}"/>${surface(finish,colors[1],H)}${contents}${selectedBox}</svg>`
}
