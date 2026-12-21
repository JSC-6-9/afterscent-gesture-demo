import * as T from 'three'
import {noise} from './noise.mjs'

// Periodic height, slopes and mottling. All samples live in object space.
function skin(){
 const size=512, height=new Float32Array(size*size),pixels=new Uint8ClampedArray(size*size*4)
 const at=(i,j)=>(i&511)+size*(j&511)
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const x=i/size,y=j/size
  const f=(s,z)=>noise(s*x,s*y,z,s-1)
  const a=f(8,2),b=f(16,9),c=f(32,12),d=f(64,40),e=f(128,36),g=f(256,59)
  const ridge=Math.max(0,.28-Math.abs(c+.5*b+.24*d))
  height[at(i,j)]=a*.37+b*.23+c*.14+d*.074+e*.041+g*.021-.44*ridge-.36*Math.max(0,d+.38*e-.49)
  pixels[4*at(i,j)+2]=128+78*(b*.44+c*.65+d*.58+e*.52+g*.38)
  pixels[4*at(i,j)+3]=128+117*height[at(i,j)]
 }
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const k=4*at(i,j)
  pixels[k]=128+625*(height[at(i+1,j)]-height[at(i-1,j)])
  pixels[k+1]=128+625*(height[at(i,j+1)]-height[at(i,j-1)])
 }
 const tex=new T.DataTexture(new Uint8Array(pixels.buffer),size,size)
 tex.wrapS=tex.wrapT=T.RepeatWrapping
 tex.generateMipmaps=true
 tex.minFilter=T.LinearMipMapLinearFilter
 tex.magFilter=T.LinearFilter
 tex.needsUpdate=true
 return tex
}

export async function createBody(){
 const response=await fetch(new URL('./body.bin',import.meta.url))
 if(!response.ok)throw Error('网格加载失败 '+response.status)
 const bytes=await response.arrayBuffer(),count=new DataView(bytes).getUint32(0,true)
 const geo=new T.BufferGeometry()
 const src=new Float32Array(bytes,4,8*count)
 for(const [name,start,len] of [['position',0,3],['color',3,3],['wetRoughness',6,1],['occlusion',7,1]]){
  const a=new Float32Array(len*count)
  for(let i=0;i<count;i++)for(let j=0;j<len;j++)a[i*len+j]=src[i*8+start+j]
  geo.setAttribute(name,new T.BufferAttribute(a,len))
 }
 geo.setIndex(new T.BufferAttribute(new Uint32Array(bytes,4+32*count),1))
 geo.computeVertexNormals()
 geo.computeBoundingBox()
 const center=geo.boundingBox.getCenter(new T.Vector3())
 geo.translate(-center.x,-geo.boundingBox.min.y,-center.z)
 const material=new T.MeshStandardMaterial({vertexColors:true,metalness:0,roughness:1})
 const detail=skin()
 material.addEventListener('dispose',()=>detail.dispose())
 material.userData.detail=detail
 const vary='varying mat3 normalBasis; varying vec3 bodyPoint, bodyNormal; varying vec2 bodyData;\n'
 material.onBeforeCompile=s=>{
  s.uniforms.grain={value:detail}
  s.vertexShader=vary+'attribute float wetRoughness, occlusion;\n'+s.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    normalBasis=normalMatrix/length(normalMatrix[0]); bodyPoint=position; bodyNormal=normal; bodyData=vec2(wetRoughness,occlusion);
  `)
  s.fragmentShader=vary+'uniform sampler2D grain;\n'+s.fragmentShader
   .replace('#include <roughnessmap_fragment>',`
    vec3 w=pow(abs(normalize(bodyNormal)),vec3(4.));
    w/=dot(w,vec3(1.));
    vec3 p=bodyPoint*1.24;
    vec4 a=texture2D(grain,p.yz), b=texture2D(grain,p.zx+.34), c=texture2D(grain,p.xy+.61);
    vec2 mottling=(w.x*a.ba+w.y*b.ba+w.z*c.ba)-.5;
    diffuseColor.rgb*=exp(dot(mottling,vec2(.89,.55)));
    float roughnessFactor=clamp(bodyData.x-.21*mottling.y+.16*mottling.x,.255,.64);
   `)
   .replace('#include <normal_fragment_maps>',`
    vec3 grad=w.x*vec3(0.,a.rg-.5)+w.y*vec3(b.g-.5,0.,b.r-.5)+w.z*vec3(c.rg-.5,0.);
    normal=normalize(normal-1.18*normalBasis*grad);
   `)
   .replace('#include <opaque_fragment>', 'outgoingLight*=mix(.5,1.,bodyData.y);\n#include <opaque_fragment>')
 }
 const mesh=new T.Mesh(geo,material)
 mesh.name='AfterScent'
 mesh.castShadow=mesh.receiveShadow=true
 return mesh
}


