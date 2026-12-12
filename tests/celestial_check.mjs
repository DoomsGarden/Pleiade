import assert from 'node:assert/strict';import fs from 'node:fs';
import {generateWorld,validateWorld,celestialFrame,starAtlas,setMoonPeriod,cloudTransmission,TAU,setSatelliteDistance,orbitalSatellite,setMoonInclination,orbitalMoonShadow,orbitalPlanetShadow} from '../dist/celestial.js';
const a=generateWorld(12345),b=generateWorld(12345),other=generateWorld(99);
assert.deepEqual(a,b);assert.notDeepEqual(a.stars,other.stars);assert.deepEqual(validateWorld(JSON.parse(JSON.stringify(a))),a);
for(const seed of [0,1,4294967295])assert.equal(validateWorld(generateWorld(seed)).stars.length,1800);
for(const patch of [{version:2},{elapsedDays:NaN},{stars:[]},{daySeconds:0}])assert.throws(()=>validateWorld({...a,...patch}));
let first;for(let i=0;i<=240;i++){a.elapsedDays=i/240;let f=celestialFrame(a);for(const v of [f.sun,f.moon,f.light])assert(Math.abs(Math.hypot(...v)-1)<1e-12);assert(f.lightColor.every(x=>Number.isFinite(x)&&x>=0));if(!i)first=f;if(i===240){f.sun.forEach((x,j)=>assert(Math.abs(x-first.sun[j])<1e-12));assert.notDeepEqual(f.moon,first.moon);}}
assert.deepEqual(starAtlas(b),starAtlas(generateWorld(12345)));
fs.mkdirSync('tests/results/sky-04',{recursive:true});const atlas=starAtlas(b);assert(atlas instanceof Float32Array);assert.equal(atlas.byteLength,512*256*16);assert(Array.from(atlas).every(Number.isFinite));
fs.mkdirSync('tests/results/sky-05',{recursive:true});fs.writeFileSync('tests/results/sky-05/stars.rgba',new Uint8Array(atlas.buffer));
const frames=[];for(const hour of [12,18,0,3]){b.elapsedDays=hour/24;frames.push({hour,...celestialFrame(b)});}fs.writeFileSync('tests/results/sky-04/frames.json',JSON.stringify(frames));
console.log('PASS deterministic catalogues, distinct seeds, export/import, validation, 241 orbital samples, daily stellar rotation and independent lunar orbit.');

{
 const direction=[1,0,0];
 const world={...generateWorld(),planetRadiusMeters:1e8,satelliteRadiusDegrees:.25};
 assert.equal(orbitalSatellite(world,direction,[0,3e9,0]),null);
 assert(!Object.hasOwn(celestialFrame(world),'moonPole'));
 for(const invalid of [null,'64',63.99,256.01,NaN,Infinity]){
  assert.throws(()=>setSatelliteDistance(world,invalid),RangeError);
  assert.throws(()=>validateWorld({...world,satelliteDistanceRadii:invalid}),RangeError);
 }
 for(const distance of [64,256]){
  assert.equal(setSatelliteDistance(world,distance),true);
  const angle=.25*Math.PI/180;
  for(const radius of [1e5,1e8]){
   const w=validateWorld(JSON.parse(JSON.stringify({...world,planetRadiusMeters:radius})));
   const cross=orbitalSatellite(w,direction,[0,30*radius,0]);
   assert(Math.abs(Math.atan2(-cross.direction[1],cross.direction[0])-Math.atan2(31,distance))<1e-14);
   assert(Math.abs(cross.radius-Math.asin(distance*Math.sin(angle)/Math.hypot(distance,31)))<1e-14);
   const near=orbitalSatellite(w,direction,[31*radius,-radius,0]);
   const far=orbitalSatellite(w,direction,[-31*radius,-radius,0]);
   assert.deepEqual(near.direction,direction);
   assert.deepEqual(far.direction,direction);
   assert(near.radius>angle&&cross.radius<angle&&far.radius<cross.radius);
  }
 }
 assert.equal(setSatelliteDistance(world,undefined),true);
 assert(!Object.hasOwn(world,'satelliteDistanceRadii'));
 console.log('PASS finite orbital satellite, bounded settings, angular radius and parallax independent of the planetary radius.');
}

{
 const world={...generateWorld(),satelliteDistanceRadii:64};
 for(const latitude of [-1.4,0,1.4])for(const elapsedDays of [0,.25,.5,365_000.375,1e7]){
  const {moon,moonPole}=celestialFrame({...world,latitude,elapsedDays});
  assert(Math.abs(Math.hypot(...moonPole)-1)<1e-12);
  assert(Math.abs(moon.reduce((sum,component,i)=>sum+component*moonPole[i],0))<1e-12);
 }
 console.log('PASS: body pole stays orthonormal to the geocentric satellite at different local latitudes and times.');
}

{
 const world={...generateWorld(),latitude:0,elapsedDays:.5,moonPeriod:20,moonPhase:.95*Math.PI,
              planetRadiusMeters:1e8,satelliteDistanceRadii:64,starRadiusDegrees:.25,satelliteRadiusDegrees:.45};
 const legacy=celestialFrame(world);
 for(const invalid of [null,'0',-.01,30.01,NaN,Infinity]){
  assert.throws(()=>setMoonInclination(world,invalid),RangeError);
  assert.throws(()=>validateWorld({...world,moonInclinationDegrees:invalid}),RangeError);
 }
 const shadow=(w,eye)=>{
  const frame=celestialFrame(w);
  return orbitalMoonShadow(w,frame,orbitalSatellite(w,frame.moon,eye));
 };
 assert.equal(shadow(world,[0,3e9,0]),null);
 assert(setMoonInclination(world,0));
 assert.equal(validateWorld(JSON.parse(JSON.stringify(world))).moonInclinationDegrees,0);
 for(const scale of [1e5,1e8]){
  const aligned={...world,planetRadiusMeters:scale};
  const expected=[64,64*Math.sin(.45*Math.PI/180)];
  assert.deepEqual(shadow(aligned,[0,30*scale,0]),expected);
  assert.deepEqual(shadow(aligned,[31*scale,-scale,0]),expected);
  assert.deepEqual(shadow({...aligned,moonPhase:world.moonPhase+.95*Math.PI/180},[0,30*scale,0]),expected);
  assert.equal(shadow({...aligned,moonPhase:world.moonPhase+2*Math.PI/180},[0,30*scale,0]),null);
  assert.equal(shadow({...aligned,moonPhase:0},[0,30*scale,0]),null);
 }
 assert(setMoonInclination(world,undefined));
 assert.deepEqual(celestialFrame(world),legacy);
 console.log('PASS: lunar eclipse cone covers the possible penumbra and is independent of radius scale and camera.');
}

{
 const world={...generateWorld(),latitude:0,elapsedDays:.5,moonPeriod:20,moonPhase:1.95*Math.PI,
              moonInclinationDegrees:0,starRadiusDegrees:.25,satelliteRadiusDegrees:.45};
 const shadows=(w,eye)=>{
  const frame=celestialFrame(w),moon=orbitalSatellite(w,frame.moon,eye);
  return [orbitalPlanetShadow(w,frame,moon),orbitalMoonShadow(w,frame,moon)];
 };
 assert.deepEqual(shadows({...world,planetRadiusMeters:1e5},[0,3e6,0]),[null,null]);
 for(const planetRadiusMeters of [1e5,1e8])for(const distance of [64,256]){
  const aligned={...world,planetRadiusMeters,satelliteDistanceRadii:distance};
  const radius=distance*Math.sin(.45*Math.PI/180);
  const expected=[[distance,radius],null];
  const cone=Math.asin((1+radius)/distance)+.25*Math.PI/180;
  const eye=[0,30*planetRadiusMeters,0];
  assert.deepEqual(shadows(aligned,eye),expected);
  assert.deepEqual(shadows(aligned,[31*planetRadiusMeters,-planetRadiusMeters,0]),expected);
  assert.deepEqual(shadows({...aligned,moonPhase:world.moonPhase+cone-1e-5},eye),expected);
  assert.deepEqual(shadows({...aligned,moonPhase:world.moonPhase+cone+1e-5},eye),[null,null]);
  assert.deepEqual(shadows({...aligned,moonPhase:world.moonPhase-Math.PI},eye),[null,[distance,radius]]);
 }
 console.log('PASS: solar eclipse cone marks finite, sunward alignment at both scales, and rejects the opposite and disjoint cases.');
}

{
 const distance=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
 const world=generateWorld();
 for(const period of [undefined,null,'2',NaN,Infinity,1.999,1000.001])
  assert.throws(()=>setMoonPeriod(world,period),RangeError);
 assert.deepEqual(world,generateWorld(),'invalid edits do not change the world');
 assert.equal(setMoonPeriod(world,world.moonPeriod),false);

 // V1 allows the inclusive upper phase endpoint and fractional orbital periods.
 for(const elapsedDays of [0,.5,29.875,365_000.375,9_999_999.875,1e7]){
  for(const moonPhase of [0,.13,Math.PI,TAU]){
   for(const [oldPeriod,period] of [[2,1000],[1000,2],[29.875,13.21]]){
    const original={...world,elapsedDays,moonPeriod:oldPeriod,moonPhase};
    const edited={...original};
    const before=celestialFrame(original);
    assert.equal(setMoonPeriod(edited,period),true);
    assert.equal(edited.elapsedDays,elapsedDays);
    assert.equal(edited.moonPeriod,period);
    assert.strictEqual(edited.stars,original.stars);
    assert(edited.moonPhase>=0&&edited.moonPhase<TAU);
    const after=celestialFrame(edited);
    assert.deepEqual(before.sun,after.sun);
    assert(distance(before.moon,after.moon)<5e-15,'continuous satellite direction at the edit time');
    assert(distance(before.light,after.light)<5e-15,'continuous light direction at the edit time');
    assert(Math.abs(before.moonPhase-after.moonPhase)<5e-15);
    const later=elapsedDays<=9_999_999?elapsedDays+1:elapsedDays-1;
    const separation=distance(celestialFrame({...original,elapsedDays:later}).moon,
                              celestialFrame({...edited,elapsedDays:later}).moon);
    assert(Math.abs(separation-2*Math.sin(Math.abs(1/oldPeriod-1/period)*Math.PI))<5e-15,
           'the orbital rate changes at subsequent times');
    const imported=validateWorld(JSON.parse(JSON.stringify(edited)));
    assert.deepEqual(celestialFrame(imported),after);
   }
  }
 }
 console.log('PASS: satellite period edits preserve direction and phase at up to 10 million days, change future motion, and round-trip through world v1.');
}

let w=generateWorld(12345);assert.equal(cloudTransmission(w,[0,1,0],0),1);let previous=1;for(let c=0;c<=1;c+=.05){const t=cloudTransmission(w,[.2,.9,.1],c);assert(t>=0&&t<=previous+1e-12);previous=t;}console.log('PASS cloud transmission bounded, clear-sky identity and monotonic coverage.');

{
 const radius=100_000;
 const globe={...w,planetRadiusMeters:radius};
 const horizontal=[1,0,0];
 assert.equal(cloudTransmission(w,horizontal,1,[0,880,0]),0,'the legacy horizon test stays flat');
 assert.equal(cloudTransmission(globe,horizontal,1),1,'a ground tangent cannot reach the clouds within 6 km');
 assert.equal(cloudTransmission(globe,[0,-1,0],1),0,'the body occludes an inward ray at the surface');
 assert.equal(cloudTransmission(globe,[0,-1,0],0),1,'zero cloud coverage remains identity');
 assert(Math.abs(cloudTransmission(globe,[0,1,0],1)-cloudTransmission(w,[0,1,0],1))<1e-12);
 assert(cloudTransmission(globe,[0,1,0],1,[0,-.2,0])<1,'a rising ray just below the datum still enters the atmosphere');

 const nearLowerCloud=cloudTransmission(globe,horizontal,1,[0,880,0]);
 assert(nearLowerCloud>0&&nearLowerCloud<.9,'the same horizontal ray can enter the lower curved shell');
 assert.equal(cloudTransmission({...globe,planetRadiusMeters:100_000_000},horizontal,1,[0,880,0]),1);

 // Aim the same ray so the closest point is tangent to one spherical boundary at 3.3 km.
 function tangentTo(height, offset){
  const closest=3300,boundary=radius+height,originRadius=Math.hypot(boundary,closest);
  return cloudTransmission(globe,[boundary/originRadius,-closest/originRadius,0],
                           1,[0,originRadius-radius+offset,0]);
 }
 for(const [base,top] of [[900,1700],[3200,3650]]){
  assert.equal(tangentTo(top,0),1,'a tangent touches the outer shell with zero optical thickness');
  assert.equal(tangentTo(top,25),1);
  assert(tangentTo(top,-25)<.95,'a ray just inside the outer shell has nonzero optical thickness');
  const left=tangentTo(base,-.001),exact=tangentTo(base,0),right=tangentTo(base,.001);
  assert(exact>0&&exact<.99);
  assert(Math.max(Math.abs(left-exact),Math.abs(right-exact))<.001,'splitting at the inner shell is continuous');
 }
 console.log('PASS: curved cloud attenuation at both shell boundaries, tangents, planet occlusion, and 6 km reach.');
}
