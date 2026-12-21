// Full-screen shader utilities shared by the map baker and both render paths.
import * as T from 'three'
export function screen(fragmentShader,uniforms){
 const material=new T.ShaderMaterial({
  uniforms,depthTest:false,depthWrite:false,
  vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:'varying vec2 st;\n'+fragmentShader
 })
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),material)
 quad.frustumCulled=false
 return quad
}
export function bake(renderer){
 const size=4096
 const target=()=>new T.WebGLRenderTarget(size,size,{
  depthBuffer:false,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,
  minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true
 })
 const height=target(),pigment=target(),relief=target()
 const camera=new T.Camera()
 function paint(buffer,source){
  const q=screen(source,{raw:{value:buffer===height?null:height.texture}})
  renderer.setRenderTarget(buffer)
  renderer.render(q,camera)
  renderer.setRenderTarget(null)
  q.geometry.dispose();q.material.dispose()
 }
 paint(height,`
 float hash(vec2 p,float f){
  vec3 q=fract(vec3(mod(p,f).xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z)*2.-1.;
 }
 float n(vec2 p,float f){
  vec2 i=floor(p*f),u=fract(p*f); u=u*u*(3.-2.*u);
  return mix(mix(hash(i,f),hash(i+vec2(1,0),f),u.x),
    mix(hash(i+vec2(0,1),f),hash(i+1.,f),u.x),u.y);
 }
 void main(){
  vec2 p=st+.009*vec2(n(st,11.),n(st+.34,13.))+.002*vec2(n(st,39.),n(st-.15,33.));
  float a=n(p,10.), b=n(p,23.), c=n(p,49.),d=n(p,106.),e=n(p,238.),g=n(p,490.),r=n(p,998.);
  float crease=exp(-10.*abs(b+c*.42+d*.16))*(.65+.35*a);
  float pits=smoothstep(.58,.96,e+.24*g)*.6+smoothstep(.55,1.,c+.33*d)*.75;
  float h=.5+.13*a+.09*b+.058*c+.033*d+.017*e+.009*g+.004*r-.053*crease-.053*pits;
  float hue=.5+.18*c+.13*d+.10*e+.08*g+.07*r-.18*pits;
  gl_FragColor=vec4(h,hue,.5+.29*a+.2*b+.15*d,crease*.6+pits*.6);
 }`)
 paint(pigment,`
 uniform sampler2D raw;
 void main(){
  vec4 t=texture2D(raw,st);
  vec3 base=mix(vec3(.25,.119,.07),vec3(.478,.294,.166),t.g);
  base*=.88+.28*t.r-.18*t.a;
  gl_FragColor=vec4(base,clamp(.51-.25*t.b-.08*t.r+.15*t.a,.2,.65));
 }`)
 paint(relief,`
 uniform sampler2D raw;
 float h(vec2 d){return texture2D(raw,st+d/4096.).r;}
 void main(){
  vec4 t=texture2D(raw,st);
  vec2 g=vec2(h(vec2(-1,0))-h(vec2(1,0)),h(vec2(0,-1))-h(vec2(0,1)));
  float rim=.25*(h(vec2(9,0))+h(vec2(-9,0))+h(vec2(0,9))+h(vec2(0,-9)));
  float ao=clamp(1.-max(0.,rim-t.r)*3.-t.a*.21,.34,1.);
  gl_FragColor=vec4(.5+.5*normalize(vec3(9.*g,1.)).xy,t.r,ao);
 }`)
 height.dispose()
 return {pigment,relief}
}
export async function loadVolume(){
 const res=await fetch('./volume.bin')
 if(!res.ok)throw Error('距离场读取失败')
 const buf=await res.arrayBuffer(), meta=new Float32Array(buf,0,8)
 const tex=new T.Data3DTexture(new Uint8Array(buf,32),...meta.slice(4,7))
 tex.format=T.RedFormat
 tex.minFilter=tex.magFilter=T.LinearFilter
 tex.unpackAlignment=1
 tex.needsUpdate=true
 return {field:{value:tex},origin:{value:new T.Vector3(...meta.slice(0,3))},
  spacing:{value:meta[3]},limit:{value:meta[7]}}
}
