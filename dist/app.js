import {generateWorld,validateWorld,celestialFrame,starAtlas,cloudTransmission,angularRadiusBounds,planetRadiusBounds,setMoonPeriod,setPlanetRadius,satelliteDistanceBounds,setSatelliteDistance,orbitalSatellite,moonInclinationBounds,setMoonInclination,orbitalMoonShadow,orbitalPlanetShadow} from './celestial.js?v=0.000.00.081';
import {biomes,createBiome,copyPrototype} from './biomes.js?v=0.000.00.022';
import {createWatershed,waterModes,driftSamples,channel,lakeBank,waterBase,channelWaterExtent,channelRockFooting} from './watershed.js?v=0.000.00.027';
import {climateAt,seasons,weatherModes} from './climate.js?v=0.000.00.031';
import {moveDetached,plantContact} from './plant_contact.js';
import {ceiling,planetaryCeiling,flightClearance,flightLimits,fly} from './flight.js?v=0.000.00.057';
import {readFlightAnchor} from './space_position.js?v=0.000.00.057';
import {bridgeAscentCeiling,bridgeDescentFloor,bridgeOverview,createRiverBridge} from './river_bridge.js?v=0.000.00.051';
import {activateHallEffect,advanceHallTrial,createHallTrial,hallBounds,hallCeiling,hallReferenceInstances,hallRingMesh,hallTrialFrame,moveHallTrial,setHallReferences} from './hall_trial.js?v=0.000.00.080';
const $=id=>document.getElementById(id), canvas=$('view');
const VERSION='0.000.00.081';
const noMoonPole=[0,0,0];
const noEclipse=[0,0];
const polePitch=Math.PI/2;
const orbitAltitudeSteps=1000;
const orbitAltitudeTravelSeconds=8;
const regularOrbitAltitudeRadii=30;
const outerOrbitFraction=.9;
const orbitDistanceFormat=new Intl.NumberFormat('es-ES',{maximumFractionDigits:3});
const params=new URLSearchParams(location.search);
const state={ready:false,scene:'shore',biome:'forest',waterMode:'lake',underwater:false,buildingForm:'cabin',season:'summer',weather:'clear',quality:window.PleiadeAndroid?'eco':'balanced',materials:true,shadows:true,shadowSoft:true,water:true,ssr:false,contact:false,animation:true,waveStrength:.35,time:0,waveTime:0,frames:0,errors:[],fps:0,hdr:false,paused:false};
window.pleiade={state};
const math={
 sub:(a,b)=>a.map((x,i)=>x-b[i]),add:(a,b)=>a.map((x,i)=>x+b[i]),scale:(a,s)=>a.map(x=>x*s),
 dot:(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
 unit:a=>{let l=Math.hypot(...a);return a.map(x=>x/(l||1));},
 mul:(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o;},
 viewFromAxes:(eye,x,y,z)=>new Float32Array([
  x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,
  -math.dot(x,eye),-math.dot(y,eye),-math.dot(z,eye),1
 ]),
 look:(eye,target)=>{
  const z=math.unit(math.sub(eye,target)),x=math.unit(math.cross([0,1,0],z));
  return math.viewFromAxes(eye,x,math.cross(z,x),z);
 },
 perspective:(fov,aspect,n,fz)=>{let f=1/Math.tan(fov/2);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(fz+n)/(n-fz),-1,0,0,2*fz*n/(n-fz),0]);},
 ortho:(l,r,b,t,n,f)=>new Float32Array([2/(r-l),0,0,0,0,2/(t-b),0,0,0,0,-2/(f-n),0,-(r+l)/(r-l),-(t+b)/(t-b),-(f+n)/(f-n),1])
};
let gl,programs={},meshes=new Map(),groups=[],materialTextures=[],targets=[],sceneFbo,shadowFbo,shadowTexture,visibilityTexture,shadowSize=1024,emptyVAO,sceneData,manifest,shadowDirty=true,frameRequest=0,lastFrame=0,lastTime=0,statTime=0,statFrames=0,capturePending=false,toastTimer;
let world=generateWorld(),starTexture,skyFrame,skyRunning=false,skyView=false,flightAltitude=2,opticalFov=62,cloudAmount=0,turbidity=.3,lastSaved=0;
let surfaceLightColor,surfaceAmbient;
let flight=null,orbit=null,gesture=null,flightAnchor=readFlightAnchor();
try{const saved=localStorage.getItem('pleiade-world-v1');if(saved)restoreWorldSettings(JSON.parse(saved));}catch{}
let cloudTexture,cloudFbo,cloudWidth=0,cloudKey='',cloudOrigin=[],cloudBuiltAt=0,cloudBuilds=0,cloudReuse=true;
const motionKeys=new Set(), motionButtons=new Map(), pointers=new Map();
const flightCommands=['forward','back','left','right','rise','sink'];
let camera={target:[-1,0,-2],yaw:.8,pitch:.32,distance:15};
let activeBiome, drawAnchor, layoutRevision=0, drawnRevision=-1, drawnSignature=0, submittedTriangles=0, needleBundles=0, foliageBundles=0;
let watershed,shoreBaseObjects,shoreObjects,shoreBridge,bridgeBoxGeometry,bridgeStyle='timber',waterFbo,waterDepth,glassGroup;
let climate=climateAt('summer','clear',0),leafStep=16,detached=null,lastDetachedAge=0;
let windCasters=false,shadowWindStep=-1,shadowWind=0;
const storehouseBays={'storehouse':3,'storehouse-2':2,'storehouse-3':3,'storehouse-4':4};
const buildingNames={cabin:'La cabaña',stone:'El refugio de piedra',shelter:'El pabellón de madera',house:'La casa de teja',
 storehouse:'El almacén de entramado','storehouse-2':'Almacén generado · 2 crujías',
 'storehouse-3':'Almacén generado · 3 crujías','storehouse-4':'Almacén generado · 4 crujías',hall:'Sala de pruebas'};
const hallTrial=createHallTrial();
const inHall=()=>state.scene==='building'&&state.buildingForm==='hall';
let hallLights=[],hallLightColors=[],hallReferenceBatch,hallOutsideFov,hallShadowStep=-1,lastBuildingForm='cabin';
const shoreNames={lake:'La orilla',river:'El río',falls:'La cascada'};
const bridgeStyles=['timber','roman','gothic'];
const limits={eco:{size:640,shadow:512,mid:30000,near:9000},balanced:{size:960,shadow:1024,mid:36000,near:54000},detail:{size:1280,shadow:2048,mid:41000,near:150000}};
let lightVP=math.mul(math.ortho(-32,32,-32,32,.1,180),math.look([-45,75,45],[0,0,0]));
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3500);}
function fail(error){const message=String(error?.message||error);state.errors.push(message);state.ready=false;cancelAnimationFrame(frameRequest);$('status').hidden=false;$('status').querySelector('h2').textContent='No se ha podido iniciar';$('status').querySelector('.loader').hidden=true;$('load-status').textContent=message;$('retry').hidden=false;$('state').textContent='Sin render';}
$('retry').onclick=()=>location.reload();
window.addEventListener('error',e=>fail(e.error||e.message));window.addEventListener('unhandledrejection',e=>fail(e.reason));
async function fetchData(path,type='json'){let r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error(`No se pudo cargar ${path} (${r.status}). Recarga con conexión.`);return type==='json'?r.json():r.arrayBuffer();}
function program(vs,fs){const p=gl.createProgram();for(const [type,source]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){let sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error('Shader incompatible: '+gl.getShaderInfoLog(sh));gl.attachShader(p,sh);gl.deleteShader(sh);}gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Enlace gráfico: '+gl.getProgramInfoLog(p));return {id:p,loc:new Map()};}
function loc(p,name){if(!p.loc.has(name))p.loc.set(name,gl.getUniformLocation(p.id,name));return p.loc.get(name);}
function ui(p,n,v){gl.uniform1i(loc(p,n),v);}function uf(p,n,v){gl.uniform1f(loc(p,n),v);}function uv(p,n,v){gl.uniform3fv(loc(p,n),v);}function um(p,n,v){gl.uniformMatrix4fv(loc(p,n),false,v);}
function bind(t,unit){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);}
function texture(w,h,internal,format,type,data,repeat=false){let t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,internal,w,h,0,format,type,data);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat?gl.REPEAT:gl.CLAMP_TO_EDGE);return t;}
function checkFbo(name){if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error(`El navegador no admite el destino gráfico ${name}. Prueba Chrome actualizado.`);}
function resize(){const limit=limits[state.quality].size,aspect=innerWidth/innerHeight;let w,h;if(aspect>=1){w=Math.min(innerWidth*devicePixelRatio,limit);h=w/aspect;}else{h=Math.min(innerHeight*devicePixelRatio,limit);w=h*aspect;}w=Math.max(1,Math.round(w));h=Math.max(1,Math.round(h));if(canvas.width===w&&canvas.height===h&&targets.length)return;
 canvas.width=w;canvas.height=h;for(const t of targets)gl.deleteTexture(t);targets=[];gl.bindFramebuffer(gl.FRAMEBUFFER,sceneFbo);
 for(let i=0;i<4;i++){let t=i===3?texture(w,h,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null):texture(w,h,state.hdr?gl.RGBA16F:gl.RGBA8,gl.RGBA,state.hdr?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);targets.push(t);gl.framebufferTexture2D(gl.FRAMEBUFFER,i===3?gl.DEPTH_ATTACHMENT:gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,t,0);}
 gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1,gl.COLOR_ATTACHMENT2]);checkFbo('de la escena');gl.bindFramebuffer(gl.FRAMEBUFFER,null);$('resolution').textContent=w+' × '+h;
 if(waterDepth)gl.deleteTexture(waterDepth);
 waterDepth=texture(w,h,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
 gl.bindFramebuffer(gl.FRAMEBUFFER,waterFbo);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,waterDepth,0);
 gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);checkFbo('del agua');gl.bindFramebuffer(gl.FRAMEBUFFER,null);
}
function resizeShadow(){if(shadowTexture)gl.deleteTexture(shadowTexture);shadowSize=limits[state.quality].shadow;shadowTexture=texture(shadowSize,shadowSize,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadowTexture,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);checkFbo('de sombras');gl.bindFramebuffer(gl.FRAMEBUFFER,null);shadowDirty=true;}
function makeMesh(item, vertices, indices, stride) {
 const vao=gl.createVertexArray(),vertex=gl.createBuffer(),index=gl.createBuffer(),instances=gl.createBuffer();
 const mesh={vao,vertex,index,instances,count:item.indices,far:item.far,farMaterial:item.farMaterial,mid:item.mid};
 gl.bindVertexArray(vao);
 gl.bindBuffer(gl.ARRAY_BUFFER,vertex);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
 for(let i=0;i<2;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,stride,i*12);}
 if(stride>=32){gl.enableVertexAttribArray(8);gl.vertexAttribPointer(8,2,gl.FLOAT,false,stride,24);}
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
 gl.bindBuffer(gl.ARRAY_BUFFER,instances);
 for(let i=0;i<6;i++){gl.enableVertexAttribArray(2+i);gl.vertexAttribPointer(2+i,4,gl.FLOAT,false,96,i*16);gl.vertexAttribDivisor(2+i,1);}
 meshes.set(item.id,mesh);
}
async function loadMesh(item,id=item.id){
 const [vertices,indices]=await Promise.all([fetchData(`assets/mesh-${item.id}.vbo`,'buffer'),fetchData(`assets/mesh-${item.id}.ibo`,'buffer')]);
 const stride=sceneData.vertexStride??24;
 makeMesh({...item,id},vertices,indices,stride);
 if(id!==item.id)return;
 if(item.id===sceneData.meshIds.box)bridgeBoxGeometry={vertices:new Float32Array(vertices),indices:new Uint32Array(indices),stride:stride/4};
 if(item.id===sceneData.meshIds.rock){
  const data=new Float32Array(vertices);
  let minY=Infinity,maxY=-Infinity;
  for(let i=1;i<data.length;i+=stride/4){minY=Math.min(minY,data[i]);maxY=Math.max(maxY,data[i]);}
  meshes.get(item.id).heights=[minY,maxY];
 }
 if(item.id===0)makeMesh({...item,id:'glass'},vertices,indices,sceneData.vertexStride??24);
}
function deleteMesh(id){
 const old=meshes.get(id);
 if(!old)return;
 gl.deleteVertexArray(old.vao);
 for(const buffer of [old.vertex,old.index,old.instances])gl.deleteBuffer(buffer);
 meshes.delete(id);
}
function replaceMesh(id,data){
 deleteMesh(id);
 makeMesh({id,indices:data.indices.length},data.vertices,data.indices,32);
}
function addWoodLOD(meshId,id,tipRadius){
 const mesh=meshes.get(meshId);
 if(!mesh)return;
 // Two rings keep the attachment points and enclose the branch on every side.
 const vertices=[],indices=[],sides=4;
 for(const [ring,radius] of [.512,tipRadius].entries()){
  for(let side=0;side<=sides;side++){
   const angle=2*Math.PI*side/sides,x=Math.cos(angle),z=Math.sin(angle);
   vertices.push(radius*x,ring-.5,radius*z,x,0,z,side/sides,ring);
  }
 }
 for(let side=0;side<sides;side++){
  const top=side+sides+1;
  indices.push(side,top,side+1,side+1,top,top+1);
 }
 makeMesh({id,indices:indices.length},new Float32Array(vertices),new Uint32Array(indices),32);
 mesh.woodFar=id;
}
let waterContacts=new Float32Array();
function collectWaterContacts(mode,objects,rockIds){
 const contacts=[];
 for(const part of objects){
  if(!rockIds.has(part.mesh)&&![1,2,3,4,5].includes(part.section))continue;
  const m=part.instance;
  const vertical=(Math.abs(m[1])+Math.abs(m[5])+Math.abs(m[9]))*.5;
  const level=waterBase(mode,m[14]);
  const reach=Math.max(Math.hypot(m[0],m[2]),Math.hypot(m[8],m[10]),.09)*.5;
  if(Math.abs(m[13]-level)>vertical+.045||reach<.08)continue;
  if(mode!=='lake'&&Math.abs(m[12]-channel(m[14]))>channelWaterExtent(m[14],mode)+reach)continue;
  if(contacts.some(([x,z])=>Math.hypot(x-m[12],z-m[14])<.65))continue;
  contacts.push([m[12],m[14],reach]);
 }
 return new Float32Array(contacts.slice(0,10).flat());
}
function regenerateShore(){
 watershed=createWatershed(state.waterMode,world.seed);
 replaceMesh('shore-land',watershed.land);replaceMesh('shore-water',watershed.water);
 const terrain=[...sceneData.shore[0].instance];
 shoreBaseObjects=[{mesh:'shore-land',instance:terrain}];
 const zStart=state.waterMode==='falls'?8:0;
 let dy=0,dx=0,dz=0;
 for(const part of sceneData.shore.slice(1)){
  if(part.mesh===0||part.instance[22]===9)continue;
  const pose=part.instance.slice();
  const [x,y,z]=pose.slice(12,15);
  if(part.section===1||part.section===undefined){
   dx=state.waterMode==='lake'?0:2.8;
   dz=zStart;
   const oldGround=.08*x+.12*Math.sin(z*.15)+.02*Math.sin(x*.8+z*.4);
   dy=watershed.height(x+dx,z+dz)-oldGround;
  }
  pose[12]+=dx;pose[13]=y+dy;pose[14]+=dz;
  shoreBaseObjects.push({...part,instance:pose});
 }
 regenerateBridge();
}
function addShorePlants(){
 const bank=[[-19,1],[-27,-1],[-32,1],[-38,-1],[13,1],[21,1],[29,1],[35,-1]];
 for(const [i,[station,side]] of bank.entries()){
  const bankX=z=>state.waterMode==='lake'?6+2.6*Math.sin(i*2.4):
   channel(z)+side*(channelWaterExtent(z,state.waterMode)+1.58+1.9*Math.sin(i*2.2));
  let z=station,x=bankX(z);
  if(shoreBridge?.footprint){
   const [ax,az]=shoreBridge.axis,[cx,cz]=shoreBridge.center;
   const u=(x-cx)*ax+(z-cz)*az,v=-(x-cx)*az+(z-cz)*ax;
   const {minU,maxU,halfWidth}=shoreBridge.footprint;
   if(u>=minU&&u<=maxU&&Math.abs(v)<halfWidth+2.5){
    // The crown needs room beside the masonry and the trunk stays on the bank.
    z+=(v<0?-1:1)*2.4;
    x=bankX(z);
   }
  }
  const kind=['birch2','spruce2','pine2'][i%3];
  const size=4.6+2.4*Math.sin((i+1)*.55)**2;
  copyPrototype(shoreObjects,sceneData.plants[kind],x,watershed.height(x,z)-.055,z,size,i*2.4,.88);
 }
}
function addShoreRocks(){
 // Two partly submerged rocks provide a visible reference for the current.
 if(state.waterMode!=='lake'){
  const rocks=sceneData.meshIds.rock;
  for(const [z,side,size] of [[5.8,-1,.84],[-9.0,1,.60]]){
   const sy=size*.86;
   const [minY,maxY]=meshes.get(rocks).heights;
   const [x,y]=channelRockFooting(state.waterMode,watershed.height,z,side,minY*sy,maxY*sy);
   shoreObjects.push({mesh:rocks,instance:[size,0,0,0,0,sy,0,0,0,0,size*.91,0,x,y,z,1,.42,.43,.40,1,.86,0,9,0]});
  }
 }
}
function syncBridgeControls(){
 const showBridgeControls=state.scene==='shore'&&state.waterMode!=='lake';
 $('bridge-controls').hidden=!showBridgeControls;
 $('scene-label').classList.toggle('with-bridge',showBridgeControls);
 $('bridge-style').value=bridgeStyle;
 $('bridge-view').hidden=state.scene!=='shore'||!shoreBridge;
}
function regenerateBridge(){
 for(const mesh of shoreBridge?.meshes??[])deleteMesh(mesh.id);
 shoreBridge=createRiverBridge(state.waterMode,watershed,sceneData.meshIds,{style:bridgeStyle,boxGeometry:bridgeBoxGeometry});
 for(const mesh of shoreBridge?.meshes??[])makeMesh({id:mesh.id,indices:mesh.indices.length},mesh.vertices,mesh.indices,32);
 shoreObjects=[...shoreBaseObjects];
 addShorePlants();
 addShoreRocks();
 waterContacts=collectWaterContacts(state.waterMode,shoreObjects,new Set(sceneData.meshes.filter(m=>m.id===sceneData.meshIds.rock||m.name==='RockDetail').map(m=>m.id)));
 if(shoreBridge)shoreObjects.push(...shoreBridge.objects);
 syncBridgeControls();
 layoutRevision++;drawAnchor=null;shadowDirty=true;
}
function regenerateBiome(){
 activeBiome=createBiome(state.biome,world.seed,sceneData);
 for(const tile of activeBiome.terrain.pieces){
  const previous=meshes.get(tile.id);
  if(previous){
   gl.deleteVertexArray(previous.vao);
   for(const buffer of [previous.vertex,previous.index,previous.instances])gl.deleteBuffer(buffer);
  }
  makeMesh({id:tile.id,indices:tile.indices.length},tile.vertices,tile.indices,32);
 }
 layoutRevision++;drawAnchor=null;shadowDirty=true;
}
function squaredAxisLength(model,offset){
 const x=model[offset],y=model[offset+1],z=model[offset+2];
 return x*x+y*y+z*z;
}
function uploadSceneMeshes({eye,forward,right,up}){
 const focal=canvas.height/(2*Math.tan(opticalFov*Math.PI/360));
 const tall=canvas.height/(2*focal),wide=canvas.width/(2*focal);
 const age=detached?Math.min(1.9,state.time-detached.time):0;
 if(detached&&age!==lastDetachedAge){drawAnchor=null;layoutRevision++;lastDetachedAge=age;}
 if(drawAnchor&&math.dot(forward,drawAnchor.forward)>.998&&math.dot(right,drawAnchor.right)>.998&&
    Math.hypot(...math.sub(eye,drawAnchor.eye))<.22&&focal===drawAnchor.focal&&wide===drawAnchor.wide)return;
 drawAnchor={eye,forward,right,focal,wide};
 const source=state.scene==='biomes'?activeBiome.objects:state.scene==='shore'?shoreObjects:
  state.scene==='building'?(sceneData.buildingForms[state.buildingForm]??sceneData.building):
  sceneData.shore;
 const objects=state.scene==='materials'?moveDetached(source,detached,age,(x,z)=>.08*x+.12*Math.sin(z*.15)):source;
 const byMesh=new Map(),plan=[],near=[];
 const isBiome=state.scene==='biomes'||state.scene==='shore';
 const [eyeX,eyeY,eyeZ]=eye,[forwardX,forwardY,forwardZ]=forward;
 const [rightX,rightY,rightZ]=right,[upX,upY,upZ]=up;
 let remaining=limits[state.quality].near, midBudget=limits[state.quality].mid;
 for(let objectIndex=0;objectIndex<objects.length;objectIndex++){
  const {mesh:id,instance,visible,detail,section}=objects[objectIndex];
  if(visible===false)continue;
  if(state.scene==='materials'&&(id===0||instance[22]===9))continue;
  if(instance[23]===-7){
   const rank=(Math.imul(objectIndex+1,2654435761)>>>0)/4294967296;
   if(rank>leafStep/16)continue;
  }
  const mesh=meshes.get(id);
  const breadth=Math.sqrt(Math.max(squaredAxisLength(instance,0),squaredAxisLength(instance,8)));
  const height=Math.sqrt(squaredAxisLength(instance,4));
  const woody=section>=1&&section<=6;
  const branch=section>=4&&section<=6;
  const x=instance[12]-eyeX,y=instance[13]-eyeY,z=instance[14]-eyeZ;
  const distance=Math.sqrt(Math.max(.0625,x*x+y*y+z*z));
  const depth=x*forwardX+y*forwardY+z*forwardZ;
  const projected=focal/Math.max(.25,depth,distance*.72);
  if(isBiome&&typeof id==='number'&&distance>31){
   const margin=12+Math.max(breadth,height);
   const visibleDepth=Math.max(0,depth);
   if(depth < -margin || Math.abs(x*rightX+y*rightY+z*rightZ)>visibleDepth*wide+margin ||
      Math.abs(x*upX+y*upY+z*upZ)>visibleDepth*tall+margin)continue;
  }
  const pixels=(woody?breadth:Math.max(breadth,height))*projected;
  // The length keeps a thin, visible limb attached to the crown. Diameter
  // still decides how many sides are needed to resolve the wood.
  if(detail&&(branch?Math.max(breadth,height)*projected<1.4:pixels<(woody&&state.scene==='biomes'?1.4:woody?.6:3.5)))continue;
  const detailThreshold=woody?(state.quality==='detail'?6:12):(state.quality==='detail'?34:54);
  const far=mesh.woodFar!==undefined&&pixels<=detailThreshold?mesh.woodFar:mesh.far;
  const item={id:instance[22]===18?'glass':far??id,instance,material:mesh.farMaterial,objectIndex};
  plan.push(item);
  if(mesh.far!==undefined&&(pixels>detailThreshold||(mesh.mid!==undefined&&pixels>12))){
   const facing=Math.max(0,depth/distance);
   near.push({item,id,mesh,pixels,detailThreshold,priority:pixels*(.17+.83*facing*facing)});
  }
 }
 near.sort((a,b)=>b.priority-a.priority);
 const transitions=[];
 const transition=(item,id,weight)=>{
  if(weight>=1){item.id=id;item.material=undefined;return;}
  item.fade=-weight;transitions.push({...item,id,material:undefined,fade:weight});
 };
 const fraction=(x,lo,hi)=>Math.max(0,Math.min(1,Math.round((x-lo)*16/(hi-lo))/16));
 for(const {item,id,mesh,pixels,detailThreshold} of near){
  const count=meshes.get(item.id).count;
  if(mesh.mid===undefined){
   const cost=(mesh.count-count)/3;
   if(pixels>detailThreshold&&cost<=remaining){remaining-=cost;item.id=id;item.material=undefined;}
   continue;
  }
  const middleCount=meshes.get(mesh.mid).count;
  const low=fraction(pixels,12,31);
  const high=fraction(pixels,detailThreshold,detailThreshold+32);
  const entireCost=(mesh.count+(high<1?middleCount:0)-count)/3;
  if(high>0&&entireCost<=remaining){
   remaining-=entireCost;item.id=mesh.mid;item.material=undefined;transition(item,id,high);
  }else if(low>0){
   const cost=(middleCount-(low===1?count:0))/3;
   if(cost<=midBudget){midBudget-=cost;transition(item,mesh.mid,low);}
  }
 }
 let signature=0;
 plan.push(...transitions);
 for(const {id,objectIndex,fade} of plan)signature=Math.imul(signature^(typeof id==='number'?id:71+objectIndex)^Math.imul(objectIndex,113)^Math.imul(Math.round((fade??1)*16),773),16777619);
 if(drawnRevision===layoutRevision&&drawnSignature===signature)return;
 drawnRevision=layoutRevision;drawnSignature=signature;
 windCasters=false;
 for(const {id,instance,material,fade} of plan){
  if(!byMesh.has(id))byMesh.set(id,[]);
  const batch=byMesh.get(id);
  if(material===undefined&&fade===undefined)batch.push(...instance);
  else{const copy=instance.slice();if(material!==undefined)copy[22]=material;if(fade!==undefined)copy[19]=fade;batch.push(...copy);}
  if(!windCasters&&id!=='glass'){
   // Match the animated branches in the shared geometry shader after LOD material overrides.
   const surface=material??instance[22];
   windCasters=(instance[23]>1.5&&surface<9.5)||(surface>=19.5&&surface<24.5)||
    (surface>=33.5&&surface<35.5)||(surface>=37.5&&surface<39.5);
  }
 }
 groups=[];
 glassGroup=null;
 submittedTriangles=0;
 needleBundles=0;
 foliageBundles=0;
 for(const [id,data] of byMesh){
  const mesh=meshes.get(id);
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.instances);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
  const instances=data.length/24;
  if(sceneData.meshes.some(candidate=>candidate.mid===id)||mesh.mid!==undefined){
   foliageBundles+=instances;
   if(data[22]===20||data[22]===21)needleBundles+=instances;
  }
  if(id==='glass')glassGroup={mesh,instances};else groups.push({mesh,instances});
  submittedTriangles+=mesh.count/3*instances;
 }
 shadowDirty=true;
}
function useScene(name){
 if(!['building','materials','shore','biomes'].includes(name))return;
 endOrbit();
 state.scene=name;
 if(inHall()&&hallOutsideFov===undefined){
  hallOutsideFov=opticalFov;setOpticalFov(70);
 }else if(!inHall()&&hallOutsideFov!==undefined){
  setOpticalFov(hallOutsideFov);hallOutsideFov=undefined;
 }
 state.underwater=false;$('dive').textContent='Mirar bajo el agua';$('dive').disabled=name!=='shore';
 if(name==='biomes')regenerateBiome();
 if(name==='shore'&&!watershed)regenerateShore();
 state.water=name==='shore';$('water').checked=state.water;$('water').disabled=name!=='shore';$('ssr').disabled=name!=='shore';
 const labels={shore:[shoreNames[state.waterMode],'Agua, corriente y vegetación de ribera.'],materials:['Vegetación de cerca','Agujas, frondes, hojas y corteza.'],building:[buildingNames[state.buildingForm],inHall()?'Control de modelos, animación y efectos.':'Madera, piedra y sombras de contacto.']};
 const [title,description]=name==='biomes'?[biomes[state.biome].title,biomes[state.biome].description]:labels[name];
 $('scene-title').textContent=title;$('scene-description').textContent=description;
 $('biome-control').hidden=name!=='biomes';
 $('shore-control').hidden=name!=='shore';$('building-control').hidden=name!=='building';
 $('hall-controls').hidden=!inHall();$('hall-controls').open=false;
 syncBridgeControls();
 $('impact-actions').hidden=name!=='materials';
 if(name!=='materials')detached=null;
 const activeScene=inHall()?'hall':name;
 document.querySelectorAll('[data-scene]').forEach(button=>{let active=button.dataset.scene===activeScene;button.classList.toggle('active',active);button.setAttribute('aria-pressed',active);});
 layoutRevision++;drawAnchor=null;shadowDirty=true;resetCamera();syncOrbitUI();syncInspectionAltitude();
}
function setWaterMode(mode){
 if(!waterModes.includes(mode))return;
 state.waterMode=mode;$('water-mode').value=mode;
 regenerateShore();useScene('shore');
}
function setBuildingForm(form){
 if(!Object.hasOwn(buildingNames,form))return;
 if(form==='hall'&&!sceneData.buildingForms.hall)return;
 if(form!=='hall')lastBuildingForm=form;
 state.buildingForm=form;$('building-form').value=form;useScene('building');
}
function setClimate(season,weather,suggestClouds=true){
 if(!seasons.includes(season)||!weatherModes.includes(weather))return;
 if(suggestClouds&&weather!=='clear'&&state.weather!==weather&&cloudAmount<=.40)cloudAmount=.70;
 state.season=season;state.weather=weather;$('season').value=season;$('weather').value=weather;
 $('clouds').value=cloudAmount;
}
function impact(point,impulse){
 if(state.scene!=='materials')return false;
 const contact=plantContact(sceneData.shore,point,impulse);
 if(!contact)return false;
 detached={...contact,time:state.time};drawAnchor=null;layoutRevision++;lastDetachedAge=0;return true;
}
function useBiome(name){
 if(!Object.hasOwn(biomes,name))return;
 state.biome=name;$('biome').value=name;
 if(state.ready)useScene('biomes');
}
function resetCamera(){
 endFlight();
 skyView=false;
 if(state.scene==='biomes'){
  const [x,rise,z,yaw,pitch,distance]=biomes[state.biome].view;
  camera={target:[x,activeBiome.height(x,z)+rise,z],yaw,pitch,distance};
 }else if(state.scene==='building'){
  const bays=storehouseBays[state.buildingForm];
  if(inHall()){
   camera={target:[0,3,-.6],yaw:.18,pitch:.065,distance:23};
  }else if(bays){
   const portrait=innerWidth<innerHeight;
   camera={target:[0,portrait?2.85:2.1,1.1],yaw:.42,pitch:.22,distance:(portrait?19:16.5)+(bays-3)*1.8};
  }else camera={target:[0,1.65,0],yaw:.72,pitch:.26,distance:14.5};
 }
 else if(state.scene==='materials')camera={target:[4.3,1.4,-3.2],yaw:.49,pitch:.26,distance:7.2};
 else if(state.waterMode==='falls')camera={target:[-1.65,2.1,.0],yaw:2.53,pitch:.24,distance:24};
 else if(state.waterMode==='river')camera={target:[-1.7,1.2,-5.2],yaw:.79,pitch:.29,distance:20};
 else camera={target:[1.4,.65,-5.0],yaw:.61,pitch:.28,distance:19};
}
function setOpticalFov(degrees){
 opticalFov=Math.max(8,Math.min(75,degrees));
 $('optical-fov').value=String(opticalFov);
}
function scaledFov(degrees,factor){
 return factor===1?degrees:Math.atan(Math.tan(degrees*Math.PI/360)*factor)*360/Math.PI;
}
function zoomView(factor){
 if(flight)return;
 if(orbit||skyView&&!state.underwater){
  setOpticalFov(scaledFov(opticalFov,factor));
 }else{
  camera.distance=Math.max(3,Math.min(camera.maxDistance??48,camera.distance*factor));
 }
}
function focusRiverBridge(){
 if(state.scene!=='shore'||!shoreBridge)return;
 endOrbit();
 endFlight();
 clearPointerState();
 skyView=false;
 state.underwater=false;
 $('dive').textContent='Mirar bajo el agua';
 const aspect=canvas.width/canvas.height;
 const {fov,...pose}=bridgeOverview(shoreBridge,aspect,opticalFov,watershed.height);
 setOpticalFov(fov);
 if(pose.distance>48)pose.maxDistance=pose.distance;
 camera=pose;
}
function clearMotionInputs(){motionKeys.clear();motionButtons.clear();}
function clearPointerState(){pointers.clear();gesture=null;clearMotionInputs();}
function syncFlightControls(){
 $('flight-controls').hidden=!flight;$('orbit-controls').hidden=Boolean(flight);
 $('scene-label').classList.toggle('flying',Boolean(flight));
 $('fly').setAttribute('aria-pressed',String(Boolean(flight)));
}
function endFlight(restoreView=false){
 if(!flight)return;
 if(restoreView){
  skyView=flight.previousView.skyView;
  state.underwater=flight.previousView.underwater;
  $('dive').textContent=state.underwater?'Volver a la superficie':'Mirar bajo el agua';
 }
 flight=null;clearPointerState();
 syncFlightControls();
}
function canOrbit(){return world.planetRadiusMeters!==undefined&&!inHall();}
function canExtendOrbit(){return Boolean(orbit)&&world.satelliteDistanceRadii!==undefined;}
function maxOrbitAltitude(){
 const altitudeRadii=orbit.outer&&canExtendOrbit()?outerOrbitFraction*world.satelliteDistanceRadii-1:regularOrbitAltitudeRadii;
 return Math.floor(altitudeRadii*world.planetRadiusMeters);
}
function syncOrbitAltitude(){
 const max=maxOrbitAltitude();
 if(orbit.altitude>max)orbit.altitude=max;
 const input=$('orbit-altitude');
 const fraction=Math.log(orbit.altitude/planetaryCeiling)/Math.log(max/planetaryCeiling);
 const step=Math.round(fraction*orbitAltitudeSteps);
 if(Number(input.value)!==step)input.value=String(step);
 const label=orbitDistanceFormat.format(orbit.altitude/1000)+' km';
 const panelLabel=$('orbit-altitude-label'),height=$('orbit-height');
 if(panelLabel.textContent!==label){
  panelLabel.textContent=label;
  input.setAttribute('aria-valuetext',label);
 }
 if(height.textContent!==label)height.textContent=label;
}
function shiftOrbitAltitude(seconds){
 if(!seconds)return;
 const max=maxOrbitAltitude();
 const scale=(max/planetaryCeiling)**(seconds/orbitAltitudeTravelSeconds);
 const next=Math.min(max,Math.max(planetaryCeiling,orbit.altitude*scale));
 if(next===orbit.altitude)return;
 orbit.altitude=next;
 syncOrbitAltitude();
}
function syncOrbitUI(){
 const button=$('orbit-view');
 $('scene-label').classList.toggle('orbiting',Boolean(orbit));
 button.disabled=!canOrbit();
 button.setAttribute('aria-pressed',String(Boolean(orbit)));
 button.textContent=!orbit?'Vista orbital':orbit.previousFlight?'Volver al vuelo':'Volver a la parcela';
 $('height').hidden=Boolean(orbit);
 const lookButton=$('orbit-look');
 lookButton.hidden=!orbit;
 lookButton.setAttribute('aria-pressed',String(Boolean(orbit?.look)));
 const moveButton=$('orbit-move');
 moveButton.hidden=!orbit?.look;
 moveButton.setAttribute('aria-pressed',String(Boolean(orbit?.moving)));
 $('orbit-altitude-control').hidden=!orbit;
 $('orbit-lift').hidden=!orbit;
 $('orbit-altitude').disabled=!orbit;
 const follow=$('orbit-follow');
 follow.disabled=!orbit;
 const canExtend=canExtendOrbit(), outer=$('orbit-outer');
 $('orbit-outer-control').hidden=!canExtend;
 outer.disabled=!canExtend;
 if(orbit&&!canExtend)orbit.outer=false;
 outer.checked=Boolean(orbit?.outer);
 if(orbit)syncOrbitAltitude();
 else follow.checked=false;
}
const centeredOrbit={longitude:0,meridian:0,look:null,tracking:null,moving:false,navigation:null};
function centerOrbit(){
 Object.assign(orbit,centeredOrbit);
 $('orbit-follow').checked=false;
 syncOrbitUI();
}
function beginOrbit(){
 if(!state.ready||orbit||!canOrbit())return;
 const previousFlight=flight;
 const eye=flight?.position.relativeTo(flightAnchor);
 // Sector offsets can round the measured ceiling by a fraction of a millimetre.
 const arrival=eye&&eye[1]>=planetaryCeiling-.001?atmosphericFrame(eye,flight.yaw,flight.pitch):null;
 endFlight(true);
 clearPointerState();
 orbit={...centeredOrbit,outer:false,previousFov:opticalFov,previousFlight,altitude:planetaryCeiling};
 if(arrival){
  const [x,y,z]=arrival.eye;
  const radius=world.planetRadiusMeters,radialY=radius+y;
  const equatorial=Math.hypot(x,radialY);
  orbit.longitude=Math.atan2(x,radialY);
  orbit.meridian=Math.atan2(z,equatorial);
  orbit.altitude=Math.max(planetaryCeiling,Math.hypot(equatorial,z)-radius);
  orbit.look=orbitLookAt(arrival.forward,arrival.right);
 }
 syncOrbitUI();
}
function endOrbit(resumeFlight=false){
 if(!orbit)return;
 const {previousFov,previousFlight}=orbit;
 setOpticalFov(previousFov);
 orbit=null;
 clearPointerState();
 if(resumeFlight&&previousFlight)activateFlight(previousFlight);
 cloudKey='';shadowDirty=true;
 syncOrbitUI();
}
function wrapOrbitAngle(angle){
 const turn=2*Math.PI;
 return Math.abs(angle)<=Math.PI?angle:((angle+Math.PI)%turn+turn)%turn-Math.PI;
}
function moveOrbit(longitudeDelta,meridianDelta){
 if(!longitudeDelta&&!meridianDelta)return;
 if(orbit.look&&!orbit.moving){
  stopOrbitTracking();
  orbit.look.yaw=wrapOrbitAngle(orbit.look.yaw+longitudeDelta);
  orbit.look.pitch=Math.max(-polePitch,Math.min(polePitch,orbit.look.pitch+meridianDelta));
  return;
 }
 if(orbit.moving){
  moveOrbitalObserver(longitudeDelta,meridianDelta);
  return;
 }
 orbit.longitude=wrapOrbitAngle(orbit.longitude+longitudeDelta);
 orbit.meridian=wrapOrbitAngle(orbit.meridian+meridianDelta);
}
function moveOrbitalObserver(horizontal,vertical){
 const {back,right}=orbitalFrameAxes(),up=math.cross(back,right);
 const view=orbit.tracking?null:orbitalLookAxes(orbit.look,back,right,up);
 const angle=Math.hypot(horizontal,vertical);
 const tangent=math.add(math.scale(right,-horizontal/angle),math.scale(up,vertical/angle));
 const normal=math.unit(math.cross(back,tangent));
 const nextBack=math.unit(math.add(math.scale(back,Math.cos(angle)),math.scale(tangent,Math.sin(angle))));
 // Transport the navigation frame along the great circle, including at the poles.
 const nextRight=math.unit(math.add(math.scale(math.cross(normal,nextBack),math.dot(right,tangent)),
  math.scale(normal,math.dot(right,normal))));
 orbit.navigation={back:nextBack,right:nextRight};
 orbit.longitude=Math.atan2(nextBack[0],nextBack[1]);
 orbit.meridian=Math.atan2(nextBack[2],Math.hypot(nextBack[0],nextBack[1]));
 // Re-express the fixed world-space view in the new navigation frame.
 if(view)orbit.look=orbitLookAt(math.scale(view.back,-1),view.right);
}
function orbitalFrameAxes(){
 if(orbit.navigation)return orbit.navigation;
 const {longitude,meridian}=orbit;
 const s=Math.sin(longitude),c=Math.cos(longitude);
 const parallel=Math.abs(meridian)===polePitch?0:Math.cos(meridian);
 const back=[s*parallel,c*parallel,Math.sin(meridian)];
 // Keep this tangent axis continuous across the poles of the navigation frame.
 const right=[-c,s,0];
 return {back,right};
}
function orbitalPose(){
 const {back,right}=orbitalFrameAxes(),altitude=orbit.altitude;
 const radius=world.planetRadiusMeters,distance=radius+altitude;
 const eye=[back[0]*distance,(back[1]-1)*radius+back[1]*altitude,back[2]*distance];
 return {eye,back,right};
}
function orbitLookAt(direction,screenRight){
 const {back,right}=orbitalFrameAxes();
 const up=math.cross(back,right);
 const side=math.dot(direction,right),radial=math.dot(direction,back);
 const horizontal=Math.hypot(side,radial);
 // Azimuth is arbitrary on the vertical axis. Keep the current heading there.
 const yaw=horizontal>1e-12?Math.atan2(-side,-radial):(orbit.look?.yaw??0);
 const look={yaw,pitch:Math.atan2(math.dot(direction,up),horizontal)};
 if(screenRight){
  const aimed=orbitalLookAxes(look,back,right,up);
  look.roll=Math.atan2(math.dot(screenRight,aimed.up),math.dot(screenRight,aimed.right));
 }
 return look;
}
function orbitalLookAxes({yaw,pitch,roll=0},back,right,up){
 const s=Math.sin(yaw),c=Math.cos(yaw);
 const turnedBack=math.add(math.scale(back,c),math.scale(right,s));
 const lookBack=math.sub(math.scale(turnedBack,Math.cos(pitch)),math.scale(up,Math.sin(pitch)));
 let lookRight=math.sub(math.scale(right,c),math.scale(back,s));
 if(roll)lookRight=math.add(math.scale(lookRight,Math.cos(roll)),math.scale(math.cross(lookBack,lookRight),Math.sin(roll)));
 return {back:lookBack,right:lookRight,up:math.cross(lookBack,lookRight)};
}
function celestialLookAxes(direction,roll=0){
 const back=math.scale(direction,-1);
 // Both astros stay near the celestial equator, away from this reference axis.
 const pole=[0,-Math.sin(world.latitude),Math.cos(world.latitude)];
 let right=math.unit(math.cross(pole,back));
 if(roll)right=math.add(math.scale(right,Math.cos(roll)),math.scale(math.cross(back,right),Math.sin(roll)));
 return {back,right,up:math.cross(back,right)};
}
function transportLookAxes(previous,direction){
 const back=math.scale(direction,-1);
 if(back.every((component,axis)=>component===previous.back[axis]))return previous;
 const alignment=1+math.dot(previous.back,back);
 const side=math.dot(previous.right,back);
 // Keep the image orientation along the shortest arc. At a cut to the opposite
 // direction, project the last screen-right axis into the new image plane.
 const correction=alignment>1e-8?math.scale(math.add(previous.back,back),side/alignment):math.scale(back,side);
 const right=math.unit(math.sub(previous.right,correction));
 return {back,right,up:math.cross(back,right)};
}
function stopOrbitTracking(){
 $('orbit-follow').checked=false;
 if(!orbit.tracking)return;
 const {back,right}=orbit.tracking;
 orbit.look=orbitLookAt(math.scale(back,-1),right);
 orbit.tracking=null;
}
function surfaceAt(x,z){
 if(state.scene==='biomes')return activeBiome.height(x,z);
 if(state.scene==='shore'){
  const ground=watershed.height(x,z);
  const overWater=state.water&&(state.waterMode==='lake'?x<=lakeBank(z)+3.5:Math.abs(x-channel(z))<=channelWaterExtent(z,state.waterMode));
  return overWater?Math.max(ground,waterBase(state.waterMode,z)):ground;
 }
 return 0;
}
function worldFlightCeiling(sky=world,anchor=flightAnchor){
 return anchor.flightAltitudeLimit(sky.planetRadiusMeters===undefined?ceiling:planetaryCeiling);
}
function flightCeiling(sky=world,anchor=flightAnchor){
 return inHall()?hallCeiling:worldFlightCeiling(sky,anchor);
}
function inspectionAltitude(){return Math.min(flightAltitude,flightCeiling());}
function showInspectionHeight(altitude){
 const scale=inHall()?100:10;
 const label=Math.round(altitude*scale)/scale+' m';
 if($('altitude-label').textContent!==label)$('altitude-label').textContent=label;
}
function syncInspectionAltitude(){
 flightAltitude=Math.min(flightAltitude,worldFlightCeiling());
 const input=$('flight-altitude');
 input.max=flightCeiling();
 input.step=inHall()?'any':'1';
 input.value=inspectionAltitude();
 showInspectionHeight(inspectionAltitude());
}
function inspectAt(altitude){
 endOrbit();
 endFlight();
 flightAltitude=Math.max(2,Math.min(flightCeiling(),altitude));
 skyView=true;
 syncInspectionAltitude();
}
function showFlightHeight(altitude){
 const label=Math.round(altitude)+' m';
 if($('flight-height').textContent!==label)$('flight-height').textContent=label;
}
function fitFlightAltitude(anchor=flightAnchor,limit=flightCeiling()){
 if(!flight)return;
 const eye=flight.position.relativeTo(flightAnchor);
 const altitude=Math.min(eye[1],limit);
 if(anchor!==flightAnchor||altitude!==eye[1]){
  flight.position=anchor.translated([eye[0],altitude,eye[2]]);
  showFlightHeight(altitude);
 }
}
function activateFlight(pose){
 flight=pose;
 state.underwater=false;$('dive').textContent='Mirar bajo el agua';skyView=false;
 cloudBuiltAt=-Infinity;
 syncFlightControls();
 showFlightHeight(flight.position.relativeTo(flightAnchor)[1]);
}
function beginFlight(){
 if(!state.ready||flight)return;
 endOrbit(true);
 if(flight)return;
 const {eye,forward}=cameraFrame();
 const fromInspection=skyView&&!state.underwater;
 const yaw=fromInspection?camera.yaw:Math.atan2(forward[0],forward[2]);
 const pitch=fromInspection?camera.pitch:Math.atan2(forward[1],Math.hypot(forward[0],forward[2]));
 clearPointerState();
 const start=fly(eye,yaw,[0,0,0],0,flightEdge(),surfaceAt,undefined,undefined,flightCeiling());
 activateFlight({position:flightAnchor.translated(start),yaw,pitch,
  previousView:{skyView,underwater:state.underwater}});
}
function flightEdge(){
 return inHall()?hallBounds:state.scene==='biomes'?43:state.scene==='shore'?45:15;
}
function shoreDescentFloor(from,to){
 return state.scene==='shore'&&shoreBridge?bridgeDescentFloor(shoreBridge,from,to,flightClearance):-Infinity;
}
function shoreAscentCeiling(from,to,surfaceAdjustedY){
 return state.scene==='shore'&&shoreBridge?bridgeAscentCeiling(shoreBridge,from,to,flightClearance,surfaceAdjustedY):Infinity;
}
function advanceMovement(dt){
 if(!flight&&(!orbit||!motionKeys.size&&!motionButtons.size))return;
 const touch=[...motionButtons.values()];
 const held=command=>motionKeys.has(command)||touch.includes(command);
 const axis=(positive,negative)=>Number(held(positive))-Number(held(negative));
 if(orbit){shiftOrbitAltitude(dt*axis('rise','sink'));return;}
 const eye=flight.position.relativeTo(flightAnchor);
 const next=fly(eye,flight.yaw,[axis('forward','back'),axis('right','left'),axis('rise','sink')],dt,flightEdge(),surfaceAt,shoreDescentFloor,shoreAscentCeiling,flightCeiling());
 const movement=math.sub(next,eye);
 if(movement.some(value=>value!==0))flight.position=flight.position.translated(movement);
 showFlightHeight(next[1]);
}
function projectedFrame(eye,v,atmospheric=false){
 const depthRange=atmospheric?flightLimits(eye[1]):[.1,250];
 const fogDensity=.0025/(1+(atmospheric?Math.max(0,eye[1]-35)/340:0));
 const p=math.perspective(opticalFov*Math.PI/180,canvas.width/canvas.height,...depthRange);
 return {eye,v,p,vp:math.mul(p,v),depthRange,fogDensity,right:[v[0],v[4],v[8]],up:[v[1],v[5],v[9]],forward:[-v[2],-v[6],-v[10]]};
}
function atmosphericFrame(eye,yaw,pitch){
 const sinYaw=Math.sin(yaw),cosYaw=Math.cos(yaw);
 const cosPitch=Math.abs(pitch)===polePitch?0:Math.cos(pitch);
 // Heading fixes the image's right axis even when looking straight up or down.
 const right=[-cosYaw,0,sinYaw];
 const back=[-sinYaw*cosPitch,-Math.sin(pitch),-cosYaw*cosPitch];
 const view=math.viewFromAxes(eye,right,math.cross(back,right),back);
 return projectedFrame(eye,view,true);
}
function orbitalFrame(){
 const {eye,back,right}=orbitalPose();
 const up=math.cross(back,right);
 const moon=orbitalSatellite(world,skyFrame.moon,eye);
 let axes={back,right,up};
 if(orbit.tracking){
  const tracking=orbit.tracking,{target,roll}=tracking;
  // Planet tracking uses the radial navigation frame, already transported as the eye moves.
  if(target!=='planet'){
   const direction=target==='moon'&&moon?moon.direction:skyFrame[target];
   if(target==='moon'&&moon)tracking.transported=true;
   axes=tracking.transported?transportLookAxes(tracking,direction):celestialLookAxes(direction,roll);
  }
  Object.assign(tracking,axes);
 }else if(orbit.look){
  axes=orbitalLookAxes(orbit.look,back,right,up);
 }
 const frame=projectedFrame(eye,math.viewFromAxes(eye,axes.right,axes.up,axes.back));
 frame.moon=moon;
 frame.moonShadow=orbitalMoonShadow(world,skyFrame,moon);
 frame.planetShadow=orbitalPlanetShadow(world,skyFrame,moon);
 return frame;
}
function cameraFrame(){
 if(orbit)return orbitalFrame();
 if(flight)return atmosphericFrame(flight.position.relativeTo(flightAnchor),flight.yaw,flight.pitch);
 if(state.underwater&&state.scene==='shore'){
  const z=state.waterMode==='falls'?-7:-6;
  const eye=[state.waterMode==='lake'?-11:channel(z),waterBase(state.waterMode,z)-.43,z];
  const target=math.add(eye,[Math.sin(camera.yaw)*2,Math.min(.8,camera.pitch)*1.3-.45,Math.cos(camera.yaw)*2]);
  return projectedFrame(eye,math.look(eye,target));
 }
 if(skyView){
  const [x,,z]=camera.target;
  const eye=[x,Math.max(inspectionAltitude(),surfaceAt(x,z)+flightClearance),z];
  if(inHall())clampHallEye(eye);
  showInspectionHeight(eye[1]);
  return atmosphericFrame(eye,camera.yaw,camera.pitch);
 }
 const cp=Math.cos(camera.pitch);
 const direction=[Math.sin(camera.yaw)*cp,Math.sin(camera.pitch),Math.cos(camera.yaw)*cp];
 const eye=math.add(camera.target,math.scale(direction,camera.distance));
 const ground=state.scene==='biomes'?activeBiome:state.scene==='shore'?watershed:null;
 eye[1]=Math.max(ground?ground.height(eye[0],eye[2])+.46:.3,eye[1]);
 if(inHall())clampHallEye(eye);
 return projectedFrame(eye,math.look(eye,camera.target));
}
function clampHallEye(eye){
 eye[0]=Math.max(-hallBounds[0],Math.min(hallBounds[0],eye[0]));
 eye[1]=Math.max(flightClearance,Math.min(hallCeiling,eye[1]));
 eye[2]=Math.max(-hallBounds[1],Math.min(hallBounds[1],eye[2]));
}
function setQuality(name){state.quality=name;$('quality').value=name;if(state.ready){drawAnchor=null;resizeShadow();resize();}}
function drawGroup(g){gl.bindVertexArray(g.mesh.vao);gl.drawElementsInstanced(gl.TRIANGLES,g.mesh.count,gl.UNSIGNED_INT,0,g.instances);}
function drawGroups(){for(const g of groups)drawGroup(g);}
function uploadHallBatch(id,data,castsShadow){
 const mesh=meshes.get(id);
 gl.bindBuffer(gl.ARRAY_BUFFER,mesh.instances);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);
 return {mesh,instances:data.length/24,castsShadow};
}
function hallDrawBatches(){
 const {body,effects}=hallTrialFrame(hallTrial,sceneData.hallActorMaterials);
 const batches=[uploadHallBatch('hall-trial-body',body,true)];
 if(hallTrial.references)batches.push(hallReferenceBatch);
 if(effects.length)batches.push(uploadHallBatch('hall-trial-ring',effects,false));
 return batches;
}
function drawWater(c){
 const mesh=meshes.get('shore-water'),p=programs.water;
 gl.bindFramebuffer(gl.FRAMEBUFFER,waterFbo);gl.clear(gl.DEPTH_BUFFER_BIT);
 gl.disable(gl.CULL_FACE);gl.useProgram(p.id);um(p,'uVP',c.vp);
 setWaterUniforms(p);gl.bindVertexArray(mesh.vao);gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_INT,0);
}
function setWaterUniforms(p){
 ui(p,'uWaterMode',waterModes.indexOf(state.waterMode));
 uf(p,'uWaveStrength',state.waveStrength);uf(p,'uWaterTime',state.waveTime);uf(p,'uFlowTime',state.time);
}
function drawGlass(c){
 if(!glassGroup)return;
 const p=programs.glass;gl.useProgram(p.id);
 skyUniforms(p,c);um(p,'uVP',c.vp);uv(p,'uEye',c.eye);uf(p,'uExposure',1);
 bind(cloudTexture||visibilityTexture,13);ui(p,'uCloudMap',13);ui(p,'uCloudCached',cloudReuse&&cloudAmount>0);
 bind(targets[3],2);ui(p,'uOpaqueDepth',2);gl.uniform2f(loc(p,'uDepthRange'),...c.depthRange);
 gl.enable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 drawGroup(glassGroup);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
}
function drawWeather(c,waterVisible){
 if(state.underwater)return;
 const aboveGround=skyView||flight?c.eye[1]-surfaceAt(c.eye[0],c.eye[2]):0;
 const proximity=Math.min(1,Math.max(0,(60-aboveGround)/35));
 if(proximity===0)return;
 const kinds=[];
 const rate=climate.precipitation;
 const count=Math.round((state.weather==='rain'?146:118)*rate*proximity);
 if(count>0)kinds.push([state.weather==='rain'?1:2,count]);
 if(climate.fall&&state.scene!=='building'&&!(state.scene==='biomes'&&state.biome!=='forest'))kinds.push([3,39]);
 if(!kinds.length)return;
 const p=programs.weather;gl.useProgram(p.id);um(p,'uVP',c.vp);uv(p,'uCameraEye',c.eye);
 uf(p,'uTime',state.time);uf(p,'uWind',climate.wind);uf(p,'uScreenHeight',canvas.height);
 const origin=state.scene==='biomes'?[camera.target[0],camera.target[1],camera.target[2]]:
  [5+(state.scene==='shore'&&state.waterMode!=='lake'?2.8:0),2,-10.6+(state.scene==='shore'&&state.waterMode==='falls'?8:0)];
 uv(p,'uLeafOrigin',origin);bind(targets[3],2);ui(p,'uOpaqueDepth',2);
 ui(p,'uWeatherWater',waterVisible);
 if(waterVisible){bind(waterDepth,4);ui(p,'uWaterDepth',4);}
 gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.bindVertexArray(emptyVAO);
 for(const [kind,count] of kinds){ui(p,'uWeatherKind',kind);gl.drawArrays(gl.POINTS,0,count);}
 gl.disable(gl.BLEND);
}
function worldJson(){return JSON.stringify({...world,climate:{season:state.season,weather:state.weather,cloudAmount}});}
function saveWorld(){try{localStorage.setItem('pleiade-world-v1',worldJson());}catch{toast('No se pudo guardar en este navegador. Exporta el mundo.');}}
function importWorldText(text){try{applyWorld(JSON.parse(text));toast('Mundo y reloj restaurados.');}catch(e){toast(e.message);}}
function uploadStars(){if(starTexture)gl.deleteTexture(starTexture);starTexture=texture(512,256,gl.RGBA32F,gl.RGBA,gl.FLOAT,starAtlas(world),true);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);}
function syncSkyUI(){$('world-seed').value=world.seed;$('sky-hour').value=(world.elapsedDays%1)*24;$('sky-clock').textContent='Día '+Math.floor(world.elapsedDays)+' · '+((world.elapsedDays%1)*24).toFixed(1)+' h';}
const radiusControls=[['star-radius','starRadiusDegrees'],['satellite-radius','satelliteRadiusDegrees']];
const radiusLabel=(id,degrees)=>{$(id+'-label').textContent=degrees.toFixed(2)+'°';};
function syncCelestialControls(){
 for(const [id,key] of radiusControls){$(id).value=world[key];radiusLabel(id,world[key]);}
 $('moon-period').value=world.moonPeriod;
 $('moon-inclination').value=world.moonInclinationDegrees??'';
 $('satellite-distance').value=world.satelliteDistanceRadii??'';
 $('planet-radius').value=world.planetRadiusMeters??'';
 if(!canOrbit())endOrbit();
 syncOrbitUI();
}
function restoreWorldSettings(w){
 const {climate:settings,...sky}=validateWorld(w);
 const anchor=readFlightAnchor(sky.flightAnchor);
 if(flight)fitFlightAltitude(anchor,flightCeiling(sky,anchor));
 if(orbit)orbit.previousFlight=null;
 flightAnchor=anchor;
 world=sky;
 if(settings){
  cloudAmount=settings.cloudAmount;
  setClimate(settings.season,settings.weather,false);
 }
}
function applyWorld(w){restoreWorldSettings(w);if(state.scene==='biomes')regenerateBiome();if(watershed)regenerateShore();uploadStars();cloudKey='';shadowDirty=true;syncSkyUI();syncCelestialControls();syncInspectionAltitude();saveWorld();}
function skyUniforms(p,c,observer=c.eye){
 ui(p,'uOrbitView',Number(orbit!==null));
 ui(p,'uFarOrbit',Number(Boolean(orbit?.outer&&orbit.altitude>Math.floor(regularOrbitAltitudeRadii*world.planetRadiusMeters))));
 uf(p,'uSkyPixelAngle',2*Math.tan(opticalFov*Math.PI/360)/canvas.height);
 uf(p,'uWorldSeed',world.seed%65536);uf(p,'uCloudAmount',cloudAmount);
 uf(p,'uCloudTime',state.time);uv(p,'uSkyObserver',observer);
 uv(p,'uSunDirection',skyFrame.sun);uv(p,'uMoonDirection',c.moon?.direction??skyFrame.moon);
 uf(p,'uSunRadius',world.starRadiusDegrees*Math.PI/180);uf(p,'uMoonRadius',c.moon?.radius??world.satelliteRadiusDegrees*Math.PI/180);
 uv(p,'uMoonBodyPole',c.moon?skyFrame.moonPole:noMoonPole);
 if(c.moon)uv(p,'uMoonBodyPrime',math.scale(skyFrame.moon,-1));
 gl.uniform2f(loc(p,'uMoonShadowRadii'),...(c.moonShadow??noEclipse));
 gl.uniform2f(loc(p,'uPlanetShadowRadii'),...(c.planetShadow??noEclipse));
 uf(p,'uPlanetRadiusMeters',world.planetRadiusMeters??0);
 uv(p,'uLightColor',surfaceLightColor);uf(p,'uSkyAmbient',surfaceAmbient);
 uv(p,'uCloudLightColor',skyFrame.lightColor);uf(p,'uCloudAmbient',skyFrame.ambient);
 uv(p,'uSkyLightDirection',skyFrame.light);uv(p,'lightDirection',skyFrame.light);
 uf(p,'uDaylight',skyFrame.daylight);uf(p,'uStarAngle',skyFrame.phase);uf(p,'uLatitude',skyFrame.latitude);
 bind(starTexture,12);ui(p,'uStars',12);
}
function updateCloudCache(c){
 if(cloudAmount<=0||!cloudReuse)return;
 const width={eco:128,balanced:256,detail:384}[state.quality];
 if(width!==cloudWidth){if(cloudTexture)gl.deleteTexture(cloudTexture);cloudWidth=width;cloudTexture=texture(width,width/2,state.hdr?gl.RGBA16F:gl.RGBA8,gl.RGBA,state.hdr?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);if(!cloudFbo)cloudFbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,cloudFbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,cloudTexture,0);gl.drawBuffers([gl.COLOR_ATTACHMENT0]);checkFbo('de nubes');cloudKey='';}
 // A flown camera can move every frame. Snap the panorama origin while keeping the scene camera continuous.
 const cell=[4,12,4];
 const observer=flight?c.eye.map((position,i)=>Math.round(position/cell[i])*cell[i]):c.eye;
 // A running sky uses the same four updates per second as weather animation.
 const skyTime=skyRunning&&!state.paused?null:Math.floor(world.elapsedDays*world.daySeconds*4);
 const key=JSON.stringify([world.seed,world.moonPhase,world.moonPeriod,world.moonInclinationDegrees??null,world.latitude,world.planetRadiusMeters??0,cloudAmount,world.daySeconds,skyTime,Math.floor(state.time*4)]);
 if(key===cloudKey){
  if(observer.every((value,i)=>value===cloudOrigin[i]))return;
  if(flight&&state.time-cloudBuiltAt<.12)return;
 }
 // The cloud pass never samples its own target.
 bind(visibilityTexture,13);gl.bindFramebuffer(gl.FRAMEBUFFER,cloudFbo);gl.viewport(0,0,width,width/2);gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);gl.useProgram(programs.cloud.id);skyUniforms(programs.cloud,c,observer);gl.bindVertexArray(emptyVAO);gl.drawArrays(gl.TRIANGLES,0,3);cloudKey=key;cloudOrigin=observer;cloudBuiltAt=state.time;cloudBuilds++;
}
function clearSceneTarget(){
 gl.bindFramebuffer(gl.FRAMEBUFFER,sceneFbo);
 gl.viewport(0,0,canvas.width,canvas.height);
 gl.clearColor(0,0,0,1);
 gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
}
function drawComposite(c,waterVisible){
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);
 gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
 const p=programs.composite;
 gl.useProgram(p.id);skyUniforms(p,c);
 bind(orbit?visibilityTexture:cloudTexture||visibilityTexture,13);
 ui(p,'uCloudMap',13);ui(p,'uCloudCached',!orbit&&cloudReuse&&cloudAmount>0);
 for(let i=0;i<4;i++)bind(targets[[0,1,3,2][i]],i);
 bind(waterDepth,4);ui(p,'uWaterDepth',4);
 ui(p,'uWater',waterVisible);ui(p,'uWaterSSR',!orbit&&state.ssr&&state.water);
 ui(p,'uUnderwater',!orbit&&state.underwater&&state.water);
 ui(p,'uContact',!orbit&&state.hdr&&state.contact);
 if(!orbit){
  setWaterUniforms(p);ui(p,'uContactCount',waterContacts.length/3);
  if(waterContacts.length)gl.uniform3fv(loc(p,'uWaterContacts[0]'),waterContacts);
  if(state.water&&state.waterMode!=='lake')gl.uniform3fv(loc(p,'uDrift[0]'),driftSamples(state.waterMode,state.time));
 }
 uf(p,'uExposure',1);uf(p,'uTurbidity',turbidity);ui(p,'uAA',1);
 uv(p,'uCameraEye',c.eye);uv(p,'uCameraRight',c.right);uv(p,'uCameraUp',c.up);uv(p,'uCameraForward',c.forward);
 gl.uniform2f(loc(p,'uProjectionScale'),c.p[0],c.p[5]);gl.uniform2f(loc(p,'uDepthRange'),...c.depthRange);
 gl.bindVertexArray(emptyVAO);gl.drawArrays(gl.TRIANGLES,0,3);
}
function finishFrame(){
 state.frames++;
 if(state.frames<4||params.has('test')){let error=gl.getError();if(error!==gl.NO_ERROR)throw Error('Error gráfico WebGL '+error);}
 if(capturePending){capturePending=false;canvas.toBlob(b=>{if(b)download(b,'Pleiade-tablet-'+state.scene+'.png');else toast('El navegador no ha podido guardar la imagen.');});}
}
function render(){if(!state.ready||gl.isContextLost())return;
 resize();skyFrame=celestialFrame(world);
 if(orbit){
  surfaceLightColor=skyFrame.lightColor;surfaceAmbient=skyFrame.ambient;
  gl.disable(gl.BLEND);
  clearSceneTarget();drawComposite(cameraFrame(),false);finishFrame();
  return;
 }
 climate=climateAt(state.season,state.weather,world.elapsedDays,cloudAmount);
 const precipitation=Math.round(climate.precipitation*100)+' %';
 if($('precipitation-label').textContent!==precipitation)$('precipitation-label').textContent=precipitation;
 const density=Math.round(climate.leaves*16);
 if(density!==leafStep){leafStep=density;drawAnchor=null;layoutRevision++;}
 const groundTransmission=cloudTransmission(world,skyFrame.light,cloudAmount,undefined,state.time);
 surfaceLightColor=skyFrame.lightColor.map(x=>x*groundTransmission);
 const hall=inHall();
 surfaceAmbient=skyFrame.ambient*(.5+.5*groundTransmission)*(hall?.63+.31*skyFrame.daylight:1);
 const range=hall?40:state.scene==='biomes'?64:state.scene==='building'?12:32;
 const lightTarget=hall?[0,8,0]:[0,0,0];
 lightVP=math.mul(math.ortho(-range,range,-range,range,.1,200),math.look(math.add(lightTarget,math.scale(skyFrame.light,100)),lightTarget));
 const c=cameraFrame();uploadSceneMeshes(c);updateCloudCache(c);gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.disable(gl.BLEND);
 const hallBatches=hall?hallDrawBatches():[];
 const trialStep=Math.floor(hallTrial.clock*12);
 if(hall&&trialStep!==hallShadowStep){hallShadowStep=trialStep;shadowDirty=true;}
 const windStep=Math.floor(state.time*3);
 const windChanged=windCasters&&(windStep!==shadowWindStep||climate.wind!==shadowWind);
 if(state.shadows&&(shadowDirty||windChanged)){
  gl.bindFramebuffer(gl.FRAMEBUFFER,shadowFbo);gl.viewport(0,0,shadowSize,shadowSize);gl.clear(gl.DEPTH_BUFFER_BIT);
  const p=programs.shadow;gl.useProgram(p.id);um(p,'uVP',lightVP);uf(p,'uTime',state.time);uf(p,'uWind',climate.wind);
  gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(2,4);drawGroups();
  for(const batch of hallBatches)if(batch.castsShadow)drawGroup(batch);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  shadowDirty=false;shadowWindStep=windStep;shadowWind=climate.wind;
 }
 clearSceneTarget();const p=programs.material;gl.useProgram(p.id);skyUniforms(p,c);um(p,'uVP',c.vp);um(p,'uView',c.v);um(p,'uLightVP',lightVP);uv(p,'uEye',c.eye);uf(p,'uTime',state.time);uf(p,'uWind',climate.wind);uv(p,'uClimate',[climate.autumn,climate.frost,climate.wet]);uf(p,'uWetTime',state.waveTime);uf(p,'uWaveStrength',state.waveStrength);uf(p,'uFogDensity',c.fogDensity);uf(p,'uTerrainSeed',world.seed%65536);ui(p,'uShadows',state.shadows);ui(p,'uShadowSoft',state.shadowSoft);ui(p,'uNatural',1);ui(p,'uMaterials',state.materials);ui(p,'uWet',state.scene==='shore'&&state.water&&state.waterMode==='lake');ui(p,'uShoreWaterMode',state.scene==='shore'&&state.water?waterModes.indexOf(state.waterMode):-1);ui(p,'uVisibilityEnabled',0);bind(shadowTexture,0);bind(visibilityTexture,11);ui(p,'uShadow',0);materialTextures.forEach((t,i)=>bind(t,5+i));
 const localLightCount=hall&&$('hall-lights').checked?hallLights.length/4:0;
 ui(p,'uHallLightCount',localLightCount);
 if(localLightCount){
  gl.uniform4fv(loc(p,'uHallLights[0]'),hallLights);
  gl.uniform3fv(loc(p,'uHallLightColors[0]'),hallLightColors);
 }
 drawGroups();
 for(const batch of hallBatches)drawGroup(batch);
 const waterVisible=state.water&&state.scene==='shore';
 if(waterVisible)drawWater(c);
 drawComposite(c,waterVisible);drawGlass(c);drawWeather(c,waterVisible);finishFrame();
}
function tick(now){
 frameRequest=requestAnimationFrame(tick);
 if(!state.ready||document.hidden||state.paused){lastTime=0;return;}
 if(now-lastFrame<1000/30-.7)return;
 const dt=lastTime?Math.max(0,Math.min(.25,(now-lastTime)/1000)):0;
 lastTime=now;lastFrame=now;
 state.time+=dt;
 if(inHall())advanceHallTrial(hallTrial,dt);
 if(state.animation)state.waveTime+=dt;
 if(skyRunning){
  world.elapsedDays+=dt/world.daySeconds;shadowDirty=true;syncSkyUI();
  if(now-lastSaved>5000){saveWorld();lastSaved=now;}
 }
 try{advanceMovement(dt);render();}catch(e){fail(e);return;}
 statFrames++;
 if(now-statTime>=1000){state.fps=statFrames*1000/(now-statTime);$('fps').textContent=state.fps.toFixed(0)+' FPS';statFrames=0;statTime=now;}
}
function download(blob,name){
 if(window.PleiadeAndroid){
  const reader=new FileReader();
  reader.onload=()=>window.PleiadeAndroid.saveFile(name,blob.type,reader.result.split(',')[1]);
  reader.onerror=()=>toast('No se pudo preparar el archivo.');
  reader.readAsDataURL(blob);
  return;
 }
 const a=document.createElement('a'),url=URL.createObjectURL(blob);
 a.href=url;a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
 toast('Descarga solicitada: '+name);
}
function flightReport(){
 if(!flight)return null;
 const eye=flight.position.relativeTo(flightAnchor);
 return {eye,yaw:flight.yaw,pitch:flight.pitch,depthRange:flightLimits(eye[1]),...flight.position.toJSON()};
}
function orbitReport(){
 if(!orbit)return null;
 const {meridian,longitude,altitude,tracking}=orbit;
 const {eye}=orbitalPose();
 let position=null;
 try{position=flightAnchor.translated(eye).toJSON();}
 catch(error){if(!(error instanceof RangeError))throw error;}
 const look=tracking?orbitLookAt(math.scale(tracking.back,-1),tracking.right):orbit.look;
 const beyondPole=Math.abs(meridian)>polePitch;
 const latitude=beyondPole?Math.sign(meridian)*Math.PI-meridian:meridian;
 return {eye,position,altitude,longitude:wrapOrbitAngle(beyondPole?longitude+Math.PI:longitude),latitude,look:look&&{...look},...(tracking&&{followTarget:tracking.target}),...(orbit.moving&&{moving:true}),...(orbit.outer&&{outer:true,altitudeLimit:maxOrbitAltitude()})};
}
function report(){return {viewer:VERSION,desktopBase:'0.003.0.17',browser:navigator.userAgent,screen:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},render:{width:canvas.width,height:canvas.height,shadow:shadowSize,shadowDepthMiB:shadowSize*shadowSize*4/1048576,trianglesPerPass:orbit?0:submittedTriangles,needleBundles:orbit?0:needleBundles,foliageBundles:orbit?0:foliageBundles,shadowFilter:state.shadowSoft?'continuous-tent-9':'box-9',hdr:state.hdr},settings:{...state},glassPanes:glassGroup?.instances??0,shore:state.scene==='shore'?{mode:state.waterMode,width:watershed.area,contacts:waterContacts.length/3,bridge:shoreBridge?bridgeStyle:null}:null,climate:{...climate},detached:detached?.pieces.size??0,biome:state.scene==='biomes'?{seed:world.seed,plants:activeBiome.plants,rocks:activeBiome.rocks,trees:activeBiome.trees,understory:activeBiome.understory,tiles:activeBiome.terrain.pieces.length,vines:activeBiome.vines}:null,celestial:{seed:world.seed,elapsedDays:world.elapsedDays,daySeconds:world.daySeconds,running:skyRunning,cloudAmount,flightAltitude:inspectionAltitude(),flightCeiling:flightCeiling(),opticalFov,turbidity,planetRadiusMeters:world.planetRadiusMeters??null},camera,flight:flightReport(),orbit:orbitReport(),capabilities:{webgl:gl?gl.getParameter(gl.VERSION):null,maxTextureSize:gl?gl.getParameter(gl.MAX_TEXTURE_SIZE):null},cloudCache:{enabled:cloudReuse,width:cloudWidth,height:cloudWidth/2,updates:cloudBuilds,estimatedMiB:cloudWidth*cloudWidth/2*(state.hdr?8:4)/1048576},memoryPolicy:{budgetMiB:4096,kind:'design ceiling, not measured browser allocation'},note:'FPS de presentación del navegador; no es tiempo GPU ni un benchmark de la RTX.'};}
function adjustLook(yawDelta,pitchDelta){
 if(orbit){moveOrbit(yawDelta,pitchDelta);return;}
 const view=flight||camera;
 const atmospheric=flight!==null||skyView;
 const minPitch=atmospheric?-polePitch:.07,maxPitch=atmospheric?polePitch:1.4;
 view.yaw+=yawDelta;
 view.pitch=Math.max(minPitch,Math.min(maxPitch,view.pitch+pitchDelta));
}
function setupUI(){
 const refreshTrial=()=>{shadowDirty=true;if(state.ready&&state.paused&&inHall())render();};
 const syncHallPosition=()=>{
  $('hall-x').value=String(hallTrial.x);
  $('hall-z').value=String(hallTrial.z);
 };
 $('hall-motion').onchange=()=>{
  hallTrial.motion=$('hall-motion').value;hallTrial.clock=0;refreshTrial();
 };
 $('hall-play').onclick=()=>{
  hallTrial.playing=!hallTrial.playing;
  $('hall-play').textContent=hallTrial.playing?'Pausar':'Reproducir';
  $('hall-play').setAttribute('aria-pressed',String(hallTrial.playing));
 };
 $('hall-reset').onclick=()=>{hallTrial.clock=0;hallTrial.effect=null;refreshTrial();};
 $('hall-focus').onclick=()=>{
  if(!inHall())return;
  endFlight();clearPointerState();skyView=false;
  camera={target:[hallTrial.x,1.08,hallTrial.z],yaw:.38,pitch:.20,distance:7.6};
  refreshTrial();
 };
 $('hall-turn').oninput=()=>{hallTrial.yaw=Number($('hall-turn').value)*Math.PI/180;refreshTrial();};
 for(const axis of ['x','z']){
  const control=$('hall-'+axis);
  control.oninput=()=>{moveHallTrial(hallTrial,axis,Number(control.value));syncHallPosition();refreshTrial();};
 }
 $('hall-references').onchange=()=>{setHallReferences(hallTrial,$('hall-references').checked);syncHallPosition();refreshTrial();};
 $('hall-lights').onchange=refreshTrial;
 $('hall-target').onclick=()=>{activateHallEffect(hallTrial,'target');refreshTrial();};
 $('hall-area').onclick=()=>{activateHallEffect(hallTrial,'area');refreshTrial();};
 $('biome').onchange=()=>useBiome($('biome').value);
 $('water-mode').onchange=()=>setWaterMode($('water-mode').value);
 $('building-form').onchange=()=>setBuildingForm($('building-form').value);
 $('dive').onclick=()=>{if(state.scene==='shore'){
  endOrbit();
  endFlight();state.underwater=!state.underwater;skyView=false;
  $('dive').textContent=state.underwater?'Volver a la superficie':'Mirar bajo el agua';
 }};
 for(const id of ['season','weather'])$(id).onchange=()=>{setClimate($('season').value,$('weather').value);saveWorld();};
 $('impact').onclick=()=>{
  const branch=sceneData.shore.find(o=>o.section===5&&o.instance[12]>4&&o.instance[13]>2.0&&o.instance[14]>-8);
  if(branch){impact(branch.instance.slice(12,15),[1.35,.45,1.4]);}
 };
 $('restore-plant').onclick=()=>{detached=null;drawAnchor=null;layoutRevision++;};
 syncSkyUI();
 for(const [id,key] of radiusControls){
  const input=$(id);
  input.min=angularRadiusBounds.min;
  input.max=angularRadiusBounds.max;
  input.oninput=()=>{
   const degrees=Number(input.value);
   if(!Number.isFinite(degrees)||degrees<angularRadiusBounds.min||degrees>angularRadiusBounds.max)return;
   world[key]=degrees;radiusLabel(id,degrees);
  };
  input.onchange=saveWorld;
 }
 const moonPeriod=$('moon-period');
 moonPeriod.onchange=()=>{
  try{
   if(setMoonPeriod(world,Number(moonPeriod.value))){
    cloudKey='';shadowDirty=true;
    saveWorld();
   }
  }catch(error){toast(error.message);}
  moonPeriod.value=world.moonPeriod;
 };
 const moonInclination=$('moon-inclination');
 moonInclination.min=moonInclinationBounds.min;
 moonInclination.max=moonInclinationBounds.max;
 moonInclination.onchange=()=>{
  try{
   const degrees=moonInclination.validity?.badInput?NaN:moonInclination.value===''?undefined:Number(moonInclination.value);
   if(setMoonInclination(world,degrees)){
    cloudKey='';shadowDirty=true;
    saveWorld();
    if(state.paused)render();
   }
  }catch(error){toast(error.message);}
  moonInclination.value=world.moonInclinationDegrees??'';
 };
 const satelliteDistance=$('satellite-distance');
 satelliteDistance.min=satelliteDistanceBounds.min;
 satelliteDistance.max=satelliteDistanceBounds.max;
 satelliteDistance.onchange=()=>{
  try{
   const distance=satelliteDistance.validity?.badInput?NaN:satelliteDistance.value===''?undefined:Number(satelliteDistance.value);
   if(setSatelliteDistance(world,distance)){
    if(orbit)syncOrbitUI();
    saveWorld();
    if(state.paused&&orbit)render();
   }
  }catch(error){toast(error.message);}
  satelliteDistance.value=world.satelliteDistanceRadii??'';
 };
 const planetRadius=$('planet-radius');
 planetRadius.min=planetRadiusBounds.min;
 planetRadius.max=planetRadiusBounds.max;
 planetRadius.onchange=()=>{
  try{
   const radius=planetRadius.validity?.badInput?NaN:planetRadius.value===''?undefined:Number(planetRadius.value);
   if(setPlanetRadius(world,radius)){
    fitFlightAltitude();
    syncInspectionAltitude();
    if(!canOrbit())endOrbit();
    syncOrbitUI();
    saveWorld();
   }
  }catch(error){toast(error.message);}
  planetRadius.value=world.planetRadiusMeters??'';
 };
 syncCelestialControls();
 syncInspectionAltitude();
 $('turbidity').oninput=()=>{turbidity=Number($('turbidity').value);};
 $('cloud-reuse').onchange=()=>{cloudReuse=$('cloud-reuse').checked;};
 $('clouds').oninput=()=>{cloudAmount=Number($('clouds').value);};
 $('clouds').onchange=saveWorld;
 $('flight-altitude').oninput=()=>inspectAt(Number($('flight-altitude').value));
 const outerOrbit=$('orbit-outer');
 outerOrbit.onchange=()=>{
  if(!canExtendOrbit())return;
  orbit.outer=outerOrbit.checked;
  syncOrbitAltitude();
  if(state.paused)render();
 };
 const orbitAltitude=$('orbit-altitude');
 orbitAltitude.oninput=()=>{
  if(!orbit)return;
  const step=Number(orbitAltitude.value);
  if(!Number.isInteger(step)||step<0||step>orbitAltitudeSteps)return;
  const max=maxOrbitAltitude();
  const next=step===orbitAltitudeSteps?max:Math.round(planetaryCeiling*(max/planetaryCeiling)**(step/orbitAltitudeSteps));
  if(next===orbit.altitude)return;
  orbit.altitude=next;
  syncOrbitAltitude();
 };
 $('optical-fov').oninput=()=>setOpticalFov(Number($('optical-fov').value));
 $('look-sky').onclick=()=>{endOrbit();endFlight();skyView=!skyView;camera.pitch=.45;};
 $('sky-run').onchange=()=>{skyRunning=$('sky-run').checked;saveWorld();};
 $('sky-hour').oninput=()=>{world.elapsedDays=Math.floor(world.elapsedDays)+Number($('sky-hour').value)/24;cloudKey='';shadowDirty=true;syncSkyUI();};
 $('sky-hour').onchange=saveWorld;
 $('new-world').onclick=()=>{const seed=Number($('world-seed').value);if(!Number.isInteger(seed)||seed<0||seed>4294967295){toast('Usa una semilla entera entre 0 y 4294967295.');return;}applyWorld(generateWorld(seed));toast('Cielo generado. Exporta cada mundo que quieras conservar.');};
 $('export-world').onclick=()=>download(new Blob([worldJson()],{type:'application/json'}),'Pleiade-mundo-'+world.seed+'.json');
 const worldPicker=$('import-world');
 if(window.PleiadeAndroid){worldPicker.onclick=e=>{e.preventDefault();window.PleiadeAndroid.openWorld();};}
 else{worldPicker.onchange=async()=>{const file=worldPicker.files[0];if(!file)return;try{if(file.size>1000000)throw Error('Archivo demasiado grande.');importWorldText(await file.text());}catch(e){toast(e.message);}finally{worldPicker.value='';}};}
 window.addEventListener('pagehide',saveWorld);

 const panel=open=>{if(open)clearMotionInputs();$('panel').hidden=!open;$('settings').setAttribute('aria-expanded',open);};$('settings').onclick=()=>panel($('panel').hidden);$('close-panel').onclick=()=>panel(false);
 $('bridge-view').onclick=focusRiverBridge;
 $('bridge-style').onchange=()=>{
  const style=$('bridge-style').value;
  if(!state.ready||state.scene!=='shore'||state.waterMode==='lake'||!bridgeStyles.includes(style)||style===bridgeStyle)return;
  bridgeStyle=style;
  regenerateBridge();
  if(shoreBridge)focusRiverBridge();
  else toast('Este diseño necesita un tramo de cauce con orillas más altas.');
 };
 $('reset').onclick=()=>{if(orbit)centerOrbit();else resetCamera();};
 $('plus').onclick=()=>zoomView(.83);$('minus').onclick=()=>zoomView(1.2);
 $('height').onclick=()=>{camera.pitch=camera.pitch>.65?.28:.95;camera.distance=camera.pitch>.65?28:15;};
 document.querySelectorAll('[data-scene]').forEach(b=>b.onclick=()=>{
  if(!state.ready)return;
  const scene=b.dataset.scene;
  if(scene==='hall'){
   setBuildingForm('hall');
   if(inHall())$('hall-controls').open=true;
  }else if(scene==='building'&&state.buildingForm==='hall')setBuildingForm(lastBuildingForm);
  else useScene(scene);
 });
 for(const name of ['materials','shadows','shadowSoft','water','ssr','contact','animation'])$(name).onchange=()=>{state[name]=$(name).checked;};
 $('waves').onchange=()=>{state.waveStrength=Number($('waves').value);};
 $('quality').onchange=()=>setQuality($('quality').value);
 $('capture').onclick=()=>{if(!state.ready){toast('La escena aún no está disponible.');return;}capturePending=true;if(state.paused)render();};$('report').onclick=()=>download(new Blob([JSON.stringify(report(),null,2)],{type:'application/json'}),'Pleiade-tablet-informe.json');
 $('fly').onclick=()=>{
  panel(false);
  if(flight)endFlight(true);
  else{
   beginFlight();
   if(flight)canvas.focus?.({preventScroll:true});
  }
 };
 const returnFromOrbit=()=>{
  endOrbit(true);
  if(flight){panel(false);canvas.focus?.({preventScroll:true});}
 };
 $('orbit-view').onclick=()=>{
  if(orbit){returnFromOrbit();return;}
  beginOrbit();
  if(orbit){panel(false);canvas.focus?.({preventScroll:true});}
 };
 $('orbit-look').onclick=()=>{
  if(!orbit)return;
  clearPointerState();
  stopOrbitTracking();
  orbit.look=orbit.look?null:{yaw:0,pitch:0};
  if(!orbit.look)orbit.navigation=null;
  orbit.moving=false;
  syncOrbitUI();
  canvas.focus?.({preventScroll:true});
 };
 $('orbit-move').onclick=()=>{
  if(!orbit?.look)return;
  clearPointerState();
  orbit.moving=!orbit.moving;
  syncOrbitUI();
  canvas.focus?.({preventScroll:true});
 };
 const followOrbit=$('orbit-follow');
 followOrbit.onchange=()=>{if(orbit&&!followOrbit.checked)stopOrbitTracking();};
 const focusOrbitTarget=target=>{
  if(!orbit)return;
  clearPointerState();
  if(target==='planet'){
   const {back,right}=orbitalFrameAxes();
   orbit.look={yaw:0,pitch:0};
   orbit.tracking=followOrbit.checked?{target,back,right,up:math.cross(back,right)}:null;
  }else{
   const frame=celestialFrame(world);
   const {eye,back,right}=orbitalPose();
   const moon=target==='moon'?orbitalSatellite(world,frame.moon,eye):null;
   const direction=moon?.direction??frame[target];
   const look=orbitLookAt(direction);
   if(followOrbit.checked){
    const screen=orbitalLookAxes(look,back,right,math.cross(back,right));
    if(moon)orbit.tracking={...screen,target,transported:true};
    else{
     const reference=celestialLookAxes(direction);
     const roll=Math.atan2(math.dot(screen.right,reference.up),math.dot(screen.right,reference.right));
     orbit.tracking={...celestialLookAxes(direction,roll),target,roll};
    }
   }
   orbit.look=look;
  }
  syncOrbitUI();
  panel(false);
  canvas.focus?.({preventScroll:true});
  if(state.paused)render();
 };
 $('orbit-planet').onclick=()=>focusOrbitTarget('planet');
 $('orbit-star').onclick=()=>focusOrbitTarget('sun');
 $('orbit-moon').onclick=()=>focusOrbitTarget('moon');
 $('flight-return').onclick=()=>endFlight(true);
 const movement={KeyW:'forward',KeyS:'back',KeyA:'left',KeyD:'right',KeyE:'rise',KeyQ:'sink'};
 window.addEventListener('keydown',event=>{
  if(event.code==='Escape'){
   if(event.repeat)return;
   if(orbit)returnFromOrbit();
   else if(flight)endFlight(true);
   return;
  }
  if(!flight&&!orbit)return;
  if(!$('panel').hidden||event.target?.matches?.('input,select,textarea,[contenteditable]'))return;
  const command=movement[event.code];
  if(!command)return;
  if(orbit&&(command!=='rise'&&command!=='sink'||event.repeat&&!motionKeys.has(command)))return;
  event.preventDefault();motionKeys.add(command);
 });
 window.addEventListener('keyup',event=>motionKeys.delete(movement[event.code]));
 const bindMotionButton=(button,command,active)=>{
  button.onpointerdown=event=>{
   if(!active()||event.button!==0)return;
   button.setPointerCapture(event.pointerId);motionButtons.set(event.pointerId,command);
  };
  const release=event=>motionButtons.delete(event.pointerId);
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=release;
 };
 for(const command of flightCommands)bindMotionButton($('fly-'+command),command,()=>flight);
 for(const [command,seconds] of [['rise',.125],['sink',-.125]]){
  const button=$('orbit-'+command);
  const active=()=>orbit&&$('panel').hidden;
  bindMotionButton(button,command,active);
  button.onclick=event=>{if(active()&&event.detail===0)shiftOrbitAltitude(seconds);};
 }
 const snapshot=()=>{let p=[...pointers.values()];return p.length>1?{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),n:p.length}:p.length?{...p[0],n:1}:null;};
 canvas.onpointerdown=e=>{if(!state.ready)return;canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});gesture=snapshot();};
 canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const next=snapshot(),previous=gesture;
  gesture=next;
  if(!previous||next.n!==previous.n)return;
  const dx=next.x-previous.x,dy=next.y-previous.y;
  if(next.n===1){
   adjustLook(-dx*.006,dy*.006);
   return;
  }
  if(flight)return;
  const inspection=skyView&&!state.underwater;
  const span=Math.max(5,next.d);
  if(orbit||inspection){
   // Consecutive events for a two-finger pan can temporarily change the span.
   const lens=previous.lens?.appliedFov===opticalFov?previous.lens:{fov:opticalFov,span:Math.max(5,previous.d)};
   setOpticalFov(scaledFov(lens.fov,lens.span/span));
   lens.appliedFov=opticalFov;
   next.lens=lens;
  }else{
   zoomView(previous.d/span);
  }
  if(orbit){
   if(!orbit.look)moveOrbit(-dx*.006,dy*.006);
   return;
  }
  const c=cameraFrame(),speed=camera.distance*.0015;
  const panForward=inspection?[Math.sin(camera.yaw),0,Math.cos(camera.yaw)]:[c.forward[0],0,c.forward[2]];
  camera.target=math.add(camera.target,math.add(math.scale(c.right,-dx*speed),math.scale(panForward,dy*speed)));
  const edge=state.scene==='biomes'?43:state.scene==='shore'?38:15;
  camera.target[0]=Math.max(-edge,Math.min(edge,camera.target[0]));camera.target[2]=Math.max(-edge,Math.min(edge,camera.target[2]));
  if(state.scene==='biomes')camera.target[1]=activeBiome.height(camera.target[0],camera.target[2])+1;
  else if(state.scene==='shore')camera.target[1]=Math.max(.5,watershed.height(camera.target[0],camera.target[2])+.70);
 };
 const release=e=>{pointers.delete(e.pointerId);gesture=snapshot();};canvas.onpointerup=release;canvas.onpointercancel=release;canvas.onlostpointercapture=release;window.addEventListener('blur',clearPointerState);canvas.addEventListener('wheel',e=>{e.preventDefault();zoomView(Math.exp(e.deltaY*.001));},{passive:false});
 canvas.addEventListener('keydown',e=>{
  switch(e.key){
   case 'ArrowLeft':adjustLook(.1,0);break;
   case 'ArrowRight':adjustLook(-.1,0);break;
   case 'ArrowUp':adjustLook(0,.1);break;
   case 'ArrowDown':adjustLook(0,-.1);break;
   default:return;
  }
  e.preventDefault();
 });
 document.addEventListener('visibilitychange',()=>{clearPointerState();lastTime=0;lastFrame=0;statTime=performance.now();statFrames=0;$('state').textContent=document.hidden?'En pausa':'Local';});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();state.ready=false;state.errors.push('WebGL context lost');cancelAnimationFrame(frameRequest);$('status').hidden=false;$('status').querySelector('h2').textContent='La GPU ha pausado el visor';$('load-status').textContent='El navegador ha liberado la escena. Puedes recargar para continuar.';$('status').querySelector('.loader').hidden=true;$('retry').hidden=false;$('state').textContent='Pausado';});
 canvas.addEventListener('webglcontextrestored',()=>location.reload());
}
async function start(){setupUI();$('quality').value=state.quality;gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'low-power',preserveDrawingBuffer:false});if(!gl)throw Error(window.PleiadeAndroid?'WebGL 2 no está disponible. Comprueba si hay una actualización de Android System WebView.':'WebGL 2 no está disponible. Actualiza Brave o prueba Chrome; no necesitas desactivar las protecciones globales.');state.hdr=!!gl.getExtension('EXT_color_buffer_float');if(params.has('ldr'))state.hdr=false;
 $('format-note').textContent=state.hdr?'Iluminación HDR disponible.':'Modo compatible sin HDR: los brillos están limitados y el contacto ambiental se desactiva.';if(!state.hdr){$('contact').disabled=true;}
 $('load-status').textContent='Cargando materiales y geometría de Pléiade…';
 const data=await Promise.all([fetchData('assets/shaders.json'),fetchData('assets/scene.json'),fetchData('assets/manifest.json')]);let shaders=data[0];sceneData=data[1];manifest=data[2];programs.material=program(shaders.geometry,shaders.material);programs.shadow=program(shaders.geometry,shaders.shadow);programs.composite=program(shaders.fullscreen,shaders.composite);programs.cloud=program(shaders.fullscreen,shaders.cloud);
 programs.water=program(shaders.waterVertex,shaders.depthOnly);programs.glass=program(shaders.geometry,shaders.glass);
 programs.weather=program(shaders.weatherVertex,shaders.weather);
 const populations=[sceneData.shore,sceneData.building,...Object.values(sceneData.buildingForms),sceneData.snowCabin,...Object.values(sceneData.plants)];
 const needed=new Set(populations.flat().filter(o=>o.visible!==false).map(o=>o.mesh));needed.add(sceneData.meshIds.rock);needed.add(sceneData.meshIds.vine);needed.add(sceneData.meshIds.box);
 for(const mesh of sceneData.meshes)if(needed.has(mesh.id)){
  if(mesh.far!==undefined)needed.add(mesh.far);
  if(mesh.mid!==undefined)needed.add(mesh.mid);
 }
 const meshLoads=sceneData.meshes.filter(m=>needed.has(m.id)).map(mesh=>loadMesh(mesh));
 if(sceneData.buildingForms.hall){
  const actor=sceneData.meshes.find(mesh=>mesh.id===sceneData.meshIds.actorRounded);
  if(!actor)throw Error('El paquete de la Sala no incluye la malla de la figura.');
  meshLoads.push(loadMesh(actor,'hall-trial-body'));
 }
 await Promise.all(meshLoads);
 if(sceneData.buildingForms.hall){
  const {vertices,indices,stride}=bridgeBoxGeometry;
  makeMesh({id:'hall-trial-references',indices:indices.length},vertices,indices,stride*4);
  const referenceMesh=meshes.get('hall-trial-references');
  gl.bindBuffer(gl.ARRAY_BUFFER,referenceMesh.instances);
  gl.bufferData(gl.ARRAY_BUFFER,hallReferenceInstances,gl.STATIC_DRAW);
  hallReferenceBatch={mesh:referenceMesh,instances:hallReferenceInstances.length/24,castsShadow:true};
  const ring=hallRingMesh();
  makeMesh({id:'hall-trial-ring',indices:ring.indices.length},ring.vertices,ring.indices,32);
  const lights=(sceneData.hallLights??[]).slice(0,8);
  hallLights=new Float32Array(lights.flatMap(({position,radius})=>[...position,radius]));
  hallLightColors=new Float32Array(lights.flatMap(({color,intensity})=>color.map(value=>value*intensity)));
 }
 addWoodLOD(sceneData.meshIds.wood,'wood-far',.288);
 addWoodLOD(sceneData.meshIds.branch,'branch-far',.021);
 const layerInfo=await fetchData('assets/surfaces.json');
 const layerData=await Promise.all(['color','normal'].map(kind=>fetchData(`assets/surfaces-${kind}.rgba`,'buffer')));
 layerData.forEach((bytes,index)=>{
  const width=layerInfo.size,layers=layerInfo.layers.length,target=gl.TEXTURE_2D_ARRAY;
  if(bytes.byteLength!==width*width*layers*4)throw Error('El paquete de superficies está incompleto.');
  const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+14+index);gl.bindTexture(target,t);
  gl.texImage3D(target,0,index?gl.RGBA8:gl.SRGB8_ALPHA8,width,width,layers,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(bytes));
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.generateMipmap(target);
 });
 for(const p of [programs.material,programs.shadow]){
  gl.useProgram(p.id);ui(p,'uSurfaceColor',14);ui(p,'uSurfaceNormal',15);ui(p,'uSurfaceMaps',1);
 }
 for(const name of ['ground','bark','rock']){let bytes=new Uint8Array(await fetchData('assets/'+name+'.rgba','buffer'));for(let i=0;i<2;i++){let t=texture(512,512,i===0?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,bytes.subarray(i*512*512*4,(i+1)*512*512*4),true);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);materialTextures.push(t);}}
 gl.useProgram(programs.material.id);['uGroundColor','uGroundNormal','uBarkColor','uBarkNormal','uRockColor','uRockNormal'].forEach((name,i)=>ui(programs.material,name,5+i));ui(programs.material,'uVisibility',11);visibilityTexture=texture(1,1,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));bind(visibilityTexture,11);
 gl.useProgram(programs.composite.id);['uDirect','uAmbient','uDepth','uNormal'].forEach((n,i)=>ui(programs.composite,n,i));emptyVAO=gl.createVertexArray();sceneFbo=gl.createFramebuffer();shadowFbo=gl.createFramebuffer();waterFbo=gl.createFramebuffer();resizeShadow();resize();uploadStars();if(params.has('hall')&&sceneData.buildingForms.hall)setBuildingForm('hall');else useScene('shore');state.ready=true;render();$('status').hidden=true;$('state').textContent='Local';statTime=performance.now();frameRequest=requestAnimationFrame(tick);
 window.pleiade={state,report,render,gl,useScene,useBiome,setWaterMode,setBuildingForm,setClimate,impact,applyWorld,importWorldText,get world(){return world;},setAtmosphere({clouds=0,altitude=2,fov=62,reuse=true}={}){cloudReuse=reuse;cloudAmount=Math.max(0,Math.min(1,clouds));inspectAt(altitude);setOpticalFov(fov);},get camera(){return camera;},get hallTrial(){return inHall()?{...hallTrial,effect:hallTrial.effect&&{...hallTrial.effect}}:null;},setQuality,setTime(t){state.paused=true;state.time=state.waveTime=t;render();},readPixels(){render();const p=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,p);return p;}};
 if(params.has('test'))import('./test.js').then(m=>m.run(window.pleiade)).catch(fail);
}
start().catch(fail);
