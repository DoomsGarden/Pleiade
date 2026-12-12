#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 uv;out vec4 frag;
uniform vec3 uSunDirection;
uniform vec3 uMoonDirection;
uniform vec3 uMoonBodyPole;
uniform vec3 uMoonBodyPrime;
uniform vec2 uMoonShadowRadii;
uniform vec2 uPlanetShadowRadii;
uniform float uSunRadius;
uniform float uMoonRadius;
uniform vec3 uLightColor;
uniform vec3 uCloudLightColor;
uniform vec3 uSkyLightDirection;
uniform float uDaylight;
uniform float uSkyAmbient;
uniform float uCloudAmbient;
uniform float uStarAngle;
uniform float uLatitude;
uniform sampler2D uStars;
uniform float uSkyPixelAngle;
uniform float uWorldSeed;
uniform float uCloudAmount;
uniform float uCloudTime;
uniform vec3 uSkyObserver;
uniform float uPlanetRadiusMeters;
uniform bool uOrbitView;
uniform bool uFarOrbit;
float skyHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7))+uWorldSeed)*43758.5453);}
float skyNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(skyHash(i),skyHash(i+vec3(1,0,0)),f.x),mix(skyHash(i+vec3(0,1,0)),skyHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(skyHash(i+vec3(0,0,1)),skyHash(i+vec3(1,0,1)),f.x),mix(skyHash(i+vec3(0,1,1)),skyHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float moonRelief(vec3 p){
 vec3 cell=floor(p*9.0);float crater=0.0;
 for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
 vec3 c=cell+vec3(float(x),float(y),float(z));vec3 centre=c+vec3(skyHash(c),skyHash(c+23.0),skyHash(c+47.0));
 float radius=.08+.62*skyHash(c+81.0),r=length(p*9.0-centre)/radius;
 crater+= .025*exp(-pow((r-1.0)*8.0,2.0))-.025*(1.0-smoothstep(.0,1.0,r));}
 return crater+.02*skyNoise(p*60.0);
}
// Near ray-sphere intersection in units of the satellite radius. Clamp AA rays to the limb.
vec3 finiteMoonNormal(vec3 ray,float sinRadius){
 vec3 across=(ray-uMoonDirection*dot(ray,uMoonDirection))/sinRadius;
 across/=max(1.0,length(across));
 float across2=dot(across,across);
 float depth=sqrt(max(0.0,1.0-across2));
 float rayCos=sqrt(1.0-sinRadius*sinRadius*across2);
 return across*(rayCos-sinRadius*depth)-uMoonDirection*(rayCos*depth+sinRadius*across2);
}
// Approximate the apparent discs in the angular plane, scaled by the star radius.
float visibleStarFraction(vec3 occluder,float radius){
 float d=atan(length(cross(uSunDirection,occluder)),dot(uSunDirection,occluder))/uSunRadius;
 float r=asin(radius/length(occluder))/uSunRadius;
 if(d>=1.0+r)return 1.0;
 if(d<=abs(1.0-r))return max(0.0,1.0-r*r);
 float offset=clamp((1.0+(d-r)*(d+r))/(2.0*d),-1.0,1.0);
 float halfChord=sqrt(max(0.0,(1.0-offset)*(1.0+offset)));
 float occluderCos=(d-offset)/r,occluderSin=halfChord/r;
 // atan retains the small segment angle when a large occluder is near tangency.
 float occluderArea=r*r*(atan(occluderSin,occluderCos)-occluderSin*occluderCos);
 float overlap=acos(offset)-offset*halfChord+occluderArea;
 return clamp(1.0-overlap/3.14159265359,0.0,1.0);
}
vec3 pointStars(vec3 q){
 vec2 uv=vec2(fract(atan(q.y,q.x)/6.28318530718),asin(clamp(q.z,-1.0,1.0))/3.14159265359+.5);
 ivec2 size=textureSize(uStars,0),cell=ivec2(floor(uv*vec2(size)));vec3 sum=vec3(0);
 float sigma=max(uSkyPixelAngle*.42,.00001);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
 ivec2 at=cell+ivec2(x,y);at.x=(at.x+size.x)%size.x;at.y=clamp(at.y,0,size.y-1);vec4 star=texelFetch(uStars,at,0);
 if(star.z<=0.0)continue;vec3 axis=vec3(cos(star.y)*cos(star.x),cos(star.y)*sin(star.x),sin(star.y));float distance=length(q-axis)/sigma;
 vec3 tint=mix(vec3(1.0,.78,.60),vec3(.70,.85,1.0),star.w);
 float flux=pow(star.z,3.0)*3.0;
 sum+=tint*flux*(exp(-.5*distance*distance)+.018*star.z*exp(-.04*distance*distance));}
 return sum;
}
float cloudRadialDelta(vec3 p,float altitude){
 return (p.y-altitude)*(2.0*uPlanetRadiusMeters+p.y+altitude)+dot(p.xz,p.xz);
}
float cloudAltitude(vec3 p){
 if(uPlanetRadiusMeters<=0.0)return p.y;
 float radius=uPlanetRadiusMeters,delta=cloudRadialDelta(p,0.0);
 return delta/(sqrt(radius*radius+delta)+radius);
}
float cloudDensity(vec3 p,float base,float top){
 float height=(cloudAltitude(p)-base)/(top-base);if(height<=0.0||height>=1.0)return 0.0;
 vec3 wind=base<2000.0?vec3(.006,0.0,.0025):vec3(.009,0.0,-.002);
 vec3 q=p*.0012+wind*uCloudTime;
 vec3 detail=q*2.7+vec3(.002,.005,-.005)*uCloudTime;
 float shape=skyNoise(q)*.70+skyNoise(detail)*.30;
 return smoothstep(1.0-uCloudAmount*.70,1.0-uCloudAmount*.70+.17,shape)*smoothstep(0.0,.18,height)*(1.0-smoothstep(.65,1.0,height));
}
const float cloudReach=6000.0;
const vec4 clearCloud=vec4(0.0,0.0,0.0,1.0);
// Concentrate panorama rows near grazing rays through the curved shells.
const float cloudPolarWeight=.65;
float cloudCacheLatitude(float v){
 float linear=(v-.5)*3.14159265359;
 if(uPlanetRadiusMeters<=0.0)return linear;
 return linear*(1.0-cloudPolarWeight+cloudPolarWeight*abs(v*2.0-1.0));
}
vec2 cloudHeights(int layer){return layer==0?vec2(900.0,1700.0):vec2(3200.0,3650.0);}
vec2 cloudInterval(float y,float dy,vec2 heights){
 if(abs(dy)<.000001)return y>heights.x&&y<heights.y?vec2(0.0,cloudReach):vec2(0.0);
 vec2 hits=(heights-y)/dy;
 return clamp(vec2(min(hits.x,hits.y),max(hits.x,hits.y)),0.0,cloudReach);
}
vec2 cloudSphereRoots(float b,float c){
 float discriminant=b*b-c;
 if(discriminant<=0.0)return vec2(0.0);
 float root=sqrt(discriminant);
 float q=-b+(b<0.0?root:-root);
 float other=c/q;
 return vec2(min(q,other),max(q,other));
}
vec4 cloudShell(vec3 origin,float b,vec2 heights,float reach){
 vec2 outer=clamp(cloudSphereRoots(b,cloudRadialDelta(origin,heights.y)),0.0,reach);
 vec2 inner=clamp(cloudSphereRoots(b,cloudRadialDelta(origin,heights.x)),0.0,reach);
 if(inner.y<=inner.x)return vec4(outer,0.0,0.0);
 return vec4(outer.x,min(outer.y,inner.x),max(outer.x,inner.y),outer.y);
}
ivec2 cloudSamples(vec4 intervals){
 vec2 lengths=max(intervals.yw-intervals.xz,vec2(0.0));
 if(lengths.x==0.0)return ivec2(0,24);
 if(lengths.y==0.0)return ivec2(24,0);
 int first=int(clamp(floor(24.0*lengths.x/(lengths.x+lengths.y)+.5),1.0,23.0));
 return ivec2(first,24-first);
}
void marchCloud(vec3 origin,vec3 d,float distance,vec2 heights,vec2 interval,int count,inout vec3 accum,inout float trans){
 float end=min(distance,interval.y);if(end<=interval.x)return;
 // Keep the same samples up to the last, possibly partial, step.
 float stepSize=(interval.y-interval.x)/float(count);
 float jitter=.25+.5*skyHash(floor(d*2000.0));
 for(int i=0;i<24;i++){
 if(i>=count)break;
 float start=interval.x+float(i)*stepSize;
 float segment=min(stepSize,end-start);if(segment<=0.0)break;
 vec3 pos=origin+d*(start+jitter*segment);
 float extinction=cloudDensity(pos,heights.x,heights.y)*.004;
 float alpha=1.0-exp(-extinction*segment);
 float toward=cloudDensity(pos+uSkyLightDirection*220.0,heights.x,heights.y);
 float light=exp(-toward*2.0),forward=pow(max(dot(d,uSkyLightDirection),0.0),12.0);
 // The cloud samples already estimate local extinction toward the light.
 vec3 scatter=vec3(.10,.14,.20)*uCloudAmbient+uCloudLightColor*.16*(light+.35*forward);
 accum+=trans*alpha*scatter;trans*=1.0-alpha;if(trans<.015)break;
 }
}
vec4 cloudVolume(vec3 origin,vec3 d,float distance){
 if(uOrbitView||uCloudAmount<=0.0)return clearCloud;
 vec3 accum=vec3(0.0);float trans=1.0;
 if(uPlanetRadiusMeters<=0.0){
  for(int layer=0;layer<2;layer++){
   vec2 heights=cloudHeights(d.y>=0.0?layer:1-layer);
   marchCloud(origin,d,distance,heights,cloudInterval(origin.y,d.y,heights),24,accum,trans);
  }
  return vec4(accum,trans);
 }
 if(cloudAltitude(origin)+min(distance,cloudReach)<cloudHeights(0).x)return clearCloud;
 float delta=cloudRadialDelta(origin,0.0),b=dot(origin,d)+uPlanetRadiusMeters*d.y;
 if(delta<0.0&&b<0.0)return clearCloud;
 vec2 planet=cloudSphereRoots(b,delta);
 float reach=b<0.0&&planet.y>0.0?min(cloudReach,max(planet.x,0.0)):cloudReach;
 vec4 lower=cloudShell(origin,b,cloudHeights(0),reach),upper=cloudShell(origin,b,cloudHeights(1),reach);
 vec2 intervals[4]=vec2[4](lower.xy,lower.zw,upper.xy,upper.zw);
 ivec4 samples=ivec4(cloudSamples(lower),cloudSamples(upper));
 // A tangent can traverse the same shell twice. Integrate the nonempty pieces in ray order.
 for(int segment=0;segment<4;segment++){
  int nearest=-1;
  float start=distance;
  for(int index=0;index<4;index++){
   vec2 span=intervals[index];
   if(span.x<span.y&&span.x<start){nearest=index;start=span.x;}
  }
  if(nearest<0||trans<.015)break;
  marchCloud(origin,d,distance,cloudHeights(nearest/2),intervals[nearest],samples[nearest],accum,trans);
  intervals[nearest]=vec2(0.0);
 }
 return vec4(accum,trans);
}
vec3 orbitRadial(vec3 origin){
 return vec3(origin.x,origin.y+uPlanetRadiusMeters,origin.z)/uPlanetRadiusMeters;
}

void main(){float lon=uv.x*6.28318530718,lat=cloudCacheLatitude(uv.y);vec3 ray=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));frag=cloudVolume(uSkyObserver,ray,cloudReach);}