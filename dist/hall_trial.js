const cycleByMotion={reposo:0,marcha:1.55,carrera:2.55};
const emission=[.22,.72,1.0,.72];
const areaEmission=[.43,1.0,.38,.72];
const references=[
    {position:[-2.2,.46,-1.7],size:[1.2,.92,1.2],material:[.40,.30,.21,.72]},
    {position:[2.4,.95,-2.8],size:[1.15,1.9,1.15],material:[.42,.43,.45,.72]},
];
const positionLimits={x:9,z:12};
const positionScale=10; // the sliders use a tenth of a metre per step
const contactEpsilon=1e-9;
// Encloses the farthest toe in a running stride at every heading.
export const hallTrialContactRadius=.65;
// Keep the eye inside the 0.90 m walls and below the transverse beams.
export const hallBounds=[15.45,25.45];
export const hallCeiling=11.55;

export function createHallTrial(){
    return {motion:'reposo',playing:false,clock:0,yaw:0,x:0,z:0,effect:null,references:true};
}

function otherAxis(axis){return axis==='x'?'z':'x';}

function contactRange(reference,axis,acrossPosition){
    const along=axis==='x'?0:2,across=2-along;
    const {position,size}=reference,radius=hallTrialContactRadius;
    const gap=Math.max(0,Math.abs(acrossPosition-position[across])-size[across]/2);
    if(gap>=radius-contactEpsilon)return null;
    const reach=size[along]/2+Math.sqrt(radius*radius-gap*gap);
    return [position[along]-reach,position[along]+reach];
}

function gridOutside(edge,lowerSide){
    return (lowerSide?Math.floor((edge+contactEpsilon)*positionScale):
        Math.ceil((edge-contactEpsilon)*positionScale))/positionScale;
}

export function moveHallTrial(trial,axis,value){
    if(!Object.hasOwn(positionLimits,axis)||!Number.isFinite(value))return;
    const limit=positionLimits[axis],start=trial[axis];
    let end=Math.round(Math.max(-limit,Math.min(limit,value))*positionScale)/positionScale;
    if(trial.references&&start!==end){
        const increasing=end>start,across=trial[otherAxis(axis)];
        for(const reference of references){
            const range=contactRange(reference,axis,across);
            if(!range)continue;
            const edge=range[increasing?0:1];
            if(increasing?start<=edge+contactEpsilon&&end>edge+contactEpsilon:
                start>=edge-contactEpsilon&&end<edge-contactEpsilon)end=gridOutside(edge,increasing);
        }
    }
    trial[axis]=end;
}

export function setHallReferences(trial,visible){
    trial.references=visible;
    if(!visible)return;
    const contains=(position,reference)=>{
        const range=contactRange(reference,'x',position.z);
        return range&&position.x>range[0]+contactEpsilon&&position.x<range[1]-contactEpsilon;
    };
    const overlap=references.find(reference=>contains(trial,reference));
    if(!overlap)return;
    // The hidden props can be restored around the model. Prefer the closest
    // safe slider step along a single axis, keeping the other axis unchanged.
    let position={x:0,z:0},distance=Infinity;
    for(const axis of ['x','z']){
        const [lo,hi]=contactRange(overlap,axis,trial[otherAxis(axis)]);
        for(const value of [gridOutside(lo,true),gridOutside(hi,false)]){
            const candidate={x:trial.x,z:trial.z,[axis]:value};
            const travel=Math.abs(value-trial[axis]);
            if(Math.abs(value)<=positionLimits[axis]&&travel<distance&&!references.some(reference=>contains(candidate,reference))){
                position=candidate;
                distance=travel;
            }
        }
    }
    trial.x=position.x;
    trial.z=position.z;
}

export function advanceHallTrial(trial,dt){
    if(trial.playing)trial.clock+=dt;
    if(trial.effect){
        trial.effect.age+=dt;
        if(trial.effect.age>=1.6)trial.effect=null;
    }
}

export function activateHallEffect(trial,kind){
    if(kind!=='target'&&kind!=='area')return;
    trial.effect={kind,age:0,x:trial.x,z:trial.z};
}

function instance(x,y,z,sx,sy,sz,[r,g,b,roughness],yaw=0,tilt=0,glow=0){
    const c=Math.cos(yaw),s=Math.sin(yaw),p=Math.cos(tilt),q=Math.sin(tilt);
    return [
        sx*c,0,-sx*s,0, sy*s*q,sy*p,sy*c*q,0, sz*s*p,-sz*q,sz*c*p,0,
        x,y,z,1,r,g,b,1,roughness,0,glow>0?150:0,glow,
    ];
}

export const hallReferenceInstances=new Float32Array(references.flatMap(
    ({position,size,material})=>instance(...position,...size,material)));

export function hallTrialFrame(trial,{jacket,trousers,skin,leather,cap}){
    const body=[],effects=[];
    const c=Math.cos(trial.yaw),s=Math.sin(trial.yaw);
    const phase=trial.clock*(cycleByMotion[trial.motion]??0)*2*Math.PI;
    const stride=trial.motion==='carrera'?.68:trial.motion==='marcha'?.42:0;
    const part=(x,y,z,sx,sy,sz,material,tilt=0)=>{
        body.push(...instance(trial.x+x*c+z*s,y,trial.z-x*s+z*c,sx,sy,sz,material,trial.yaw,tilt));
    };
    part(0,1.28,0,.42,.49,.25,jacket);
    part(0,.96,0,.33,.18,.23,trousers);
    part(0,1.64,.015,.19,.23,.18,skin);
    part(0,1.758,.025,.21,.08,.23,cap);
    part(0,1.28,-.18,.27,.34,.15,leather);
    for(const side of [-1,1]){
        const swing=side*stride*Math.sin(phase);
        part(side*.28,1.28,-Math.sin(swing)*.14,.12,.32,.13,jacket,-swing);
        part(side*.29,1.025,-Math.sin(swing)*.36,.10,.26,.11,jacket,-swing);
        part(side*.095,.69,Math.sin(swing)*.22,.15,.46,.17,trousers,swing);
        part(side*.095,.30,Math.sin(swing)*.55,.135,.34,.145,trousers,swing*.62);
        part(side*.095,.09+Math.max(0,Math.sin(swing)*.14),.045+Math.sin(swing)*.67,.16,.17,.27,leather);
    }
    if(trial.effect){
        const {kind,age,x,z}=trial.effect;
        const target=kind==='target';
        const fraction=age/1.6;
        const glow=1.5*(1-fraction);
        const size=target?1.38+fraction*1.12:1+fraction*10;
        const color=target?emission:areaEmission;
        effects.push(...instance(target?trial.x:x,target?.95+fraction*.35:.034,target?trial.z:z,size,1,size,color,0,0,glow));
    }
    return {body,effects};
}

export function hallRingMesh(){
    const vertices=[],indices=[];
    const segments=48;
    for(let i=0;i<segments;i++){
        const angle=i*2*Math.PI/segments;
        for(const radius of [.43,.5])
            vertices.push(radius*Math.cos(angle),0,radius*Math.sin(angle),0,1,0,0,0);
        const inner=i*2,outer=inner+1,next=(inner+2)%(segments*2);
        indices.push(inner,next,outer,outer,next,next+1);
    }
    return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices)};
}
