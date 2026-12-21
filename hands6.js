// Adapted from the original project's gestures.js (see vendor/vision/NOTICE.txt).
export function classify(lm){
 if(!lm||lm.length<21)return null
 const distance=(a,b)=>Math.hypot(lm[a].x-lm[b].x,lm[a].y-lm[b].y)
 const size=distance(0,9)
 if(!(size>=.02))return null
 const extension=[8,12,16,20].reduce((sum,i)=>sum+distance(i,0),0)/(4*size)
 const pinch=distance(4,8)/size
 const mode=extension<1.5?'TREE':pinch<.35?'FOCUS':extension>1.7?'SCATTER':null
 return {mode,x:1-2*lm[9].x,y:2*lm[9].y-1,extension,pinch}
}

export function tracker(){
 let mode=null,candidate=null,count=0,x=0,y=0
 function reset(){mode=candidate=null;count=0}
 function next(lm){
  const raw=classify(lm)
  if(!raw?.mode){reset();return null}
  if(candidate!==raw.mode){candidate=raw.mode;count=0}
  if(++count<3)return null
  const changed=mode!==candidate
  mode=candidate
  x=changed?raw.x:x+.72*(raw.x-x)
  y=changed?raw.y:y+.72*(raw.y-y)
  return {mode,x,y,changed}
 }
 return {next,reset}
}
const names={TREE:'握拳 · 聚合',FOCUS:'捏合 · 选择照片',SCATTER:'张手 · 分解并旋转'}
const paths=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]
function skeleton(ctx,lm){
 ctx.clearRect(0,0,320,240)
 if(!lm)return
 ctx.strokeStyle='#e9ffb8';ctx.lineWidth=2;ctx.beginPath()
 for(const path of paths){
  path.forEach((id,i)=>ctx[i?'lineTo':'moveTo'](320*lm[id].x,240*lm[id].y))
 }
 ctx.stroke()
 for(const p of lm){
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(320*p.x,240*p.y,3,0,2*Math.PI);ctx.fill()
 }
}
const root=new URL('./vendor/vision/',import.meta.url)
async function model(){
 const {FilesetResolver,HandLandmarker}=await import('./vendor/vision/vision_bundle.mjs')
 const files=await FilesetResolver.forVisionTasks(new URL('wasm',root).href)
 const options={baseOptions:{modelAssetPath:new URL('hand_landmarker.task',root).href},runningMode:'VIDEO',numHands:1}
 try{
  return await HandLandmarker.createFromOptions(files,{...options,baseOptions:{...options.baseOptions,delegate:'GPU'}})
 }catch{
  return HandLandmarker.createFromOptions(files,{...options,baseOptions:{...options.baseOptions,delegate:'CPU'}})
 }
}
// One transferable frame at a time. No queue of older hand positions.
async function backgroundTask(){
 const worker=new Worker(new URL('./hand-worker.js',import.meta.url))
 let answer,fail
 function request(data,transfer=[]){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('推理超时')),data.frame?2500:12000)
   answer=v=>{clearTimeout(timer);resolve(v)}
   fail=e=>{clearTimeout(timer);reject(e)}
   worker.postMessage(data,transfer)
  })
 }
 worker.onmessage=({data})=>data.error?fail(Error(data.error)):answer(data)
 worker.onerror=e=>fail(Error(e.message))
 try{await request({root:root.href})}catch(e){worker.terminate();throw e}
 let closed=false
 return {type:'Worker CPU',async infer(video,stamp){
  const frame=await createImageBitmap(video,{resizeWidth:480,resizeHeight:360,resizeQuality:'low'})
  if(closed){frame.close();throw Error('已关闭')}
  return request({frame,stamp},[frame])
 },close(){closed=true;worker.terminate();fail?.(Error('已关闭'))}}
}
async function openTask(){
 if(window.Worker&&window.OffscreenCanvas&&window.createImageBitmap){
  try{return await backgroundTask()}catch(e){console.warn('手势线程不可用，改用主线程',e.message)}
 }
 return foregroundTask()
}
async function foregroundTask(){
 const task=await model()
 return {type:'主线程',async infer(video,stamp){
  const t=performance.now()
  const lm=task.detectForVideo(video,stamp).landmarks?.[0]
  return {lm,stamp,ms:performance.now()-t}
 },close(){task.close()}}
}

export function initHands(onPose,stats){
 const button=document.querySelector('#camera'),feedback=document.querySelector('#feedback')
 const panel=document.querySelector('#monitor'),guide=document.querySelector('#guide')
 const video=panel.querySelector('video'),ctx=panel.querySelector('canvas').getContext('2d')
 const state=tracker()
 let generation=0,active=false,stream,detector,raf
 function status(text){
  feedback.hidden=!text
  if(feedback.textContent!==text)feedback.textContent=text
 }
 function stop(reason=''){
  ++generation;active=false;cancelAnimationFrame(raf)
  stream?.getTracks().forEach(track=>track.stop())
  stream=null;video.srcObject=null
  const task=detector;detector=null
  try{task?.close()}catch{}
  stats.handOff();state.reset();onPose(null);skeleton(ctx,null)
  panel.hidden=guide.hidden=true
  button.textContent='开启手势';button.setAttribute('aria-pressed','false')
  status(reason)
 }
 async function start(){
  if(!navigator.mediaDevices?.getUserMedia)return stop('摄像头不可用，请使用 HTTPS 或 localhost 并检查浏览器权限。')
  const id=++generation
  active=true
  button.setAttribute('aria-pressed','true');button.textContent='取消开启'
  status('请允许使用摄像头');guide.hidden=false
  let loading=false
  try{
   const source=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:30}}})
   if(id!==generation){source.getTracks().forEach(t=>t.stop());return}
   stream=source
   stream.getVideoTracks()[0].onended=()=>{if(id===generation)stop('摄像头连接已断开')}
   video.srcObject=stream
   await video.play()
   if(id!==generation)return
   panel.hidden=false;loading=true;status('正在加载本地手部模型…')
   const task=await openTask()
   if(id!==generation){task.close();return}
   detector=task;button.textContent='关闭手势'
   let last=-1,lastTime=-100,errors=0,busy=false
   async function frame(now){
    if(id!==generation)return
    raf=requestAnimationFrame(frame)
    if(busy||video.readyState<2||last===video.currentTime||now-lastTime<(detector.type==='主线程'?71:48))return
    last=video.currentTime;lastTime=now;busy=true
    try{
     const {lm,ms}=await detector.infer(video,performance.now())
     if(id!==generation)return
     stats.hand(ms,detector.type)
     errors=0
     skeleton(ctx,lm)
     const pose=state.next(lm)
     onPose(pose)
     status(pose?names[pose.mode]:lm?'请保持手势':'请将一只手放入画面')
    }catch{
     if(id!==generation)return
     state.reset();onPose(null)
     if(++errors>=3&&detector.type==='Worker CPU'){
      detector.close()
      try{
       const fallback=await foregroundTask()
       if(id!==generation){fallback.close();return}
       detector=fallback;errors=0
      }catch{if(id===generation)stop('识别中断，可重新开启')}
     }else if(errors>=12)stop('识别中断，可重新开启')
    }finally{busy=false}
   }
   raf=requestAnimationFrame(frame)
  }catch(e){
   if(id!==generation)return
   const reason={NotAllowedError:'未获摄像头权限，请检查浏览器设置。',NotFoundError:'未找到摄像头',NotReadableError:'摄像头可能正被占用'}
   stop(loading?'手部模型加载失败，请重试':reason[e.name]||'无法打开摄像头')
  }
 }
 button.disabled=false
 button.onclick=()=>active?stop():start()
 window.addEventListener('pagehide',()=>stop())
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)stop('页面已隐藏，摄像头已关闭')})
}


