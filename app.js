import {interfaceControls} from './interface.js'
import {breakup} from './particles.js'
import {monitor,tiers} from './monitor.js'
import {realtime} from './floor.js'
import {initHands} from './hands6.js'
import {swarm} from './flies.js'
import {effects} from './air.js'
import * as T from 'three'
import {OrbitControls} from './vendor/OrbitControls.js'
import {createBody} from './body.js'
import {loadVolume,bake,screen} from './maps.js'
import {meshVertex,meshFragment,floorBake,composite} from './studio.js'

async function start(){
 const r=new T.WebGLRenderer({powerPreference:'high-performance'})
 if(!r.capabilities.isWebGL2||r.capabilities.maxTextureSize<4096)throw Error('需要 WebGL2 和 4096 纹理支持')
 document.body.append(r.domElement)
 const camera=new T.PerspectiveCamera(32,1,.04,55)
 const controls=new OrbitControls(camera,r.domElement)
 controls.target.y=.86
 controls.enablePan=false
 controls.maxPolarAngle=Math.PI*.5-.027
 controls.minDistance=1.88
 const [mesh,volume]=await Promise.all([createBody(),loadVolume()])
 const {pigment,relief}=bake(r)
 const progress={value:0}
 const settings={light:{value:1},gas:{value:1},beam:{value:1},flies:{value:6},exposure:{value:1},reflections:{value:true}}
 const lighting=shader=>'uniform float mainLight;\n'+shader.replace('vec3(2.12,2.08,2.04)*lit','vec3(2.12,2.08,2.04)*lit*mainLight').replace('wet*lit*.47','wet*lit*.47*mainLight')
 const uniforms={mainLight:settings.light,reflections:settings.reflections,progress,...volume,pigment:{value:pigment.texture},relief:{value:relief.texture}}
 mesh.material.dispose()
 mesh.material=new T.ShaderMaterial({uniforms,vertexShader:meshVertex,fragmentShader:'uniform float progress;'+lighting(meshFragment).replace('float lod=max', 'if(progress>0.&&progress>.36*(1.-wp.y/2.15)+.045*fract(sin(dot(floor(wp*55.),vec3(17.,31.,7.)))*1645.))discard; float lod=max')})
 const scene=new T.Scene()
 scene.add(mesh)
 const shade=new T.WebGLRenderTarget(768,768,{depthBuffer:false})
 const pass=screen(floorBake,uniforms)
 r.setRenderTarget(shade)
 r.render(pass,camera)
 r.setRenderTarget(null)
 pass.geometry.dispose();pass.material.dispose()
 const rt=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)})
 const args={...uniforms,beauty:{value:rt.texture},depthTex:{value:rt.depthTexture},shade:{value:shade.texture},
  invProj:{value:camera.projectionMatrixInverse},world:{value:camera.matrixWorld},vp:{value:new T.Matrix4()},
  viewport:{value:new T.Vector2()},traced:{value:false},mirror:{value:true}}
 const stats=monitor(r,mesh.geometry.index.count/3)
 const fast=realtime(r,camera,args)
 const fx=effects(r,camera,mesh,swarm(mesh),rt.depthTexture,settings)
 const depthOnly=new T.MeshBasicMaterial({colorWrite:false})
 const output=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 const quality=document.querySelector('#quality'),motion=document.querySelector('#motion')
 const buttons=[...document.querySelectorAll('nav button')]
 const select=i=>buttons.forEach((b,k)=>b.setAttribute('aria-pressed',k===i))
 let profile,limit,auto,ray,dirty=true,base=null,paused=false,sample=0
 let frame=0,time=0,last=0,due=0,manual=false,anchor=null,target=null
 const pieces=breakup(scene,mesh,camera,r.domElement,progress,()=>{dirty=true})
 const orbit=new T.Spherical(),offset=new T.Vector3()
 // Allocate the accumulation pair only while ray mode is explicitly selected.
 function setQuality(){
  profile=tiers[quality.value]
  limit=profile.start;auto=profile.min!==profile.max
  if(ray){
   for(const b of ray.buffers)b.dispose()
   ray.quad.material.dispose();ray.quad.geometry.dispose();ray=null
  }
  args.traced.value=profile===tiers.ray
  if(args.traced.value){
   const buffers=Array.from({length:2},()=>new T.WebGLRenderTarget(1,1,{
    depthBuffer:false,type:r.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType
   }))
   const params={...args,iteration:{value:0},jitter:{value:new T.Vector2()},previous:{value:null}}
   ray={buffers,params,quad:screen(lighting(composite),params)}
  }
  stats.reset();resize()
 }
 let effectDirty=true
 function layout(){
  if(innerWidth>940&&innerHeight>580&&!document.getElementById('panel').hidden&&!document.body.classList.contains('clean')){
   camera.setViewOffset(innerWidth,innerHeight,Math.round(innerWidth*.108),0,innerWidth,innerHeight)
  }else camera.clearViewOffset()
  dirty=true
 }
 let history=[],since=0,good=0
 function resize(){
  const w=innerWidth,h=innerHeight
  const dpr=Math.min(devicePixelRatio,1.75,limit/Math.max(w,h))
  const W=Math.max(2,Math.round(w*dpr)),H=Math.max(2,Math.round(h*dpr))
  r.setSize(W,H,false)
  Object.assign(r.domElement.style,{width:'100vw',height:'100vh'})
  args.viewport.value.set(W,H)
  rt.setSize(W,H)
  output.setSize(W,H)
  if(ray)for(const b of ray.buffers)b.setSize(W,H)
  fast.resize(W,H,profile)
  fx.resize(W,H,profile)
  camera.aspect=w/h;layout()
  controls.maxDistance=Math.max(24,10*h/w)
  if(!manual&&!anchor){
   const index=buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true')
   if(index>=0)view(index)
  }
  dirty=true;history=[];since=performance.now();good=0
 }
 function adapt(now,dt){
  if(!auto||paused)return
  if(dt>0&&now-since>400)history.push(dt)
  if(now-since<2100||history.length<20)return
  const mean=history.reduce((s,v)=>s+v,0)/history.length
  const late=history.filter(v=>v>25).length/history.length
  history=[];since=now
  const max=Math.min(profile.max,Math.max(innerWidth,innerHeight)*Math.min(devicePixelRatio,1.75))
  let next=limit
  if(mean>19.2||late>.12||stats.gpu>16){
   good=0;next=Math.max(profile.min,Math.round(Math.min(limit,max)*.87))
  }else if(mean<17.3&&late<.035&&stats.gpu<11){
   if(++good>=3)next=Math.min(max,Math.round(limit*1.09))
  }else good=0
  if(max>=profile.min&&Math.abs(next-limit)>48&&Math.abs(next-Math.max(rt.width,rt.height))>40){
   limit=next;resize()
  }
 }
 function view(i){
  anchor=target=null
  const [x,y,z]=[[-.1,.44,1],[0,.077,1],[1,.077,0],[0,.077,-1],[0,1,.0001]][i]
  camera.position.set(x,y,z).setLength(Math.max(7.64,7.9/camera.aspect)).add(controls.target)
  controls.update();select(i);dirty=true
 }
 controls.addEventListener('change',()=>{select(-1);dirty=true})
 controls.addEventListener('start',()=>{manual=true;anchor=target=null})
 controls.addEventListener('end',()=>{manual=false})
 buttons.forEach((b,i)=>b.onclick=()=>view(i))
 r.domElement.ondblclick=()=>view(0)
 quality.onchange=setQuality
 function toggle(){
  paused=!paused;motion.textContent=paused?'继续':'暂停'
  motion.setAttribute('aria-pressed',paused)
  stats.reset();last=0
 }
 motion.onclick=toggle
 window.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!e.repeat&&e.target!==quality&&e.target.type!=='range'){e.preventDefault();toggle()}
 })
 initHands(pose=>{
  if(!pose||manual){anchor=target=null;return}
  if(pose.changed)pieces.gesture(pose)
  if(pose.changed)window.dispatchEvent(new CustomEvent('afterscent:gesture',{detail:{mode:pose.mode}}))
  if(pose.mode!=='SCATTER'){
   anchor=target=null
   if(pose.mode==='TREE'&&pose.changed)view(0)
   return
  }
  if(!anchor){
   orbit.setFromVector3(offset.copy(camera.position).sub(controls.target))
   anchor={...pose,theta:orbit.theta,phi:orbit.phi};return
  }
  const theta=anchor.theta-(pose.x-anchor.x)*Math.PI*.91
  const phi=T.MathUtils.clamp(anchor.phi-(pose.y-anchor.y)*1.34,.035,controls.maxPolarAngle)
  if(Math.abs(theta-(target?.theta??orbit.theta))<.012&&Math.abs(phi-(target?.phi??orbit.phi))<.01)return
  target={theta,phi}
 },stats)
 function smooth(dt){
  if(!target||manual)return
  const a=1-Math.exp(-dt/48)
  orbit.theta+=(target.theta-orbit.theta)*a
  orbit.phi+=(target.phi-orbit.phi)*a
  if(Math.abs(orbit.theta-target.theta)+Math.abs(orbit.phi-target.phi)<.001){
   Object.assign(orbit,target);target=null
  }
  camera.position.copy(controls.target).add(offset.setFromSpherical(orbit))
  controls.update()
 }
 function renderBase(){
  camera.updateMatrixWorld()
  args.vp.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  scene.overrideMaterial=ray&&!progress.value?depthOnly:null
  r.setRenderTarget(rt);r.render(scene,camera);r.setRenderTarget(null)
  if(!ray||progress.value){
   fast.render(output);base=output.texture
   r.domElement.dataset.samples=0
  }else sample=0
 }
 function accumulate(){
  const {params,buffers,quad}=ray
  const i=sample++
  params.iteration.value=i
  params.jitter.value.set((.5+i*.754877666)%1-.5,(.5+i*.569840296)%1-.5)
  params.previous.value=buffers[1-i%2].texture
  r.setRenderTarget(buffers[i%2]);r.render(quad,camera);r.setRenderTarget(null)
  base=buffers[i%2].texture;r.domElement.dataset.samples=sample
 }
 function tick(now){
  if(document.hidden)return
  frame=requestAnimationFrame(tick)
  if(!document.getElementById('album').hidden||now+.3<due)return
  const step=1000/60
  due=due===0||now-due>step?now+step:due+step
  const dt=last?Math.min(80,now-last):step
  last=now
  smooth(dt)
  if(!paused)time+=dt/1000
  if(pieces.animate(dt,time,paused))dirty=true
  const trace=ray&&progress.value===0
  if(!paused||dirty||effectDirty||(trace&&sample<16)){
   stats.begin()
   if(dirty)renderBase()
   if(trace&&sample<16)accumulate()
   fx.paint(base,time,dirty||effectDirty);effectDirty=false
   dirty=false
   adapt(now,stats.end())
  }
  stats.refresh(performance.now(),ray&&progress.value?{name:"粒子 · 实时"}:profile,auto)
 }
 window.addEventListener('resize',resize)
 document.addEventListener('visibilitychange',()=>{
  cancelAnimationFrame(frame);last=due=0
  if(!document.hidden){stats.reset();dirty=true;frame=requestAnimationFrame(tick)}
 })
 interfaceControls(settings,key=>{
  if(key==='light'||key==='reflections')dirty=true
  else effectDirty=true
 },layout)
 r.domElement.addEventListener('webglcontextlost',e=>{
  e.preventDefault();cancelAnimationFrame(frame)
  const notice=document.getElementById('notice')
  notice.textContent='图形设备已中断，请刷新页面重新加载。';notice.hidden=false
 })
 setQuality();view(0);frame=requestAnimationFrame(tick)
 document.querySelector('output').remove()
}
start().catch(e=>{document.querySelector('output').textContent=e.message;console.error(e)})



