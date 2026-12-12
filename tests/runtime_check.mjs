// Unit-test the JS resource/state layer with a strict mock. This is NOT a GPU/browser test.
import fs from 'node:fs/promises';import assert from 'node:assert/strict';
import {copyPrototype, createBiome, terrainPieces} from '../dist/biomes.js';
import {climateAt} from '../dist/climate.js';
import {channel,lakeBank,waterBase,channelWaterExtent,createWatershed,driftSamples} from '../dist/watershed.js';
import {plantContact} from '../dist/plant_contact.js';
import {flightClearance,fly} from '../dist/flight.js';
import {bridgeAscentCeiling,bridgeDescentFloor,bridgeOverview,createRiverBridge} from '../dist/river_bridge.js';
import {cloudTransmission,generateWorld} from '../dist/celestial.js';
import {activateHallEffect,advanceHallTrial,createHallTrial,hallBounds,hallCeiling,hallRingMesh,hallTrialContactRadius,hallTrialFrame} from '../dist/hall_trial.js';
const weatherDraws=[];
let id=0,boundFbo=null,activeUnit=0,currentProgram=null;const attachments=new Map(),textures=new Map(),buffers=new Map();let drawCalls=0;const uniformWrites=new Map();
let boundVao,sceneSubmissions,shadowSubmissions,shadowPasses=0;
const instanceBuffers=new WeakMap(), instanceData=new WeakMap();
const constants=new Map();const mk=()=>({id:++id});const methods={NO_ERROR:0,
 createFramebuffer:()=>{const f=mk();attachments.set(f,new Set());return f;},bindFramebuffer:(_,f)=>boundFbo=f,
 activeTexture:u=>activeUnit=u-gl.TEXTURE0,bindTexture:(_,t)=>textures.set(activeUnit,t),framebufferTexture2D:(_,__,___,t)=>attachments.get(boundFbo).add(t),
 createProgram:()=>({...mk(),samplers:new Map(),shaders:[]}),createShader:()=>mk(),shaderSource:(s,source)=>s.source=source,attachShader:(p,s)=>p.shaders.push(s),
 linkProgram:p=>{for(const s of p.shaders)for(const m of s.source.matchAll(/uniform sampler2D(?:Array)? (\w+)/g))p.samplers.set(m[1],0);},getShaderParameter:()=>true,getProgramParameter:()=>true,
 getUniformLocation:(p,n)=>({p,n}),uniform1i:(l,v)=>{uniformWrites.set(l.n,v);if(l.p.samplers.has(l.n))l.p.samplers.set(l.n,v);},
 uniform1f:(l,v)=>{assert(Number.isFinite(v));uniformWrites.set(l.n,v);},uniform3fv:(l,v)=>{assert((l.n==='uWaterContacts[0]'?v.length%3===0:v.length===(l.n==='uDrift[0]'?30:l.n==='uHallLightColors[0]'?24:3))&&Array.from(v).every(Number.isFinite));uniformWrites.set(l.n,[...v]);},
 uniform2f:(l,a,b)=>{assert(Number.isFinite(a)&&Number.isFinite(b));uniformWrites.set(l.n,[a,b]);},
 uniformMatrix4fv:(_,__,m)=>assert(m.length===16&&Array.from(m).every(Number.isFinite),'finite matrix'),
 useProgram:p=>currentProgram=p,drawElementsInstanced:(_,count,__,___,n)=>{
  assert(count>0&&n>0);
  if(sceneSubmissions&&boundFbo?.isScene)sceneSubmissions.push({count,data:instanceData.get(instanceBuffers.get(boundVao))});
  if(shadowSubmissions&&boundFbo&&!boundFbo.isScene)shadowSubmissions.push({count,data:instanceData.get(instanceBuffers.get(boundVao))});
  draw();
 },drawArrays:(mode,first,count)=>{
  if(mode===gl.POINTS)weatherDraws.push([uniformWrites.get('uWeatherKind'),count]);
  draw();
 },drawElements:()=>draw(),
 enable:mode=>{if(mode===gl.POLYGON_OFFSET_FILL)shadowPasses++;},
 getParameter:p=>p===gl.VERSION?'MOCK (not a GPU)':4096,getError:()=>0,isContextLost:()=>false,getExtension:()=>({}),checkFramebufferStatus:()=>gl.FRAMEBUFFER_COMPLETE,
 createTexture:mk,createBuffer:mk,createVertexArray:mk,bindVertexArray:vao=>boundVao=vao,
 drawBuffers:outputs=>{if(boundFbo)boundFbo.isScene=outputs.length===3;},
 vertexAttribDivisor:(index)=>{if(index===2){const buffer=buffers.get(gl.ARRAY_BUFFER);instanceBuffers.set(boundVao,buffer);instanceData.set(buffer,null);}},
 bindBuffer:(target,b)=>buffers.set(target,b),bufferData:(target,data)=>{
  const buffer=buffers.get(target);assert(buffer&&data.byteLength>0);
  if(instanceData.has(buffer))instanceData.set(buffer,data);
 },
};function draw(){if(boundFbo)for(const unit of currentProgram.samplers.values())assert(!attachments.get(boundFbo).has(textures.get(unit)),'texture feedback loop');drawCalls++;}
const gl=new Proxy(methods,{get(t,p){if(p in t)return t[p];if(/^[A-Z_0-9]+$/.test(p)){if(!constants.has(p))constants.set(p,100+constants.size);return constants.get(p);}return ()=>{};}});
const elements=new Map();function el(id){if(!elements.has(id))elements.set(id,{id,hidden:false,checked:true,value:'balanced',width:0,height:0,textContent:'',dataset:{},listeners:{},style:{},attributes:{},classList:{toggle(){}},setAttribute(name,value){this.attributes[name]=String(value);},querySelector(){return el('child-'+id)},addEventListener(n,f){this.listeners[n]=f},getContext(){return gl},setPointerCapture(){}});return elements.get(id);}
const buttons=['shore','materials','building','biomes','hall'].map(name=>{const b=el(name);b.dataset.scene=name;return b;});
globalThis.document={hidden:false,getElementById:el,querySelectorAll:()=>buttons,addEventListener(){}};
globalThis.window=globalThis;globalThis.innerWidth=1200;globalThis.innerHeight=800;globalThis.devicePixelRatio=2;globalThis.location={search:''};const windowEvents={};globalThis.addEventListener=(type,listener)=>{windowEvents[type]=listener;};let nextFrame;globalThis.requestAnimationFrame=callback=>{nextFrame=callback;return 1;};globalThis.cancelAnimationFrame=()=>{};
const worldStorageKey='pleiade-world-v1';
const farFlightAnchor={sector:['5507000000000','-3','41'],local:[2**31-1/64,0,0]};
const savedClimate={season:'winter',weather:'snow',cloudAmount:0};
let savedWorldJson=JSON.stringify({...generateWorld(),climate:savedClimate}),worldWrites=0;
globalThis.localStorage={
 getItem:key=>key===worldStorageKey?savedWorldJson:null,
 setItem(key,value){assert.equal(key,worldStorageKey);savedWorldJson=value;worldWrites++;}
};
const androidFiles=[];
const androidMock=process.env.PLEIADE_ANDROID_MOCK==='1';
let openedWorld=false;
if(androidMock){
 globalThis.PleiadeAndroid={openWorld(){openedWorld=true;},saveFile(name,mime,encoded){androidFiles.push({name,mime,bytes:Buffer.from(encoded,'base64')});}};
 globalThis.FileReader=class{
  async readAsDataURL(blob){const bytes=Buffer.from(await blob.arrayBuffer());this.result=`data:${blob.type};base64,${bytes.toString('base64')}`;this.onload();}
 };
 el('view').toBlob=callback=>callback(new Blob([new Uint8Array([137,80,78,71])],{type:'image/png'}));
}
globalThis.fetch=async path=>{const b=await fs.readFile(new URL('../dist/'+path,import.meta.url));return {ok:true,json:async()=>JSON.parse(b),arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};};
await import('../dist/app.js');
for(let i=0;i<100&&!globalThis.pleiade.state.ready;i++)await new Promise(r=>setTimeout(r,10));
assert(pleiade.state.ready,JSON.stringify(pleiade.state.errors));
{
 const checkClimate=({season,weather,cloudAmount})=>{
  assert.equal(pleiade.state.season,season);
  assert.equal(pleiade.state.weather,weather);
  assert.equal(el('season').value,season);
  assert.equal(el('weather').value,weather);
  assert.equal(Number(el('clouds').value),cloudAmount);
  assert.equal(pleiade.report().celestial.cloudAmount,cloudAmount);
  assert.equal(uniformWrites.get('uCloudAmount'),cloudAmount);
 };
 checkClimate(savedClimate);
 assert.equal(pleiade.report().climate.precipitation,0);
 assert.equal(worldWrites,0,'startup does not rewrite the stored world');
 const original=pleiade.world;
 const rain={season:'autumn',weather:'rain',cloudAmount:.371};
 pleiade.importWorldText(JSON.stringify({...original,elapsedDays:.25,climate:rain}));
 pleiade.render();
 checkClimate(rain);
 assert.deepEqual(JSON.parse(savedWorldJson).climate,rain);
 const writesBeforeInvalid=worldWrites;
 for(const invalid of [null,[],{...rain,season:'monsoon'},{...rain,weather:'fog'},
                       {...rain,cloudAmount:'0'},{...rain,cloudAmount:1.1},{season:'auto',weather:'clear'}]){
  pleiade.importWorldText(JSON.stringify({...original,elapsedDays:.75,climate:invalid}));
  assert.equal(pleiade.world.elapsedDays,.25);
  checkClimate(rain);
 }
 assert.equal(worldWrites,writesBeforeInvalid,'invalid climate does not update storage');
 pleiade.importWorldText(JSON.stringify(original));
 pleiade.render();
 checkClimate(rain);
 el('world-seed').value='2468';el('new-world').onclick();pleiade.render();
 assert.equal(pleiade.world.seed,2468);
 checkClimate(rain);
 const writesBeforeInput=worldWrites;
 el('clouds').value='.43';el('clouds').oninput();
 el('clouds').value='.42';el('clouds').oninput();
 el('sky-hour').value='9';el('sky-hour').oninput();
 pleiade.render();
 assert.equal(worldWrites,writesBeforeInput,'slider input and render do not write storage');
 assert.equal(pleiade.report().celestial.cloudAmount,.42);
 el('clouds').onchange();
 assert.equal(worldWrites,writesBeforeInput+1);
 assert.equal(JSON.parse(savedWorldJson).climate.cloudAmount,.42);
 assert.equal(JSON.parse(savedWorldJson).elapsedDays,9/24);
 el('season').value='auto';el('season').onchange();
 assert.deepEqual(JSON.parse(savedWorldJson).climate,{season:'auto',weather:'rain',cloudAmount:.42});
 pleiade.applyWorld({...original,climate:{season:'summer',weather:'clear',cloudAmount:0}});
 console.log('PASS: climate snapshot restores from storage and JSON, preserves legacy worlds, and writes only at slider commit. Mock only.');
}
{
 const original={...pleiade.world};
 pleiade.render();
 const control=el('moon-period'), before=uniformWrites.get('uMoonDirection'), writes=worldWrites;
 assert.equal(Number(control.value),original.moonPeriod);
 control.value='9.5';
 control.onchange();pleiade.render();
 assert.equal(worldWrites,writes+1);
 assert.equal(JSON.parse(savedWorldJson).moonPeriod,9.5);
 assert.strictEqual(pleiade.world.stars,original.stars);
 const after=uniformWrites.get('uMoonDirection');
 assert(Math.hypot(...before.map((value,i)=>value-after[i]))<1e-12);
 for(const value of ['9.5','','1001']){
  control.value=value;control.onchange();
  assert.equal(Number(control.value),9.5);
 }
 assert.equal(worldWrites,writes+1,'invalid and repeated periods do not write the world');
 pleiade.applyWorld(original);
 assert.equal(Number(control.value),original.moonPeriod);
 console.log('PASS: satellite period control preserves direction and saves only a valid change. Mock only.');
}
{
 const original=pleiade.world;
 const control=el('planet-radius');
 assert.equal(control.value,'');
 pleiade.render();
 assert.equal(uniformWrites.get('uPlanetRadiusMeters'),0);
 const writes=worldWrites;
 control.value='950000';control.onchange();pleiade.render();
 assert.equal(pleiade.report().celestial.planetRadiusMeters,950000);
 assert.equal(uniformWrites.get('uPlanetRadiusMeters'),950000);
 assert.equal(JSON.parse(savedWorldJson).planetRadiusMeters,950000);
 for(const value of ['950000','99999','100000001','Infinity']){
  control.value=value;control.onchange();
  assert.equal(Number(control.value),950000);
 }
 assert.equal(worldWrites,writes+1);
 const beforeInvalid=pleiade.world;
 for(const planetRadiusMeters of [null,'950000',-1,100000001]){
  pleiade.importWorldText(JSON.stringify({...original,planetRadiusMeters}));
  assert.strictEqual(pleiade.world,beforeInvalid);
 }
 assert.equal(worldWrites,writes+1);
 control.value='';control.onchange();pleiade.render();
 assert.equal(uniformWrites.get('uPlanetRadiusMeters'),0);
 assert.equal(Object.hasOwn(JSON.parse(savedWorldJson),'planetRadiusMeters'),false);
 pleiade.importWorldText(JSON.stringify({...original,planetRadiusMeters:100000000}));
 assert.equal(Number(control.value),100000000);
 pleiade.applyWorld(original);
 assert.equal(control.value,'','legacy worlds restore a flat horizon');
 console.log('PASS: optional planet radius validation, persistence, renderer uniform and legacy compatibility. Mock only.');
}
// The wave switch must never freeze either precipitation or river transport.
pleiade.setWaterMode('river');pleiade.setClimate('winter','snow');
el('animation').checked=false;el('animation').onchange();
assert(pleiade.report().shore.contacts>=2);
nextFrame(100);const frozenWave=uniformWrites.get('uWaterTime');
const beforeDrift=uniformWrites.get('uDrift[0]'),beforeFall=uniformWrites.get('uTime');
nextFrame(150);
assert.equal(uniformWrites.get('uWaterTime'),frozenWave);
assert.notDeepEqual(uniformWrites.get('uDrift[0]'),beforeDrift);
assert(uniformWrites.get('uTime')>beforeFall);
assert(uniformWrites.get('uFlowTime')>0);
el('animation').checked=true;el('animation').onchange();nextFrame(200);
assert(uniformWrites.get('uWaterTime')>frozenWave);
pleiade.setWaterMode('lake');pleiade.setClimate('summer','clear');
pleiade.render();assert.equal(uniformWrites.get('uWet'),true);
el('animation').checked=false;el('animation').onchange();
nextFrame(250);const wetTime=uniformWrites.get('uWetTime');
nextFrame(300);
assert.equal(uniformWrites.get('uWetTime'),wetTime,'wet beach freezes with the swell');
assert.equal(uniformWrites.get('uWaterTime'),wetTime,'wet beach and water share a phase');
el('animation').checked=true;el('animation').onchange();
if(androidMock){
 assert.equal(pleiade.state.quality,'eco');
 el('import-world').onclick({preventDefault(){}});assert(openedWorld);
 const initial=pleiade.world;
 const initialClimate={season:pleiade.state.season,weather:pleiade.state.weather,cloudAmount:pleiade.report().celestial.cloudAmount};
 pleiade.importWorldText(JSON.stringify({...initial,elapsedDays:.25,climate:savedClimate,flightAnchor:farFlightAnchor,planetRadiusMeters:1000000}));assert.equal(pleiade.world.elapsedDays,.25);
 pleiade.importWorldText('invalid JSON');assert.equal(pleiade.world.elapsedDays,.25);
 el('star-radius').value='1.25';el('star-radius').oninput();el('star-radius').onchange();
 el('satellite-radius').value='1.8';el('satellite-radius').oninput();el('satellite-radius').onchange();
 el('report').onclick();el('export-world').onclick();el('capture').onclick();pleiade.render();
 await new Promise(resolve=>setImmediate(resolve));
 const report=androidFiles.find(file=>file.name.endsWith('-informe.json'));
 const worldExport=androidFiles.find(file=>file.name.startsWith('Pleiade-mundo-'));
 const snapshot=androidFiles.find(file=>file.name.endsWith('.png'));
 const {viewer_version}=JSON.parse(await fs.readFile(new URL('../dist/assets/manifest.json',import.meta.url),'utf8'));
 assert.match(viewer_version,/^\d\.\d{3}\.\d{2}\.\d{3}$/);
 assert.equal(JSON.parse(report.bytes).viewer,viewer_version);
 const exported=JSON.parse(worldExport.bytes);
 assert.equal(exported.elapsedDays,.25);
 assert.equal(exported.starRadiusDegrees,1.25);
 assert.equal(exported.satelliteRadiusDegrees,1.8);
 assert.deepEqual(exported.climate,savedClimate);
 assert.deepEqual(exported.flightAnchor,farFlightAnchor);
 assert.equal(exported.planetRadiusMeters,1000000);
 assert.equal(snapshot.mime,'image/png');assert.equal(snapshot.bytes[0],137);
 pleiade.applyWorld({...initial,climate:initialClimate});
 console.log('PASS: Android file bridge, valid and invalid world import, PNG, JSON and eco startup. Mock only.');
}
for(const quality of ['eco','balanced','detail']){pleiade.setQuality(quality);for(const scene of ['shore','materials','building']){pleiade.useScene(scene);pleiade.render();}}
pleiade.setQuality('detail');assert.equal(pleiade.report().render.shadow,2048);assert.equal(pleiade.report().render.shadowDepthMiB,16);
pleiade.state.shadowSoft=false;pleiade.render();assert.equal(uniformWrites.get('uShadowSoft'),false);pleiade.state.shadowSoft=true;pleiade.render();assert.equal(uniformWrites.get('uShadowSoft'),true);
const canvas=el('view');const oldYaw=pleiade.camera.yaw;
canvas.onpointerdown({pointerId:1,clientX:100,clientY:100});canvas.onpointermove({pointerId:1,clientX:140,clientY:100});assert.notEqual(pleiade.camera.yaw,oldYaw);
canvas.onpointerdown({pointerId:2,clientX:200,clientY:100});const oldDistance=pleiade.camera.distance;canvas.onpointermove({pointerId:2,clientX:250,clientY:100});assert(pleiade.camera.distance<oldDistance);
canvas.onpointercancel({pointerId:1});canvas.onpointercancel({pointerId:2});
globalThis.innerWidth=800;globalThis.innerHeight=1280;pleiade.render();assert(canvas.height>canvas.width);assert.equal(pleiade.state.errors.length,0);assert(drawCalls>20);
console.log('PASS: JS initialization, 9 scene/quality combinations, framebuffer feedback checks, finite matrices, pointer orbit/pinch/cancel and portrait resizing. Mock only; no WebGL GPU validation.');

pleiade.useScene('materials');
pleiade.camera.distance=3.5;
pleiade.setQuality('balanced');pleiade.render();
const balancedTriangles=pleiade.report().render.trianglesPerPass;
const inspectionCamera=pleiade.camera;
pleiade.setQuality('eco');pleiade.render();
const ecoRender=pleiade.report().render;
const geometry=JSON.parse(await fs.readFile(new URL('../dist/assets/scene.json',import.meta.url),'utf8'));
const meshById=new Map(geometry.meshes.map(mesh=>[mesh.id,mesh]));
const allFar=geometry.shore.filter(part=>part.visible!==false).reduce((sum,part)=>{
 const mesh=meshById.get(part.mesh);return sum+meshById.get(mesh.far??mesh.id).indices/3;
},0);
assert(ecoRender.trianglesPerPass<=allFar+39000,'eco respects the additional foliage transition budget');
assert(ecoRender.trianglesPerPass<balancedTriangles&&ecoRender.needleBundles>0,'eco keeps individual nearby needles with fewer triangles');
assert.equal(pleiade.camera,inspectionCamera,'quality changes preserve the viewing position');
Object.assign(globalThis,{innerWidth:412,innerHeight:915,devicePixelRatio:2.625});
pleiade.render();assert.equal(canvas.height,640);assert(canvas.width<canvas.height);
Object.assign(globalThis,{innerWidth:1536,innerHeight:960,devicePixelRatio:1});
pleiade.render();assert.equal(canvas.width,640);assert(canvas.height<canvas.width);
console.log('PASS: light foliage and stable camera with phone portrait and tablet landscape sizing.');

// The first cloned tree at the shore used to lose its branches before culling.
pleiade.setWaterMode('lake');
pleiade.setQuality('detail');
const branchBasin=createWatershed('lake',pleiade.world.seed),bankTree=[];
const bankHeight=branchBasin.height(6,-19)-.055;
copyPrototype(bankTree,geometry.plants.birch2,6,bankHeight,-19,4.6+2.4*Math.sin(.55)**2,0,.88);
const bankBranch=bankTree.find(part=>part.section===4);
const branchPosition=bankBranch.instance.slice(12,15);
function drawAt(target,distance){
 Object.assign(pleiade.camera,{target,distance,yaw:0,pitch:.06});
 sceneSubmissions=[];
 pleiade.render();
 const result=sceneSubmissions;
 sceneSubmissions=null;
 return result;
}
function drawsPart(groups,part,indexCount){
 return groups.some(({data,count})=>{
  if(count!==indexCount)return false;
  for(let offset=0;offset<data.length;offset+=24){
   if(part.instance.every((value,index)=>Math.abs(value-data[offset+index])<.00002))return true;
  }
  return false;
 });
}
for(const [season,weather] of [['summer','clear'],['autumn','rain'],['winter','snow']]){
 pleiade.setClimate(season,weather);
 assert(drawsPart(drawAt(branchPosition,24),bankBranch,24),'the shore branch keeps its coarse mesh at distance');
 assert(drawsPart(drawAt(branchPosition,2),bankBranch,meshById.get(bankBranch.mesh).indices),'the shore branch can regain its detailed mesh');
}
pleiade.setClimate('summer','clear');
const forest=createBiome('forest',pleiade.world.seed,geometry).objects;
const trunks=new Set(['birch','spruce','pine'].map(kind=>geometry.plants[kind][0].mesh));
for(let i=0;i<forest.length;i++){
 const part=forest[i];
 if(part.section!==1||!trunks.has(part.mesh))continue;
 let mainBranch=false,secondaryBranch=false;
 for(let j=i+1;j<forest.length&&forest[j].section!==1;j++){
  mainBranch||=forest[j].section===4;
  secondaryBranch||=forest[j].section===5;
 }
 assert(mainBranch&&secondaryBranch,'trees keep their crown supports beyond the starting view');
}
console.log('PASS: shore branches stay visible on both detail tiers and forest trees retain their wooden supports.');

const rockBuffer=await fs.readFile(new URL(`../dist/assets/mesh-${geometry.meshIds.rock}.vbo`,import.meta.url));
let rockMinY=Infinity,rockMaxY=-Infinity;
for(let i=4;i<rockBuffer.length;i+=geometry.vertexStride){
 const y=rockBuffer.readFloatLE(i);
 rockMinY=Math.min(rockMinY,y);rockMaxY=Math.max(rockMaxY,y);
}
for(const [mode,index] of ['lake','river','falls'].entries()){
 const basin=createWatershed(index,12345);
 assert.equal(basin.area,104);
 const x=index==='lake'?-11:channel(-6);
 assert(basin.height(x,-6)<waterBase(index,-6)-.43);
 pleiade.setWaterMode(index);pleiade.render();assert.equal(uniformWrites.get('uWaterMode'),mode);
 assert.equal(uniformWrites.get('uShoreWaterMode'),mode,'ground snow uses the visible water profile');
 assert.equal(uniformWrites.get('uWet'),index==='lake');
 assert.equal(pleiade.report().shore.mode,index);
 const a=driftSamples(index,5), b=driftSamples(index,6);
 if(index!=='lake'){
  assert(b[2]<a[2]);assert(b[1]<a[1]);
  assert(Math.abs(b[0]-channel(b[2]))<2.1);
  const bed=createWatershed(index,pleiade.world.seed);
  for(const z of [5.8,-9]){
   const groups=drawAt([channel(z),waterBase(index,z),z],9);
   let rock;
   for(const {data} of groups)for(let i=0;i<data.length;i+=24){
    if(data[i+22]===9&&Math.abs(data[i+14]-z)<.0001)rock=data.subarray(i,i+24);
   }
   assert(rock,'the exposed rock is rendered in the channel');
   const [px,py,pz]=rock.slice(12,15);
   assert(Math.abs(py+rock[5]*rockMinY-bed.height(px,pz)+.035)<.001,'the rock base is embedded in the channel bed');
   assert(py+rock[5]*rockMaxY>waterBase(index,pz)+.08,'the grounded rock still breaks the water surface');
  }
 }
}
// A broad depression below the drop merges into the downstream river.
const waterfall=createWatershed('falls',12345),river=createWatershed('river',12345);
const poolZ=-6.5,poolX=channel(poolZ),poolExtent=channelWaterExtent(poolZ,'falls');
assert(poolExtent>channelWaterExtent(poolZ,'river')+2);
assert(waterfall.height(poolX,poolZ)<river.height(poolX,poolZ)-1.4);
assert(waterfall.height(poolX+4.7,poolZ)<waterBase('falls',poolZ));
assert(waterfall.height(poolX+poolExtent,poolZ)>waterBase('falls',poolZ)+.08);
assert.equal(channelWaterExtent(-20,'falls'),channelWaterExtent(-20,'river'));
// The mesh must end under dry ground even at the maximum wave setting.
// Sample the actual mesh edge between rows as well as the beach beyond it.
for(const seed of [0,17,182,800,1300,12345,99999]){
 const {water,height}=createWatershed('lake',seed);
 const rowStride=101*8,edgeOffset=100*8;
 for(let i=edgeOffset;i+rowStride<water.vertices.length;i+=rowStride){
  for(const t of [0,.5,1]){
   const x=water.vertices[i]*(1-t)+water.vertices[i+rowStride]*t;
   const z=water.vertices[i+2]*(1-t)+water.vertices[i+rowStride+2]*t;
   assert(height(x,z)>.101,`water mesh edge should stay dry at seed ${seed}, z ${z}`);
   for(let d=4;d<=24;d++)assert(height(lakeBank(z)+d,z)>.091,'dry beach stays above the wave envelope');
  }
 }
}
el('dive').onclick();pleiade.render();assert.equal(uniformWrites.get('uUnderwater'),true);
const bridgeBox=await fs.readFile(new URL(`../dist/assets/mesh-${geometry.meshIds.box}.vbo`,import.meta.url));
const bridgeBoxVertices=Float32Array.from({length:bridgeBox.length/4},(_,i)=>bridgeBox.readFloatLE(i*4));
const bridgeBoxStride=geometry.vertexStride/4;
for(let axis=0;axis<3;axis++){
 const positions=bridgeBoxVertices.filter((_,i)=>i%bridgeBoxStride===axis);
 assert.equal(Math.min(...positions),-.5,'the exported box fits its lower framing bound');
 assert.equal(Math.max(...positions),.5,'the exported box fits its upper framing bound');
}
function checkCrossingFit(bridge,bed,aspect){
 const {target,yaw,pitch,distance,fov}=bridgeOverview(bridge,aspect,8,bed.height);
 const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
 const eye=[target[0]+distance*sy*cp,target[1]+distance*sp,target[2]+distance*cy*cp];
 assert(eye[1]>=bed.height(eye[0],eye[2])+.46&&Math.max(Math.abs(eye[0]),Math.abs(eye[2]))<=45);
 const slope=Math.tan(fov*Math.PI/360),stride=bridge.meshes?8:bridgeBoxStride;
 for(const {mesh,instance:m} of bridge.objects){
  const vertices=bridge.meshes?bridge.meshes.find(part=>part.id===mesh).vertices:bridgeBoxVertices;
  for(let i=0;i<vertices.length;i+=stride){
   const a=vertices[i],b=vertices[i+1],c=vertices[i+2];
   const x=m[12]+m[0]*a+m[4]*b+m[8]*c-eye[0];
   const y=m[13]+m[1]*a+m[5]*b+m[9]*c-eye[1];
   const z=m[14]+m[2]*a+m[6]*b+m[10]*c-eye[2];
   const depth=-(x*sy*cp+y*sp+z*cy*cp);
   assert(depth>.1&&depth<250,'each vertex lies between the clipping planes');
   assert(Math.abs(x*cy-z*sy)<=.861*depth*slope*aspect,'the full crossing fits horizontally with margin');
   assert(Math.abs(-x*sy*sp+y*cp-z*cy*sp)<=.861*depth*slope,'the full crossing fits vertically with margin');
  }
 }
}
// The timber prototype sits upstream of the waterfall, with one dry approach on either side.
for(const mode of ['river','falls']){
 for(const seed of [0,7,182,12345,99999,4294967295]){
  const bed=createWatershed(mode,seed);
  const bridge=createRiverBridge(mode,bed,geometry.meshIds);
  assert.equal(bridge.focus.length,3);
  assert(bridge.objects.every(part=>part.instance.length===24&&part.instance.every(Number.isFinite)));
  const timber=bridge.objects.filter(part=>part.instance[22]===27);
  assert.deepEqual([...new Set(timber.map(part=>part.instance[23]))].sort(),[1,2,3],
   'beams, posts and planks carry their own grain direction');
  assert(timber.some(({instance:m})=>m[23]===1&&Math.hypot(m[0],m[2])>10),
   'the longitudinal beams follow the crossing');
  assert(timber.some(({instance:m})=>m[23]===2&&m[5]===.93),'the rail posts have vertical grain');
  assert(timber.some(({instance:m})=>m[23]===3&&Math.abs(m[1])>1e-4&&
   Math.abs(Math.hypot(m[8],m[10])-bridge.width)<1e-6),'ramp board grain runs across the pitched deck');
  assert(bridge.objects.length>10&&bridge.objects.length<128,'the crossing uses a bounded instanced mesh budget');
  assert(bridge.center[1]>18&&bridge.designWater>=waterBase(mode,bridge.center[1])+.343);
  assert(bridge.clearance>0,'the lower beams clear design flood and maximum crest');
  assert.equal(bridge.supports.length,2);
  for(const support of bridge.supports){
   const [x,,z]=support.center;
   assert(support.bottom<bed.height(x,z)&&support.top>support.high,'each abutment joins the triangulated terrain');
   assert(bed.height(x,z)>bridge.designWater,'abutments stay on land during the design flood');
  }
  assert.equal(bridge.approaches.length,2);
  for(const approach of bridge.approaches){
   const [x,y,z]=approach.outer;
   assert(Math.abs(y-bed.height(x,z))<.07,'each approach meets the procedurally generated bank');
   assert(Math.abs(approach.grade)<.26,'approach remains gentle');
  }
  for(const aspect of [.25,390/844,16/9])checkCrossingFit(bridge,bed,aspect);
  const roman=createRiverBridge(mode,bed,geometry.meshIds,{style:'roman'});
  const gothic=createRiverBridge(mode,bed,geometry.meshIds,{style:'gothic'});
  for(const stone of [roman,gothic]){
   assert(stone,`an arch site is available for ${mode}, seed ${seed}`);
   assert.deepEqual(stone.center,bridge.center);
   assert.deepEqual(stone.axis,bridge.axis);
   assert(stone.clearance>0&&stone.designWater>=bridge.designWater);
   assert(stone.footprint.maxU-stone.footprint.minU<=34,'masonry approaches stay within 34 m');
   assert(stone.deckY-waterBase(mode,stone.center[1])<=3,'masonry deck stays within 3 m of the water');
   assert(stone.span>2*channelWaterExtent(stone.center[1],mode)&&stone.span<10,
    'the opening fits the local water envelope');
   const floodRise=1.30;
   const raised=createRiverBridge(mode,bed,geometry.meshIds,{style:stone.style,floodRise});
   assert(raised&&raised.arch.springY>stone.arch.springY,'a higher flood lifts the arch');
   assert(raised.arch.springY>=raised.designWater+.18&&raised.approaches.every(({grade})=>grade<=.24),
    'a raised arch retains flood clearance and usable approaches');
   for(const support of stone.supports){
    const [x,,z]=support.center;
    assert(support.waterOffset>.14&&support.ground>stone.designWater,'the stone abutments sit on dry banks');
    assert(support.bottom<bed.height(x,z)&&support.top>support.high,'each stone abutment joins the bed');
   }
   for(const {outer:[x,y,z],grade} of stone.approaches){
    assert(Math.abs(y-bed.height(x,z))<.07,'each stone approach meets the bank');
    assert(grade<=.24,'each stone approach stays within the grade limit');
   }
   assert(stone.meshes.length>0,'masonry includes a curved mesh');
   assert(stone.objects.every(part=>part.instance[23]===(stone.style==='roman'?1:2)),
    'every stone part selects the corresponding bridge bond');
   for(const {id,vertices,indices} of stone.meshes){
    assert(stone.objects.some(part=>part.mesh===id),'each generated mesh is instanced');
    assert(vertices.length%8===0&&vertices.every(Number.isFinite));
    assert(indices.length%3===0&&indices.every(i=>i<vertices.length/8));
    for(let i=0;i<indices.length;i+=3){
     const [a,b,c]=[indices[i],indices[i+1],indices[i+2]].map(index=>8*index+6);
     const area=(vertices[b]-vertices[a])*(vertices[c+1]-vertices[a+1])-
      (vertices[c]-vertices[a])*(vertices[b+1]-vertices[a+1]);
     assert(Math.abs(area)>1e-9,'masonry UVs have area on every rendered face');
    }
   }
   for(const aspect of [390/844,16/9])checkCrossingFit(stone,bed,aspect);
  }
  assert(roman.arch.radius>roman.span/2,'the Roman arch is a low segment of a circle');
  assert.equal(roman.arch.centerOffset,0,'the segmentary arch uses one circle');
  assert.equal(gothic.span,roman.span);
  assert.equal(gothic.width,roman.width);
  assert.equal(gothic.arch.springY,roman.arch.springY);
  const cutwaters=gothic.meshes.find(part=>part.id===75);
  assert(cutwaters&&!roman.meshes.some(part=>part.id===75),'only the Gothic piers have cutwaters');
  const tipRadius=gothic.objects.find(part=>part.mesh===75).instance;
  assert.equal(cutwaters.indices.length/3,32,'four cutwaters have closed prism meshes');
  assert(tipRadius[10]>gothic.width+.8,'cutwaters visibly project from both façades');
  const profile=gothic.deckProfile,peak=Math.floor(profile.length/2);
  assert.equal(profile[peak].u,0,'the pointed arch meets at the centre');
  assert(profile[peak].bottom>roman.deckProfile[peak].bottom+.2,'the Gothic crown is higher');
  assert(gothic.arch.centerOffset>0&&gothic.arch.centerY<gothic.arch.springY,'the pointed arch uses separate low centres');
  for(const bridge of [roman,gothic]){
   for(const {u,bottom} of bridge.deckProfile){
    const radius=Math.hypot(Math.abs(u)+bridge.arch.centerOffset,bottom-bridge.arch.centerY);
    assert(Math.abs(radius-bridge.arch.radius)<1e-8,'the rendered intrados follows its circles');
   }
   const [left,right]=[bridge.deckProfile[0],bridge.deckProfile.at(-1)];
   assert.equal(left.bottom,bridge.arch.springY);
   assert.equal(right.bottom,bridge.arch.springY);
   assert.equal(right.u-left.u,bridge.span);
  }
  for(const neighbour of [profile[peak-1],profile[peak+1]]){
   const apex=profile[peak],u=neighbour.u/2;
   const bottom=(apex.bottom+neighbour.bottom)/2,top=(apex.top+neighbour.top)/2;
   const point=y=>[gothic.center[0]+gothic.axis[0]*u,y,gothic.center[1]+gothic.axis[1]*u];
   const low=point(gothic.designWater+.8),high=point(top+2);
   assert(Math.abs(bridgeAscentCeiling(gothic,low,high,flightClearance)-bottom+flightClearance)<1e-8);
   assert(Math.abs(bridgeDescentFloor(gothic,high,low,flightClearance)-top-flightClearance)<1e-8);
  }
 }
 pleiade.setWaterMode(mode);
 assert.equal(el('bridge-controls').hidden,false);
 assert.equal(el('bridge-view').hidden,false);
 const bed=createWatershed(mode,pleiade.world.seed);
 const bridge=createRiverBridge(mode,bed,geometry.meshIds);
 const {width,height}=pleiade.report().render;
 const checkOverview=(crossing,initialFov)=>{
  const {fov,...pose}=bridgeOverview(crossing,width/height,initialFov,bed.height);
  if(pose.distance>48)pose.maxDistance=pose.distance;
  assert.deepEqual(pleiade.camera,pose);
  assert.equal(pleiade.report().celestial.opticalFov,fov);
 };
 const initialFov=pleiade.report().celestial.opticalFov;
 el('dive').onclick();assert(pleiade.state.underwater);
 el('bridge-view').onclick();
 checkOverview(bridge,initialFov);
 assert(!pleiade.state.underwater);
 const submitted=drawAt(bridge.focus,10);
 for(const material of [27,28]){
  assert(bridge.objects.some(part=>part.instance[22]===material&&drawsPart(submitted,part,meshById.get(part.mesh).indices)),
   'both bridge materials go through the scene draw path');
 }
 const selector=el('bridge-style');
 for(const style of ['roman','gothic']){
  pleiade.setAtmosphere({altitude:6000,fov:8});
  selector.value=style;selector.onchange();
  const stone=createRiverBridge(mode,bed,geometry.meshIds,{style});
  assert.equal(pleiade.report().shore.bridge,style);
  checkOverview(stone,8);
  const stoneSubmissions=drawAt(stone.focus,10);
  for(const mesh of stone.meshes){
   assert(stone.objects.some(part=>part.mesh===mesh.id&&drawsPart(stoneSubmissions,part,mesh.indices.length)),
    'changing style uploads and draws each masonry mesh');
  }
  el('bridge-view').onclick();
  checkOverview(stone,8);
 }
 pleiade.useScene('building');
 assert.equal(el('bridge-controls').hidden,true);
 pleiade.setWaterMode(mode);
 assert.equal(el('bridge-controls').hidden,false);
 assert.equal(selector.value,'gothic');
 pleiade.setAtmosphere({altitude:6000,fov:8});
 selector.value='timber';selector.onchange();
 assert.equal(pleiade.report().shore.bridge,'timber');
 checkOverview(bridge,8);
 assert(pleiade.report().celestial.opticalFov>8,'focusing the bridge widens a narrow inspection lens');
 el('bridge-view').onclick();
 checkOverview(bridge,8);
 pleiade.setAtmosphere();
}
pleiade.setWaterMode('lake');
assert.equal(createRiverBridge('lake',createWatershed('lake',12345),geometry.meshIds),null);
assert.equal(el('bridge-controls').hidden,true);
assert.equal(el('bridge-view').hidden,true);
el('water').checked=false;el('water').onchange();pleiade.render();
assert.equal(uniformWrites.get('uShoreWaterMode'),-1,'hide-water mode disables the shore snow mask');
el('water').checked=true;el('water').onchange();
for(const form of ['cabin','stone','shelter','house','storehouse']){
 pleiade.setBuildingForm(form);pleiade.render();assert.equal(pleiade.report().glassPanes,form==='cabin'?8:form==='house'?2:0);
 assert.equal(uniformWrites.get('uShoreWaterMode'),-1,'dry scenes bypass the shore snow mask');
}
let previousStorageRange=0;
for(const bays of [2,3,4]){
 const selector=el('building-form');
 selector.value='storehouse-'+bays;selector.onchange();pleiade.render();
 assert.equal(pleiade.state.buildingForm,selector.value);
 assert.equal(el('scene-title').textContent,'Almacén generado · '+bays+' crujías');
 assert(pleiade.camera.distance>previousStorageRange,'the framing backs away as bays are added');
 previousStorageRange=pleiade.camera.distance;
}
pleiade.useScene('materials');
const target=geometry.shore.find(o=>o.section===5&&o.instance[12]>4&&o.instance[13]>2&&o.instance[14]>-8);
const point=target.instance.slice(12,15),impulse=[1.35,.45,1.4];
assert.equal(plantContact(geometry.shore,point,[0,0,0]),null);
assert(pleiade.impact(point,impulse));pleiade.setTime(.8);assert(pleiade.report().detached>=2);
el('restore-plant').onclick();pleiade.render();assert.equal(pleiade.report().detached,0);
assert(climateAt('winter','clear',0).leaves<climateAt('summer','clear',0).leaves);
pleiade.setClimate('winter','snow');pleiade.render();assert.equal(uniformWrites.get('uWeatherKind'),2);
const sampleWeather=cover=>{
 el('clouds').value=cover;
 el('clouds').oninput();
 weatherDraws.length=0;
 pleiade.render();
 return weatherDraws.slice();
};
assert.equal(el('clouds').value,.70,'choosing snowfall from a clear sky prepares cloud cover');
const lightSnow=sampleWeather(.55);
assert(lightSnow[0][1]>0&&lightSnow[0][1]<118);
assert.deepEqual(sampleWeather(1),[[2,118]]);
assert.deepEqual(sampleWeather(0),[],'no snowfall particles without cloud cover');
pleiade.setClimate('summer','rain');
assert.deepEqual(sampleWeather(1),[[1,146]]);
assert(pleiade.report().climate.wet>0);
assert.deepEqual(sampleWeather(0),[]);
assert.equal(pleiade.report().climate.wet,0);

for(const mode of ['lake','river','falls']){
 pleiade.setWaterMode(mode);
 assert.deepEqual(sampleWeather(1),[[1,146]]);
 assert.equal(uniformWrites.get('uWeatherWater'),true);
 assert.equal(uniformWrites.get('uWaterDepth'),4);
}
el('water').checked=false;el('water').onchange();
assert.deepEqual(sampleWeather(1),[[1,146]],'hide-water mode retains precipitation');
assert.equal(uniformWrites.get('uWeatherWater'),false,'hide-water mode ignores stale depth');
el('water').checked=true;el('water').onchange();
pleiade.useScene('building');
assert.deepEqual(sampleWeather(1),[[1,146]]);
assert.equal(uniformWrites.get('uWeatherWater'),false,'dry scenes ignore the shore depth');
pleiade.setWaterMode('river');

pleiade.setAtmosphere({altitude:15});
assert.deepEqual(sampleWeather(1),[[1,146]],'low-altitude inspection still shows precipitation');
pleiade.setAtmosphere({altitude:350});
assert.deepEqual(sampleWeather(1),[],'particle box follows only nearby ground views');
pleiade.useScene('materials');
sampleWeather(0);
pleiade.setClimate('autumn','clear');pleiade.render();assert.equal(uniformWrites.get('uWeatherKind'),3);
pleiade.setClimate('summer','clear');
console.log('PASS: watershed transport, building styles, seasons and detached branch hierarchy.');

for(const biome of ['forest','desert','snow','tropical','bamboo']){
 pleiade.useBiome(biome);pleiade.render();
 assert.equal(pleiade.state.scene,'biomes');assert.equal(pleiade.state.biome,biome);
 assert(pleiade.report().biome.rocks>0);assert(pleiade.report().render.trianglesPerPass>0);
 if(biome!=='desert')assert(pleiade.report().biome.plants>0);
 assert.equal(pleiade.report().biome.tiles,9);
 if(biome==='tropical'){
  const stats=pleiade.report().biome.vines;
  assert(stats.links>0&&stats.hanging>0&&stats.climbing>0,'the jungle has bridges, hanging stems and rooted climbing vines');
  pleiade.useBiome(biome);pleiade.render();assert.deepEqual(pleiade.report().biome.vines,stats);
 }
}
for(const seed of [0,12345,4294967295]){
 const side=13, cells=side-1;
 const profile=(x,z)=>Math.sin(x*.1)+Math.cos(z*.07);
 const {pieces,surfaceHeight}=terrainPieces(profile,seed,cells);
 const replaced=terrainPieces(profile,seed,cells,pieces.map(piece=>(piece.variant+1)%9)).pieces;
 assert.equal(new Set(pieces.map(piece=>piece.variant)).size,9);
 function vertex(tile,x,z){return pieces[tile].vertices.slice((z*side+x)*8,(z*side+x+1)*8);}
 for(let tile=0;tile<9;tile++)for(let i=0;i<=cells;i++){
  if(tile%3<2)assert.deepEqual(vertex(tile,cells,i),vertex(tile+1,0,i));
  if(tile<6)assert.deepEqual(vertex(tile,i,cells),vertex(tile+3,i,0));
  const base=(i*side+cells)*8;
  assert.deepEqual(pieces[tile].vertices.slice(base,base+8),replaced[tile].vertices.slice(base,base+8));
  const [x,y,z]=vertex(tile,i,i);
  assert(Math.abs(surfaceHeight(x,z)-y)<.00001);
 }
 assert.notDeepEqual(pieces[0].vertices,replaced[0].vertices);
}
pleiade.useScene('shore');
console.log('PASS: all five procedural biomes select, build and render through the resource mock.');

const original=JSON.parse(JSON.stringify(pleiade.world));
const {starRadiusDegrees,satelliteRadiusDegrees,...legacy}=original;
pleiade.applyWorld({...legacy,elapsedDays:.125});
assert.deepEqual(pleiade.world,{...original,elapsedDays:.125});
pleiade.applyWorld({...original,starRadiusDegrees:.05,satelliteRadiusDegrees:2});pleiade.render();
assert.equal(uniformWrites.get('uSunRadius'),.05*Math.PI/180);
assert.equal(uniformWrites.get('uMoonRadius'),2*Math.PI/180);
assert.equal(el('star-radius-label').textContent,'0.05°');
assert.equal(el('satellite-radius-label').textContent,'2.00°');
assert.throws(()=>pleiade.applyWorld({...original,starRadiusDegrees:.04}));
assert.throws(()=>pleiade.applyWorld({...original,satelliteRadiusDegrees:2.1}));
assert.throws(()=>pleiade.applyWorld({...original,satelliteRadiusDegrees:null}));
assert.equal(pleiade.world.satelliteRadiusDegrees,2);
pleiade.applyWorld({...original,elapsedDays:0});pleiade.render();assert.equal(uniformWrites.get('uDaylight'),0);const night=uniformWrites.get('uLightColor');
pleiade.applyWorld({...original,elapsedDays:.5});pleiade.render();assert.equal(uniformWrites.get('uDaylight'),1);assert(uniformWrites.get('uLightColor')[0]>night[0]);
const clearLight=uniformWrites.get('uLightColor'),clearAmbient=uniformWrites.get('uSkyAmbient');
const coverage=1,transmission=cloudTransmission(pleiade.world,uniformWrites.get('uSkyLightDirection'),coverage,undefined,pleiade.state.time);
assert(transmission>0&&transmission<1,'test world casts a cloud shadow');
pleiade.setAtmosphere({clouds:coverage});pleiade.render();
assert.deepEqual(uniformWrites.get('uCloudLightColor'),clearLight,'cloud lighting keeps incoming radiance');
assert.equal(uniformWrites.get('uCloudAmbient'),clearAmbient);
assert.deepEqual(uniformWrites.get('uLightColor'),clearLight.map(value=>value*transmission),'surface lighting keeps cloud shadowing');
assert.equal(uniformWrites.get('uSkyAmbient'),clearAmbient*(.5+.5*transmission));
pleiade.setAtmosphere();
assert.throws(()=>pleiade.applyWorld({...original,version:999}));assert.equal(pleiade.world.version,1);
el('look-sky').onclick();pleiade.render();el('look-sky').onclick();pleiade.render();
console.log('PASS: world restore, rejected import preserves active world, day/night lighting uniforms and sky camera.');

for(const altitude of [2,900,1300,1700,3200,3450,3650,6000]){pleiade.setAtmosphere({clouds:.85,altitude,fov:8});pleiade.render();assert.equal(uniformWrites.get('uCloudAmount'),.85);assert.equal(uniformWrites.get('uSkyObserver')[1],altitude);}
pleiade.setAtmosphere();console.log('PASS: atmospheric uniforms at 8 altitudes and optical zoom; mock only.');
pleiade.setQuality('balanced');pleiade.setAtmosphere({clouds:.8,altitude:2});pleiade.render();const built=pleiade.report().cloudCache.updates;pleiade.render();assert.equal(pleiade.report().cloudCache.updates,built,'reuse stationary cloud map');
pleiade.camera.yaw+=.3;pleiade.render();assert.equal(pleiade.report().cloudCache.updates,built,'rotation reuses panorama');
pleiade.setAtmosphere({clouds:.8,altitude:1200});pleiade.render();assert.equal(pleiade.report().cloudCache.updates,built+1,'altitude invalidates');
pleiade.setAtmosphere({clouds:.8,altitude:1200,reuse:false});pleiade.render();assert.equal(pleiade.report().cloudCache.updates,built+1,'reference mode does not build cache');assert.equal(uniformWrites.get('uCloudCached'),false);
pleiade.setAtmosphere({clouds:0});pleiade.render();assert.equal(pleiade.report().cloudCache.updates,built+1,'clear sky bypasses cache');
pleiade.setAtmosphere({clouds:.8});pleiade.render();let count=pleiade.report().cloudCache.updates;pleiade.world.elapsedDays+=.3/pleiade.world.daySeconds;pleiade.render();assert.equal(pleiade.report().cloudCache.updates,count+1,'world clock invalidates');assert.equal(pleiade.report().cloudCache.width,256);
const beforeClockImport={...pleiade.world},beforeClockUpdates=pleiade.report().cloudCache.updates;
const cloudClock=uniformWrites.get('uCloudTime'),lightBeforeClockImport=uniformWrites.get('uSkyLightDirection');
pleiade.applyWorld({...beforeClockImport,elapsedDays:beforeClockImport.elapsedDays/2,daySeconds:beforeClockImport.daySeconds*2});
pleiade.render();
assert.equal(uniformWrites.get('uCloudTime'),cloudClock);
assert.notDeepEqual(uniformWrites.get('uSkyLightDirection'),lightBeforeClockImport);
assert.equal(pleiade.report().cloudCache.updates,beforeClockUpdates+1,'new day length invalidates even at the same cloud time');
pleiade.render();assert.equal(pleiade.report().cloudCache.updates,beforeClockUpdates+1,'unchanged clock still reuses the panorama');
pleiade.applyWorld(beforeClockImport);
pleiade.render();
const stationarySky=pleiade.world.elapsedDays,cloudUpdates=pleiade.report().cloudCache.updates;
const weatherTime=pleiade.state.time;
pleiade.setTime(weatherTime+.3);
assert.equal(pleiade.world.elapsedDays,stationarySky);
assert.equal(uniformWrites.get('uCloudTime'),weatherTime+.3);
assert.equal(pleiade.report().cloudCache.updates,cloudUpdates+1,'cloud motion advances while the celestial clock is stopped');
{
 const radius=el('planet-radius');
 assert.equal(radius.value,'');
 const updates=pleiade.report().cloudCache.updates;
 radius.value='100000';radius.onchange();pleiade.render();
 assert.equal(pleiade.report().cloudCache.updates,updates+1,'planet radius invalidates the cloud panorama');
 radius.onchange();pleiade.render();
 assert.equal(pleiade.report().cloudCache.updates,updates+1,'the same radius reuses the updated panorama');
 radius.value='';radius.onchange();pleiade.render();
 assert.equal(pleiade.report().cloudCache.updates,updates+2,'removing the radius restores the planar panorama');
}
console.log('PASS cloud-cache reuse, camera rotation, altitude/time invalidation, reference and disabled modes.');

pleiade.useScene('shore');
pleiade.render();
const orbitEye=uniformWrites.get('uCameraEye'),orbitForward=uniformWrites.get('uCameraForward');
el('fly').onclick();
pleiade.render();
assert.deepEqual(uniformWrites.get('uCameraEye'),orbitEye);
assert.ok(orbitForward.every((v,i)=>Math.abs(v-uniformWrites.get('uCameraForward')[i])<1e-6));
assert.deepEqual(uniformWrites.get('uDepthRange'),[.1,250]);
const key=code=>({code,preventDefault(){}});
pleiade.state.paused=false;
nextFrame(325);
windowEvents.keydown(key('KeyE'));
nextFrame(350);
assert(pleiade.report().flight.eye[1]>orbitEye[1]);
windowEvents.blur();
const afterBlur=pleiade.report().flight.eye;
nextFrame(400);
assert.deepEqual(pleiade.report().flight.eye,afterBlur);
const rise=el('fly-rise'),finger={button:0,pointerId:5};
rise.onpointerdown(finger);nextFrame(450);
const afterTouch=pleiade.report().flight.eye;
assert(afterTouch[1]>afterBlur[1]);
rise.onpointercancel(finger);nextFrame(500);
assert.deepEqual(pleiade.report().flight.eye,afterTouch);
const savedYaw=pleiade.camera.yaw;
canvas.onpointerdown({pointerId:19,clientX:200,clientY:200});
canvas.onpointermove({pointerId:19,clientX:220,clientY:200});
windowEvents.keydown(key('Escape'));
canvas.onpointermove({pointerId:19,clientX:240,clientY:200});
canvas.onpointerup({pointerId:19});
assert.equal(pleiade.camera.yaw,savedYaw,'a flight drag cannot move the restored orbit camera');
pleiade.render();
assert.equal(pleiade.report().flight,null);
assert.deepEqual(uniformWrites.get('uCameraEye'),orbitEye);
for(const altitude of [350,6000]){
  pleiade.setAtmosphere({altitude});
  pleiade.render();
  const inspectionDepth=uniformWrites.get('uDepthRange');
  const inspectionFog=uniformWrites.get('uFogDensity');
  assert(inspectionDepth[0]>.1&&inspectionDepth[1]>altitude+100,'inspection includes the terrain below');
  assert(inspectionFog<.0025,'aerial haze density is adjusted for height');
  el('fly').onclick();
  pleiade.render();
  assert.equal(pleiade.report().flight.eye[1],altitude);
  assert.deepEqual(uniformWrites.get('uDepthRange'),inspectionDepth);
  assert.equal(uniformWrites.get('uFogDensity'),inspectionFog);
  el('flight-return').onclick();
  pleiade.render();
  assert.equal(uniformWrites.get('uCameraEye')[1],altitude,'return to previous sky inspection');
  assert.deepEqual(uniformWrites.get('uDepthRange'),inspectionDepth);
  assert.equal(uniformWrites.get('uFogDensity'),inspectionFog);
}
pleiade.useScene('shore');
el('dive').onclick();pleiade.render();
const diveEye=uniformWrites.get('uCameraEye');
el('fly').onclick();pleiade.render();
assert.equal(pleiade.state.underwater,false);
assert(pleiade.report().flight.eye[1]>0);
el('flight-return').onclick();pleiade.render();
assert.equal(pleiade.state.underwater,true);
assert.deepEqual(uniformWrites.get('uCameraEye'),diveEye);
pleiade.setAtmosphere({altitude:6000});pleiade.render();
assert.deepEqual(uniformWrites.get('uCameraEye'),diveEye,'underwater view takes precedence over inspection altitude');
assert.deepEqual(uniformWrites.get('uDepthRange'),[.1,250]);
assert.equal(uniformWrites.get('uFogDensity'),.0025);
el('fly').onclick();
pleiade.useScene('biomes');
assert.equal(pleiade.report().flight,null);
assert.equal(pleiade.state.underwater,false);
const overRidge=fly([0,.65,0],Math.PI/2,[1,0,0],.25,45,(x)=>x>.7&&x<1.4?3:0);
assert(overRidge[1]>3,'check intermediate ground heights as well as the destination');
assert.equal(fly([44,5999,0],Math.PI/2,[1,0,1],.25,45,()=>0)[1],6000);
assert.equal(fly([44,5999,0],Math.PI/2,[1,0,1],.25,45,()=>0)[0],45);
pleiade.useScene('shore');
pleiade.setAtmosphere({clouds:.5,altitude:1500});
el('fly').onclick();pleiade.render();
const startBuilds=pleiade.report().cloudCache.updates;
windowEvents.keydown(key('KeyE'));
for(let frame=1;frame<=30;frame++)nextFrame(550+frame*34);
windowEvents.keyup(key('KeyE'));
const builds=pleiade.report().cloudCache.updates-startBuilds;
assert(builds>0&&builds<=8,'limit cloud rebuilds caused by camera motion');
el('settings').onclick();
windowEvents.keydown(key('Escape'));
assert.equal(pleiade.report().flight,null,'Escape exits even with settings open');
pleiade.setTime(4);
pleiade.setAtmosphere({clouds:.8,altitude:350});
el('fly').onclick();pleiade.render();
const beforeCut=pleiade.report().cloudCache.updates;
pleiade.setAtmosphere({clouds:.8,altitude:2200});
el('fly').onclick();pleiade.render();
assert.equal(pleiade.report().cloudCache.updates,beforeCut+1,'a new flight pose must refresh the panorama even with a frozen clock');
console.log('PASS: flight pose, keys and touch cancellation, terrain clearance, depth range, cloud update rate and view restoration.');

// Drive the actual inspection and flight controls to both vertical poles.
pleiade.useScene('shore');
el('flight-altitude').value=6000;el('flight-altitude').oninput();
el('optical-fov').value=8;el('optical-fov').oninput();
const arrow=key=>canvas.listeners.keydown({key,preventDefault(){}});
const basis=()=>['uCameraRight','uCameraUp','uCameraForward'].map(name=>uniformWrites.get(name));
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
function checkPole(y){
 pleiade.render();
 const [right,up,forward]=basis();
 assert(Math.abs(forward[0])+Math.abs(forward[2])<1e-8&&forward[1]===y,'look points directly along the vertical');
 for(const axis of [right,up,forward])assert(Math.abs(dot(axis,axis)-1)<1e-6,'each view axis is unit length');
 for(const pair of [[right,up],[right,forward],[up,forward]])assert(Math.abs(dot(...pair))<1e-6,'view axes remain perpendicular');
 assert(Math.abs(right[0]*up[2]-right[2]*up[0]-y)<1e-6,'view does not flip when looking along the vertical');
 return basis();
}
for(let i=0;i<24;i++)arrow('ArrowDown');
const nadir=checkPole(-1);
arrow('ArrowLeft');const turned=checkPole(-1);
assert(dot(nadir[0],turned[0])<.999,'turning at nadir retains the requested heading');
el('fly').onclick();
assert.deepEqual(checkPole(-1),turned,'switch into flight at nadir without changing camera orientation');
for(let i=0;i<40;i++)arrow('ArrowUp');
checkPole(1);
canvas.onpointerdown({pointerId:20,clientX:120,clientY:620});
canvas.onpointermove({pointerId:20,clientX:144,clientY:30});
canvas.onpointerup({pointerId:20});
checkPole(-1);
el('flight-return').onclick();
assert.deepEqual(checkPole(-1),turned,'leaving flight restores the inspection heading');
const beforePan=pleiade.report().camera.target.slice();
canvas.onpointerdown({pointerId:21,clientX:120,clientY:300});
canvas.onpointerdown({pointerId:22,clientX:180,clientY:300});
canvas.onpointermove({pointerId:21,clientX:120,clientY:342});
canvas.onpointermove({pointerId:22,clientX:180,clientY:342});
canvas.onpointerup({pointerId:21});canvas.onpointerup({pointerId:22});
const afterPan=pleiade.report().camera.target;
assert(Math.hypot(afterPan[0]-beforePan[0],afterPan[2]-beforePan[2])>.1,'two-finger pan still moves the footprint at nadir');
checkPole(-1);
pleiade.useScene('shore');
for(let i=0;i<24;i++)arrow('ArrowDown');
assert.equal(pleiade.camera.pitch,.07,'the orbit camera keeps its ground-facing range');
console.log('PASS: vertical camera axes, heading, flight handoff and panning at nadir.');

// A turn at nadir keeps the eye and forward vector fixed, but rotates the frustum.
Object.assign(globalThis,{innerWidth:700,innerHeight:292,devicePixelRatio:1});
pleiade.setWaterMode('lake');
pleiade.applyWorld(generateWorld(12345));
pleiade.setQuality('eco');
pleiade.setAtmosphere({altitude:46,fov:40});
Object.assign(pleiade.camera,{target:[3,0,2],pitch:0,yaw:0});
for(let i=0;i<16;i++)arrow('ArrowDown');
pleiade.render();
const beforeTurn=pleiade.report().render.trianglesPerPass;
for(let i=0;i<16;i++)arrow('ArrowLeft');
pleiade.render();
const afterTurn=pleiade.report().render.trianglesPerPass;
assert.notEqual(afterTurn,beforeTurn,'turning at nadir refreshes visibility');
pleiade.setQuality('eco');pleiade.render();
assert.equal(afterTurn,pleiade.report().render.trianglesPerPass,'the rotated view matches a full visibility refresh');

pleiade.useBiome('snow');
pleiade.camera.target=[-15,0,-58];
const ridge=createBiome('snow',pleiade.world.seed,geometry).height(-15,-58);
assert(ridge>2);
pleiade.setAtmosphere({altitude:2});
pleiade.render();
assert(Math.abs(uniformWrites.get('uCameraEye')[1]-ridge-.65)<1e-6,'inspection eye clears the generated ridge');

// Fixed camera and celestial clock isolate the vegetation-driven shadow cache.
pleiade.setWaterMode('lake');
pleiade.setClimate('summer','clear');
pleiade.setTime(0);
const shorePasses=shadowPasses;
for(let frame=1;frame<30;frame++)pleiade.setTime(frame/30);
assert.equal(shadowPasses,shorePasses+2,'clear-sky vegetation updates shadows at 3 Hz');
pleiade.render();
assert.equal(shadowPasses,shorePasses+2,'a paused frame reuses the shadow map');
pleiade.setTime(.15);
assert.equal(shadowPasses,shorePasses+3,'rewinding across steps updates to the requested phase');
pleiade.setClimate('summer','rain');
pleiade.setTime(.15);
assert.equal(shadowPasses,shorePasses+4,'wind strength changes invalidate a frozen shadow map');
pleiade.setTime(.35);
assert.equal(shadowPasses,shorePasses+5,'rain keeps the same update cadence');
el('shadows').checked=false;el('shadows').onchange();
pleiade.setTime(.75);
assert.equal(shadowPasses,shorePasses+5,'disabled shadows do not draw');
el('shadows').checked=true;el('shadows').onchange();
pleiade.render();
pleiade.render();
assert.equal(shadowPasses,shorePasses+6,'reenabling draws the current phase once');

pleiade.useScene('building');
pleiade.setTime(0);
const buildingPasses=shadowPasses;
for(let frame=1;frame<30;frame++)pleiade.setTime(frame/30);
pleiade.setClimate('summer','clear');
pleiade.render();
pleiade.setTime(2);
assert.equal(shadowPasses,buildingPasses,'static casters retain the map across dry and rainy wind steps');
pleiade.setQuality('balanced');
pleiade.render();
assert.equal(shadowPasses,buildingPasses+1,'a new shadow texture still requires a pass');
console.log('PASS: 3 Hz wind shadow updates, rewind, pause, wind strength changes, shadow toggle and static caching. Mock only.');

pleiade.setWaterMode('river');
const bridgeBed=createWatershed('river',pleiade.world.seed);
const [timberBridge,romanBridge]=['timber','roman'].map(style=>createRiverBridge('river',bridgeBed,geometry.meshIds,{style}));
const bridgePoint=(bridge,u,y,v=0)=>{
 const [x,z]=bridge.center,[ax,az]=bridge.axis;
 return [x+ax*u-az*v,y,z+az*u+ax*v];
};
let bridgeClock=4000;
const bridgeFrames=(count=1)=>{
 for(let i=0;i<count;i++)nextFrame(bridgeClock+=250);
};
const launchAt=(target,yaw)=>{
 pleiade.state.paused=true;
 bridgeFrames();
 pleiade.setAtmosphere({altitude:target[1]});
 Object.assign(pleiade.camera,{target,yaw});
 el('fly').onclick();
 pleiade.state.paused=false;
 bridgeFrames();
};
const bridgeEye=()=>pleiade.report().flight.eye;
const selectBridge=style=>{
 el('bridge-style').value=style;
 el('bridge-style').onchange();
};
const closeTo=(actual,expected,message)=>assert(Math.abs(actual-expected)<1e-6,message);
launchAt(bridgePoint(timberBridge,0,16),0);
windowEvents.keydown(key('KeyQ'));
bridgeFrames(10);
closeTo(bridgeEye()[1],timberBridge.deckY+flightClearance,'Q stops above the timber deck');
const timberRest=bridgeEye();
bridgeFrames(3);
assert.deepEqual(bridgeEye(),timberRest,'held Q does not move through the deck or bounce');
windowEvents.keyup(key('KeyQ'));

selectBridge('roman');
const slopeU=romanBridge.span*.31;
const upperIndex=romanBridge.deckProfile.findIndex(knot=>knot.u>=slopeU);
const lowerDeck=romanBridge.deckProfile[upperIndex-1],upperDeck=romanBridge.deckProfile[upperIndex];
const slopeY=lowerDeck.top+(upperDeck.top-lowerDeck.top)*(slopeU-lowerDeck.u)/(upperDeck.u-lowerDeck.u);
launchAt(bridgePoint(romanBridge,slopeU,16),0);
const sink=el('fly-sink');
sink.onpointerdown({button:0,pointerId:61});
bridgeFrames(8);
sink.onpointerup({pointerId:61});
closeTo(bridgeEye()[1],slopeY+flightClearance,'touch stops above the sloped stone mesh');

const [ax,az]=romanBridge.axis;
const acrossYaw=Math.atan2(az,-ax);
const centerKnot=bridge=>bridge.deckProfile[Math.floor(bridge.deckProfile.length/2)];
const romanCeiling=centerKnot(romanBridge).bottom-flightClearance;
const underHeight=(2+romanCeiling)/2;
const under=bridgePoint(romanBridge,0,underHeight,romanBridge.width/2+.3);
launchAt(under,acrossYaw);
windowEvents.keydown(key('KeyW'));
bridgeFrames(2);
windowEvents.keyup(key('KeyW'));
closeTo(bridgeEye()[1],under[1],'level flight can pass beneath the roman arch');
assert(bridgeEye()[2]<romanBridge.center[1]-romanBridge.width/2);
launchAt(bridgePoint(romanBridge,0,underHeight),acrossYaw);
windowEvents.keydown(key('KeyQ'));
bridgeFrames(4);
windowEvents.keyup(key('KeyQ'));
assert(bridgeEye()[1]<3,'descending from beneath the deck must not lift the eye');

launchAt(bridgePoint(romanBridge,0,romanBridge.deckY+1.5,romanBridge.width/2+1.25),acrossYaw);
windowEvents.keydown(key('KeyW'));windowEvents.keydown(key('KeyQ'));
bridgeFrames();
windowEvents.keyup(key('KeyW'));windowEvents.keyup(key('KeyQ'));
closeTo(bridgeEye()[1],romanBridge.deckY+flightClearance,'diagonal descent catches the deck on entry');
assert(bridgeEye()[2]<romanBridge.center[1]+romanBridge.width/2,'diagonal descent preserves horizontal travel');

const sweep=(u,v)=>bridgeDescentFloor(timberBridge,bridgePoint(timberBridge,u,16,v),bridgePoint(timberBridge,u,1,v),flightClearance);
closeTo(sweep(0,timberBridge.width/2),timberBridge.deckY+flightClearance,'the transformed edge belongs to the deck');
assert.equal(sweep(0,timberBridge.width/2+.001),-Infinity);
assert.equal(sweep(timberBridge.span/2+.001,0),-Infinity);
const crossingFloor=bridgeDescentFloor(timberBridge,bridgePoint(timberBridge,0,timberBridge.deckY+2,2),
 bridgePoint(timberBridge,0,timberBridge.deckY+.1,-2),flightClearance);
closeTo(crossingFloor,timberBridge.deckY+flightClearance,'a descending sweep can hit between two positions outside the deck');
const romanSweep=direction=>{
 const u=direction*(romanBridge.span/2+1);
 return bridgeDescentFloor(romanBridge,bridgePoint(romanBridge,-u,romanBridge.deckY+3),
  bridgePoint(romanBridge,u,romanBridge.deckY-1),flightClearance);
};
const throughStone=romanSweep(1);
assert(throughStone>romanBridge.deckY&&throughStone<romanBridge.deckY+flightClearance);
closeTo(romanSweep(-1),throughStone,'the swept stone profile is symmetric in both crossing directions');
console.log('PASS: bridge deck descent, held Q, touch, arch clearance, diagonal sweep and deck boundaries.');

launchAt(bridgePoint(romanBridge,0,underHeight),0);
windowEvents.keydown(key('KeyE'));
bridgeFrames(8);
closeTo(bridgeEye()[1],romanCeiling,'E stops under the roman intrados');
const romanRest=bridgeEye();
bridgeFrames(3);
assert.deepEqual(bridgeEye(),romanRest,'held E stays under the arch');
windowEvents.keyup(key('KeyE'));

launchAt(bridgePoint(romanBridge,0,underHeight,romanBridge.width/2+.3),acrossYaw);
windowEvents.keydown(key('KeyW'));windowEvents.keydown(key('KeyE'));
bridgeFrames();
windowEvents.keyup(key('KeyW'));windowEvents.keyup(key('KeyE'));
assert(bridgeEye()[2]<romanBridge.center[1]+romanBridge.width/2,'diagonal ascent enters the arch');
assert(Math.abs(bridgeEye()[1]-romanCeiling)<.01,'diagonal ascent catches the stone ceiling');

launchAt(bridgePoint(romanBridge,0,romanBridge.deckY+1),0);
windowEvents.keydown(key('KeyE'));
bridgeFrames();
windowEvents.keyup(key('KeyE'));
assert(bridgeEye()[1]>romanBridge.deckY+1,'the underside does not stop ascent above the deck');

const tightStart=bridgePoint(romanBridge,0,romanCeiling-2,romanBridge.width/2+.3);
const archCeiling=(from,to,surfaceAdjustedY)=>bridgeAscentCeiling(romanBridge,from,to,flightClearance,surfaceAdjustedY);
const bankAt=bankHeight=>(x,z)=>{
 const v=-(x-romanBridge.center[0])*az+(z-romanBridge.center[1])*ax;
 return v<=romanBridge.width/2?bankHeight:romanCeiling-3;
};
const riseIntoBank=bankHeight=>fly(tightStart,acrossYaw,[1,0,1],.1,45,bankAt(bankHeight),undefined,archCeiling);
const narrowPass=riseIntoBank(romanCeiling-.1);
closeTo(narrowPass[1],romanCeiling-.1+flightClearance,'the narrow arch retains the lower clearance');
assert(narrowPass[2]<tightStart[2],'the eye fits below the stone in the narrow arch');
assert.deepEqual(riseIntoBank(romanCeiling+.25),tightStart,'diagonal ascent into an impassable arch keeps the previous safe position');

pleiade.setWaterMode('falls');
const fallsBridge=createRiverBridge('falls',createWatershed('falls',pleiade.world.seed),geometry.meshIds,{style:'roman'});
const fallsKnot=fallsBridge.deckProfile[26],nextFallsKnot=fallsBridge.deckProfile[27];
const fallsU=(fallsKnot.u+nextFallsKnot.u)/2;
const fallsCeiling=(fallsKnot.bottom+nextFallsKnot.bottom)/2-flightClearance;
launchAt(bridgePoint(fallsBridge,fallsU,fallsCeiling-1.25),0);
rise.onpointerdown(finger);
bridgeFrames(8);
rise.onpointerup(finger);
closeTo(bridgeEye()[1],fallsCeiling,'touch stops under the triangular intrados in the falls scene');
console.log('PASS: roman intrados, held E, diagonal ascent, ascent above the deck and touch in the falls scene.');

pleiade.setWaterMode('lake');
const zoomWheel=deltaY=>canvas.listeners.wheel({deltaY,preventDefault(){}});
const opticalFov=()=>pleiade.report().celestial.opticalFov;
const halfAngleSlope=()=>Math.tan(opticalFov()*Math.PI/360);
const opticalSlider=el('optical-fov');
const orbitDistance=pleiade.camera.distance;
el('plus').onclick();
closeTo(pleiade.camera.distance,orbitDistance*.83,'in orbit the plus button still moves the camera');
zoomWheel(100);
closeTo(pleiade.camera.distance,orbitDistance*.83*Math.exp(.1),'in orbit the wheel still moves the camera');

pleiade.setAtmosphere({altitude:350,fov:62});
const inspectionDistance=pleiade.camera.distance;
const pose=()=>{
 pleiade.render();
 return ['uCameraEye','uCameraRight','uCameraUp','uCameraForward'].map(name=>uniformWrites.get(name));
};
const beforeZoom=pose();
const defaultSlope=halfAngleSlope();
el('plus').onclick();
closeTo(halfAngleSlope(),defaultSlope*.83,'plus magnifies the inspection lens');
assert.equal(Number(opticalSlider.value),opticalFov(),'the slider retains the fractional field of view');
el('minus').onclick();
zoomWheel(100);
closeTo(halfAngleSlope(),defaultSlope*.83*1.2*Math.exp(.1),'minus and wheel widen the inspection lens');
assert.deepEqual(pose(),beforeZoom,'lens zoom preserves the inspection eye and camera basis');
closeTo(uniformWrites.get('uProjectionScale')[1],1/halfAngleSlope(),'the render uses the new optical scale');
const beforePinch=halfAngleSlope();
const pinch=(event,id,x,y)=>canvas['onpointer'+event]({pointerId:id,clientX:x,clientY:y});
pinch('down',31,100,300);pinch('down',32,180,300);
pinch('move',31,80,300);pinch('move',32,200,300);
closeTo(halfAngleSlope(),beforePinch*80/120,'pinch spread magnifies the inspection lens');
assert.deepEqual(pose(),beforeZoom,'symmetric pinch does not pan or rotate the inspection view');
pinch('move',31,80,330);pinch('move',32,200,330);
assert.notDeepEqual(pose()[0],beforeZoom[0],'translating two fingers still pans the inspection eye');
assert.equal(pose()[0][1],beforeZoom[0][1],'two-finger pan at altitude preserves the inspection height');
pinch('cancel',31);pinch('cancel',32);
assert.equal(pleiade.camera.distance,inspectionDistance);

const panAtLimit=(limit,shift)=>{
 pinch('down',31,100,300);pinch('down',32,180,300);
 pinch('move',31,100+shift,300);pinch('move',32,180+shift,300);
 pinch('cancel',31);pinch('cancel',32);
 assert.equal(opticalFov(),limit,'sequential two-finger pan leaves the lens at its limit');
};
zoomWheel(-5000);
assert.equal(opticalFov(),8);
assert.equal(Number(opticalSlider.value),8);
panAtLimit(8,-20);
zoomWheel(5000);
assert.equal(opticalFov(),75);
assert.equal(Number(opticalSlider.value),75);
panAtLimit(75,20);
el('plus').onclick();
const flightLens=opticalFov();
el('fly').onclick();
zoomWheel(100);el('plus').onclick();el('minus').onclick();
pinch('down',31,100,300);pinch('down',32,180,300);pinch('move',32,208,300);
assert.equal(opticalFov(),flightLens,'flight retains the inspection lens and ignores inspection zoom controls');
assert.equal(pleiade.camera.distance,inspectionDistance);
el('flight-return').onclick();

el('dive').onclick();
pleiade.setAtmosphere({altitude:350,fov:62});
assert(pleiade.state.underwater);
const diveDistance=pleiade.camera.distance;
el('plus').onclick();
zoomWheel(100);
assert.equal(opticalFov(),62,'the underwater view takes precedence over inspection zoom');
closeTo(pleiade.camera.distance,diveDistance*.83*Math.exp(.1),'underwater zoom inputs follow the existing distance path');
console.log('PASS: inspection lens buttons, wheel, pinch and pan, optical limits and slider, orbit, flight and underwater routing.');

const bridgeBoxIndex=await fs.readFile(new URL(`../dist/assets/mesh-${geometry.meshIds.box}.ibo`,import.meta.url));
const boxGeometry={vertices:bridgeBoxVertices,stride:bridgeBoxStride,
 indices:Uint32Array.from({length:bridgeBoxIndex.length/4},(_,i)=>bridgeBoxIndex.readUInt32LE(i*4))};
function bridgeTopAt(bridge,x,z){
 let height=-Infinity;
 for(const {mesh,instance:m} of bridge.objects){
  if(![geometry.meshIds.box,70,73,74].includes(mesh))continue;
  const data=bridge.meshes?.find(part=>part.id===mesh)??boxGeometry;
  const {vertices,indices}=data,stride=data.stride??8;
  const point=index=>{
   const i=index*stride,a=vertices[i],b=vertices[i+1],c=vertices[i+2];
   return [m[12]+m[0]*a+m[4]*b+m[8]*c,m[13]+m[1]*a+m[5]*b+m[9]*c,m[14]+m[2]*a+m[6]*b+m[10]*c];
  };
  for(let i=0;i<indices.length;i+=3){
   const [a,b,c]=[point(indices[i]),point(indices[i+1]),point(indices[i+2])];
   const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2],det=bx*cz-bz*cx;
   if(Math.abs(det)<1e-10)continue;
   const dx=x-a[0],dz=z-a[2],u=(dx*cz-dz*cx)/det,v=(bx*dz-bz*dx)/det;
   if(u>=0&&v>=0&&u+v<=1)height=Math.max(height,a[1]+(b[1]-a[1])*u+(c[1]-a[1])*v);
  }
 }
 return height;
}
for(const mode of ['river','falls']){
 pleiade.setWaterMode(mode);
 const bed=createWatershed(mode,pleiade.world.seed);
 for(const style of ['timber','roman','gothic']){
  selectBridge(style);
  const bridge=createRiverBridge(mode,bed,geometry.meshIds,{style,boxGeometry});
  for(const {side,inner,outer} of bridge.approaches){
   const position=[(inner[0]+outer[0])*.5-.31*bridge.axis[1],18,(inner[2]+outer[2])*.5+.31*bridge.axis[0]];
   const [x,,z]=position,top=bridgeTopAt(bridge,x,z);
   assert(top>bed.height(x,z)+.1,'fixture selects a visibly raised approach triangle');
   launchAt(position,0);
   if(side<0)windowEvents.keydown(key('KeyQ'));
   else sink.onpointerdown({button:0,pointerId:61});
   bridgeFrames(10);
   if(side<0)windowEvents.keyup(key('KeyQ'));
   else sink.onpointerup({pointerId:61});
   closeTo(bridgeEye()[1],top+flightClearance,`${mode} ${style} approach stops at its rendered surface`);
  }
  const deckU=bridge.span/2-.10,approachU=bridge.span/2+.65;
  const topAt=u=>{
   const [x,,z]=bridgePoint(bridge,u,0,.31);
   return bridgeTopAt(bridge,x,z);
  };
  const deckTop=topAt(deckU),approachTop=topAt(approachU);
  const fromAbove=bridgePoint(bridge,approachU,approachTop+.8,.31);
  const toDeck=bridgePoint(bridge,deckU,deckTop-.2,.31);
  const jointFloor=bridgeDescentFloor(bridge,fromAbove,toDeck,flightClearance);
  closeTo(jointFloor,deckTop+flightClearance,
   `${mode} ${style} diagonal descent keeps clearance across the joint (${jointFloor} vs ${deckTop+flightClearance})`);
  const below=bridgePoint(bridge,deckU,Math.min(deckTop,approachTop)-.15,.31);
  const outward=bridgePoint(bridge,approachU,below[1]-.10,.31);
  assert.equal(bridgeDescentFloor(bridge,below,outward,flightClearance),-Infinity,
   'descending below a connected joint does not lift the camera');
 }
}
console.log('PASS: both rendered approaches on all three bridges, diagonal deck joints and descent from below.');

const hall=createHallTrial();
const hallFrame=trial=>hallTrialFrame(trial,geometry.hallActorMaterials);
const restingTrial=hallFrame(hall);
assert.equal(restingTrial.body.length,15*24);
assert.deepEqual([restingTrial.body[20],restingTrial.body[2*24+20],restingTrial.body[4*24+20]],[.91,.66,.52]);
for(let frame=0;frame<60;frame++){
 const {body}=hallFrame({...hall,motion:'carrera',clock:frame/120,yaw:frame*Math.PI/30});
 for(let i=0;i<body.length;i+=24){
  for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
   const sx=body[i+12]+body[i]*x+body[i+4]*y+body[i+8]*z;
   const sz=body[i+14]+body[i+2]*x+body[i+6]*y+body[i+10]*z;
   assert(Math.hypot(sx,sz)<hallTrialContactRadius,'the contact footprint encloses each running pose');
  }
 }
}
assert.equal(hall.playing,false);
assert.equal(restingTrial.effects.length,0);
hall.motion='marcha';
advanceHallTrial(hall,.2);
assert.deepEqual(hallFrame(hall),restingTrial,'a selected animation waits for playback');
hall.playing=true;
advanceHallTrial(hall,.2);
const walkingTrial=hallFrame(hall);
assert.notDeepEqual(walkingTrial.body,restingTrial.body);
hall.playing=false;
advanceHallTrial(hall,.8);
assert.deepEqual(hallFrame(hall),walkingTrial,'pausing holds the pose');
const rotation=trial=>trial.body.slice(0,3);
hall.yaw=Math.PI/2;
assert.notDeepEqual(rotation(walkingTrial),rotation(hallFrame(hall)));
hall.x=2;
hall.z=3;
activateHallEffect(hall,'target');
assert.equal(hallFrame(hall).effects[12],2);
hall.x=4;
assert.equal(hallFrame(hall).effects[12],4,'the target effect follows the manipulated model');
activateHallEffect(hall,'area');
hall.x=8;
assert.equal(hallFrame(hall).effects[12],4,'the area stays at its activation point');
advanceHallTrial(hall,1.6);
assert.equal(hallFrame(hall).effects.length,0);
const trialRing=hallRingMesh();
assert.equal(trialRing.indices.length/3,96);
assert(trialRing.indices.every(i=>i<trialRing.vertices.length/8));
const limitedFlight=fly([0,hallCeiling,0],0,[1,1,1],30,hallBounds,()=>0,undefined,undefined,hallCeiling);
assert.deepEqual(limitedFlight,[-hallBounds[0],hallCeiling,hallBounds[1]],'indoor flight respects all the room limits');
console.log('PASS: manual hall animation, model turn, target and area effects and indoor flight bounds.');

pleiade.setBuildingForm('storehouse-4');
el('hall').onclick();
assert.equal(pleiade.report().settings.buildingForm,'hall');
assert.equal(el('hall-controls').hidden,false);
assert.equal(el('hall-controls').open,true);
pleiade.render();
assert.equal(uniformWrites.get('uHallLightCount'),8);
sceneSubmissions=[];shadowSubmissions=[];
el('hall-target').onclick();
pleiade.render();
const hallDraw=(submissions,count,length)=>submissions.find(draw=>draw.count===count&&draw.data?.length===length);
const actorIndices=geometry.meshes.find(mesh=>mesh.id===geometry.meshIds.actorRounded).indices;
const referenceIndices=geometry.meshes.find(mesh=>mesh.id===geometry.meshIds.box).indices;
for(const submissions of [sceneSubmissions,shadowSubmissions]){
 assert(hallDraw(submissions,actorIndices,15*24));
 assert(hallDraw(submissions,referenceIndices,2*24));
}
assert(hallDraw(sceneSubmissions,trialRing.indices.length,24));
assert(!hallDraw(shadowSubmissions,trialRing.indices.length,24));
sceneSubmissions=undefined;shadowSubmissions=undefined;
el('hall-reset').onclick();
const slideHall=(axis,value)=>{
 const input=el('hall-'+axis);
 input.value=String(value);
 input.oninput();
 assert.equal(Number(input.value),pleiade.hallTrial[axis],'the slider reflects the accepted position');
};
slideHall('x',-5);slideHall('z',-1.7);slideHall('x',1);
assert.equal(pleiade.hallTrial.x,-3.5,'a large lateral input stops before the near face of the low box');
slideHall('x',-3.4);
assert.equal(pleiade.hallTrial.x,-3.5,'a one-step input cannot round the contact into the box');
slideHall('x',-5);
assert.equal(pleiade.hallTrial.x,-5,'the control can retreat from contact');
slideHall('z',-.6);slideHall('x',1);
assert.equal(pleiade.hallTrial.x,-3.3,'the footprint can approach the rounded corner more closely');
slideHall('z',0);slideHall('x',2.4);slideHall('z',-7);
assert.equal(pleiade.hallTrial.z,-1.5,'a longitudinal jump also stops before the tall reference');
const hallReferences=el('hall-references');
hallReferences.checked=false;hallReferences.onchange();
slideHall('z',-2.6);
assert.equal(pleiade.hallTrial.z,-2.6,'hidden references release their footprints');
hallReferences.checked=true;hallReferences.onchange();
assert.deepEqual([pleiade.hallTrial.x,pleiade.hallTrial.z],[2.4,-1.5],'revealing a reference relocates the model to the shortest free slider position');
assert.deepEqual([Number(el('hall-x').value),Number(el('hall-z').value)],[2.4,-1.5],'both sliders reflect relocation');
el('building').onclick();
assert.equal(pleiade.report().settings.buildingForm,'storehouse-4');
assert.equal(el('hall-controls').hidden,true);
pleiade.render();
assert.equal(uniformWrites.get('uHallLightCount'),0);
console.log('PASS: the Sala shortcut opens the controls and returns to the previous building.');

{
 const origin=generateWorld(12345);
 const launch=(world,now)=>{
  pleiade.useScene('shore');
  pleiade.importWorldText(JSON.stringify(world));
  pleiade.setAtmosphere({altitude:350,clouds:.6,fov:40});
  Object.assign(pleiade.camera,{target:[0,0,0],yaw:Math.PI/2,pitch:-.4});
  pleiade.setTime(4);
  nextFrame(now-50);
  pleiade.state.paused=false;
  el('fly').onclick();
  nextFrame(now);
  const before=pleiade.report().flight;
  windowEvents.keydown(key('KeyW'));
  nextFrame(now+125);
  windowEvents.keyup(key('KeyW'));
  const after=pleiade.report().flight;
  return {before,after,eye:uniformWrites.get('uCameraEye'),sky:uniformWrites.get('uSkyObserver')};
 };
 const near=launch(origin,bridgeClock+1000);
 const far=launch({...origin,flightAnchor:farFlightAnchor},bridgeClock+2000);
 const sameLocalPosition=(left,right)=>assert(left.every((value,index)=>Math.abs(value-right[index])<1e-6));
 assert.deepEqual(near.before.eye,far.before.eye);
 sameLocalPosition(near.after.eye,far.after.eye);
 sameLocalPosition(far.eye,near.eye);
 sameLocalPosition(far.sky,near.sky);
 assert.deepEqual(far.before.sector,farFlightAnchor.sector);
 assert.deepEqual(far.after.sector,['5507000000001','-3','41']);
 assert.equal(far.after.local[0],-(2**31)+31.625-1/64);
 assert.deepEqual(JSON.parse(savedWorldJson).flightAnchor,farFlightAnchor);
 const beforeInvalid=pleiade.report().flight;
 const storedBeforeInvalid=savedWorldJson,writesBeforeInvalid=worldWrites;
 for(const flightAnchor of [null,[],{}, {sector:['00','0','0'],local:[0,0,0]},
  {sector:['9223372036854775808','0','0'],local:[0,0,0]},
  {sector:['9223372036854775807','0','0'],local:[2**31-1,0,0]},
  {sector:['0','0','0'],local:[2**31,0,0]},
  {sector:['0','0','0'],local:[0,'0',0]}]){
  pleiade.importWorldText(JSON.stringify({...origin,flightAnchor}));
  assert.deepEqual(pleiade.world.flightAnchor,farFlightAnchor);
  assert.deepEqual(pleiade.report().flight,beforeInvalid);
 }
 assert.equal(savedWorldJson,storedBeforeInvalid);
 assert.equal(worldWrites,writesBeforeInvalid);
 pleiade.importWorldText(JSON.stringify(origin));
 assert.deepEqual(pleiade.report().flight.eye,beforeInvalid.eye);
 assert.deepEqual(pleiade.report().flight.sector,['0','0','0']);
 assert.equal(Object.hasOwn(JSON.parse(savedWorldJson),'flightAnchor'),false);
 windowEvents.keydown(key('Escape'));
 pleiade.render();
 assert.equal(pleiade.report().flight,null);
 assert.deepEqual(uniformWrites.get('uCameraEye'),[0,350,0]);
 console.log('PASS: import, persistence, real flight controls across a sector, local camera and cloud uniforms, and rollback of invalid anchors. Mock only.');
}

{
 const original=generateWorld(12345);
 const curved={...original,planetRadiusMeters:100000};
 const altitude=el('flight-altitude');
 const currentFlight=()=>pleiade.report().flight;
 const ceiling=()=>pleiade.report().celestial.flightCeiling;
 pleiade.useScene('shore');
 pleiade.applyWorld(original);
 assert.equal(ceiling(),6000);
 pleiade.applyWorld(curved);
 assert.equal(ceiling(),120000);
 assert.equal(Number(altitude.max),120000);
 pleiade.setAtmosphere({altitude:119500});
 pleiade.setTime(4);
 let now=bridgeClock+3000;
 nextFrame(now-50);
 pleiade.state.paused=false;
 el('fly').onclick();
 assert.equal(currentFlight().eye[1],119500);
 nextFrame(now);
 windowEvents.keydown(key('KeyE'));
 nextFrame(now+=250);
 windowEvents.keyup(key('KeyE'));
 assert.equal(currentFlight().eye[1],120000);
 assert(uniformWrites.get('uDepthRange')[1]>120000);
 const atCeiling=currentFlight();
 windowEvents.keydown(key('KeyQ'));
 nextFrame(now+=250);
 windowEvents.keyup(key('KeyQ'));
 const descending=currentFlight();
 assert(descending.eye[1]<atCeiling.eye[1]-100);

 const edge={...curved,flightAnchor:{sector:['0','9223372036854775807','0'],local:[0,2**31-8193,0]}};
 pleiade.importWorldText(JSON.stringify(edge));
 assert(ceiling()>=6000&&ceiling()<8193,'the legacy anchor keeps a safe positive range');
 const clamped=currentFlight();
 assert.equal(clamped.eye[1],ceiling());
 assert.equal(clamped.eye[0],descending.eye[0]);
 assert.equal(clamped.eye[2],descending.eye[2]);
 assert.equal(clamped.yaw,descending.yaw);
 assert.equal(clamped.sector[1],edge.flightAnchor.sector[1]);
 assert(clamped.local[1]<2**31);
 assert.equal(Number(altitude.max),ceiling());
 windowEvents.keydown(key('KeyE'));
 nextFrame(now+=250);
 windowEvents.keyup(key('KeyE'));
 assert.deepEqual(currentFlight().eye,clamped.eye);
 assert.deepEqual(pleiade.state.errors,[]);

 const radius=el('planet-radius');
 radius.value='';radius.onchange();
 assert.equal(ceiling(),6000);
 assert.equal(currentFlight().eye[1],6000);
 windowEvents.keydown(key('Escape'));
 assert.equal(currentFlight(),null);
 assert(Number(altitude.value)<=6000);
 console.log('PASS: 120 km camera, faster vertical input, clipping, legacy int64 anchors and reducing the ceiling in flight. Mock only.');
}

{
 const radius=100000000;
 const original=generateWorld(703);
 const planetary={...original,planetRadiusMeters:radius,flightAnchor:farFlightAnchor};
 const button=el('orbit-view');
 const currentOrbit=()=>pleiade.report().orbit;
 const arrow=key=>canvas.listeners.keydown({key,preventDefault(){}});
 const forward=()=>uniformWrites.get('uCameraForward');
 const distance=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
 pleiade.useScene('shore');
 pleiade.applyWorld(original);
 assert.equal(button.disabled,true);
 button.onclick();
 assert.equal(currentOrbit(),null);
 pleiade.applyWorld(planetary);
 assert.equal(button.disabled,false);
 pleiade.setClimate('summer','rain');
 pleiade.setAtmosphere({altitude:350,clouds:.72,fov:51});
 pleiade.setTime(4);
 const parcelEye=uniformWrites.get('uCameraEye');
 const parcelPose=structuredClone(pleiade.camera);
 const savedBefore=savedWorldJson,writesBefore=worldWrites;
 el('settings').onclick();
 button.onclick();
 assert.equal(el('panel').hidden,true);
 assert.equal(button.textContent,'Volver a la parcela');
 assert.deepEqual(currentOrbit(),{eye:[0,120000,0],position:{sector:farFlightAnchor.sector,local:[farFlightAnchor.local[0],120000,0]},altitude:120000,longitude:0,latitude:0,look:null});
 assert.deepEqual(pleiade.world.flightAnchor,farFlightAnchor);
 const passesBefore=drawCalls,cloudsBefore=pleiade.report().cloudCache.updates,shadowsBefore=shadowPasses;
 pleiade.render();
 assert.equal(drawCalls-passesBefore,1);
 assert.equal(pleiade.report().cloudCache.updates,cloudsBefore);
 assert.equal(shadowPasses,shadowsBefore);
 assert.equal(pleiade.report().render.trianglesPerPass,0);
 assert.equal(uniformWrites.get('uOrbitView'),1);
 assert.equal(uniformWrites.get('uCloudCached'),false);
 assert.equal(uniformWrites.get('uWater'),false);
 assert.deepEqual(uniformWrites.get('uSkyObserver'),currentOrbit().eye);
 arrow('ArrowRight');
 assert(Math.abs(currentOrbit().eye[0])>1000000,'longitude moves immediately over the parcel');
 let previousUp;
 for(let i=0;i<64;i++){
  arrow('ArrowUp');
  pleiade.render();
  const {eye,altitude,latitude,longitude}=currentOrbit();
  assert(Math.abs(Math.hypot(eye[0],eye[1]+radius,eye[2])-radius-altitude)<1e-6);
  assert(Math.abs(latitude)<=Math.PI/2&&Math.abs(longitude)<=Math.PI);
  assert(distance(forward(),[-eye[0],-eye[1]-radius,-eye[2]].map(x=>x/(radius+altitude)))<1e-7);
  const up=uniformWrites.get('uCameraUp');
  if(previousUp)assert(distance(up,previousUp)<.11,'crossing a pole or longitude seam keeps the camera upright and continuous');
  previousUp=up;
  if(i===30)assert(eye[1]<-1.99*radius,'the opposite hemisphere is reachable');
 }
 canvas.onpointerdown({pointerId:501,clientX:100,clientY:100});
 canvas.onpointermove({pointerId:501,clientX:156,clientY:155});
 canvas.onpointerup({pointerId:501});
 assert.notEqual(currentOrbit().latitude,0);
 const beforeZoom=pleiade.report().celestial.opticalFov;
 el('plus').onclick();
 assert(pleiade.report().celestial.opticalFov<beforeZoom);
 el('reset').onclick();
 assert.deepEqual(currentOrbit().eye,[0,120000,0]);
 windowEvents.keydown(key('Escape'));
 pleiade.render();
 assert.equal(currentOrbit(),null);
 assert.equal(button.textContent,'Vista orbital');
 assert.equal(pleiade.report().celestial.opticalFov,51);
 assert.equal(uniformWrites.get('uOrbitView'),0);
 assert.deepEqual(uniformWrites.get('uCameraEye'),parcelEye);
 assert.deepEqual(pleiade.camera,parcelPose);
 assert.equal(savedWorldJson,savedBefore);
 assert.equal(worldWrites,writesBefore);
 assert(shadowPasses>shadowsBefore,'return regenerates local shadows');

 el('fly').onclick();
 const flightBeforeOrbit=pleiade.report().flight;
 assert(flightBeforeOrbit);
 button.onclick();
 assert.equal(pleiade.report().flight,null);
 assert(currentOrbit());
 assert.equal(button.textContent,'Volver al vuelo');
 button.onclick();pleiade.render();
 assert.equal(currentOrbit(),null);
 assert.deepEqual(pleiade.report().flight,flightBeforeOrbit);
 el('flight-return').onclick();pleiade.render();
 assert.deepEqual(uniformWrites.get('uCameraEye'),parcelEye,'leaving the resumed flight preserves the pre-flight inspection');
 button.onclick();el('fly').onclick();
 assert.equal(currentOrbit(),null);
 assert(pleiade.report().flight);
 windowEvents.keydown(key('Escape'));
 button.onclick();el('flight-altitude').value='425';el('flight-altitude').oninput();pleiade.render();
 assert.equal(currentOrbit(),null);
 assert.equal(uniformWrites.get('uCameraEye')[1],425);
 button.onclick();
 const control=el('planet-radius');
 control.value='';control.onchange();
 assert.equal(currentOrbit(),null);
 assert.equal(button.disabled,true);
 pleiade.applyWorld(planetary);
 button.onclick();pleiade.importWorldText(JSON.stringify(original));
 assert.equal(currentOrbit(),null);
 pleiade.applyWorld(planetary);
 button.onclick();el('minus').onclick();pleiade.setBuildingForm('hall');
 assert.equal(currentOrbit(),null);
 assert.equal(button.disabled,true);
 assert.equal(pleiade.report().celestial.opticalFov,70);
 pleiade.useScene('shore');
 assert.equal(button.disabled,false);
 assert.equal(pleiade.report().celestial.opticalFov,51);
 console.log('PASS: orbital camera through both poles, radial altitude, single composite pass, view restoration and mode transitions. Mock only.');
}

{
 const lowRadius=100000,highRadius=100000000;
 const original={...generateWorld(704),planetRadiusMeters:lowRadius,flightAnchor:farFlightAnchor};
 const currentOrbit=()=>pleiade.report().orbit;
 const currentFov=()=>pleiade.report().celestial.opticalFov;
 const slider=el('orbit-altitude'),group=el('orbit-altitude-control'),label=el('orbit-altitude-label');
 const changeAltitude=step=>{slider.value=String(step);slider.oninput();pleiade.render();};
 const changeRadius=radius=>{el('planet-radius').value=String(radius);el('planet-radius').onchange();pleiade.render();};
 const assertEye=radius=>{
  const {eye,altitude}=currentOrbit();
  assert(Math.abs(Math.hypot(eye[0],eye[1]+radius,eye[2])-radius-altitude)<1e-6);
  assert.deepEqual(uniformWrites.get('uSkyObserver'),eye);
 };
 pleiade.useScene('shore');
 pleiade.applyWorld(original);
 pleiade.setAtmosphere({altitude:445,fov:52});
 pleiade.render();
 const parcelEye=uniformWrites.get('uCameraEye');
 assert.equal(group.hidden,true);
 assert.equal(slider.disabled,true);
 changeAltitude(1000);
 assert.deepEqual(uniformWrites.get('uCameraEye'),parcelEye);
 el('orbit-view').onclick();
 assert.equal(group.hidden,false);
 assert.equal(slider.disabled,false);
 assert.equal(Number(slider.value),0);
 assert.equal(label.textContent,'120 km');
 assert.equal(currentOrbit().altitude,120000);
 const writes=worldWrites;
 canvas.listeners.keydown({key:'ArrowUp',preventDefault(){}});
 canvas.listeners.keydown({key:'ArrowLeft',preventDefault(){}});
 el('plus').onclick();
 const direction=[currentOrbit().longitude,currentOrbit().latitude],fov=currentFov();
 changeAltitude(500);
 const midpoint=Math.round(Math.sqrt(120000*3000000));
 assert.equal(currentOrbit().altitude,midpoint,'half the slider height is a geometric mean');
 assertEye(lowRadius);
 assert.deepEqual([currentOrbit().longitude,currentOrbit().latitude],direction);
 assert.equal(currentFov(),fov);
 changeAltitude(1000);
 assert.equal(currentOrbit().altitude,3000000);
 assert.equal(label.textContent,'3000 km');
 assertEye(lowRadius);
 assert.equal(worldWrites,writes,'orbital altitude never autosaves the world');

 changeRadius(200000);
 assert.equal(currentOrbit().altitude,3000000);
 assert(Number(slider.value)>0&&Number(slider.value)<1000);
 assertEye(200000);
 pleiade.importWorldText(JSON.stringify({...original,planetRadiusMeters:highRadius}));
 assert.equal(currentOrbit().altitude,3000000);
 changeAltitude(1000);
 assert.equal(currentOrbit().altitude,3000000000);
 assert.equal(label.textContent,'3.000.000 km');
 assertEye(highRadius);
 assert.deepEqual([currentOrbit().longitude,currentOrbit().latitude],direction);
 assert.equal(currentFov(),fov);
 el('reset').onclick();
 assert.deepEqual(currentOrbit(),{eye:[0,3000000000,0],position:{sector:[farFlightAnchor.sector[0],'-2',farFlightAnchor.sector[2]],local:[farFlightAnchor.local[0],3000000000-2**32,0]},altitude:3000000000,longitude:0,latitude:0,look:null});
 assert.equal(currentFov(),fov);

 const fractionalRadius=100000.875;
 changeRadius(fractionalRadius);
 assert.equal(currentOrbit().altitude,3000026);
 assert.equal(Number(slider.value),1000);
 assertEye(fractionalRadius);
 assert.equal(Object.hasOwn(JSON.parse(savedWorldJson),'orbitAltitude'),false);
 assert.deepEqual(JSON.parse(savedWorldJson).flightAnchor,farFlightAnchor);
 changeAltitude(0);
 assert.equal(currentOrbit().altitude,120000);
 changeAltitude(1000);
 windowEvents.keydown(key('Escape'));pleiade.render();
 assert.equal(group.hidden,true);
 assert.equal(slider.disabled,true);
 assert.equal(currentOrbit(),null);
 assert.equal(currentFov(),52);
 assert.deepEqual(uniformWrites.get('uCameraEye'),parcelEye);
 el('orbit-view').onclick();pleiade.render();
 assert.equal(Number(slider.value),0);
 assert.equal(label.textContent,'120 km');
 assert.equal(currentOrbit().altitude,120000);
 changeRadius('');
 assert.equal(currentOrbit(),null);
 assert.equal(group.hidden,true);
 assert.equal(slider.disabled,true);
 console.log('PASS: logarithmic orbital altitude, exact endpoints, radio changes, camera direction and FOV, and local restoration. Mock only.');
}

{
 const radius=100000000,world={...generateWorld(705),planetRadiusMeters:radius,flightAnchor:farFlightAnchor};
 const orbit=()=>pleiade.report().orbit;
 const fov=()=>pleiade.report().celestial.opticalFov;
 const orbitPose=()=>{const {look,...pose}=orbit();return pose;};
 const lookButton=el('orbit-look');
 const axes=()=>['Right','Up','Forward'].map(axis=>uniformWrites.get('uCamera'+axis));
 const distance=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
 const dot=(a,b)=>a.reduce((sum,value,index)=>sum+value*b[index],0);
 const pointer=(pointerId,clientX,clientY,pointerType='mouse')=>({pointerId,clientX,clientY,pointerType});
 pleiade.useScene('shore');pleiade.applyWorld(world);
 pleiade.setAtmosphere({altitude:420,fov:54});pleiade.render();
 const parcelEye=uniformWrites.get('uCameraEye'),parcelAxes=axes();
 const savedBefore=savedWorldJson,writesBefore=worldWrites;
 assert.equal(lookButton.hidden,true);
 lookButton.onclick();
 assert.equal(orbit(),null);
 el('orbit-view').onclick();
 assert.equal(lookButton.hidden,false);
 assert.equal(lookButton.attributes['aria-pressed'],'false');
 arrow('ArrowLeft');
 for(let i=0;i<16;i++)arrow('ArrowUp');
 pleiade.render();
 const from=orbitPose(),centered=axes();
 lookButton.onclick();pleiade.render();
 assert.deepEqual(orbitPose(),from);
 assert.deepEqual(orbit().look,{yaw:0,pitch:0});
 assert.equal(lookButton.attributes['aria-pressed'],'true');
 assert(axes().every((axis,index)=>distance(axis,centered[index])<1e-7));

 for(let i=0;i<31;i++)arrow('ArrowLeft');
 pleiade.render();
 const approachingSeam=axes()[2];
 assert(orbit().look.yaw>3&&orbit().look.yaw<Math.PI);
 assert(dot(approachingSeam,centered[2])<-.99,'the camera can face away from the planet');
 arrow('ArrowLeft');pleiade.render();
 assert(orbit().look.yaw< -3&&orbit().look.yaw>=-Math.PI);
 assert(distance(axes()[2],approachingSeam)<.11,'orientation stays continuous across the yaw seam');
 assert.deepEqual(orbitPose(),from);

 for(const [arrowKey,sign] of [['ArrowUp',1],['ArrowDown',-1]]){
  for(let i=0;i<40;i++)arrow(arrowKey);
  pleiade.render();
  const [right,up,forward]=axes();
  assert.equal(orbit().look.pitch,sign*Math.PI/2);
  assert(distance(forward,centered[1].map(value=>sign*value))<1e-7);
  for(const axis of [right,up,forward])assert(Math.abs(Math.hypot(...axis)-1)<1e-7);
  assert(Math.abs(dot(right,up))<1e-7&&Math.abs(dot(right,forward))<1e-7&&Math.abs(dot(up,forward))<1e-7);
  arrow('ArrowLeft');pleiade.render();
  assert(distance(axes()[2],forward)<1e-7,'yaw preserves the polar sight line');
  assert.deepEqual(orbitPose(),from);
  const polarLook=orbit().look,polarFov=fov();
  canvas.onpointerdown(pointer(605,100,100,'touch'));
  canvas.onpointerdown(pointer(606,100,200,'touch'));
  const outward=sign===1?[[606,225],[605,75]]:[[605,75],[606,225]];
  for(const [id,y] of outward)canvas.onpointermove(pointer(id,100,y,'touch'));
  canvas.onpointerup({pointerId:605});canvas.onpointerup({pointerId:606});
  assert(fov()<polarFov,'pinch still adjusts the lens at both pitch limits');
  assert.deepEqual(orbit().look,polarLook,'a pinch never tilts the polar sight line');
  el('optical-fov').value=String(polarFov);el('optical-fov').oninput();
 }
 lookButton.onclick();pleiade.render();
 assert.equal(orbit().look,null);
 assert.deepEqual(axes(),centered);
 assert.deepEqual(orbitPose(),from);

 lookButton.onclick();
 canvas.onpointerdown(pointer(602,100,100));
 canvas.onpointermove(pointer(602,155,145));
 canvas.onpointerup({pointerId:602});
 const afterDrag=orbit().look;
 assert(afterDrag.yaw<0&&afterDrag.pitch>0);
 assert.deepEqual(orbitPose(),from);
 canvas.onpointerdown(pointer(603,100,100,'touch'));
 canvas.onpointerdown(pointer(604,200,100,'touch'));
 canvas.onpointermove(pointer(603,75,100,'touch'));
 canvas.onpointermove(pointer(604,225,100,'touch'));
 canvas.onpointerup({pointerId:603});canvas.onpointerup({pointerId:604});
 assert(fov()<54);
 assert(Math.abs(orbit().look.yaw-afterDrag.yaw)<1e-12);
 assert.equal(orbit().look.pitch,afterDrag.pitch);
 assert.deepEqual(orbitPose(),from);

 const altitude=el('orbit-altitude');
 altitude.value='800';altitude.oninput();pleiade.render();
 const higher=orbitPose(),lookFov=fov();
 assert(higher.altitude>from.altitude);
 assert.equal(higher.longitude,from.longitude);
 assert.equal(higher.latitude,from.latitude);
 assert.deepEqual(orbit().look,afterDrag);
 assert.deepEqual(uniformWrites.get('uSkyObserver'),higher.eye);
 el('reset').onclick();pleiade.render();
 assert.deepEqual(orbit(),{eye:[0,higher.altitude,0],position:{sector:farFlightAnchor.sector,local:[farFlightAnchor.local[0],higher.altitude,0]},altitude:higher.altitude,longitude:0,latitude:0,look:null});
 assert.equal(lookButton.attributes['aria-pressed'],'false');
 assert.equal(fov(),lookFov);
 canvas.onpointerdown(pointer(607,100,100,'touch'));
 canvas.onpointerdown(pointer(608,200,100,'touch'));
 canvas.onpointermove(pointer(607,140,100,'touch'));
 canvas.onpointermove(pointer(608,240,100,'touch'));
 canvas.onpointerup({pointerId:607});canvas.onpointerup({pointerId:608});
 assert.notEqual(orbit().eye[0],0,'two-finger panning still moves a centered orbit');
 assert.equal(fov(),lookFov);
 const beforeArrow=orbit().eye;
 arrow('ArrowRight');
 assert.notDeepEqual(orbit().eye,beforeArrow,'arrow keys move the orbit again after recentering');
 lookButton.onclick();arrow('ArrowDown');
 windowEvents.keydown(key('Escape'));pleiade.render();
 assert.equal(orbit(),null);
 assert.equal(lookButton.hidden,true);
 assert.equal(lookButton.attributes['aria-pressed'],'false');
 assert.equal(fov(),54);
 assert.deepEqual(uniformWrites.get('uCameraEye'),parcelEye);
 assert.deepEqual(axes(),parcelAxes);
 assert.equal(savedWorldJson,savedBefore);
 assert.equal(worldWrites,writesBefore);
 assert.deepEqual(pleiade.world,world);
 console.log('PASS: orbital free look across the yaw seam and pitch poles, fixed observer, gestures, optics and exact view restoration. Mock only.');
}

{
 const world={...generateWorld(706),elapsedDays:.74,planetRadiusMeters:100000000};
 const forward=()=>uniformWrites.get('uCameraForward');
 const lookButton=el('orbit-look');
 const observer=()=>{
  const {eye,altitude,longitude,latitude}=pleiade.report().orbit;
  return {eye,altitude,longitude,latitude,fov:pleiade.report().celestial.opticalFov};
 };
 pleiade.applyWorld(world);
 const worldBefore=savedWorldJson,worldWritesBefore=worldWrites;
 el('orbit-star').onclick();
 assert.equal(pleiade.report().orbit,null);
 el('orbit-view').onclick();
 arrow('ArrowLeft');arrow('ArrowUp');el('plus').onclick();
 const altitude=el('orbit-altitude');
 altitude.value='800';altitude.oninput();
 const from=observer();
 for(const [button,uniform] of [['orbit-star','uSunDirection'],['orbit-moon','uMoonDirection']]){
  el('settings').onclick();
  assert.equal(el('panel').hidden,false);
  el(button).onclick();pleiade.render();
  assert.equal(el('panel').hidden,true);
  assert.equal(lookButton.attributes['aria-pressed'],'true');
  assert.deepEqual(observer(),from);
  const target=uniformWrites.get(uniform);
  assert(Math.hypot(...forward().map((value,i)=>value-target[i]))<1e-7,`${button} aligns the actual rendered camera`);
  arrow('ArrowRight');pleiade.render();
  assert(Math.hypot(...forward().map((value,i)=>value-target[i]))>.01,'manual look takes over');
  assert.deepEqual(observer(),from);
 }
 assert.equal(savedWorldJson,worldBefore);
 assert.equal(worldWrites,worldWritesBefore);
 windowEvents.keydown(key('Escape'));
 assert.equal(el('orbit-altitude-control').hidden,true);
 console.log('PASS: orbital targeting aims at current rendered star and satellite, preserves observer, optics and world, and allows manual look. Mock only.');
}

{
 const latitude=.47;
 const world={...generateWorld(707),latitude,elapsedDays:.49,planetRadiusMeters:100000000};
 const read=()=>pleiade.report().orbit;
 const observer=()=>{const {eye,altitude,longitude,latitude}=read();return {eye,altitude,longitude,latitude};};
 const axes=()=>['Right','Up','Forward'].map(axis=>uniformWrites.get('uCamera'+axis));
 const distance=(a,b)=>Math.hypot(...a.map((value,i)=>value-b[i]));
 const changeHour=hour=>{el('sky-hour').value=String(hour);el('sky-hour').oninput();pleiade.render();};
 const follow=el('orbit-follow');
 const aim=button=>{follow.checked=true;follow.onchange();el(button).onclick();pleiade.render();};
 const touches=(id,x,y)=>({pointerType:'touch',pointerId:id,clientX:x,clientY:y});
 pleiade.applyWorld(world);
 el('orbit-view').onclick();
 const drag={pointerType:'mouse',pointerId:711,clientX:250,clientY:250};
 canvas.onpointerdown(drag);
 canvas.onpointermove({...drag,clientY:250+(latitude-Math.PI/2)/.006});
 canvas.onpointerup(drag);
 const position=observer(),lens=pleiade.report().celestial.opticalFov;
 const worldBefore=savedWorldJson,writesBefore=worldWrites;
 el('orbit-star').onclick();pleiade.render();
 const oneShot=axes();
 assert.equal(follow.checked,false);
 aim('orbit-star');
 assert.equal(read().followTarget,'sun');
 assert(axes().every((axis,i)=>distance(axis,oneShot[i])<1e-7),'starting tracking keeps the image orientation');
 let previous=axes();
 for(const hour of [11.95,12,12.05,12.24]){
  changeHour(hour);
  const current=axes();
  assert(distance(current[2],uniformWrites.get('uSunDirection'))<1e-7);
  assert(distance(current[0],previous[0])<.07,'the camera does not flip while following across its polar axis');
  assert.deepEqual(observer(),position);
  assert.equal(pleiade.report().celestial.opticalFov,lens);
  previous=current;
 }
 canvas.onpointerdown(touches(712,100,100));canvas.onpointerdown(touches(713,200,100));
 canvas.onpointermove(touches(712,75,100));canvas.onpointermove(touches(713,225,100));
 canvas.onpointerup({pointerId:712});canvas.onpointerup({pointerId:713});
 assert(pleiade.report().celestial.opticalFov<lens);
 assert.equal(read().followTarget,'sun');
 const altitude=el('orbit-altitude');
 altitude.value='500';altitude.oninput();pleiade.render();
 assert(read().altitude>position.altitude);
 assert.equal(read().followTarget,'sun');
 const beforeToggle=axes();
 follow.checked=false;follow.onchange();pleiade.render();
 assert.equal(read().followTarget,undefined);
 assert(axes().every((axis,i)=>distance(axis,beforeToggle[i])<1e-7),'stopping tracking preserves camera roll');
 changeHour(15);
 assert(axes().every((axis,i)=>distance(axis,beforeToggle[i])<1e-7));
 aim('orbit-moon');
 changeHour(18);
 assert.equal(read().followTarget,'moon');
 assert(distance(axes()[2],uniformWrites.get('uMoonDirection'))<1e-7);
 const beforeArrow=axes();
 arrow('ArrowLeft');pleiade.render();
 assert.equal(read().followTarget,undefined);
 assert.equal(follow.checked,false);
 assert(distance(axes()[2],beforeArrow[2])>.02);
 const manual=axes();
 changeHour(20);
 assert.deepEqual(axes(),manual);
 aim('orbit-moon');
 el('orbit-look').onclick();pleiade.render();
 assert.equal(read().look,null);
 assert.equal(follow.checked,false);
 aim('orbit-star');
 windowEvents.keydown(key('Escape'));
 assert.equal(read(),null);
 assert.equal(follow.checked,false);
 assert.equal(savedWorldJson,worldBefore);
 assert.equal(worldWrites,writesBefore);
 console.log('PASS: optional orbital tracking follows the rendered astros across time and the camera pole, preserving zoom, manual handoff and saved world. Mock only.');
}

{
 const world={...generateWorld(708),latitude:0,elapsedDays:.5,planetRadiusMeters:100000000};
 const read=()=>pleiade.report().orbit;
 const fov=()=>pleiade.report().celestial.opticalFov;
 const axes=()=>['Right','Up','Forward'].map(axis=>uniformWrites.get('uCamera'+axis));
 const distance=(a,b)=>Math.hypot(...a.map((value,i)=>value-b[i]));
 const sameView=expected=>assert(axes().every((axis,i)=>distance(axis,expected[i])<1e-7));
 const move=el('orbit-move'),look=el('orbit-look'),follow=el('orbit-follow');
 const touches=(id,x,y)=>({pointerType:'touch',pointerId:id,clientX:x,clientY:y});
 pleiade.applyWorld(world);
 const worldBefore=savedWorldJson,writesBefore=worldWrites;
 assert.equal(move.hidden,true);
 el('orbit-view').onclick();
 assert.equal(move.hidden,true);
 move.onclick();
 assert.equal(read().moving,undefined);
 look.onclick();
 assert.equal(move.hidden,false);
 for(let i=0;i<5;i++)arrow('ArrowUp');
 arrow('ArrowRight');pleiade.render();
 const freeView=axes(),freeStart=read(),freeFov=fov();
 move.onclick();pleiade.render();
 assert.equal(move.attributes['aria-pressed'],'true');
 assert.deepEqual(read().eye,freeStart.eye);
 sameView(freeView);
 for(let i=0;i<33;i++){
  arrow('ArrowUp');pleiade.render();
  sameView(freeView);
 }
 assert(distance(read().eye,freeStart.eye)>world.planetRadiusMeters);
 assert.equal(read().altitude,freeStart.altitude);
 assert.equal(fov(),freeFov);
 move.onclick();
 const beforeTurn=read();
 arrow('ArrowLeft');pleiade.render();
 assert.deepEqual(read().eye,beforeTurn.eye);
 assert(distance(axes()[2],freeView[2])>.05);
 el('reset').onclick();
 assert.equal(move.hidden,true);
 assert.equal(move.attributes['aria-pressed'],'false');
 follow.checked=true;follow.onchange();el('orbit-star').onclick();pleiade.render();
 const trackingStart=read(),trackingView=axes();
 move.onclick();
 canvas.onpointerdown(touches(721,100,100));
 canvas.onpointermove(touches(721,100+Math.PI/.006,100));
 canvas.onpointerup({pointerId:721});pleiade.render();
 const opposite=read();
 assert(distance(opposite.eye,trackingStart.eye)>2*world.planetRadiusMeters);
 assert.equal(opposite.followTarget,'sun');
 assert.equal(opposite.altitude,trackingStart.altitude);
 sameView(trackingView);
 assert(distance(axes()[2],uniformWrites.get('uSunDirection'))<1e-7);
 canvas.onpointerdown(touches(722,100,100));canvas.onpointerdown(touches(723,200,100));
 canvas.onpointermove(touches(722,75,100));canvas.onpointermove(touches(723,225,100));
 canvas.onpointerup({pointerId:722});canvas.onpointerup({pointerId:723});pleiade.render();
 assert.deepEqual(read().eye,opposite.eye);
 assert.equal(read().followTarget,'sun');
 assert(fov()<freeFov);
 sameView(trackingView);
 move.onclick();
 assert.equal(read().followTarget,'sun');
 arrow('ArrowLeft');pleiade.render();
 assert.deepEqual(read().eye,opposite.eye);
 assert.equal(read().followTarget,undefined);
 assert.equal(follow.checked,false);
 look.onclick();
 assert.equal(move.hidden,true);
 assert.equal(move.attributes['aria-pressed'],'false');
 const drag=(dx,dy)=>{
  canvas.onpointerdown(touches(724,100,100));
  canvas.onpointermove(touches(724,100+dx,100+dy));
  canvas.onpointerup({pointerId:724});
  pleiade.render();
 };
 for(const step of [0,1000]){
  el('reset').onclick();
  const slider=el('orbit-altitude');slider.value=String(step);slider.oninput();
  look.onclick();move.onclick();pleiade.render();
  const view=axes(),altitude=read().altitude,radius=world.planetRadiusMeters;
  const observerRadius=radius+altitude;
  const checkChord=(from,angle)=>{
   assert(Math.abs(distance(read().eye,from)/observerRadius-2*Math.sin(angle/2))<1e-12);
   const [x,y,z]=read().eye;
   assert(Math.abs(Math.hypot(x,y+radius,z)/observerRadius-1)<1e-12);
   assert.equal(read().altitude,altitude);
   sameView(view);
  };
  const equator=read().eye;
  drag(0,Math.PI/(2*.006));
  checkChord(equator,Math.PI/2);
  assert(Math.abs(read().latitude-Math.PI/2)<1e-12);
  const pole=read().eye;
  arrow('ArrowLeft');pleiade.render();
  checkChord(pole,.1);
  arrow('ArrowRight');pleiade.render();
  assert(distance(read().eye,pole)/observerRadius<1e-12);
  drag(40,30);
  checkChord(pole,.3);
  drag(-40,-30);
  assert(distance(read().eye,pole)/observerRadius<1e-12);
  arrow('ArrowUp');pleiade.render();
  checkChord(pole,.1);
  const crossed=read().eye;
  arrow('ArrowUp');pleiade.render();
  checkChord(crossed,.1);
  checkChord(pole,.2);
 }
 windowEvents.keydown(key('Escape'));
 assert.equal(read(),null);
 assert.equal(savedWorldJson,worldBefore);
 assert.equal(worldWrites,writesBefore);
 console.log('PASS: orbital travel preserves orientation and lens, and keyboard and touch steps keep their arc at the poles. Mock only.');
}

{
 const world={...generateWorld(709),planetRadiusMeters:100000000,flightAnchor:farFlightAnchor};
 const read=()=>pleiade.report();
 const launch=el('fly'),orbitButton=el('orbit-view');
 const axes=()=>['Eye','Right','Up','Forward'].map(axis=>uniformWrites.get('uCamera'+axis));
 const clearFlight=()=>windowEvents.keydown(key('Escape'));
 pleiade.useScene('shore');pleiade.applyWorld(world);
 pleiade.setAtmosphere({altitude:6700,clouds:.4,fov:49});
 pleiade.camera.target=[8,1,-5];
 pleiade.setTime(2);
 const inspection=axes();
 launch.onclick();pleiade.render();
 const initial=read().flight,initialAxes=axes();
 assert.notEqual(initial.sector[0],farFlightAnchor.sector[0]);
 const savedBefore=savedWorldJson,writesBefore=worldWrites;
 const hold={button:0,pointerId:730};
 el('fly-right').onpointerdown(hold);
 windowEvents.keydown(key('KeyE'));
 orbitButton.onclick();pleiade.render();
 assert.equal(read().flight,null);
 assert.equal(el('flight-controls').hidden,true);
 assert.equal(orbitButton.textContent,'Volver al vuelo');
 assert.equal(uniformWrites.get('uOrbitView'),1);
 el('orbit-move').onclick();arrow('ArrowLeft');el('minus').onclick();
 assert.notEqual(read().celestial.opticalFov,49);
 el('settings').onclick();
 clearFlight();pleiade.render();
 assert.equal(read().orbit,null);
 assert.deepEqual(read().flight,initial);
 assert.deepEqual(axes(),initialAxes);
 assert.equal(read().celestial.opticalFov,49);
 assert.equal(el('panel').hidden,true);
 assert.equal(el('flight-controls').hidden,false);
 assert.equal(el('orbit-controls').hidden,true);
 assert.equal(launch.attributes['aria-pressed'],'true');
 assert.equal(uniformWrites.get('uOrbitView'),0);
 windowEvents.keydown({...key('Escape'),repeat:true});
 assert.deepEqual(read().flight,initial,'holding Escape must not also leave the restored flight');
 pleiade.state.paused=false;
 let now=bridgeClock+9000;
 nextFrame(now);nextFrame(now+=100);
 assert.deepEqual(read().flight,initial,'keys and touch controls do not stay held after the transfer');
 windowEvents.keydown(key('KeyE'));nextFrame(now+=100);windowEvents.keyup(key('KeyE'));
 const moved=read().flight;
 assert(moved.eye[1]>initial.eye[1]);
 orbitButton.onclick();launch.onclick();pleiade.render();
 assert.deepEqual(read().flight,moved,'the flight control also returns to the saved pose');
 clearFlight();pleiade.render();
 assert.equal(read().flight,null);
 assert.deepEqual(axes(),inspection);
 assert.equal(worldWrites,writesBefore);
 assert.equal(savedWorldJson,savedBefore);

 launch.onclick();orbitButton.onclick();
 pleiade.importWorldText(JSON.stringify({...world,flightAnchor:{sector:['3','2','1'],local:[0,0,0]}}));
 assert.equal(orbitButton.textContent,'Volver a la parcela');
 clearFlight();assert.equal(read().flight,null);
 launch.onclick();orbitButton.onclick();
 pleiade.useScene('materials');
 assert.equal(read().orbit,null);
 assert.equal(read().flight,null);
 console.log('PASS: orbital handoff resumes the exact sectorized local flight, optics and controls, and discards it on world or scene changes. Mock only.');
}

{
 const read=()=>pleiade.report();
 const axes=()=>['Right','Up','Forward'].map(axis=>uniformWrites.get('uCamera'+axis));
 const distance=(a,b)=>Math.hypot(...a.map((value,i)=>value-b[i]));
 const orbitButton=el('orbit-view');
 for(const [radius,pitch] of [[100000,.17],[100000000,Math.PI/2]]){
  const world={...generateWorld(710),planetRadiusMeters:radius,flightAnchor:farFlightAnchor};
  pleiade.useScene('shore');pleiade.applyWorld(world);
  pleiade.setAtmosphere({altitude:120000,clouds:.3,fov:48});
  Object.assign(pleiade.camera,{target:[12,1,-9],yaw:1.3,pitch});
  const savedBefore=savedWorldJson,writesBefore=worldWrites;
  el('fly').onclick();pleiade.render();
  const departure=read().flight,flightAxes=axes();
  assert.deepEqual(departure.eye,[12,120000,-9]);
  assert.notEqual(departure.sector[0],farFlightAnchor.sector[0]);
  orbitButton.onclick();pleiade.render();
  const orbit=read().orbit;
  assert(orbit.look);
  assert.equal(read().flight,null);
  assert.equal(orbitButton.textContent,'Volver al vuelo');
  assert.equal(el('orbit-look').attributes['aria-pressed'],'true');
  assert.equal(el('orbit-move').hidden,false);
  assert.equal(uniformWrites.get('uOrbitView'),1);
  assert(distance(orbit.eye,departure.eye)<1e-6);
  assert.deepEqual(orbit.position.sector,departure.sector);
  assert(distance(orbit.position.local,departure.local)<1e-6);
  assert(distance(uniformWrites.get('uSkyObserver'),departure.eye)<1e-6);
  assert(axes().every((axis,i)=>distance(axis,flightAxes[i])<1e-7));
  assert(orbit.altitude>=120000&&orbit.altitude<120001);
  assert.equal(read().celestial.opticalFov,48);
  el('minus').onclick();
  windowEvents.keydown(key('Escape'));pleiade.render();
  assert.deepEqual(read().flight,departure);
  assert.equal(read().celestial.opticalFov,48);
  assert.deepEqual(axes(),flightAxes);
  el('flight-return').onclick();
  assert.equal(savedWorldJson,savedBefore);
  assert.equal(worldWrites,writesBefore);
 }
 pleiade.setAtmosphere({altitude:119999});
 el('fly').onclick();orbitButton.onclick();
 assert.deepEqual(read().orbit,{eye:[0,120000,0],position:{sector:farFlightAnchor.sector,local:[farFlightAnchor.local[0],120000,0]},altitude:120000,longitude:0,latitude:0,look:null});
 orbitButton.onclick();
 assert.equal(read().flight.eye[1],119999);
 el('flight-return').onclick();
 console.log('PASS: 120 km flight enters orbital rendering with the same eye, optics and axes at both radius limits; lower entry remains centred. Mock only.');
}

{
 const radius=100000000,halfSector=2**31;
 const sky={...generateWorld(712),planetRadiusMeters:radius};
 const orbit=()=>pleiade.report().orbit;
 const button=el('orbit-view'),slider=el('orbit-altitude');
 const openAtMaximum=flightAnchor=>{
  pleiade.applyWorld({...sky,flightAnchor});
  button.onclick();slider.value='1000';slider.oninput();pleiade.render();
 };
 const anchor={sector:['5507000000000','-3','41'],local:[0,halfSector-1000000,0]};
 openAtMaximum(undefined);
 assert.deepEqual(orbit().position,{sector:['0','1','0'],local:[0,30*radius-2*halfSector,0]});
 const observer=uniformWrites.get('uSkyObserver');
 button.onclick();openAtMaximum(anchor);
 assert.deepEqual(orbit().eye,[0,30*radius,0]);
 assert.deepEqual(orbit().position,{sector:[anchor.sector[0],'-2',anchor.sector[2]],local:[0,30*radius-halfSector-1000000,0]});
 assert.deepEqual(uniformWrites.get('uSkyObserver'),observer);
 slider.value='0';slider.oninput();
 assert.deepEqual(orbit().position,{sector:anchor.sector,local:[0,halfSector-880000,0]});
 button.onclick();

 const upper={sector:['0','9223372036854775807','0'],local:[0,halfSector-1000000,0]};
 openAtMaximum(upper);
 assert.equal(orbit().position,null);
 assert.deepEqual(orbit().eye,[0,30*radius,0]);
 assert.deepEqual(uniformWrites.get('uSkyObserver'),observer);
 if(androidMock){
  el('report').onclick();await new Promise(resolve=>setImmediate(resolve));
  const saved=JSON.parse(androidFiles.at(-1).bytes);
  assert.equal(saved.orbit.position,null);
  assert.deepEqual(saved.orbit.eye,[0,30*radius,0]);
 }
 slider.value='0';slider.oninput();
 assert.deepEqual(orbit().position,{sector:upper.sector,local:[0,halfSector-880000,0]});
 button.onclick();

 const lower={sector:['0','-9223372036854775808','0'],local:[0,-halfSector+1000000,0]};
 openAtMaximum(lower);
 assert(orbit().position);
 for(let i=0;i<32;i++)arrow('ArrowUp');
 pleiade.render();
 assert.equal(orbit().position,null);
 assert(orbit().eye[1]<-30*radius);
 el('reset').onclick();
 assert(orbit().position);
 button.onclick();
 console.log('PASS: orbital reports cross sectors, preserve the local render origin and recover from signed sector overflow. Mock only.');
}

{
 const radius=100000000,world={...generateWorld(711),planetRadiusMeters:radius};
 const read=()=>pleiade.report();
 const move=el('orbit-lift'),button=el('orbit-view'),follow=el('orbit-follow');
 const rise=el('orbit-rise'),sink=el('orbit-sink'),height=el('orbit-height'),slider=el('orbit-altitude');
 const toOrbit=()=>{if(!el('panel').hidden)el('close-panel').onclick();button.onclick();};
 let now=bridgeClock+12000;
 const step=(count,dt)=>{for(let i=0;i<count;i++)nextFrame(now+=dt);};
 const held=code=>windowEvents.keydown(key(code)),release=code=>windowEvents.keyup(key(code));
 const altitude=()=>read().orbit.altitude;
 const axes=()=>['Right','Up','Forward'].map(axis=>uniformWrites.get('uCamera'+axis));
 pleiade.useScene('shore');pleiade.applyWorld(world);
 const savedBefore=savedWorldJson,writesBefore=worldWrites;
 assert.equal(move.hidden,true);
 toOrbit();
 assert.equal(move.hidden,false);
 assert.equal(height.textContent,'120 km');
 arrow('ArrowLeft');arrow('ArrowUp');el('plus').onclick();
 follow.checked=true;follow.onchange();el('orbit-star').onclick();
 pleiade.state.paused=false;step(2,100);
 const before=read().orbit,fov=read().celestial.opticalFov,orientation=axes();
 held('KeyE');step(10,100);release('KeyE');
 const after=altitude();
 const expected=120000*(30*radius/120000)**(1/8);
 assert(Math.abs(after-expected)<1e-6);
 assert.equal(read().orbit.longitude,before.longitude);
 assert.equal(read().orbit.latitude,before.latitude);
 assert.equal(read().orbit.followTarget,'sun');
 assert.equal(read().celestial.opticalFov,fov);
 assert.deepEqual(axes(),orientation);
 assert.equal(height.textContent,el('orbit-altitude-label').textContent);
 assert.equal(Number(slider.value),125);
 held('KeyE');held('KeyQ');step(2,100);release('KeyE');release('KeyQ');
 assert.equal(altitude(),after);
 rise.onpointerdown({button:0,pointerId:740});step(2,100);
 const afterTouch=altitude();
 assert(afterTouch>after);
 rise.onlostpointercapture({pointerId:740});step(2,100);
 assert.equal(altitude(),afterTouch);
 sink.onpointerdown({button:0,pointerId:741});step(2,100);
 const lower=altitude();
 assert(lower<afterTouch);
 sink.onpointercancel({pointerId:741});step(2,100);
 assert.equal(altitude(),lower);
 held('KeyE');el('settings').onclick();step(2,100);
 el('close-panel').onclick();windowEvents.keydown({...key('KeyE'),repeat:true});step(2,100);
 assert.equal(altitude(),lower,'Altitud orbital cancels when the panel opens, even through held key repeats');
 release('KeyE');
 held('KeyE');step(34,250);release('KeyE');
 assert.equal(altitude(),30*radius);
 assert.equal(Number(slider.value),1000);
 held('KeyQ');step(34,250);release('KeyQ');
 assert.equal(altitude(),120000);
 assert.equal(Number(slider.value),0);
 rise.onclick({detail:0});
 assert(altitude()>120000,'keyboard activation takes a radial step');
 held('KeyE');windowEvents.keydown(key('Escape'));
 assert.equal(read().orbit,null);
 assert.equal(move.hidden,true);
 toOrbit();step(2,100);
 assert.equal(altitude(),120000);
 windowEvents.keydown(key('Escape'));
 assert.equal(savedWorldJson,savedBefore);
 assert.equal(worldWrites,writesBefore);
 console.log('PASS: frame-time orbital altitude with E/Q and touch, stable axes/zoom, slider sync and input cancellation. Mock only.');
}

{
 const world={...generateWorld(713),planetRadiusMeters:1e8,satelliteRadiusDegrees:.25,
              elapsedDays:0,latitude:0,moonPhase:Math.PI/2};
 const distance=el('satellite-distance'),view=el('orbit-view'),slider=el('orbit-altitude');
 const moon=()=>uniformWrites.get('uMoonDirection');
 const moonRadius=()=>uniformWrites.get('uMoonRadius');
 const bodyPole=()=>uniformWrites.get('uMoonBodyPole');
 const bodyPrime=()=>uniformWrites.get('uMoonBodyPrime');
 const forward=()=>uniformWrites.get('uCameraForward');
 const difference=(a,b)=>Math.hypot(...a.map((value,index)=>value-b[index]));
 const setDistance=value=>{distance.value=value;distance.onchange();};
 pleiade.useScene('shore');pleiade.applyWorld(world);pleiade.render();
 const localMoon=moon(),localRadius=moonRadius(),sun=uniformWrites.get('uSunDirection');
 setDistance('64');pleiade.render();
 assert.deepEqual(moon(),localMoon);
 assert.equal(moonRadius(),localRadius);
 assert.deepEqual(bodyPole(),[0,0,0]);
 assert.equal(JSON.parse(savedWorldJson).satelliteDistanceRadii,64);
 setDistance('63.9');
 assert.equal(distance.value,64);
 assert.equal(JSON.parse(savedWorldJson).satelliteDistanceRadii,64);
 view.onclick();slider.value='1000';slider.oninput();pleiade.render();
 const pole=bodyPole(),prime=bodyPrime();
 assert(difference(pole,[0,Math.sin(.15),Math.cos(.15)])<1e-12);
 assert(difference(prime,localMoon.map(component=>-component))<1e-12);
 assert(Math.abs(Math.atan2(-moon()[1],moon()[0])-Math.atan2(31,64))<1e-12);
 assert(Math.abs(moonRadius()-Math.asin(64*Math.sin(localRadius)/Math.hypot(64,31)))<1e-12);
 el('orbit-moon').onclick();pleiade.render();
 assert(difference(forward(),moon())<1e-7);
 el('orbit-follow').checked=true;el('orbit-moon').onclick();pleiade.render();
 const before=moon(),lens=pleiade.report().celestial.opticalFov;
 el('orbit-move').onclick();arrow('ArrowLeft');pleiade.render();
 assert(difference(moon(),before)>.01);
 assert.deepEqual(bodyPole(),pole);
 assert.deepEqual(bodyPrime(),prime);
 assert(difference(forward(),moon())<1e-7);
 assert.equal(pleiade.report().orbit.followTarget,'moon');
 assert.equal(pleiade.report().celestial.opticalFov,lens);
 assert.deepEqual(uniformWrites.get('uSunDirection'),sun);
 setDistance('256');pleiade.render();
 assert(difference(forward(),moon())<1e-7);
 setDistance('');pleiade.render();
 assert.deepEqual(moon(),localMoon);
 assert.equal(moonRadius(),localRadius);
 assert.deepEqual(bodyPole(),[0,0,0]);
 assert(!Object.hasOwn(JSON.parse(savedWorldJson),'satelliteDistanceRadii'));
 view.onclick();
 console.log('PASS: orbital parallax drives both rendering and satellite focus, persists settings, and leaves the local sky intact. Mock only.');
}

{
 const world={...generateWorld(713),planetRadiusMeters:1e8,satelliteDistanceRadii:64,
              latitude:0,elapsedDays:.5,moonPeriod:20,moonPhase:.95*Math.PI,
              starRadiusDegrees:.25,satelliteRadiusDegrees:.45};
 const inclination=el('moon-inclination'),view=el('orbit-view');
 const setInclination=value=>{inclination.value=value;inclination.onchange();pleiade.render();};
 const shadow=()=>uniformWrites.get('uMoonShadowRadii');
 pleiade.useScene('shore');pleiade.applyWorld(world);pleiade.render();
 setInclination('0');
 assert.deepEqual(shadow(),[0,0]);
 assert.equal(JSON.parse(savedWorldJson).moonInclinationDegrees,0);
 view.onclick();pleiade.render();
 assert.deepEqual(shadow(),[64,64*Math.sin(.45*Math.PI/180)]);
 setInclination('31');
 assert.equal(inclination.value,0);
 assert.equal(shadow()[0],64);
 setInclination('5');
 assert.deepEqual(shadow(),[0,0]);
 setInclination('');
 assert(!Object.hasOwn(JSON.parse(savedWorldJson),'moonInclinationDegrees'));
 assert.deepEqual(shadow(),[0,0]);
 view.onclick();
 console.log('PASS: orbital shadow activates for an aligned finite satellite and clears on inclination changes. Mock only.');
}

{
 const world={...generateWorld(720),latitude:0,elapsedDays:.5,moonPeriod:20,moonPhase:1.95*Math.PI,
              planetRadiusMeters:1e5,satelliteDistanceRadii:64,moonInclinationDegrees:0,
              starRadiusDegrees:.25,satelliteRadiusDegrees:.45};
 const view=el('orbit-view'),distance=el('satellite-distance');
 const solar=()=>uniformWrites.get('uPlanetShadowRadii');
 const lunar=()=>uniformWrites.get('uMoonShadowRadii');
 pleiade.useScene('shore');pleiade.applyWorld(world);pleiade.render();
 assert.deepEqual(solar(),[0,0]);
 view.onclick();pleiade.render();
 assert.deepEqual(solar(),[64,64*Math.sin(.45*Math.PI/180)]);
 assert.deepEqual(lunar(),[0,0]);
 pleiade.applyWorld({...world,moonPhase:world.moonPhase+2*Math.PI/180});pleiade.render();
 assert.deepEqual(solar(),[0,0]);
 pleiade.applyWorld({...world,moonPhase:world.moonPhase-Math.PI});pleiade.render();
 assert.deepEqual(solar(),[0,0]);
 assert.deepEqual(lunar(),[64,64*Math.sin(.45*Math.PI/180)]);
 pleiade.applyWorld(world);pleiade.render();
 assert(solar()[0]>0);
 distance.value='';distance.onchange();pleiade.render();
 assert.deepEqual(solar(),[0,0]);
 pleiade.applyWorld(world);view.onclick();pleiade.render();
 assert.deepEqual(solar(),[0,0]);
 console.log('PASS: orbital solar shadow activates only with the finite foreground satellite and clears on exit. Mock only.');
}

{
 const radius=1e8,regular=30*radius;
 const world={...generateWorld(713),planetRadiusMeters:radius,satelliteDistanceRadii:256};
 const view=el('orbit-view'),slider=el('orbit-altitude'),outer=el('orbit-outer');
 const distance=el('satellite-distance'),control=el('orbit-outer-control');
 const orbit=()=>pleiade.report().orbit;
 const setOuter=value=>{outer.checked=value;outer.onchange();pleiade.render();};
 const toLimit=()=>{slider.value='1000';slider.oninput();pleiade.render();};
 const setDistance=value=>{distance.value=value;distance.onchange();pleiade.render();};
 pleiade.useScene('shore');pleiade.applyWorld(world);pleiade.render();
 assert(control.hidden&&outer.disabled);
 view.onclick();toLimit();
 assert(!control.hidden&&!outer.disabled&&!outer.checked);
 assert.equal(orbit().altitude,regular);
 const fov=pleiade.report().celestial.opticalFov;
 el('orbit-follow').checked=true;el('orbit-moon').onclick();
 setOuter(true);
 assert.equal(orbit().altitude,regular);
 assert.equal(uniformWrites.get('uFarOrbit'),0);
 toLimit();
 assert.equal(orbit().altitude,22_940_000_000);
 assert.equal(orbit().altitudeLimit,orbit().altitude);
 assert(orbit().outer);
 assert.equal(uniformWrites.get('uFarOrbit'),1);
 setDistance('64');
 assert.equal(orbit().altitude,5_660_000_000);
 assert.equal(String(slider.value),'1000');
 assert.equal(orbit().followTarget,'moon');
 assert.equal(pleiade.report().celestial.opticalFov,fov);
 assert(!Object.hasOwn(JSON.parse(savedWorldJson),'outer'));
 setOuter(false);
 assert.equal(orbit().altitude,regular);
 assert.equal(uniformWrites.get('uFarOrbit'),0);
 setOuter(true);toLimit();setDistance('');
 assert(control.hidden&&outer.disabled&&!outer.checked);
 assert.equal(orbit().altitude,regular);
 assert(!('altitudeLimit' in orbit()));
 setDistance('256');setOuter(true);toLimit();
 view.onclick();view.onclick();
 assert(!outer.checked&&orbit().altitude===120000);
 view.onclick();
 console.log('PASS: outer orbit preserves the default range, extends the ceiling and clamps on distance edits. Mock only.');
}

{
 const world={...generateWorld(718),latitude:0,elapsedDays:.5,moonPeriod:20,
              moonPhase:1.95*Math.PI,moonInclinationDegrees:30,
              planetRadiusMeters:100000,satelliteDistanceRadii:64};
 const view=el('orbit-view'),slider=el('orbit-altitude'),outer=el('orbit-outer'),follow=el('orbit-follow');
 const axes=()=>['Right','Up','Forward'].map(axis=>uniformWrites.get('uCamera'+axis));
 const difference=(a,b)=>Math.hypot(...a.map((value,i)=>value-b[i]));
 const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
 const setAltitude=step=>{slider.value=String(step);slider.oninput();pleiade.render();};
 const followsMoon=()=>assert(difference(axes()[2],uniformWrites.get('uMoonDirection'))<1e-7);
 pleiade.useScene('shore');pleiade.applyWorld(world);view.onclick();
 outer.checked=true;outer.onchange();
 const poleAltitude=(64*Math.cos(Math.PI/6)-1)*world.planetRadiusMeters;
 const poleStep=1000*Math.log(poleAltitude/120000)/Math.log(5660000/120000);
 const lower=Math.floor(poleStep)-2,upper=Math.ceil(poleStep)+2;
 setAltitude(lower);
 el('orbit-moon').onclick();pleiade.render();
 const initial=axes();
 follow.checked=true;el('orbit-moon').onclick();pleiade.render();
 assert(axes().every((axis,i)=>difference(axis,initial[i])<1e-7));
 const fov=pleiade.report().celestial.opticalFov;
 assert(initial[2][1]>0&&initial[2][2]>.99);
 for(let step=lower+1;step<=upper;step++){
  const before=axes();
  setAltitude(step);followsMoon();
  assert(difference(axes()[0],before[0])<.03);
  assert(difference(axes()[1],before[1])<.03);
 }
 assert(axes()[2][1]<0&&axes()[2][2]>.99);
 for(let step=upper-1;step>=lower;step--)setAltitude(step);
 assert(axes().every((axis,i)=>difference(axis,initial[i])<1e-7));
 assert.equal(pleiade.report().celestial.opticalFov,fov);

 const distance=el('satellite-distance');distance.value='';distance.onchange();pleiade.render();
 const {satelliteDistanceRadii,...distantWorld}=world;
 const jumpTo=days=>{
  pleiade.applyWorld({...distantWorld,elapsedDays:days,moonInclinationDegrees:0,moonPhase:(2-days/10)*Math.PI});
  pleiade.render();followsMoon();
 };
 jumpTo(.5);
 const beforeCut=axes();
 jumpTo(1);
 assert(dot(beforeCut[2],axes()[2])<-.99999);
 assert(difference(beforeCut[0],axes()[0])<1e-7);
 const tracked=axes();follow.checked=false;follow.onchange();pleiade.render();
 assert(axes().every((axis,i)=>difference(axis,tracked[i])<1e-7));
 view.onclick();
 console.log('PASS: finite satellite tracking keeps orientation through the apparent pole and an antipodal cut. Mock only.');
}

{
 const radius=100000;
 const world={...generateWorld(719),planetRadiusMeters:radius,satelliteDistanceRadii:64,elapsedDays:.5};
 const view=el('orbit-view'),slider=el('orbit-altitude'),outer=el('orbit-outer'),follow=el('orbit-follow');
 const orbit=()=>pleiade.report().orbit;
 const axes=()=>['Right','Up','Forward'].map(axis=>uniformWrites.get('uCamera'+axis));
 const difference=(a,b)=>Math.hypot(...a.map((value,i)=>value-b[i]));
 const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
 const expectView=expected=>assert(axes().every((axis,i)=>difference(axis,expected[i])<1e-7));
 const expectCenter=()=>{
  const [x,y,z]=orbit().eye,center=[-x,-y-radius,-z],length=Math.hypot(...center);
  assert(difference(axes()[2],center.map(value=>value/length))<1e-7);
 };
 const observer=()=>{
  const {eye,position,altitude,longitude,latitude,moving}=orbit();
  return {eye,position,altitude,longitude,latitude,moving,fov:pleiade.report().celestial.opticalFov};
 };
 const focus=target=>{el(`orbit-${target}`).onclick();pleiade.render();};
 const drag=delta=>{
  const pointer={pointerType:'mouse',pointerId:719,clientX:250,clientY:250};
  canvas.onpointerdown(pointer);
  canvas.onpointermove({...pointer,clientY:pointer.clientY+delta/.006});
  canvas.onpointerup(pointer);
  pleiade.render();
 };
 pleiade.applyWorld(world);focus('planet');
 assert.equal(orbit(),null);
 view.onclick();outer.checked=true;outer.onchange();slider.value='1000';slider.oninput();
 el('plus').onclick();focus('moon');el('orbit-move').onclick();
 const from=observer();
 assert(from.moving&&from.altitude===5660000);
 focus('planet');expectCenter();
 assert.deepEqual(observer(),from);
 assert.equal(orbit().followTarget,undefined);
 const fixedAxes=axes();
 drag(.1);expectView(fixedAxes);
 assert(difference(observer().eye,from.eye)>100000);
 drag(-.1);

 follow.checked=true;focus('planet');expectCenter();
 for(const target of ['star','moon','planet']){
  const start=observer();
  focus(target);
  assert.deepEqual(observer(),start);
  assert.equal(orbit().followTarget,target==='star'?'sun':target);
 }
 const start=axes();
 let previousLatitude=0;
 for(const latitude of [1.55,Math.PI/2,1.59,-1.55,-Math.PI/2,-1.59,0]){
  drag(latitude-previousLatitude);expectCenter();
  previousLatitude=latitude;
  assert(dot(axes()[0],start[0])>.999999);
  assert(axes().every(axis=>Math.abs(Math.hypot(...axis)-1)<1e-7));
  assert.equal(orbit().followTarget,'planet');
 }
 assert.equal(observer().fov,from.fov);
 const tracked=axes();follow.checked=false;follow.onchange();pleiade.render();
 assert.equal(orbit().followTarget,undefined);expectView(tracked);
 follow.checked=true;focus('planet');el('orbit-move').onclick();arrow('ArrowLeft');pleiade.render();
 assert.equal(orbit().followTarget,undefined);
 assert.equal(follow.checked,false);
 assert(difference(axes()[2],tracked[2])>.02);
 view.onclick();
 console.log('PASS: planet focus preserves observer and lens, follows the radial frame through both poles, and hands off to manual. Mock only.');
}
