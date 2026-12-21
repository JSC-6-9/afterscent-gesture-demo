import * as T from 'three'
const V=T.Vector3, PI=Math.PI
const clamp=x=>Math.min(1,Math.max(0,x))
const ease=x=>clamp(x)**2*(3-2*clamp(x))

// Local +Z points to the head. Bake the ellipsoids, segmented legs and setae
// into one indexed mesh so all six insects can share the same anatomy.
function anatomy(){
 const pos=[],norm=[],colors=[],indices=[]
 function add(g,c){
  const offset=pos.length/3,color=new T.Color(c)
  pos.push(...g.attributes.position.array);norm.push(...g.attributes.normal.array)
  for(let i=0;i<g.attributes.position.count;i++)colors.push(...color.toArray())
  for(const i of g.index.array)indices.push(i+offset)
  g.dispose()
 }
 function oval(x,y,z,a,b,c,color){
  add(new T.SphereGeometry(1,18,12).scale(a,b,c).translate(x,y,z),color)
 }
 function limb(a,b,r,s,color=0x211b1a){
  const start=new V(...a),end=new V(...b),vec=end.clone().sub(start)
  const geo=new T.CylinderGeometry(s,r,vec.length(),6)
  geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0,1,0),vec.normalize()))
  add(geo.translate(...start.lerp(end,.5).toArray()),color)
 }
 oval(0,0,-.267,.199,.178,.315,0x24383a)
 for(let k=0;k<4;k++){
  const z=-.14-.104*k,s=Math.sqrt(1-((z+.267)/.315)**2)
  oval(0,0,z,.204*s,.185*s,.058,0x101517)
 }
 oval(0,.047,.087,.205,.211,.242,0x263332)
 oval(0,.045,.359,.182,.152,.14,0x181715)
 for(const side of [-1,1]){
  oval(.126*side,.072,.399,.097,.131,.111,0x881d17)
  limb([side*.05,.12,.45],[side*.1,.196,.58],.018,.007)
  limb([side*.053,.243,-.01],[side*.048,.225,.219],.017,.011,0x101717)
  for(let i=0;i<3;i++){
   const z=.24-i*.17,d=1-i
   const a=[side*.109,0,z],b=[side*(.259+.065*i),-.044,z+.107*d],c=[side*(.321+.071*i),-.268,z+.223*d]
   limb(a,b,.027,.019);limb(b,c,.016,.009);limb(c,[c[0]*1.18,-.28,c[2]+.074*d],.01,.006)
  }
  for(let i=0;i<10;i++){
   const z=-.44+i*.068
   limb([side*.148,.086,z],[side*.244,.183,z-.091],.007,.001)
  }
 }
 limb([0,-.03,.422],[0,-.155,.516],.036,.022)
 const geo=new T.BufferGeometry()
 for(const [key,array] of Object.entries({position:pos,normal:norm,color:colors}))geo.setAttribute(key,new T.Float32BufferAttribute(array,3))
 geo.setIndex(indices)
 return geo
}
function wingMaterial(){
 const canvas=document.createElement('canvas')
 canvas.width=256;canvas.height=112
 const ctx=canvas.getContext('2d')
 const edge=new Path2D('M3 66 Q52 8 175 7 C254 4 269 59 222 86 Q133 125 3 66 Z')
 ctx.fillStyle='rgba(195,213,218,.46)';ctx.fill(edge)
 ctx.strokeStyle='#495b61bc';ctx.lineWidth=3;ctx.stroke(edge);ctx.clip(edge)
 for(const d of ['M0 65 Q107 12 250 27','M0 66 L128 52 L252 42','M67 38 L110 53 L180 97','M130 52 L188 71 L252 61','M168 50 L176 23','M44 69 L97 80 L147 73']){
  ctx.lineWidth=1.65;ctx.stroke(new Path2D(d))
 }
 const map=new T.CanvasTexture(canvas)
 map.colorSpace=T.SRGBColorSpace
 return new T.MeshBasicMaterial({map,side:T.DoubleSide,transparent:true,depthWrite:false})
}
export function swarm(mesh){
 const scene=new T.Scene(),shape=anatomy(),shell=new T.MeshStandardMaterial({vertexColors:true,roughness:.39,metalness:.24})
 const wing=new T.PlaneGeometry(.84,.37).translate(.42,0,0).rotateX(-PI/2)
 const film=wingMaterial()
 film.forceSinglePass=true
 const sun=new T.DirectionalLight(0xfff6e7,2.5)
 sun.position.set(-2,4,3);scene.add(sun,new T.HemisphereLight(0xf0faff,0xffdfc8,1.71))
 // Raycast from above and outside to find exposed patches on the actual mesh.
 const perches=[[.04,1.25,.69],[1.08,.52,.52],[-.8,.84,.37],[.6,1.39,-.51],[-.27,.91,-.84],[-1.08,.54,-.51]]
 const bugs=perches.map((v,i)=>{
  const root=new T.Group()
  root.scale.setScalar([.109,.113,.098,.116,.097,.104][i])

  const wings=[1,-1].map(s=>{
   const pivot=new T.Group()
   pivot.position.set(s*.128,.183,.105)
   const blade=new T.Object3D()
   blade.rotation.y=s<0?PI:0
   pivot.add(blade);root.add(pivot)
   return pivot
  })
  const approach=new V(v[0],.77,v[2]).normalize()
  const cast=new T.Raycaster(new V(...v).addScaledVector(approach,2),approach.clone().negate())
  const hit=cast.intersectObject(mesh,false)[0]
  if(!hit)throw Error('未找到停落点 '+i)
  const up=hit.normal.clone().normalize()
  const perch=hit.point.clone().addScaledVector(up,.032)
  const tangent=new V(.57*(i%2?1:-1),.35,.8).projectOnPlane(up).normalize()
  const resting=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new V().crossVectors(up,tangent),up,tangent))
  return {root,wings,perch,up,resting,angle:Math.atan2(v[0],v[2])}
 })
 // Smooth bursts of angular velocity separated by nearly stationary hovering.
 function flight(i,t,bug){
  const phase=t*(.83+.073*i)+i*2.03
  const dart=x=>ease((Math.sin(x)-.32)*1.6)
  const turn=.76*dart(phase)-.63*dart(1.57*phase+.27)
  const a=bug.angle+.31*Math.sin(phase*.73)+turn+.048*Math.cos(4.1*phase)
  const y=1.43+.53*Math.sin(.91*phase+.6)+.27*Math.sin(phase*1.9)+.038*Math.sin(9.1*phase)
  const r=1.12+.28*Math.cos(phase*1.45)+.69*Math.max(0,1.73-y)
  return new V(Math.sin(a)*r,y,Math.cos(a)*r)
 }
 const bodies=new T.InstancedMesh(shape,shell,bugs.length)
 const foils=new T.InstancedMesh(wing,film,bugs.length*2)
 for(const batch of [bodies,foils]){
  batch.frustumCulled=false;batch.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(batch)
 }
 const separation=new V()
 function update(t,count=bugs.length){
  bodies.count=count;foils.count=count*2
  bugs.forEach((bug,i)=>{
   const {root,wings,perch,up,resting}=bug
   const phase=(t+[1.4,.55,4.4,7.3,10.8,13][i])%(14.4+.55*i)
   const fly=ease((Math.abs(phase-1.6)-.85)/.74)
   bug.free=fly
   const target=flight(i,t,bug),v=flight(i,t+.02,bug).sub(flight(i,t-.02,bug))
   const lift=4*fly*(1-fly)
   root.position.copy(perch).lerp(target,fly).addScaledVector(up,lift*.34)
   root.position.y+=.23*lift
   const yaw=Math.atan2(v.x,v.z)
   const q=new T.Quaternion().setFromEuler(new T.Euler(-.24*Math.tanh(v.y*16),yaw,.32*Math.sin(4*t+i),'YXZ'))
   root.quaternion.copy(resting).slerp(q,fly)
   const beat=Math.sin(t*(118+i*3)+i*8)
   wings.forEach((pivot,k)=>{
    const sign=k===0?1:-1
    pivot.rotation.set(0,sign*(1.27-.82*fly),sign*(.101+fly*(.34+beat*.83)),'YXZ')
   })
  })
  // Keep a wing-span of clearance. A landed fly keeps its foothold.
  for(let pass=0;pass<2;pass++)for(let i=0;i<bugs.length;i++)for(let j=0;j<i;j++){
   const a=bugs[i],b=bugs[j]
   const v=separation.subVectors(a.root.position,b.root.position)
   const d=v.length()
   if(d>=.27)continue
   const amount=(.27-d)*ease((.27-d)/.17)/Math.max(.001,a.free+b.free)
   v.normalize()
   a.root.position.addScaledVector(v,amount*a.free)
   b.root.position.addScaledVector(v,-amount*b.free)
  }
  bugs.forEach(({root,wings},i)=>{
   root.updateMatrixWorld(true)
   bodies.setMatrixAt(i,root.matrixWorld)
   wings.forEach((w,k)=>foils.setMatrixAt(i*2+k,w.children[0].matrixWorld))
  })
  bodies.instanceMatrix.needsUpdate=foils.instanceMatrix.needsUpdate=true
 }
 return {scene,update,bugs}
}




