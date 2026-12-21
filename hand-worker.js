// Classic worker: MediaPipe 0.10.3 loads its Emscripten runtime with importScripts.
let detector
onmessage=async({data})=>{
 const {frame,stamp}=data
 try{
  if(!frame){
   const {FilesetResolver,HandLandmarker}=await import('./vendor/vision/vision_bundle.mjs')
   const files=await FilesetResolver.forVisionTasks(data.root+'wasm')
   detector=await HandLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:data.root+'hand_landmarker.task',delegate:'CPU'},
    canvas:new OffscreenCanvas(2,2),runningMode:'VIDEO',numHands:1
   })
   postMessage({ready:true});return
  }
  const start=performance.now()
  const lm=detector.detectForVideo(frame,stamp).landmarks?.[0]
  postMessage({lm,ms:performance.now()-start,stamp})
 }catch(e){postMessage({error:String(e)})}
 finally{frame?.close()}
}
