import {screen} from './maps.js'
import * as T from 'three'
// Cache the world-space water mask and slopes once, independent of the camera.
const bakeWater=`float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float rand(vec2 p){
 vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
float noise2(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(rand(i),rand(i+vec2(1,0)),f.x),mix(rand(i+vec2(0,1)),rand(i+1.),f.x),f.y);
}
 float waterShape(vec2 p){
  vec2 u=p*vec2(.88,1.07);
  float r=length(u);
  float edge=1.68-r+.59*(noise2(p*2.5)-.5)+.24*(noise2(p*5.6)-.5)+.103*(noise2(p*13.)-.5)+.045*(noise2(p*33.)-.5);
  // Satellite beads distributed outside the main meniscus.
  vec2 v=p*7.,id=floor(v),f=fract(v)-.5;
  float seed=rand(id);
  vec2 offset=vec2(rand(id+2.),rand(id+9.))*.32-.16;
  float drop=(.055+.235*sq(rand(id+4.))-length(f-offset))*.14286;
  if(seed>.73&&r<2.31&&r>1.43)edge=max(edge,drop);
  return edge;
 }
 void main(){
  vec2 p=(st-.5)*5.8;
  float h=waterShape(p);
  vec2 e=vec2(.003,0.);
  vec2 slope=vec2(waterShape(p+e)-waterShape(p-e),waterShape(p+e.yx)-waterShape(p-e.yx))/.006;
  vec2 waves=vec2(noise2(p*7.),noise2(p*9.+.4))-.5;
  vec2 g=-.62*slope*exp(-max(0.,h)*64.)+.029*waves;
  gl_FragColor=vec4(g*.5+.5,smoothstep(-.005,.005,h),exp(-abs(h)*300.));
 }
`
const floorShader=`
uniform sampler2D depthTex,beauty,waterMap,shade;
uniform mat4 vp,invProj,world;
uniform bool reflections; uniform int steps; uniform float progress;
const vec3 key=vec3(-.36,.83,.425);
float sat(float x){return clamp(x,0.,1.);}
// This pass never evaluates the volume or the path tracer. A miss sees the studio sky.
vec4 reflectScreen(vec3 p,vec3 d){
 vec4 a=vp*vec4(p,1.),b=vp*vec4(d,0.);
 float stride=3.4/float(steps);
 float t=.009;
 for(int i=0;i<60;i++){
  if(i>=steps)break;
  vec4 c=a+b*t;
  vec3 s=c.xyz/c.w*.5+.5;
  if(c.w<.01||any(greaterThan(abs(s.xy-.5),vec2(.5))))break;
  float z=textureLod(depthTex,s.xy,0.).r;
  if(z<1.&&s.z>=z){
   float lo=max(0.,t-stride),hi=t;
   for(int j=0;j<4;j++){
    float m=.5*(lo+hi);
    vec4 q=a+m*b;
    vec3 v=q.xyz/q.w*.5+.5;
    if(v.z>=textureLod(depthTex,v.xy,0.).r)hi=m;else lo=m;
   }
   vec4 q=a+b*hi;
   vec2 uv=q.xy/q.w*.5+.5;
   float edge=min(.5-abs(uv.x-.5),.5-abs(uv.y-.5));
   float gap=abs(q.z/q.w*.5+.5-textureLod(depthTex,uv,0.).r)*q.w*q.w/.04;
   return vec4(textureLod(beauty,uv,0.).rgb,smoothstep(0.,.04,edge)*(1.-.65*smoothstep(.2,1.8,gap)));
  }
  t+=stride;
 }
 return vec4(0.);
}
vec3 ground(vec3 p,vec3 rd){
 float r=length(p.xz);
 vec3 white=mix(vec3(.963,.967,.97),vec3(.87,.883,.89),exp(-.075*r*r));
 if(r>3.4)return white;
 vec2 uv=p.xz/7.+.5,e=vec2(.0026,0.);
 vec2 s=texture2D(shade,uv).rg;
 float shadow=s.r*.28+.18*(texture2D(shade,uv+e).r+texture2D(shade,uv-e).r+texture2D(shade,uv+e.yx).r+texture2D(shade,uv-e.yx).r);
 float contact=.54*(1.-smoothstep(.96,1.60,r))+.46*s.g;
 float remain=1.-smoothstep(.02,.58,progress);shadow*=remain;contact*=remain;
 vec3 floorColor=white*(1.-.38*shadow)*(1.-.79*contact);
 vec4 map=texture2D(waterMap,p.xz/5.8+.5);
 if(map.b<.001)return floorColor;
 vec2 g=map.xy*2.-1.;
 vec3 N=normalize(vec3(g.x,1.,g.y)),dir=reflect(rd,N);
 float f=.024+.976*pow(1.-sat(dot(-rd,N)),5.);
 vec3 sky=vec3(.82,.856,.90)+vec3(1.4)*pow(sat(dot(dir,normalize(key))),25.);
 vec4 hit=vec4(0.);
 if(reflections&&dir.y>0.&&dot(p.xz,dir.xz)<.035)hit=reflectScreen(p,dir);
 vec3 pool=mix(floorColor*vec3(.866,.885,.897),mix(sky,hit.rgb,hit.a),sat(f+.072+.24*hit.a));
 pool*=1.-.30*sat(length(g))*(.55+.45*dot(normalize(g+1e-5),vec2(.8,-.6)));
 pool+=vec3(.65)*pow(sat(dot(dir,normalize(vec3(-.4,.74,-.51)))),24.)*(1.-shadow)*smoothstep(.05,.31,length(g));
 return mix(floorColor,pool*(1.-.1*map.a),map.b);
}
void main(){
 vec3 rd=normalize(mat3(world)*(invProj*vec4(st*2.-1.,1.,1.)).xyz);
 vec3 ro=world[3].xyz;
 gl_FragColor=vec4(rd.y<-.0001?ground(ro-rd*ro.y/rd.y,rd):vec3(.963,.967,.97),1.);
}`
export function realtime(r,camera,args){
 const water=new T.WebGLRenderTarget(1536,1536,{depthBuffer:false})
 const bake=screen(bakeWater,{})
 r.setRenderTarget(water);r.render(bake,camera);r.setRenderTarget(null)
 bake.geometry.dispose();bake.material.dispose()
 const floor=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
 const u={...args,steps:{value:32},waterMap:{value:water.texture},floorImage:{value:floor.texture}}
 const shader=screen(floorShader,u)
 const combine=screen(`uniform sampler2D beauty,depthTex,floorImage;
 void main(){
  gl_FragColor=texture2D(depthTex,st).r<1.?texture2D(beauty,st):texture2D(floorImage,st);
 }`,u)
 return {
  resize(w,h,profile){
   floor.setSize(Math.round(w*profile.ssr),Math.round(h*profile.ssr))
   u.steps.value=profile.steps
  },
  render(buffer){
   r.setRenderTarget(floor);r.render(shader,camera)
   r.setRenderTarget(buffer);r.render(combine,camera);r.setRenderTarget(null)
  }
 }
}


