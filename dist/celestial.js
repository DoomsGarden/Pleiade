import {seasons,weatherModes} from './climate.js?v=0.000.00.031';
import {readFlightAnchor} from './space_position.js?v=0.000.00.057';

// Fictional sky format v1. Independent of browser time and the terrestrial catalogue.
export const TAU=Math.PI*2;
export const angularRadiusBounds=Object.freeze({min:.05,max:2});
export const planetRadiusBounds=Object.freeze({min:100000,max:100000000});
export const satelliteDistanceBounds=Object.freeze({min:64,max:256});
export const moonInclinationBounds=Object.freeze({min:0,max:30});
const defaultRadii={starRadiusDegrees:.006*180/Math.PI,satelliteRadiusDegrees:.007*180/Math.PI};
const minMoonPeriod=2,maxMoonPeriod=1000;
const defaultMoonInclination=.15;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function checkPlanetRadius(radius){
 if(!Number.isFinite(radius)||radius<planetRadiusBounds.min||radius>planetRadiusBounds.max)
  throw new RangeError('El radio planetario debe estar entre 100.000 y 100.000.000 m.');
}
function checkSatelliteDistance(distance){
 if(!Number.isFinite(distance)||distance<satelliteDistanceBounds.min||distance>satelliteDistanceBounds.max)
  throw new RangeError('La distancia del satélite debe estar entre 64 y 256 radios planetarios.');
}
export function setSatelliteDistance(world,distance){
 if(distance!==undefined)checkSatelliteDistance(distance);
 if(distance===world.satelliteDistanceRadii)return false;
 if(distance===undefined)delete world.satelliteDistanceRadii;
 else world.satelliteDistanceRadii=distance;
 return true;
}
function checkMoonInclination(degrees){
 if(!Number.isFinite(degrees)||degrees<moonInclinationBounds.min||degrees>moonInclinationBounds.max)
  throw new RangeError('La inclinación del satélite debe estar entre 0 y 30 grados.');
}
export function setMoonInclination(world,degrees){
 if(degrees!==undefined)checkMoonInclination(degrees);
 if(degrees===world.moonInclinationDegrees)return false;
 if(degrees===undefined)delete world.moonInclinationDegrees;
 else world.moonInclinationDegrees=degrees;
 return true;
}
export function setPlanetRadius(world,radius){
 if(radius!==undefined)checkPlanetRadius(radius);
 if(radius===world.planetRadiusMeters)return false;
 if(radius===undefined)delete world.planetRadiusMeters;
 else world.planetRadiusMeters=radius;
 return true;
}
export function generateWorld(seed=12345){
 seed=Number(seed)>>>0;let s=seed;const rng=()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296;};
 const stars=Array.from({length:1800},()=>[rng()*TAU,Math.asin(rng()*2-1),.18+Math.pow(rng(),5)*.82,rng()]);
 return {format:'pleiade-sky',version:1,seed,name:'Mundo '+seed,elapsedDays:.5,daySeconds:720,latitude:.55,moonPeriod:19+rng()*12,moonPhase:rng()*TAU,...defaultRadii,stars};
}
export function validateWorld(w){
 if(!w||w.format!=='pleiade-sky'||w.version!==1||!Number.isInteger(w.seed)||w.seed<0||w.seed>4294967295||typeof w.name!=='string'||w.name.length>80)throw Error('Formato de mundo no compatible.');
 for(const [k,a,b]of[['elapsedDays',0,1e7],['daySeconds',60,86400],['latitude',-1.4,1.4],['moonPeriod',minMoonPeriod,maxMoonPeriod],['moonPhase',0,TAU]])if(!Number.isFinite(w[k])||w[k]<a||w[k]>b)throw Error('Parámetro celeste inválido: '+k);
 if(!Array.isArray(w.stars)||w.stars.length!==1800||w.stars.some(s=>!Array.isArray(s)||s.length!==4||s.some(x=>!Number.isFinite(x))||s[0]<0||s[0]>=TAU||Math.abs(s[1])>Math.PI/2||s[2]<0||s[2]>1||s[3]<0||s[3]>1))throw Error('Catálogo estelar inválido.');
 for(const key of Object.keys(defaultRadii)){
  if(Object.hasOwn(w,key)&&(!Number.isFinite(w[key])||w[key]<angularRadiusBounds.min||w[key]>angularRadiusBounds.max))throw Error('Radio aparente fuera del rango permitido.');
 }
 if(Object.hasOwn(w,'climate')){
  const settings=w.climate;
  if(!settings||typeof settings!=='object'||Array.isArray(settings)||
     !['season','weather','cloudAmount'].every(key=>Object.hasOwn(settings,key))||
     !seasons.includes(settings.season)||!weatherModes.includes(settings.weather)||
     !Number.isFinite(settings.cloudAmount)||settings.cloudAmount<0||settings.cloudAmount>1)
   throw Error('Clima del mundo inválido.');
 }
 if(Object.hasOwn(w,'flightAnchor'))readFlightAnchor(w.flightAnchor);
 if(Object.hasOwn(w,'planetRadiusMeters'))checkPlanetRadius(w.planetRadiusMeters);
 if(Object.hasOwn(w,'satelliteDistanceRadii'))checkSatelliteDistance(w.satelliteDistanceRadii);
 if(Object.hasOwn(w,'moonInclinationDegrees'))checkMoonInclination(w.moonInclinationDegrees);
 return {...defaultRadii,...structuredClone(w)};
}
// Reduce the elapsed days before multiplying by TAU, including old worlds far from day zero.
const moonAdvance=(days,period)=>(days%period)/period*TAU;
export function setMoonPeriod(world,period){
 if(!Number.isFinite(period)||period<minMoonPeriod||period>maxMoonPeriod)
  throw new RangeError('El periodo del satélite debe estar entre 2 y 1000 días del mundo.');
 if(period===world.moonPeriod)return false;
 const orbit=world.moonPhase+moonAdvance(world.elapsedDays,world.moonPeriod);
 const phase=(orbit-moonAdvance(world.elapsedDays,period))%TAU;
 world.moonPhase=phase<0?(phase+TAU)%TAU:phase;
 world.moonPeriod=period;
 return true;
}
export function celestialFrame(w){
 const phase=(w.elapsedDays%1)*TAU,lat=w.latitude;
 const rotate=v=>{const c=Math.cos(phase),s=Math.sin(phase),x=c*v[0]-s*v[1],y=s*v[0]+c*v[1];return [x,y*Math.cos(lat)-v[2]*Math.sin(lat),y*Math.sin(lat)+v[2]*Math.cos(lat)];};
 const sun=rotate([0,-1,0]);const orbit=w.moonPhase+moonAdvance(w.elapsedDays,w.moonPeriod);
 const inclination=w.moonInclinationDegrees===undefined?defaultMoonInclination:w.moonInclinationDegrees*Math.PI/180;
 const sinInclination=Math.sin(inclination),cosInclination=Math.cos(inclination);
 const moon=rotate([Math.sin(orbit),-Math.cos(orbit)*cosInclination,Math.cos(orbit)*sinInclination]);
 const daylight=clamp((sun[1]+.12)/.32,0,1),strength=Math.max(0,sun[1]);
 const moonPhase=(1-sun.reduce((s,x,i)=>s+x*moon[i],0))*.5,moonPower=.025*Math.max(0,moon[1])*moonPhase;
 const warm=clamp(strength*4,0,1),sunPower=4.4*Math.sqrt(strength);
 const frame={sun,moon,phase,latitude:lat,daylight,moonPhase,light:strength>0?sun:moon,lightColor:strength>0?[sunPower,sunPower*(.42+.48*warm),sunPower*(.22+.51*warm)]:[moonPower*.65,moonPower*.8,moonPower],ambient:.025+.975*daylight};
 if(w.satelliteDistanceRadii!==undefined)frame.moonPole=rotate([0,sinInclination,cosInclination]);
 return frame;
}
export function orbitalSatellite(w,moon,eye){
 const {satelliteDistanceRadii:distance,planetRadiusMeters:planetRadius}=w;
 if(distance===undefined||planetRadius===undefined)return null;
 // Work in planetary radii. The viewer's local origin is on the surface.
 const offset=moon.map((component,axis)=>component*distance-eye[axis]/planetRadius);
 offset[1]-=1;
 const range=Math.hypot(...offset);
 const radiusAtCentre=w.satelliteRadiusDegrees*Math.PI/180;
 const radiusRadii=distance*Math.sin(radiusAtCentre);
 return {direction:offset.map(component=>component/range),radius:Math.asin(radiusRadii/range),radiusRadii};
}
function orbitalShadowRadii(w,frame,moon,alignmentSign){
 if(!moon)return null;
 const alignment=alignmentSign*frame.sun.reduce((sum,component,axis)=>sum+component*frame.moon[axis],0);
 if(alignment<=0)return null;
 const distance=w.satelliteDistanceRadii;
 // The sum of the radii bounds rays from either body's surface to the other.
 const outerCone=Math.asin((1+moon.radiusRadii)/distance)+w.starRadiusDegrees*Math.PI/180;
 return alignment>=Math.cos(outerCone)?[distance,moon.radiusRadii]:null;
}
export function orbitalMoonShadow(w,frame,moon){
 return orbitalShadowRadii(w,frame,moon,-1);
}
export function orbitalPlanetShadow(w,frame,moon){
 return orbitalShadowRadii(w,frame,moon,1);
}
export function starAtlas(w,width=512,height=256){
 // Angular catalogue cache: strongest source per cell, never painted blobs.
 const data=new Float32Array(width*height*4);
 for(const [ra,dec,power,t]of w.stars){const x=Math.min(width-1,Math.floor(ra/TAU*width)),y=Math.min(height-1,Math.floor((dec/Math.PI+.5)*height)),k=(y*width+x)*4;
 if(power>data[k+2]){data[k]=ra;data[k+1]=dec;data[k+2]=power;data[k+3]=t;}}
 return data;
}
const cloudReach=6000;
const radialDelta=(p,radius)=>p[1]*(2*radius+p[1])+p[0]*p[0]+p[2]*p[2];
// The ray is normalized. Recover the close root from the product of the two roots.
function sphereInterval(b,y,radius,height,horizontalSquared){
 const c=(y-height)*(2*radius+y+height)+horizontalSquared;
 const discriminant=b*b-c;
 if(discriminant<=0)return null;
 const root=Math.sqrt(discriminant);
 const q=-b-(b<0?-root:root),other=c/q;
 return [Math.min(q,other),Math.max(q,other)];
}
// Coarse light-path estimate for this small scene, not a cloud shadow map.
export function cloudTransmission(w,d,coverage,origin=[0,0,0],time=0){
 if(coverage<=0)return 1;
 const radius=w.planetRadiusMeters;
 if(!radius&&d[1]<=0)return 0;
 const y=origin[1];
 let limit=cloudReach,horizontalSquared=0,b=0;
 if(radius){
  horizontalSquared=origin[0]*origin[0]+origin[2]*origin[2];
  b=origin[0]*d[0]+(radius+y)*d[1]+origin[2]*d[2];
  if(b<0){
   const solid=sphereInterval(b,y,radius,0,horizontalSquared);
   if(solid&&solid[1]>0){
    limit=Math.min(limit,Math.max(0,solid[0]));
    if(limit===0)return 0;
   }
  }
 }
 const fract=x=>x-Math.floor(x),mix=(a,b,t)=>a+(b-a)*t,smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
 const hash=p=>fract(Math.sin(p[0]*127.1+p[1]*311.7+p[2]*74.7+w.seed%65536)*43758.5453);
 const noise=p=>{const cell=p.map(Math.floor),f=p.map(x=>{let t=fract(x);return t*t*(3-2*t);});let v=[];for(let z=0;z<2;z++)for(let y=0;y<2;y++)for(let x=0;x<2;x++)v.push(hash([cell[0]+x,cell[1]+y,cell[2]+z]));return mix(mix(mix(v[0],v[1],f[0]),mix(v[2],v[3],f[0]),f[1]),mix(mix(v[4],v[5],f[0]),mix(v[6],v[7],f[0]),f[1]),f[2]);};
 let optical=0;
 for(const [base,top,windX,windZ] of [[900,1700,.006,.0025],[3200,3650,.009,-.002]]){
  let entry,end,gapStart=Infinity,gap=0;
  if(radius){
   const outer=sphereInterval(b,y,radius,top,horizontalSquared);
   if(!outer)continue;
   entry=Math.max(0,outer[0]);end=Math.min(limit,outer[1]);
   if(end<=entry)continue;
   const inner=sphereInterval(b,y,radius,base,horizontalSquared);
   if(inner){
    gapStart=clamp(inner[0],entry,end);
    gap=clamp(inner[1],entry,end)-gapStart;
   }
  }else{
   entry=Math.max(0,(base-y)/d[1]);
   end=Math.min(cloudReach,(top-y)/d[1]);
  }
  // Even if the inner sphere splits the shell, keep eight samples across its occupied length.
  const step=(end-entry-gap)/8;
  if(step<=0)continue;
  for(let i=0;i<8;i++){
   let sample=entry+(i+.5)*step;
   if(sample>=gapStart)sample+=gap;
   const point=[origin[0]+d[0]*sample,y+d[1]*sample,origin[2]+d[2]*sample];
   const q=[point[0]*.0012+windX*time,point[1]*.0012,point[2]*.0012+windZ*time];
   const detail=[q[0]*2.7+.002*time,q[1]*2.7+.005*time,q[2]*2.7-.005*time];
   const delta=radius?radialDelta(point,radius):0;
   const altitude=radius?delta/(Math.sqrt(radius*radius+delta)+radius):point[1];
   const h=(altitude-base)/(top-base),shape=noise(q)*.7+noise(detail)*.3;
   optical+=smooth(1-coverage*.7,1-coverage*.7+.17,shape)*smooth(0,.18,h)*(1-smooth(.65,1,h))*.004*step;
  }
 }
 return Math.exp(-optical);
}
