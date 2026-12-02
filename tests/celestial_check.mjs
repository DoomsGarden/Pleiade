import assert from 'node:assert/strict';import fs from 'node:fs';
import {generateWorld,validateWorld,celestialFrame,starAtlas,setMoonPeriod,TAU} from '../dist/celestial.js';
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

const {cloudTransmission}=await import('../dist/celestial.js');let w=generateWorld(12345);assert.equal(cloudTransmission(w,[0,1,0],0),1);let previous=1;for(let c=0;c<=1;c+=.05){const t=cloudTransmission(w,[.2,.9,.1],c);assert(t>=0&&t<=previous+1e-12);previous=t;}console.log('PASS cloud transmission bounded, clear-sky identity and monotonic coverage.');
