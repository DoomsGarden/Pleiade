#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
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
uniform sampler2D uCloudMap;
uniform int uCloudCached;
vec4 cachedCloud(vec3 direction){
 vec3 d=normalize(direction);vec2 size=vec2(textureSize(uCloudMap,0));
 float latitude=asin(clamp(d.y,-1.0,1.0))/3.14159265359;
 if(uPlanetRadiusMeters>0.0){
  // Invert the row transform used when rendering the panorama.
  float linear=1.0-cloudPolarWeight;
  latitude=2.0*latitude/(linear+sqrt(linear*linear+8.0*cloudPolarWeight*abs(latitude)));
 }
 vec2 at=vec2(fract(atan(d.z,d.x)/6.28318530718),latitude+.5)*size-.5;
 ivec2 base=ivec2(floor(at)),dim=ivec2(size);vec2 f=fract(at);
 ivec2 a=ivec2((base.x+dim.x)%dim.x,clamp(base.y,0,dim.y-1)),b=ivec2((base.x+1+dim.x)%dim.x,clamp(base.y+1,0,dim.y-1));
 return mix(mix(texelFetch(uCloudMap,a,0),texelFetch(uCloudMap,ivec2(b.x,a.y),0),f.x),mix(texelFetch(uCloudMap,ivec2(a.x,b.y),0),texelFetch(uCloudMap,b,0),f.x),f.y);
}
vec3 celestialSky(vec3 direction,vec3 origin);
vec3 skyRadiance(vec3 origin,vec3 direction){
 vec3 background=celestialSky(direction,origin);
 if(uCloudAmount<=0.0)return background;
 // Reflections viewed from high above the surface sample the clouds from the shading point.
 bool nearObserver=abs(origin.y-uSkyObserver.y)<96.0;
 vec4 cloud=uCloudCached!=0&&nearObserver?cachedCloud(direction):cloudVolume(origin,normalize(direction),cloudReach);
 return cloud.rgb+background*cloud.a;
}
vec4 cloudToSurface(vec3 origin,vec3 ray,float distance){
 if(uCloudAmount<=0.0)return clearCloud;
 if(uPlanetRadiusMeters>0.0){
  if(uCloudCached!=0&&distance>=cloudReach)return cachedCloud(ray);
  return cloudVolume(origin,ray,distance);
 }
 vec2 lower=cloudInterval(origin.y,ray.y,cloudHeights(0));
 vec2 upper=cloudInterval(origin.y,ray.y,cloudHeights(1));
 bool hitsLower=lower.x<lower.y,hitsUpper=upper.x<upper.y;
 if((!hitsLower||distance<=lower.x)&&(!hitsUpper||distance<=upper.x))return clearCloud;
 // The panorama represents the entire ray. A surface can reuse it only
 // when it is behind every intersected layer.
 if(uCloudCached!=0&&(!hitsLower||distance>=lower.y)&&(!hitsUpper||distance>=upper.y))return cachedCloud(ray);
 return cloudVolume(origin,ray,distance);
}
vec4 planetHorizon(vec3 origin,out float orbitalSine){
 orbitalSine=0.0;
 if(uOrbitView){
  vec3 radial=orbitRadial(origin);
  float inverseDistance=inversesqrt(dot(radial,radial));
  orbitalSine=inverseDistance;
  float depression=(sqrt(max(cloudRadialDelta(origin,0.0),0.0))/uPlanetRadiusMeters)*inverseDistance;
  return vec4(radial*inverseDistance,depression);
 }
 float height=max(origin.y,0.0),radius=uPlanetRadiusMeters;
 vec3 radial=vec3(origin.x,radius+height,origin.z);
 float inverseDistance=inversesqrt(dot(radial,radial));
 // Positive cosine of the depression; factoring avoids subtracting two large squares.
 float depression=sqrt(height*(2.0*radius+height)+dot(origin.xz,origin.xz))*inverseDistance;
 return vec4(radial*inverseDistance,depression);
}
vec3 planetSurfaceNormal(vec3 origin,vec3 direction){
 if(uOrbitView){
  // Closest point to the sphere centre, in radii. Recover the near intersection
  // without subtracting the full view distance from the orbital origin.
  vec3 transverse=cross(direction,cross(orbitRadial(origin),direction));
  float halfChord=sqrt(max(0.0,1.0-dot(transverse,transverse)));
  return normalize(transverse-direction*halfChord);
 }
 // Work in radii. Use the factored altitude and rationalized near root.
 float inverseRadius=1.0/uPlanetRadiusMeters;
 vec3 radial=origin*inverseRadius+vec3(0.0,1.0,0.0);
 float delta=cloudRadialDelta(origin,0.0)*inverseRadius*inverseRadius;
 float b=dot(radial,direction),discriminant=b*b-delta;
 // Pixels that straddle the limb can fall just outside the sphere.
 float t=max(-b,0.0);
 if(b<0.0&&discriminant>0.0)t=delta/(-b+sqrt(discriminant));
 return normalize(radial+direction*t);
}
vec3 planetSurfaceRadiance(vec3 origin,vec3 direction){
 vec3 n=planetSurfaceNormal(origin,direction);
 // Broad, seeded mineral variation in body-fixed coordinates.
 float terrain=smoothstep(.20,.80,skyNoise(n*5.1));
 vec3 albedo=mix(vec3(.070,.102,.112),vec3(.156,.129,.085),terrain);
 float sunlight=max(dot(n,uSunDirection),0.0);
 if(uPlanetShadowRadii.x>0.0&&sunlight>0.0){
  vec3 satellite=-uMoonBodyPrime*uPlanetShadowRadii.x-n;
  sunlight*=visibleStarFraction(satellite,uPlanetShadowRadii.y);
 }
 return albedo*(vec3(.012,.017,.023)+sunlight*vec3(1.14,1.04,.90));
}
vec3 celestialSky(vec3 direction,vec3 origin){
 vec3 d=normalize(direction);
 float pixel=max(uSkyPixelAngle*.45,.000001);
 float above=d.y,skyCoverage=1.0,h=max(d.y,0.0);
 if(uPlanetRadiusMeters>0.0){
  float orbitalSine;
  vec4 horizon=planetHorizon(origin,orbitalSine);
  float radialDirection=dot(d,horizon.xyz);
  above=radialDirection+horizon.w;
  if(uFarOrbit){
   if(radialDirection<0.0){
    // Compare angular sines at the distant limb to keep sub-pixel precision.
    float gap=length(cross(d,horizon.xyz))-orbitalSine;
    float limbPixel=pixel*horizon.w;
    skyCoverage=smoothstep(-limbPixel,limbPixel,gap);
   }
  }else{
   // Convert angular pixel width to the slope of the dot product at the limb.
   float limbPixel=uOrbitView?pixel*sqrt(max(.0001,1.0-horizon.w*horizon.w)):pixel;
   skyCoverage=smoothstep(-limbPixel,limbPixel,above);
  }
  h=clamp(above/(1.0+horizon.w),0.0,1.0);
 }
 vec3 night=mix(vec3(.006,.009,.018),vec3(.0007,.0015,.004),sqrt(h));
 vec3 day=mix(vec3(.38,.49,.60),vec3(.045,.18,.42),sqrt(h));
 float dusk=exp(-abs(uSunDirection.y)*12.0)*(1.0-h)*(1.0-h);
 vec3 color=mix(night,day,uDaylight)+vec3(.48,.115,.025)*dusk*pow(max(dot(d,uSunDirection)*.5+.5,0.0),6.0);
 // The local atmosphere and its reflections keep their previous radiance.
 float spaceBlend=0.0;
 if(uPlanetRadiusMeters>0.0&&(uOrbitView||origin.y>6000.0))spaceBlend=smoothstep(6000.0,100000.0,cloudAltitude(origin));
 vec3 planet=vec3(0.0);
 if(skyCoverage<1.0){
  vec3 surface=mix(vec3(.0035,.0045,.007),vec3(.085,.110,.105),uDaylight);
  planet=mix(surface,color,.45*exp(min(above,0.0)*10.0));
  if(spaceBlend>0.0)planet=mix(planet,planetSurfaceRadiance(origin,d),spaceBlend);
  if(skyCoverage<=0.0)return planet;
 }
 if(spaceBlend>0.0)color=mix(color,vec3(.0002,.0003,.0005),spaceBlend);
 if((uDaylight<.3||spaceBlend>0.0)&&(uFarOrbit||above>0.0)){
  float lat=uLatitude;vec3 q=vec3(d.x,d.y*cos(lat)+d.z*sin(lat),-d.y*sin(lat)+d.z*cos(lat));
  float a=uStarAngle;q=vec3(cos(a)*q.x+sin(a)*q.y,-sin(a)*q.x+cos(a)*q.y,q.z);
  float daylightVisibility=1.0-smoothstep(0.0,.3,uDaylight),horizonVisibility=smoothstep(0.0,.12,above);
  if(spaceBlend>0.0){
   daylightVisibility=mix(daylightVisibility,1.0,spaceBlend);
   horizonVisibility=mix(horizonVisibility,1.0,spaceBlend);
  }
  color+=pointStars(q)*daylightVisibility*horizonVisibility;
 }
 // Chord distance keeps disc edges stable even when their radius is a fraction of a degree.
 float sunEdge=2.0*sin(uSunRadius*.5),sunDistance=length(d-uSunDirection);
 float sunAA=min(pixel,sunEdge*.55);
 if(sunDistance<sunEdge+sunAA&&(uOrbitView||above>-.02)){
  vec3 sunNormal=(d-uSunDirection*dot(d,uSunDirection))/sin(uSunRadius);
  float mu=sqrt(clamp(1.0-dot(sunNormal,sunNormal),0.0,1.0));
  float granulation=.94+.06*skyNoise(sunNormal*70.0);
  float coverage=1.0-smoothstep(sunEdge-sunAA,sunEdge+sunAA,sunDistance);
  color+=vec3(12.0,9.0,5.5)*(.4+.6*mu)*granulation*coverage*(uOrbitView?1.0:smoothstep(-.02,.01,above));
 }
 // The same disc occludes the sky behind the fictional moon.
 float moonEdge=2.0*sin(uMoonRadius*.5),moonDistance=length(d-uMoonDirection);
 float moonAA=min(pixel,moonEdge*.55);
 if((uOrbitView||above>0.0)&&moonDistance<moonEdge+moonAA){
 bool finiteOrbit=dot(uMoonBodyPole,uMoonBodyPole)>.5;
 mat3 basis;
 vec3 surface;
 if(finiteOrbit){
  // The prime meridian faces the planet and stays fixed as the camera moves.
  vec3 east=cross(uMoonBodyPole,uMoonBodyPrime);
  basis=mat3(east,uMoonBodyPole,uMoonBodyPrime);
  surface=transpose(basis)*finiteMoonNormal(d,sin(uMoonRadius));
 }else{
  vec3 tangent=normalize(cross(abs(uMoonDirection.y)>.95?vec3(1,0,0):vec3(0,1,0),uMoonDirection));
  vec3 up=cross(uMoonDirection,tangent);
  vec2 xy=vec2(dot(d,tangent),dot(d,up))/sin(uMoonRadius);xy/=max(1.0,length(xy));
  surface=vec3(xy,sqrt(max(0.0,1.0-dot(xy,xy))));
  basis=mat3(tangent,up,-uMoonDirection);
 }
 float relief=moonRelief(surface),e=.003;
 vec3 gradient=vec3(moonRelief(normalize(surface+vec3(e,0,0)))-relief,moonRelief(normalize(surface+vec3(0,e,0)))-relief,0);
 if(finiteOrbit)gradient.z=moonRelief(normalize(surface+vec3(0,0,e)))-relief;
 vec3 reliefNormal=surface-gradient/e*.045;
 vec3 normal=finiteOrbit?normalize(basis*reliefNormal):normalize(basis[0]*reliefNormal.x+basis[1]*reliefNormal.y-uMoonDirection*surface.z);
 float incidence=max(dot(normal,uSunDirection),0.0);
 if(uMoonShadowRadii.x>0.0&&incidence>0.0){
  vec3 planet=uMoonBodyPrime*uMoonShadowRadii.x-(basis*surface)*uMoonShadowRadii.y;
  incidence*=visibleStarFraction(planet,1.0);
 }
 float maria=smoothstep(.36,.65,skyNoise(surface*4.0));float albedo=mix(.18,.42,maria)+relief;
 vec3 lunar=vec3(.94,.93,.89)*albedo*(.006+incidence*2.0);
 float coverage=1.0-smoothstep(moonEdge-moonAA,moonEdge+moonAA,moonDistance);
 color=mix(color,lunar,coverage*(uOrbitView?1.0:smoothstep(0.0,.03,above)));
 }

 return skyCoverage<1.0?mix(planet,color,skyCoverage):color;
}
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.0,1.0);}
uniform vec2 uDepthRange;
float cameraDepth(float depth){
 return uDepthRange.x*uDepthRange.y/(uDepthRange.x+(1.0-depth)*(uDepthRange.y-uDepthRange.x));
}
in vec3 rasterPosition;
in vec3 worldNormal;
out vec4 frag;
uniform sampler2D uOpaqueDepth;
uniform vec3 uEye;
uniform float uExposure;
void main(){
 ivec2 at=ivec2(gl_FragCoord.xy);
 float opaque=texelFetch(uOpaqueDepth,at,0).r;
 if(opaque<.999999&&cameraDepth(gl_FragCoord.z)>=cameraDepth(opaque)-.004)discard;
 vec3 n=normalize(worldNormal);
 vec3 toEye=uEye-rasterPosition;
 vec3 v=normalize(toEye);
 // The pane has negligible distortion. Its transmitted color comes from the actual interior.
 vec3 reflected=reflect(-v,n);
 float horizon=uPlanetRadiusMeters>0.0?1.0:smoothstep(-.08,.012,reflected.y);
 vec3 exterior=vec3(.12,.19,.21)*mix(.025,1.0,uDaylight);
 if(horizon>0.0){
  vec3 sky=skyRadiance(rasterPosition,reflected);
  exterior=mix(exterior,sky,horizon);
 }
 // Both air-glass interfaces contribute when the panes reflect an exposed exterior.
 float fresnel=.08+.92*pow(1.0-clamp(dot(n,v),0.0,1.0),5.0);
 // The composite already contains the atmospheric path to the transmitted background.
 vec4 cloud=cloudToSurface(uEye,-v,length(toEye));
 vec3 displayColor=pow(aces((cloud.rgb+exterior*cloud.a)*uExposure),vec3(1.0/2.2));
 frag=vec4(displayColor,mix(.055,1.0,fresnel));
}
