import * as T from 'three'
import {noise} from './noise.mjs'
import {screen} from './maps.js'

// Periodic 3D turbulence stored in two channels. The cells move in world
// space with the rising plume rather than following the screen.
function turbulence(){
 const L=96,voxels=new Uint8Array(L**3*2)
 let k=0
 for(let z=0;z<L;z++)for(let y=0;y<L;y++)for(let x=0;x<L;x++){
  const n=(s,b)=>noise(s*x/L+b,s*y/L,s*z/L,s-1)
  const f=.55*n(8,0)+.27*n(16,5)+.12*n(32,12)+.06*n(64,15)
  voxels[k++]=128+126*f
  voxels[k++]=128+126*(.78*n(8,4)+.22*n(16,2))
 }
 const tex=new T.Data3DTexture(voxels,L,L,L)
 tex.format=T.RGFormat;tex.minFilter=tex.magFilter=T.LinearFilter
 tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping
 tex.needsUpdate=true
 return tex
}
const medium=`
uniform highp sampler3D eddies;
uniform sampler2D sceneDepth,lightDepth;
uniform mat4 invProj,world,lightVP;
uniform float gasStrength,beamStrength; uniform float time; uniform int slices;
float sq(float a){return a*a;}
float sat(float x){return clamp(x,0.,1.);}
float sunlit(vec3 p){
 vec3 proj=(lightVP*vec4(p,1.)).xyz*.5+.5;
 float z=texture2D(lightDepth,proj.xy).r;
 return smoothstep(-.003,.003,z-proj.z+.001);
}
void main(){
 vec2 xy=st*2.-1.;
 vec4 endpoint=invProj*vec4(xy,texture2D(sceneDepth,st).r*2.-1.,1.);
 vec3 ro=world[3].xyz,dir=normalize(mat3(world)*endpoint.xyz);
 float end=length(endpoint.xyz)/endpoint.w;
 if(dir.y<0.)end=min(end,-ro.y/dir.y);
 vec3 a=(vec3(-2.1,.12,-2.1)-ro)/(dir+1e-8),b=(vec3(2.1,4.3,2.1)-ro)/(dir+1e-8);
 vec3 lo=min(a,b),hi=max(a,b);
 float t=max(0.,max(lo.x,max(lo.y,lo.z)));
 end=min(end,min(hi.x,min(hi.y,hi.z)));
 if(t>=end){gl_FragColor=vec4(0.);return;}
 float ds=(end-t)/float(slices);
 t+=ds*(.33+.34*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))));
 vec3 sum=vec3(0.);
 float trans=1.;
 for(int i=0;i<42;i++,t+=ds){
  if(i>=slices)break;
  vec3 p=ro+dir*t;
  float h=p.y;
  vec3 q=p-vec3(.055*time,.41*time,-.026*time);
  vec2 warp=texture(eddies,q*.31).rg-.5;
  vec2 u=p.xz+.56*warp;
  float drift=.18*sin(3.22*h-time*1.36)+.14*sin(1.86*h-time*.73);
  u.x+=drift;
  float fade=smoothstep(.33,.95,h)*(1.-smoothstep(2.11,3.34,h));
  vec2 path=vec2(-.71+.14*(h-1.),.56-.23*(h-1.));
  vec2 d=(u-path)/(.24+.092*h);
  float left=exp(-dot(d,d));
  d=(u-vec2(.62,.03+.18*sin(h*3.-time*.86)))/(.19+.089*h);
  float right=exp(-dot(d,d));
  d=(u-vec2(.08,-.21))/(.285+.065*h);
  float crown=exp(-dot(d,d))*smoothstep(1.15,1.88,h);
  float vapor=fade*(left*1.35+right*.96+crown*1.29);
  vec2 axis=vec2(.19,-.09)+vec2(.245,-.17)*(h-1.4);
  float radius=length(p.xz-axis)/max(.2,.57-.078*h);
  float beam=exp(-radius*radius*1.4)*smoothstep(.55,2.26,h)*(1.-smoothstep(3.42,4.3,h));
  if(vapor+beam<.004)continue;
  vec3 w=q*.69+vec3(warp.x,warp.y,warp.x)*.16;
  vec2 wisps=texture(eddies,w).rg;
  float f=wisps.x+.27*(texture(eddies,w*2.7).r-.5)+.24*warp.y;
  float density=gasStrength*(1.-.52*smoothstep(.63,.98,-dir.y))*vapor*(.052+1.48*smoothstep(.35,.74,f));
  float light=sunlit(p);
  float shaft=beamStrength*beam*light*(1.-.77*smoothstep(.63,.98,-dir.y))*(.76+.49*wisps.y);
  float absorb=exp(-density*ds);
  vec3 tint=mix(vec3(.119,.147,.039),vec3(.434,.488,.178),sat(.61*light+.48*wisps.y));
  sum+=trans*(tint*(1.-absorb)+vec3(1.,.97,.78)*shaft*(.21+.75*density)*ds);
  trans*=absorb;
 }
 gl_FragColor=vec4(sum,1.-trans);
}`
const mixLayers=`
uniform sampler2D still,fly,gas,sceneDepth,flyDepth;
uniform mat4 invProj,world;
uniform vec3 locations[6]; uniform int flyCount; uniform float exposure;
void main(){
 vec4 insect=texture2D(fly,st);
 vec3 surface=texture2D(still,st).rgb;
 float depth=texture2D(sceneDepth,st).r;
 if(depth<1.&&insect.a<1.){
  vec4 view=invProj*vec4(st*2.-1.,2.*depth-1.,1.);
  vec3 q=(world*vec4(view.xyz/view.w,1.)).xyz;
  for(int i=0;i<6;i++){
   if(i>=flyCount)break;
   vec3 delta=q-locations[i]+vec3(-.009,.024,.012);
   surface*=1.-.47*exp(-dot(delta,delta)*450.);
  }
 }
 vec3 color=surface*(1.-insect.a)+insect.rgb;
 vec4 mist=texture2D(gas,st);
 if(insect.a>.1&&texture2D(flyDepth,st).r<depth)mist*=1.-.74*insect.a;
 gl_FragColor=vec4((color*(1.-mist.a)+mist.rgb)*exposure,1.);
 #include <colorspace_fragment>
}`
export function effects(r,camera,body,swarm,meshDepth,settings){
 const insects=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),samples:0})
 const fog=new T.WebGLRenderTarget(1,1,{depthBuffer:false,type:r.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType})
 const blocker=new T.Mesh(body.geometry,new T.MeshBasicMaterial({colorWrite:false}))
 blocker.renderOrder=-10
 const sun=new T.OrthographicCamera(-3,3,3,-3,.05,11)
 sun.position.set(1.47,7.4,-1.11);sun.lookAt(.13,1.17,-.03)
 sun.updateMatrixWorld()
 const shadow=new T.WebGLRenderTarget(768,768,{depthTexture:new T.DepthTexture(768,768,T.UnsignedIntType)})
 r.setRenderTarget(shadow);r.render(blocker,sun);r.setRenderTarget(null)
  // Occlude insects using the existing scene depth. Only their tiny fragments
 // are tested, instead of submitting the 255k-triangle body every frame.
 const size=new T.Vector2()
 const materials=new Set()
 swarm.scene.traverse(o=>{if(o.material)materials.add(o.material)})
 for(const m of materials)m.onBeforeCompile=s=>{
  s.uniforms.opaqueDepth={value:meshDepth}
  s.uniforms.destSize={value:size}
  s.fragmentShader='uniform sampler2D opaqueDepth; uniform vec2 destSize;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>',`
   #include <clipping_planes_fragment>
   if(gl_FragCoord.z>texture2D(opaqueDepth,gl_FragCoord.xy/destSize).r)discard;`)
 }
 const args={gasStrength:settings.gas,beamStrength:settings.beam,slices:{value:32},time:{value:0},invProj:{value:camera.projectionMatrixInverse},world:{value:camera.matrixWorld},
  eddies:{value:turbulence()},sceneDepth:{value:meshDepth},lightDepth:{value:shadow.depthTexture},
  lightVP:{value:new T.Matrix4().multiplyMatrices(sun.projectionMatrix,sun.matrixWorldInverse)}}
 const clouds=screen(medium,args)
 const layers={exposure:settings.exposure,flyCount:settings.flies,flyDepth:{value:insects.depthTexture},invProj:args.invProj,world:args.world,sceneDepth:args.sceneDepth,locations:{value:swarm.bugs.map(b=>b.root.position)},still:{value:null},fly:{value:insects.texture},gas:{value:fog.texture}}
 const output=screen(mixLayers,layers)
 let fogTime=-1,hz=30
 function resize(w,h,profile){
  size.set(w,h);args.slices.value=profile.slices;hz=profile.fogHz;fogTime=-1
  insects.setSize(w,h)
  const scale=Math.min(profile.fogScale,profile.fogMax/Math.max(w,h))
  fog.setSize(Math.ceil(w*scale),Math.ceil(h*scale))
 }
 function paint(tex,t,changed){
  if(settings.flies.value)swarm.update(t,settings.flies.value)
  args.time.value=t
  layers.still.value=tex
  r.setClearColor(0x000000,0)
  r.setRenderTarget(insects);if(settings.flies.value)r.render(swarm.scene,camera);else r.clear()
  if(changed||t-fogTime>=1/hz-.003){r.setRenderTarget(fog);r.render(clouds,camera);fogTime=t}
  r.setRenderTarget(null);r.render(output,camera)
 }
 return {paint,resize}
}



