// Shared linear-light shading. Both paths operate in world space, +Y up.
export const common=`
uniform highp sampler3D field;
uniform vec3 origin;
uniform float spacing,limit;
uniform sampler2D pigment,relief;
const vec3 key=vec3(-.36,.83,.425);
const vec3 rim=vec3(.61,.57,-.55);
const vec3 lower=vec3(-1.42,-.006,-1.36);
const vec3 upper=vec3(1.42,2.17,1.36);
float sat(float x){return clamp(x,0.,1.);}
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
float sdf(vec3 p){
 vec3 uv=((p-origin)/spacing+.5)/vec3(textureSize(field,0));
 float d=(texture(field,uv).r*2.-1.)*limit;
 return max(d,length(max(max(lower-p,p-upper),0.))-.00001*(1.-step(0.,d)));
}
float distAt(vec3 p){
 vec3 uv=((p-origin)/spacing+.5)/vec3(textureSize(field,0));
 return (texture(field,uv).r*2.-1.)*limit;
}
vec3 gradient(vec3 p){
 vec2 e=vec2(.009,0.);
 return normalize(vec3(distAt(p+e.xyy)-distAt(p-e.xyy),distAt(p+e.yxy)-distAt(p-e.yxy),distAt(p+e.yyx)-distAt(p-e.yyx)));
}
// Ray-box interval followed by conservative steps through the truncated field.
float traceBody(vec3 ro,vec3 rd){
 vec3 inv=1./(rd+vec3(1e-8)),a=(lower-ro)*inv,b=(upper-ro)*inv;
 vec3 nearB=min(a,b),farB=max(a,b);
 float t=max(.001,max(nearB.x,max(nearB.y,nearB.z)));
 float end=min(farB.x,min(farB.y,farB.z));
 for(int i=0;i<172;i++){
  if(t>end)break;
  float d=distAt(ro+t*rd);
  if(d<.0012)return t;
  t+=max(.002,.79*d);
 }
 return -1.;
}
float visibility(vec3 p,vec3 dir,float radius){
 float t=.016,vis=1.;
 for(int i=0;i<55;i++){
  vec3 q=p+dir*t;
  if(q.y>2.18||vis<.005)break;
  float d=sdf(q);
  if(d<.001)return 0.;
  // Truncation is not a surface. Only use near-surface samples for penumbra.
  if(d<.077)vis=min(vis,d/(radius*t));
  t+=max(.009,d*.86);
 }
 return smoothstep(0.,1.,vis);
}
vec3 brdf(vec3 albedo,vec3 N,vec3 V,vec3 L,float r,float f0,float spread){
 vec3 H=normalize(V+L);
 float nl=sat(dot(N,L)),nv=max(.01,dot(N,V)),nh=sat(dot(N,H));
 float a2=sq(r*r)+spread;
 float D=a2/(3.141593*sq(1.+nh*nh*(a2-1.)));
 float k=sq(r+1.)*.125;
 float G=.25/(mix(nv,1.,k)*mix(nl,1.,k));
 float F=f0+(1.-f0)*pow(1.-sat(dot(V,H)),5.);
 return nl*((1.-F)*albedo*.31831+F*D*G);
}
vec3 bodyLight(vec3 p,vec3 normal,vec3 V,float lod){
 vec3 w=pow(abs(normal),vec3(5.)); w/=dot(w,vec3(1.));
 vec3 u=p*.65;
 vec2 x=u.yz,y=u.zx+.32,z=u.xy+.68;
 vec4 A=textureLod(relief,x,lod),B=textureLod(relief,y,lod),C=textureLod(relief,z,lod);
 vec4 R=A*w.x+B*w.y+C*w.z;
 vec4 P=textureLod(pigment,x,lod)*w.x+textureLod(pigment,y,lod)*w.y+textureLod(pigment,z,lod)*w.z;
 vec3 slopes=vec3(0.,A.rg-.5)*w.x+vec3(B.g-.5,0.,B.r-.5)*w.y+vec3(C.rg-.5,0.)*w.z;
 vec3 N=normalize(normal+2.95*slopes);
 float m=noise2(p.xz*3.+p.y*vec2(2.4,-3.1));
 float l=noise2(p.xy*6.2+p.z*3.);
 float wet=sat(.26+.43*m+.57*l-1.3*(P.a-.34));
 float r=clamp(P.a+.12-.22*wet,.19,.57);
 vec3 base=pow(P.rgb,vec3(2.2))*vec3(.70,.64,.80)*exp(.68*(m-.5)+.54*(l-.5)+.78*(R.b-.5));
 float ao=R.a*(.49+.51*smoothstep(.0,.33,p.y));
 ao*=.5+.5*sat((sdf(p+normal*.074)+.005)/.075);
 ao*=.53+.47*sat(sdf(p+normal*.19)/.074);
 float lit=visibility(p+normal*.012,key,.19);
 vec3 col=base*(.27+.16*N.y)*ao;
 col+=brdf(base,N,V,normalize(key),r,.031,.018)*vec3(2.12,2.08,2.04)*lit;
 col+=brdf(base,N,V,normalize(rim),r,.029,.018)*vec3(1.16,1.12,1.09)*ao;
 vec3 fill=normalize(vec3(.24,.21,1.));
 col+=brdf(base,N,V,fill,r,.027,.029)*vec3(.45,.51,.61)*ao;
 // Narrow reflection from the liquid film.
 col+=brdf(vec3(0.),N,V,normalize(key),.16,.020,.004)*wet*lit*.47;
 col+=brdf(vec3(0.),N,V,normalize(vec3(-.35,.25,1.)),.19,.032,.005)*wet*ao*.82;
 return col*mix(.41,1.,ao);
}
`
export const meshVertex=`
 varying vec3 wp,wn;
 void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  wn=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
 }`
export const meshFragment=common+`
 varying vec3 wp,wn;
 void main(){
  float lod=max(0.,log2(length(dFdx(wp))*1500.));
  gl_FragColor=vec4(bodyLight(wp,normalize(wn),normalize(cameraPosition-wp),lod),1.);
 }`
export const floorBake=common+`
 void main(){
  vec2 p=(st-.5)*7.;
  vec3 pos=vec3(p.x,.003,p.y);
  float occ=0.,ambient=0.;
  for(int i=0;i<24;i++){
   float a=float(i)*2.39996;
   vec2 q=sqrt((float(i)+.5)/24.)*vec2(cos(a),sin(a));
   vec3 d=normalize(key+vec3(q.x,0.,q.y)*.35);
   occ+=step(.0,traceBody(pos,d));
   float t=traceBody(pos,normalize(vec3(q.x,sqrt(1.-dot(q,q)),q.y)));
   if(t>0.)ambient+=exp(-2.8*t);
  }
  gl_FragColor=vec4(occ/24.,ambient/24.,0.,1.);
 }`
export const composite=common+`
 uniform sampler2D beauty,depthTex,shade;
 uniform mat4 invProj,world,vp;
 uniform vec2 viewport;
 uniform bool traced;
 uniform bool mirror; uniform vec2 jitter; uniform float iteration; uniform sampler2D previous;
 // Screen-space ray march against the resolved geometry depth.
 vec4 ssr(vec3 p,vec3 d){
  vec4 a=vp*vec4(p,1.), b=vp*vec4(d,0.);
  float t=.008;
  for(int i=0;i<74;i++){
   vec4 c=a+t*b;
   vec3 uvz=c.xyz/c.w*.5+.5;
   if(c.w<.01||any(greaterThan(abs(uvz.xy-.5),vec2(.5))))break;
   float z=texture2D(depthTex,uvz.xy).r;
   if(z<1.&&uvz.z>=z){
    float lo=max(0.,t-.065),hi=t;
    for(int j=0;j<5;j++){
     float mid=.5*(lo+hi); vec4 f=a+mid*b;
     vec3 r=f.xyz/f.w*.5+.5;
     if(r.z>=texture2D(depthTex,r.xy).r)hi=mid;else lo=mid;
    }
    vec4 f=a+hi*b;
    vec2 coord=f.xy/f.w*.5+.5;
    float edge=min(.5-abs(coord.x-.5),.5-abs(coord.y-.5));
    float gap=abs(f.z/f.w*.5+.5-texture2D(depthTex,coord).r)*f.w*f.w/.04;
    edge*=1.-smoothstep(.05,.78,gap);
    float trust=smoothstep(.0,.08,edge);
    if(trust<.99||abs(distAt(p+hi*d))>.012){
     float tHit=traceBody(p,d);
     if(tHit<0.)return vec4(0.);
     vec3 q=p+tHit*d;
     return vec4(bodyLight(q,gradient(q),-d,4.),1.);
    }
    return vec4(texture2D(beauty,coord).rgb,1.);
   }
   t+=.021+.00058*float(i);
  }
  return vec4(0.);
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
 float shadowAt(vec2 p){
  vec2 uv=p/7.+.5,e=vec2(.0026,0.);
  return texture2D(shade,uv).r*.28+.18*(texture2D(shade,uv+e).r+texture2D(shade,uv-e).r+texture2D(shade,uv+e.yx).r+texture2D(shade,uv-e.yx).r);
 }
 vec3 ground(vec3 p,vec3 rd){
  float r=length(p.xz);
  float vignette=exp(-.075*r*r);
  vec3 white=mix(vec3(.963,.967,.97),vec3(.87,.883,.89),vignette);
  if(r>3.4)return white;
  float shadeV=shadowAt(p.xz);
  float contact=.54*(1.-smoothstep(.96,1.60,r))+.46*texture2D(shade,p.xz/7.+.5).g;
  vec3 floorColor=white*(1.-.38*shadeV)*(1.-.79*contact);
  float h=waterShape(p.xz);
  float water=smoothstep(-.004,.004,h);
  if(water<.001)return floorColor;
  vec2 e=vec2(.003,0.);
  vec2 slope=vec2(waterShape(p.xz+e)-waterShape(p.xz-e),waterShape(p.xz+e.yx)-waterShape(p.xz-e.yx))/.006;
  vec2 waves=vec2(noise2(p.xz*7.),noise2(p.xz*9.+.4))-.5;
  vec2 g=-.62*slope*exp(-max(0.,h)*64.)+.029*waves;
  vec3 N=normalize(vec3(g.x,1.,g.y)),dir=reflect(rd,N);
  float f=.024+.976*pow(1.-sat(dot(-rd,N)),5.);
  vec3 sky=vec3(.82,.856,.90)+vec3(1.4)*pow(sat(dot(dir,normalize(key))),25.);
  vec4 hit=vec4(0.);
  if(mirror&&dir.y>0.){
   if(traced){
    float t=traceBody(p,dir);
    if(t>0.){
     vec3 q=p+t*dir;
     hit=vec4(bodyLight(q,gradient(q),-dir,4.),1.);
    }
   }else hit=ssr(p,dir);
  }
  vec3 reflected=mix(sky,hit.rgb,hit.a);
  vec3 pool=floorColor*vec3(.866,.885,.897);
  pool=mix(pool,reflected,sat(f+.072+.24*hit.a));
  pool*=1.-.30*sat(length(g))*(.55+.45*dot(normalize(g+1e-5),vec2(.8,-.6)));
  pool+=vec3(.65)*pow(sat(dot(dir,normalize(vec3(-.4,.74,-.51)))),24.)*(1.-shadeV)*smoothstep(.05,.31,length(g));
  pool*=1.-.1*exp(-abs(h)*300.);
  return mix(floorColor,pool,water);
 }
 void main(){
  vec3 rd=normalize(mat3(world)*(invProj*vec4((st+jitter/viewport)*2.-1.,1.,1.)).xyz);
  vec3 ro=world[3].xyz;
  vec3 c;
  float t=traced?traceBody(ro,rd):-1.;
  if(traced&&t>0.){
   vec3 p=ro+rd*t;
   vec3 n=gradient(p);
   c=bodyLight(p,n,-rd,max(0.,log2(830.*t/viewport.y)));
   // One cosine-weighted indirect ray. Nearby folds block the sky,
   // the illuminated floor contributes a diffuse bounce.
   vec3 tangent=normalize(cross(n,abs(n.y)<.95?vec3(0,1,0):vec3(1,0,0)));
   float a=6.2831853*fract(rand(gl_FragCoord.xy)+iteration*.618034);
   float u=fract(rand(gl_FragCoord.yx+.75)+iteration*.41421);
   vec3 wi=sqrt(1.-u)*n+sqrt(u)*(cos(a)*tangent+sin(a)*cross(n,tangent));
   vec3 s=p+n*.009;
   float bounce=traceBody(s,wi);
   if(bounce>0.){
    vec3 q=s+wi*bounce;
    c=c*.84+vec3(.074,.023,.011)*bodyLight(q,gradient(q),-wi,5.);
   }else if(wi.y<-.001){
    vec3 q=s-wi*s.y/wi.y;
    c+=vec3(.011,.004,.002)*(1.-.81*shadowAt(q.xz));
   }
  }else if(!traced&&texture2D(depthTex,st).r<1.){
   c=texture2D(beauty,st).rgb;
  }else if(rd.y<-.0001){
   c=ground(ro-rd*ro.y/rd.y,rd);
  }else c=vec3(.963,.967,.97);
  if(iteration>0.)c=mix(texture2D(previous,st).rgb,c,1./(iteration+1.));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`



