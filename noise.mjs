let seed=7243
const table=Float32Array.from({length:65536},()=>((seed=Math.imul(seed,1664525)+1013904223|0)/2147483648))
const fade=x=>x*x*(3-2*x)
const mix=(a,b,t)=>a+t*(b-a)
export function noise(x,y,z,mask=255){
 const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
 const u=fade(x-i),v=fade(y-j),w=fade(z-k)
 function row(b,c){
  const p=(((b&mask)*673+(c&mask)*9199)&65535)
  return mix(table[(p+(i&mask))&65535],table[(p+((i+1)&mask))&65535],u)
 }
 return mix(mix(row(j,k),row(j+1,k),v),mix(row(j,k+1),row(j+1,k+1),v),w)
}
