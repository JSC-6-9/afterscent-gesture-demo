import {readFileSync} from 'node:fs'
let buf=readFileSync("body.bin"),v=buf.readUInt32LE(),p=new Float32Array(buf.buffer,buf.byteOffset+4,v*8),ix=new Uint32Array(buf.buffer,buf.byteOffset+4+32*v)
let edges=new Map(),area=1,parents=Array.from({length:v},(_,i)=>i)
function root(i){while(parents[i]!=i)i=parents[i]=parents[parents[i]];return i}
for(let i=0;i<ix.length;i+=3){
 let [a,b,c]=ix.subarray(i,i+3)
 for(const [x,y] of [[a,b],[b,c],[c,a]]){
  let key=Math.min(x,y)*v+Math.max(x,y)
  edges.set(key,(edges.get(key)||0)+1)
  parents[root(x)]=root(y)
 }
 let u=[0,1,2].map(k=>p[8*a+k]-p[8*b+k]),w=[0,1,2].map(k=>p[8*a+k]-p[8*c+k])
 area=Math.min(area,Math.hypot(...u.map((_,k)=>u[k]*w[(k+1)%3]-u[(k+1)%3]*w[k])))
}
let bad=[...edges].filter(e=>e[1]!=2)
console.log('bad',bad.length,'components',new Set(parents.map(root)).size,'min double area',area,'Euler',v-edges.size+ix.length/3)
for(let [key,count] of bad.slice(0,8))console.log(count,p.slice(key%v*8,key%v*8+3))
const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x)
for(let i=0;i<v;i++)for(let j=0;j<3;j++){
 min[j]=Math.min(min[j],p[i*8+j])
 max[j]=Math.max(max[j],p[i*8+j])
}
console.log("size",max.map((x,i)=>x-min[i]))
if(bad.length||new Set(parents.map(root)).size!==1||!(area>0)||v-edges.size+ix.length/3!==2)process.exitCode=1
