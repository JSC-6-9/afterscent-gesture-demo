// Rebuild with node build.mjs. Each knot stores x, y, z, cross-section radius.
import * as T from './vendor/three.module.js'
import {writeFileSync} from 'node:fs'
import {noise as n} from './noise.mjs'
const path=[
 [1.22,.13,.03,.125],[1.08,.242,-.26,.268],[.68,.33,-.68,.39],
 [.08,.36,-.78,.47],[-.57,.366,-.63,.48],[-.84,.39,-.1,.49],
 [-.71,.417,.50,.49],[-.21,.398,.79,.482],[.36,.435,.742,.46],
 [.756,.50,.37,.44],[.79,.603,-.13,.424],[.46,.72,-.52,.412],
 [-.12,.786,-.573,.407],[-.53,.855,-.32,.407],[-.57,.922,.135,.414],
 [-.338,1.002,.458,.395],[.083,1.076,.553,.375],[.438,1.16,.347,.368],
 [.476,1.238,-.066,.342],[.234,1.264,-.317,.324],[-.146,1.318,-.28,.317],
 [-.332,1.37,-.013,.298],[-.189,1.49,.213,.26],[.032,1.568,.239,.232],
 [.139,1.716,.149,.161],[.189,1.874,.067,.103],[.311,2.025,.022,.058],[.379,2.152,.009,.008]
]
const N=212,H=166,S=N*H,h=.0145,L=N*S
const grid=new Float32Array(L).fill(5), layer=new Float32Array(L)
const X=i=>(i-106)*h,Y=i=>(i-9)*h
function sphere([a,b,c,r]){
 const d=r+.115
 for(let k=Math.max(0,Math.floor((c-d)/h)+106);k<N&&X(k)<c+d;k++)
 for(let j=Math.max(0,Math.floor((b-d)/h)+9);j<H&&Y(j)<b+d;j++){
  const q=(X(k)-c)**2+((Y(j)-b)*1.065)**2
  if(q>d*d)continue
  for(let i=Math.max(0,Math.floor((a-d)/h)+106);i<N&&X(i)<a+d;i++){
   const p=i+j*N+k*S
   layer[p]=Math.min(layer[p],Math.sqrt(q+(X(i)-a)**2)-r)
  }
 }
}
const smoothMin=(a,b,k)=>Math.min(a,b)-Math.max(0,k-Math.abs(a-b))**2/(4*k)
function sweep(knots,start,end,blend){
 layer.fill(5)
 for(let t=start;t<end;t+=.024){
  const i=Math.floor(t),u=t-i
  sphere(knots[i].map((b,j)=>{
   const a=knots[Math.max(0,i-1)][j],c=knots[i+1][j],d=knots[Math.min(knots.length-1,i+2)][j]
   return b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)))
  }))
 }
 for(let p=0;p<L;p++)grid[p]=smoothMin(grid[p],layer[p],blend)
}
sweep([[0,.34,0,.579],[0,.71,0,.493],[0,1.08,0,.329],[0,1.39,0,.193]],0,3,0.1)
for(const [a,b] of [[0,10],[10,18],[18,27]])sweep(path,a,b,.057)
for(let k=0;k<N;k++)for(let j=0;j<H;j++)for(let i=0;i<N;i++){
 const p=i+j*N+k*S,x=X(i),y=Y(j),z=X(k)
 let f=grid[p]
 if(Math.abs(f)<.095){
  const m=(s)=>n(x*s,y*s,z*s)
  const w=m(5), fold=n(7*x+w*.45,13*y+1.7*m(3),8*z+w*.48)
  const dent=Math.max(0,.21-Math.abs(fold))
  f+=(.06*m(2.8)+.032*w+.021*m(10)+.008*m(21)+.004*m(41)+.048*dent+.035*Math.max(0,m(15)-.45))*Math.min(1,Math.max(.06,(2.15-y)*3))
 }
 grid[p]=-smoothMin(-f,y,.085)
}
// Band-limit the field before extraction and fill inaccessible internal voids.
for(let p=0;p<L;p++)grid[p]=Math.max(-.08,Math.min(.08,grid[p]))
for(let r=0;r<3;r++)for(const e of [1,N,S]){
 for(let p=e;p<L-e;p++)layer[p]=(grid[p-e]+2*grid[p]+grid[p+e])*.25
 grid.set(layer.subarray(e,L-e),e)
}
const queue=new Uint32Array(L),seen=new Uint8Array(L)
let tail=1
seen[0]=1
for(let front=0;front<tail;front++){
 const p=queue[front]
 for(const d of [1,-1,N,-N,S,-S]){
  const q=p+d
  if(!seen[q]&&grid[q]>=0){seen[q]=1;queue[tail++]=q}
 }
}
for(let p=0;p<L;p++)if(!seen[p]&&grid[p]>=0)grid[p]=-.001
// Resolve checkerboard faces by filling the exterior corner nearest the isosurface.
// Each change only adds material, so adjoining cells agree on the same face.
let changed
do {
 changed=false
 for(let p=S+N+1;p<L-S-N-1;p++){
  if(Math.abs(grid[p])>.031)continue
  for(const [a,b] of [[1,N],[1,S],[N,S]]){
   if((grid[p]<0)===(grid[p+a+b]<0)&&(grid[p+a]<0)===(grid[p+b]<0)&&(grid[p]<0)!==(grid[p+a]<0)){
    const [u,v]=grid[p]<0?[p+a,p+b]:[p,p+a+b]
    grid[grid[u]<grid[v]?u:v]=-.0004
    changed=true
   }
  }
 }
}while(changed)
// Surface nets: one vertex per crossing cell, one quad per sign-changing edge.
const pos=[],idx=[],ids=new Int32Array(L).fill(-1),axes=[1,N,S],off=[0,1,N,N+1,S,S+1,S+N,S+N+1]
for(let k=0;k<N-1;k++)for(let j=0;j<H-1;j++)for(let i=0;i<N-1;i++){
 const p=i+j*N+k*S
 let mask=0
 for(let v=0;v<8;v++)if(grid[p+off[v]]<0)mask|=1<<v
 if(!mask||mask===255)continue
 let x=0,y=0,z=0,count=0
 for(let v=0;v<8;v++)for(let a=0;a<3;a++){
  const bit=1<<a
  if(v&bit||!(((mask>>v)^(mask>>(v+bit)))&1))continue
  const q=p+off[v],t=grid[q]/(grid[q]-grid[q+axes[a]])
  x+=(v&1)+(a===0?t:0);y+=((v>>1)&1)+(a===1?t:0);z+=(v>>2)+(a===2?t:0);count++
 }
 const A=ids[p]=pos.length/3
 pos.push(X(i+x/count),Y(j+y/count),X(k+z/count))
 for(let a=0;a<3;a++){
  if(!((mask^(mask>>(1<<a)))&1))continue
  const u=axes[(a+1)%3],v=axes[(a+2)%3],B=ids[p-u],C=ids[p-u-v],D=ids[p-v]
  if(mask&1)idx.push(A,B,C,A,C,D)
  else idx.push(A,D,C,A,C,B)
 }
}
const geo=new T.BufferGeometry()
geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals()
const norm=geo.attributes.normal.array, data=[]
for(let i=0;i<pos.length;i+=3){
 const x=pos[i],y=pos[i+1],z=pos[i+2]
 let occlusion=0
 for(const d of [.058,.126,.26,.43]){
  const a=Math.round((x+d*norm[i])/h)+106,b=Math.round((y+d*norm[i+1])/h)+9,c=Math.round((z+d*norm[i+2])/h)+106
  if(a<0||b<0||c<0||a>=N||b>=H||c>=N)continue
  const f=grid[a+b*N+c*S]
  if(f<.1)occlusion+=Math.max(0,Math.min(1,1-f/Math.min(d,.1)))
 }
 const m=s=>n(x*s,y*s,z*s)
 const wet=m(3.4)*.6+m(9)*.4
 const ao=Math.exp(-.75*occlusion)*(.38+.62*Math.min(1,y*5))
 const l=ao*Math.exp(.42*m(3)+.32*m(7)+.34*m(14)+.26*m(32))
 data.push(x,y,z,.103*l,.031*l*(1+.23*wet),.013*l,.344+.16*wet+.07*m(20),ao)
}
console.log(pos.length/3,idx.length/3,'Euler estimate',pos.length/3-idx.length/6)
writeFileSync('body.bin',Buffer.concat([Buffer.from(new Uint32Array([pos.length/3]).buffer),Buffer.from(new Float32Array(data).buffer),Buffer.from(new Uint32Array(idx).buffer)]))






// Preserve the exact lattice used by Surface Nets for the ray tracer.
geo.computeBoundingBox()
const center=geo.boundingBox.getCenter(new T.Vector3())
const origin=[X(0)-center.x,Y(0)-geo.boundingBox.min.y,X(0)-center.z]
writeFileSync('volume.bin',Buffer.concat([
 Buffer.from(new Float32Array([...origin,h,N,H,N,.08]).buffer),
 Buffer.from(Uint8Array.from(grid,d=>Math.round(127.5+d*127.5/.08)))
]))
