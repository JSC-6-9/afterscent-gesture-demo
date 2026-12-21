import * as T from 'three'
const clamp=x=>Math.max(0,Math.min(1,x))
const ease=x=>x*x*(3-2*x)

// Stratified sampling of the actual triangle area. Stable rest positions let
// the animation reverse without regenerating the cloud or losing a fragment.
function fragments(mesh,progress){
 const geo=mesh.geometry,idx=geo.index.array,{position,color}=geo.attributes
 const a=new T.Vector3(),b=a.clone(),c=a.clone()
 const area=new Float64Array(idx.length/3)
 let total=0,seed=5031
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 for(let i=0;i<idx.length;i+=3){
  a.fromBufferAttribute(position,idx[i])
  b.fromBufferAttribute(position,idx[i+1]).sub(a)
  c.fromBufferAttribute(position,idx[i+2]).sub(a)
  area[i/3]=total+=b.cross(c).length()
 }
 const count=36000,rest=new Float32Array(count*3),tint=new Float32Array(count*3),dest=new Float32Array(count*4)
 for(let i=0,k=0;i<count;i++){
  const q=(i+random())/count*total
  while(area[k]<q)k++
  const u=Math.sqrt(random()),v=random()
  for(const [j,w] of [[0,1-u],[1,u*(1-v)],[2,u*v]]){
   const vertex=idx[3*k+j]
   for(let m=0;m<3;m++){
    rest[3*i+m]+=position.array[3*vertex+m]*w
    tint[3*i+m]+=color.array[3*vertex+m]*w
   }
  }
  const angle=random()*Math.PI*2,h=random()*2-1
  const r=(.32+.68*Math.pow(random(),.46))*Math.sqrt(1-h*h)
  dest.set([2.64*r*Math.cos(angle),1.25+1.19*h,2.64*r*Math.sin(angle),random()],4*i)
 }
 const g=new T.BufferGeometry()
 for(const [name,data,n] of [['position',rest,3],['pigment',tint,3],['to',dest,4]])g.setAttribute(name,new T.BufferAttribute(data,n))
 const mat=new T.ShaderMaterial({
  uniforms:{progress,clock:{value:0},pixels:{value:1}},
  vertexShader:`
   attribute vec4 to;
   attribute vec3 pigment;
   uniform float progress,clock,pixels;
   varying vec3 shade;
   void main(){
    float id=to.w;
    float t=smoothstep(0.,.59,progress-.36*(1.-position.y/2.15)-.045*id);
    vec3 p=mix(position,to.xyz,t);
    float w=sin(3.14159*t);
    p.y+=w*(.35+.62*id)+.055*t*sin(clock*1.5+id*44.);
    float angle=w*(.6+id)+t*.06*sin(clock*.73+id*9.);
    p.xz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.xz;
    vec4 view=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*view;
    float radius=mix(.015,.0026+.0059*id,t);
    if(t<.0001)gl_Position=vec4(2.,2.,2.,1.);
    gl_PointSize=clamp(radius*pixels*projectionMatrix[1][1]/max(.1,-view.z),1.,48.);
    shade=mix(pigment*1.35+vec3(.019,.005,.002),vec3(.81,.407,.094),smoothstep(.86,1.,id)*(.55+.45*t));
    shade*=.86+.24*sin(clock*2.+id*160.);
   }`,
  fragmentShader:`
   varying vec3 shade;
   void main(){
    vec2 p=gl_PointCoord*2.-1.;
    float z=1.-dot(p,p);
    if(z<0.)discard;
    vec3 n=vec3(p,sqrt(z));
    float d=max(0.,dot(n,normalize(vec3(-.46,-.64,.85))));
    gl_FragColor=vec4(shade*(.39+.88*d)+vec3(.38,.29,.19)*pow(d,14.),1.);
   }`
 })
 const points=new T.Points(g,mat)
 points.frustumCulled=false;points.visible=false
 return points
}

export function breakup(scene,mesh,camera,canvas,progress,invalidate){
 const dust=fragments(mesh,progress)
 scene.add(dust)
 const cards=[],picker=document.querySelector('#files'),album=document.querySelector('#album')
 const preview=document.querySelector('#photo'),label=document.querySelector('#counter')
 const button=document.querySelector('#breakup'),hint=document.querySelector('#notice')
 let expanded=false,selected=-1,pointer,timeout,busy=false
 function say(text){
  clearTimeout(timeout);hint.textContent=text;hint.hidden=false
  timeout=setTimeout(()=>hint.hidden=true,3200)
 }
 function close(){album.hidden=true;preview.removeAttribute('src');selected=-1}
 function set(value){
  close();expanded=value
  button.textContent=value?'聚合':'分解'
  button.setAttribute('aria-pressed',value)
  invalidate()
 }
 function show(i){
  if(!cards.length){say('请先添加本地照片');return}
  if(!expanded)set(true)
  selected=(i+cards.length)%cards.length
  preview.src=cards[selected].url
  label.textContent=(selected+1)+' / '+cards.length
  album.hidden=false
 }
 function focus(x=0,y=0){
  if(!cards.length){say('请先添加本地照片');return}
  let nearest=0,best=Infinity
  cards.forEach(({sprite},i)=>{
   const p=sprite.position.clone().project(camera)
   if(p.z<0||p.z>1)return
   const d=((p.x-x)*camera.aspect)**2+(p.y+y)**2
   if(d<best){best=d;nearest=i}
  })
  show(nearest)
 }
 function updateCount(){
  document.querySelector('#add').textContent='添加照片'+(cards.length?' · '+cards.length:'')
 }
 async function upload(){
  if(busy)return
  const files=Array.from(picker.files)
  picker.value=''
  if(!files.length)return
  busy=true
  const add=document.querySelector('#add')
  add.disabled=true
  let added=0
  for(const file of files){
   if(cards.length>=120)break
   if(!file.type.startsWith('image/')||file.type==='image/svg+xml')continue
   let bitmap
   try{
    bitmap=await createImageBitmap(file)
    const s=320/Math.max(bitmap.width,bitmap.height)
    const w=Math.max(1,Math.round(bitmap.width*s)),h=Math.max(1,Math.round(bitmap.height*s))
    const tile=document.createElement('canvas')
    tile.width=w+16;tile.height=h+24
    const ctx=tile.getContext('2d')
    ctx.fillStyle='#795533';ctx.fillRect(0,0,tile.width,tile.height)
    ctx.fillStyle='#fff8e9';ctx.fillRect(2,2,w+12,h+20)
    ctx.drawImage(bitmap,8,8,w,h)
    const map=new T.CanvasTexture(tile);map.colorSpace=T.SRGBColorSpace
    const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:false,depthTest:true,depthFunc:T.AlwaysDepth,depthWrite:true}))
    map.generateMipmaps=false;map.minFilter=T.LinearFilter
    sprite.visible=false; sprite.renderOrder=10
    scene.add(sprite)
    cards.push({sprite,url:URL.createObjectURL(file),w:tile.width/336,h:tile.height/336})
    added++
   }catch{}finally{bitmap?.close()}
  }
  busy=false;add.disabled=false;updateCount()
  if(added)set(true)
  if(added<files.length)say('已添加 '+added+' 张，其余无法读取或超过 120 张上限')
 }
 picker.onchange=upload
 document.querySelector('#add').onclick=()=>picker.click()
 button.onclick=()=>set(!expanded)
 document.querySelector('#previous').onclick=()=>show(selected-1)
 document.querySelector('#next').onclick=()=>show(selected+1)
 document.querySelector('#dismiss').onclick=close
 document.querySelector('#remove').onclick=()=>{
  const [item]=cards.splice(selected,1)
  scene.remove(item.sprite);item.sprite.material.map.dispose();item.sprite.material.dispose()
  URL.revokeObjectURL(item.url);updateCount();invalidate()
  if(cards.length)show(selected);else close()
 }
 album.onclick=e=>{if(e.target===album)close()}
 const pick=new T.Raycaster()
 canvas.addEventListener('pointerdown',e=>pointer=[e.clientX,e.clientY])
 canvas.addEventListener('pointerup',e=>{
  if(!pointer||progress.value<.65||Math.hypot(e.clientX-pointer[0],e.clientY-pointer[1])>5)return
  pick.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),camera)
  const hit=pick.intersectObjects(cards.map(c=>c.sprite),false)[0]
  if(hit)show(cards.findIndex(c=>c.sprite===hit.object))
 })
 window.addEventListener('keydown',e=>{
  if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.target===picker)return
  if(e.code==='KeyS')set(true)
  if(e.code==='KeyT')set(false)
  if(e.key==='Escape')close()
  if(!album.hidden&&e.key==='ArrowLeft')show(selected-1)
  if(!album.hidden&&e.key==='ArrowRight')show(selected+1)
 })
 function gesture(pose){
  if(pose.mode==='FOCUS')focus(pose.x,pose.y)
  else if(expanded!==(pose.mode==='SCATTER')||!album.hidden)set(pose.mode==='SCATTER')
 }
 function animate(dt,time,paused){
  const old=progress.value
  if(paused&&old===(expanded?1:0)&&!cards.length)return false
  const t=progress.value=clamp(old+(expanded?1:-1)*dt/1460)
  if(!old&&!t)return false
  mesh.visible=t<.405
  dust.visible=t>0
  const u=dust.material.uniforms
  u.clock.value=time;u.pixels.value=canvas.height
  dust.renderOrder=1
  const n=cards.length
  const grow=ease(clamp((t-.24)/.76))
  const size=(n<7?.81:Math.max(.33,1.96/Math.sqrt(n)))*grow
  if(!grow&&old===0)return true
  cards.forEach(({sprite,w,h},i)=>{
   sprite.visible=grow>0
   const a=(n<=3?(i-(n-1)*.5)*.89:i*2.39996323)+.29*Math.sin(time*.24)
   const y=n<=3?1.32:n<7?1.28+.74*Math.sin(i*3.96):.48+1.93*((i+.5)/n)
   const r=n<=3?1.53:n<7?1.95:2.24+.28*Math.sin(i*3.31)
   sprite.position.set(Math.sin(a)*r*grow,.9+(y-.9)*grow,Math.cos(a)*r*grow)
   sprite.renderOrder=10-Math.min(8,sprite.position.distanceTo(camera.position)*.15)
   sprite.scale.set(w*size,h*size,1)
  })
  return old!==t||!paused
 }
 window.addEventListener('pagehide',event=>{
  if(event.persisted)return
  for(const item of cards){
   item.sprite.material.map.dispose()
   item.sprite.material.dispose()
   URL.revokeObjectURL(item.url)
  }
  dust.geometry.dispose();dust.material.dispose()
 })
 return {animate,gesture}
}



