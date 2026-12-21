export const tiers={
 flow:{name:'流畅',start:1320,min:960,max:1536,ssr:.57,steps:22,fogScale:.38,fogMax:480,slices:24,fogHz:25},
 balanced:{name:'均衡',start:1664,min:1200,max:2048,ssr:.72,steps:34,fogScale:.46,fogMax:660,slices:32,fogHz:30},
 ultra:{name:'极致画质',start:4096,min:4096,max:4096,ssr:1,steps:60,fogScale:.58,fogMax:1080,slices:42,fogHz:60},
 ray:{name:'光线追踪',start:4096,min:4096,max:4096,ssr:1,steps:60,fogScale:.58,fogMax:1080,slices:42,fogHz:60}
}
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0
const p95=a=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1]||0
export function monitor(r,triangles){
 const panel=document.querySelector('#meters'),button=document.querySelector('#showStats')
 const gl=r.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
 const pending=[],samples=[],hands=[]
 let last=0,updated=0,backend='',ms=0,query,seq=0,gpu=0,draws=0,dt=0
 r.info.autoReset=false
 function toggle(){
  panel.hidden=!panel.hidden
  button.setAttribute('aria-pressed',!panel.hidden)
  updated=0
 }
 button.onclick=toggle
 window.addEventListener('keydown',e=>{if(e.code==='KeyP'&&!e.repeat&&!e.ctrlKey&&!e.metaKey)toggle()})
 function begin(){
  r.info.reset()
  if(!ext)return
  if(!pending.length&&seq%5!==4){seq++;return}
  if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
   for(const q of pending)gl.deleteQuery(q)
   pending.length=0;gpu=0
  }
  while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
   const q=pending.shift()
   const value=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6
   gpu=gpu ? .78*gpu+.22*value : value
   gl.deleteQuery(q)
  }
  if(++seq%5===0&&pending.length<5){
   query=gl.createQuery()
   gl.beginQuery(ext.TIME_ELAPSED_EXT,query)
  }
 }
 function end(){
  if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(query);query=null}
  draws=r.info.render.calls
  const now=performance.now()
  if(last){dt=now-last;samples.push([now,dt])}
  last=now
  return dt
 }
 function refresh(now,profile,auto){
  if(now-updated<400)return
  updated=now
  while(samples.length&&samples[0][0]<now-5000)samples.shift()
  while(hands.length&&hands[0]<now-2000)hands.shift()
  if(panel.hidden)return
  const frames=samples.map(x=>x[1]),recent=samples.filter(x=>x[0]>now-1000)
  const hz=hands.length>1?(hands.length-1)*1000/(hands.at(-1)-hands[0]):0
  const active=now-last<400
  panel.textContent=[
   profile.name+(auto?' · 自适应':''),r.domElement.width+' × '+r.domElement.height+' 内部像素',
   'FPS  '+(active&&recent.length?(1000/avg(recent.map(x=>x[1]))).toFixed(1):'0')+'    5秒均值  '+(avg(frames)?(1000/avg(frames)).toFixed(1):'—'),
   '帧间隔  '+(active?dt.toFixed(1):'—')+'    P95  '+p95(frames).toFixed(1)+' ms',
   'GPU  '+(active&&gpu?gpu.toFixed(2)+' ms':'—')+'    Draw Calls  '+(active?draws:0),
   '主体  '+triangles.toLocaleString()+' 面',
   '手势  '+(backend?hz.toFixed(1)+' Hz · '+ms.toFixed(1)+' ms':'未开启'),
   backend
  ].filter(Boolean).join('\n')
 }
 return {begin,end,refresh,get gpu(){return gpu},
  reset(){samples.length=0;last=dt=gpu=0;updated=0},
  hand(cost,type){ms=cost;backend=type;hands.push(performance.now())},
  handOff(){hands.length=0;backend='';ms=0}}
}

