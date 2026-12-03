import {channel,channelWaterExtent,waterBase} from './watershed.js?v=0.000.00.027';

const station=24;
const halfSpan=5.48;
const halfApproach=9.50;
const width=2.28;
const supportWidth=width+.32;
const supportLength=.90;
const supportAt=5.31;
const decking=.115;
const beamDepth=.30;
const crest=.043;
const minimumClearance=.26;
const wood=27,stone=28;
const grainAlong=1,grainVertical=2,grainAcross=3;
const plankTint=[.79,.73,.65],beamTint=[.65,.60,.55],stoneTint=[.80,.81,.78];

export function bridgeOverview(bridge,aspect,opticalFov,surfaceAt){
    const preferredYaw=2.73,preferredPitch=.48,orbitLimit=48;
    const baseDistance=Math.min(orbitLimit,Math.max(23,18/aspect));
    const legacyFov=Math.ceil(360/Math.PI*Math.atan(.68*bridge.span/(baseDistance*Math.min(1,aspect))));
    const legacy={target:[...bridge.focus],yaw:preferredYaw,pitch:preferredPitch,distance:baseDistance,
        fov:Math.min(75,Math.max(opticalFov,legacyFov))};
    const [cx,cy,cz]=bridge.focus;
    const points=[];
    function addPoint(m,x,y,z){
        points.push([m[0]*x+m[4]*y+m[8]*z+m[12]-cx,m[1]*x+m[5]*y+m[9]*z+m[13]-cy,
            m[2]*x+m[6]*y+m[10]*z+m[14]-cz]);
    }
    if(bridge.meshes){
        for(const {id,vertices} of bridge.meshes){
            const {instance}=bridge.objects.find(part=>part.mesh===id);
            for(let i=0;i<vertices.length;i+=8)addPoint(instance,vertices[i],vertices[i+1],vertices[i+2]);
        }
    }else{
        // The timber structure uses bevelled boxes contained within these bounds.
        const edges=[-.5,.5];
        for(const {instance} of bridge.objects){
            for(const x of edges)for(const y of edges)for(const z of edges)addPoint(instance,x,y,z);
        }
    }
    const margin=.86; // leaves space at each screen edge
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    function cameraSpace(yaw,pitch){
        const sy=Math.sin(yaw),cosY=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
        const back=[sy*cp,sp,cosY*cp],right=[cosY,0,-sy],up=[-sy*sp,cp,-cosY*sp];
        return {back,right,up,view:points.map(point=>[dot(point,right),dot(point,up),dot(point,back)])};
    }
    function requiredFov(view,distance,shiftX=0,shiftY=0){
        let slope=0;
        for(const [x,y,z] of view){
            const depth=distance-z;
            if(depth<=.1||depth>=250)return Infinity;
            slope=Math.max(slope,Math.abs(x-shiftX)/aspect/depth,Math.abs(y-shiftY)/depth);
        }
        return 360/Math.PI*Math.atan(slope/margin);
    }
    if(!bridge.meshes){
        const {view}=cameraSpace(preferredYaw,preferredPitch);
        const timberFov=requiredFov(view,baseDistance);
        if(timberFov<=75)return {...legacy,fov:Math.max(legacy.fov,timberFov)};
    }
    function fit(yaw,pitch,fov,minimumDistance=baseDistance){
        const {back,right,up,view}=cameraSpace(yaw,pitch);
        const vertical=margin*Math.tan(fov*Math.PI/360),horizontal=vertical*aspect;
        let left=-Infinity,rightEdge=Infinity,bottom=-Infinity,top=Infinity,nearest=-Infinity;
        for(const [x,y,z] of view){
            left=Math.max(left,x+horizontal*z);rightEdge=Math.min(rightEdge,x-horizontal*z);
            bottom=Math.max(bottom,y+vertical*z);top=Math.min(top,y-vertical*z);
            nearest=Math.max(nearest,z);
        }
        // Perspective bounds for the point of aim. At the chosen distance the
        // lower and upper constraints must intersect on each camera axis.
        const distance=Math.max(minimumDistance,nearest+1,(left-rightEdge)/(2*horizontal)+.05,
            (bottom-top)/(2*vertical)+.05);
        if(!Number.isFinite(distance))return null;
        const shiftX=Math.max(left-horizontal*distance,Math.min(0,rightEdge+horizontal*distance));
        const shiftY=Math.max(bottom-vertical*distance,Math.min(0,top+vertical*distance));
        const aim=bridge.focus.map((value,i)=>value+right[i]*shiftX+up[i]*shiftY);
        const onRay=along=>aim.map((value,i)=>value+back[i]*along);
        const [eyeX,eyeY,eyeZ]=onRay(distance);
        if(eyeY<surfaceAt(eyeX,eyeZ)+.46)return null;
        // Sliding the pivot along the view ray keeps the image unchanged and
        // avoids a jump to the terrain when a gesture starts panning.
        const aboveGround=along=>{
            const [x,y,z]=onRay(along);
            return y>=Math.max(.5,surfaceAt(x,z)+.70);
        };
        let pivot=0;
        if(!aboveGround(0)){
            let lower=0,upper=distance-3;
            if(!aboveGround(upper))return null;
            for(let i=0;i<16;i++){
                const middle=(lower+upper)/2;
                if(aboveGround(middle))upper=middle;
                else lower=middle;
            }
            pivot=upper;
        }
        const fittedFov=requiredFov(view,distance,shiftX,shiftY);
        if(!Number.isFinite(fittedFov))return null;
        return {pose:{target:onRay(pivot),yaw,pitch,distance:distance-pivot,
            fov:Math.min(75,Math.max(opticalFov,fittedFov))},
            withinFlight:Math.abs(eyeX)<=45&&Math.abs(eyeZ)<=45};
    }
    let alternative;
    // Back away and lift the eye before looking along the span: an angle
    // close to the bridge axis can hide the arch behind its nearer approach.
    for(const [yaw,pitch] of [[preferredYaw,preferredPitch],[2.54,.73],[2.50,.84],[2.53,.94],
        [2.57,1.03],[2.65,1.12],[2.73,1.21],[2.73,1.31],[2.21,1.25],[1.60,.76]]){
        const wide=fit(yaw,pitch,75);
        if(!wide)continue;
        if(wide.withinFlight){
            // Use a fixed reference lens so a second focus gives the same frame.
            const normal=fit(yaw,pitch,62);
            if(normal?.withinFlight&&normal.pose.distance<=orbitLimit)return normal.pose;
            if(wide.pose.distance>=orbitLimit)return wide.pose;
            const atLimit=fit(yaw,pitch,75,orbitLimit);
            return atLimit?.withinFlight?atLimit.pose:wide.pose;
        }
        if(!alternative||wide.pose.distance<alternative.distance)alternative=wide.pose;
    }
    return alternative??legacy;
}

export function bridgeDescentFloor(bridge,from,to,clearance){
    const sections=accessSections(bridge.accessSurfaces,from,to);
    if(sections.length){
        bridgeVerticalLimit(bridge,from,to,clearance,'top',1,to[1],sections);
        const travel=Math.hypot(to[0]-from[0],to[2]-from[2]);
        return descentFromSections(sections,from[1],to[1],clearance,travel);
    }
    return bridgeVerticalLimit(bridge,from,to,clearance,'top',1);
}

export function bridgeAscentCeiling(bridge,from,to,clearance,surfaceAdjustedY=to[1]){
    if(!bridge.arch)return Infinity;
    return -bridgeVerticalLimit(bridge,from,to,clearance,'bottom',-1,surfaceAdjustedY);
}

// Measure height toward the clear side of the surface. Inverting Y for the
// intrados lets both directions share the sweep against the mesh profile.
function bridgeVerticalLimit(bridge,from,to,clearance,surface,sign,surfaceAdjustedY=to[1],sections){
    const {center:[cx,cz],axis:[ax,az],span,width,deckProfile}=bridge;
    const x=from[0]-cx,z=from[2]-cz,dx=to[0]-from[0],dz=to[2]-from[2];
    const u=x*ax+z*az,v=-x*az+z*ax,du=dx*ax+dz*az,dv=-dx*az+dz*ax;
    let enter=0,exit=1;
    // Clip the sweep to the oriented central deck, including diagonal moves
    // that cross a corner with both endpoints outside it.
    for(const [start,delta,extent] of [[u,du,span/2],[v,dv,width/2]]){
        const half=extent+1e-8; // roundoff at the rotated edge
        if(delta===0){
            if(Math.abs(start)>half)return -Infinity;
        }else{
            const a=(-half-start)/delta,b=(half-start)/delta;
            enter=Math.max(enter,Math.min(a,b));
            exit=Math.min(exit,Math.max(a,b));
            if(enter>exit)return -Infinity;
        }
    }
    const profileHeight=position=>{
        let i=1;
        while(i<deckProfile.length-1&&deckProfile[i].u<position)i++;
        const a=deckProfile[i-1],b=deckProfile[i];
        return sign*(a[surface]+(b[surface]-a[surface])*(position-a.u)/(b.u-a.u));
    };
    const yStart=sign*from[1],dy=sign*surfaceAdjustedY-yStart;
    let beforeY=yStart+dy*enter,beforeHeight=profileHeight(u+du*enter);
    // Enter on the side reached by the requested movement before terrain lifts the eye.
    if(!sections&&yStart+sign*(to[1]-from[1])*enter<beforeHeight)return -Infinity;
    let beforeT=enter;
    let limit=-Infinity;
    const visit=(t,height)=>{
        if(sections)sections.push([beforeT,t,beforeHeight,height]);
        const y=yStart+dy*t;
        const beforeGap=beforeY-beforeHeight-clearance,gap=y-height-clearance;
        if(limit===-Infinity&&Math.min(beforeGap,gap)<=0){
            const fraction=beforeGap<=0?0:beforeGap/(beforeGap-gap);
            limit=beforeHeight+(height-beforeHeight)*fraction+clearance;
        }
        // Preserve clearance along the rest of the horizontal motion.
        if(limit!==-Infinity)limit=Math.max(limit,height+clearance);
        beforeHeight=height;
        beforeY=y;
        beforeT=t;
    };
    if(du!==0){
        const first=du>0?0:deckProfile.length-1,step=du>0?1:-1;
        for(let i=first;i>=0&&i<deckProfile.length;i+=step){
            const knot=deckProfile[i],t=(knot.u-u)/du;
            if(t>enter&&t<exit)visit(t,sign*knot[surface]);
        }
    }
    visit(exit,profileHeight(u+du*exit));
    return limit;
}

// The projected triangle is convex. Clip the horizontal motion against its
// three barycentric coordinates and keep the linear height on that interval.
function accessSections(surfaces,from,to){
    const sections=[];
    if(!surfaces?.length)return sections;
    const [x,,z]=from,dx=to[0]-x,dz=to[2]-z,epsilon=1e-8;
    const left=Math.min(x,to[0])-epsilon,right=Math.max(x,to[0])+epsilon;
    const near=Math.min(z,to[2])-epsilon,far=Math.max(z,to[2])+epsilon;
    for(const {bounds,triangles} of surfaces){
        if(right<bounds[0]||left>bounds[1]||far<bounds[2]||near>bounds[3])continue;
        for(const {a,b,c,inv} of triangles){
            const px=x-a[0],pz=z-a[2];
            const u=(px*c[2]-pz*c[0])*inv,v=(b[0]*pz-b[2]*px)*inv;
            const du=(dx*c[2]-dz*c[0])*inv,dv=(b[0]*dz-b[2]*dx)*inv;
            let enter=0,exit=1;
            for(const [start,delta] of [[u,du],[v,dv],[1-u-v,-du-dv]]){
                if(delta>0)enter=Math.max(enter,(-epsilon-start)/delta);
                else if(delta<0)exit=Math.min(exit,(-epsilon-start)/delta);
                else if(start<-epsilon){enter=Infinity;break;}
            }
            if(enter>exit)continue;
            const height=t=>a[1]+b[1]*(u+du*t)+c[1]*(v+dv*t);
            sections.push([enter,exit,height(enter),height(exit)]);
        }
    }
    return sections;
}

function descentFromSections(sections,fromY,toY,clearance,travel){
    const dy=toY-fromY,epsilon=1e-8;
    // The Float32 mesh and the analytic central profile can differ slightly
    // at the same joint. This tolerance only groups adjacent intervals.
    const jointTolerance=1e-5/Math.max(.01,travel);
    sections.sort((a,b)=>a[0]-b[0]);
    let floor=-Infinity;
    for(let i=0;i<sections.length;){
        let [start,end,startHeight]=sections[i],j=i+1;
        while(j<sections.length&&sections[j][0]<=end+jointTolerance){
            const [enter,exit,height]=sections[j++];
            end=Math.max(end,exit);
            if(enter<=start+epsilon)startHeight=Math.max(startHeight,height);
        }
        // A covered section is entered from one side. A board bevel or a
        // triangle seam must not lift a camera travelling below that section.
        if(fromY+dy*start>=startHeight-epsilon){
            let contact=Infinity;
            for(let k=i;k<j;k++){
                const [enter,exit,first,last]=sections[k];
                const entry=fromY+dy*enter-first,leaving=fromY+dy*exit-last;
                if(entry<=clearance)contact=Math.min(contact,enter);
                else if(leaving<=clearance)contact=Math.min(contact,enter+(exit-enter)*(entry-clearance)/(entry-leaving));
            }
            for(let k=i;k<j;k++){
                const [enter,exit,first,last]=sections[k];
                if(exit<contact)continue;
                const fraction=enter>=contact?0:(contact-enter)/(exit-enter);
                floor=Math.max(floor,first+(last-first)*fraction,last);
            }
        }
        i=j;
    }
    return floor+clearance;
}

function accessSurface(vertices,indices,stride,m){
    const triangles=[],bounds=[Infinity,-Infinity,Infinity,-Infinity];
    function point(index){
        const i=index*stride,x=vertices[i],y=vertices[i+1],z=vertices[i+2];
        return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
    }
    for(let i=0;i<indices.length;i+=3){
        const a=point(indices[i]),endB=point(indices[i+1]),endC=point(indices[i+2]);
        const b=endB.map((value,j)=>value-a[j]),c=endC.map((value,j)=>value-a[j]);
        const det=b[0]*c[2]-b[2]*c[0];
        if(det>=-1e-10)continue; // upward-facing triangles
        triangles.push({a,b,c,inv:1/det});
        for(const [x,,z] of [a,endB,endC]){
            bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.max(bounds[1],x);
            bounds[2]=Math.min(bounds[2],z);bounds[3]=Math.max(bounds[3],z);
        }
    }
    return {triangles,bounds};
}

// The crossing frame uses the local normal of the river centreline. All
// geometry and clearance measurements use the same points in that frame.
export function createRiverBridge(mode,watershed,meshIds,{floodRise=.30,style='timber',boxGeometry}={}){
    if(mode==='lake')return null;
    if(mode!=='river'&&mode!=='falls')throw new RangeError('Tramo sin cauce');
    if(!Number.isFinite(floodRise)||floodRise<0)throw new RangeError('Cota de crecida inválida');
    if(!['timber','roman','gothic'].includes(style))throw new RangeError('Estilo de puente desconocido');
    const center=[channel(station),station];
    const slope=(channel(station+.05)-channel(station-.05))/.10;
    const normal=Math.hypot(1,slope);
    const axis=[1/normal,-slope/normal];
    const across=[-axis[1],axis[0]];
    const point=(u,y,v=0)=>[center[0]+u*axis[0]+v*across[0],y,center[1]+u*axis[1]+v*across[1]];
    const surface=(u,v=0)=>{
        const [x,,z]=point(u,0,v);
        return watershed.height(x,z);
    };
    if(style!=='timber')return createStoneBridge(mode,center,axis,across,point,surface,floodRise,style);
    const designWater=Math.max(...[-1,1].flatMap(side=>[-1,1].map(edge=>
        waterBase(mode,point(side*halfSpan,0,edge*supportWidth/2)[2])
    )))+crest+floodRise;

    const supports=[-1,1].map(side=>{
        const u=side*supportAt;
        const samples=[-.5,0,.5].flatMap(i=>[-.5,0,.5].map(j=>{
            const along=u+i*supportLength,across=j*supportWidth;
            const [x,,z]=point(along,0,across);
            return {height:surface(along,across),edge:Math.abs(x-channel(z))-channelWaterExtent(z,mode)};
        }));
        const ground=Math.min(...samples.map(sample=>sample.height));
        const high=Math.max(...samples.map(sample=>sample.height));
        const waterOffset=Math.min(...samples.map(sample=>sample.edge));
        return {side,u,ground,bottom:ground-.18,high,waterOffset};
    });
    const entrances=[-1,1].map(side=>{
        const u=side*halfApproach;
        const height=surface(u)+.015;
        const low=Math.min(...[-width/2,0,width/2].map(v=>surface(u,v)));
        return {side,u,height,low};
    });
    if(supports.some(s=>s.waterOffset<=.14)||entrances.some(e=>e.low<designWater+.08))return null;

    const deckY=Math.max(
        designWater+minimumClearance+decking+beamDepth,
        ...supports.map(s=>s.high+.045+decking+beamDepth),
        ...entrances.map(e=>e.height)
    );
    const underside=deckY-decking-beamDepth;
    const approaches=entrances.map(e=>({
        side:e.side,inner:point(e.side*halfSpan,deckY),outer:point(e.u,e.height),
        grade:Math.abs(deckY-e.height)/(halfApproach-halfSpan),ground:e.low,
    }));
    if(approaches.some(a=>a.grade>.24))return null;
    const objects=[],accessSurfaces=[];
    function box(u,y,v,length,height,depth,tint,pattern=wood,pitch=0,grain=grainAlong){
        const c=Math.cos(pitch),s=Math.sin(pitch);
        const [x,,z]=point(u,y,v);
        objects.push({mesh:meshIds.box,instance:[
            axis[0]*length*c,length*s,axis[1]*length*c,0,
            -axis[0]*height*s,height*c,-axis[1]*height*s,0,
            across[0]*depth,0,across[1]*depth,0,
            x,y,z,1,...tint,1,.86,0,pattern,pattern===wood?grain:0,
        ]});
    }
    function topBetween(a,ay,b,by,depth,thickness,tint,v=0,grain=grainAlong){
        const pitch=Math.atan2(by-ay,b-a);
        box((a+b)/2+Math.sin(pitch)*thickness/2,(ay+by)/2-Math.cos(pitch)*thickness/2,
            v,Math.hypot(b-a,by-ay),thickness,depth,tint,wood,pitch,grain);
    }
    for(const support of supports){
        const {u,bottom}=support;
        const top=underside+.035;
        const cap=.135;
        box(u,(bottom+top-cap)/2,0,supportLength-.05,top-cap-bottom,supportWidth-.04,stoneTint,stone);
        box(u,top-cap/2,0,supportLength,cap,supportWidth,[.85,.85,.82],stone);
        support.center=point(u,(bottom+top)/2);
        support.top=top;
    }
    // Longitudinal beams, crossmembers and a continuous backing under the planks.
    for(const v of [-.86,0,.86])
        box(0,underside+beamDepth/2,v,2*halfSpan,beamDepth,.225,beamTint);
    for(const u of [-4.72,0,4.72])
        box(u,deckY-decking-.145,0,.20,.19,width+.12,beamTint,wood,0,grainAcross);
    box(0,deckY-decking+.028,0,2*halfSpan,.056,width,beamTint);
    const boards=28,step=2*halfSpan/boards;
    for(let i=0;i<boards;i++){
        const wear=.93+.12*Math.sin(i*2.37)+.035*Math.cos(i*.93);
        const gap=(i===0||i===boards-1)?.007:.012;
        box(-halfSpan+(i+.5)*step,deckY-.044,0,step-gap,.088,width,
            plankTint.map(tint=>tint*wear),wood,0,grainAcross);
    }
    for(const v of [-width/2+.065,width/2-.065]){
        for(let i=0;i<6;i++){
            const u=-halfSpan+.15+i*(2*halfSpan-.30)/5;
            box(u,deckY+.45,v,.125,.93,.125,beamTint,wood,0,grainVertical);
        }
        box(0,deckY+.91,v,2*halfSpan,.10,.16,plankTint);
        box(0,deckY+.49,v,2*halfSpan-.08,.082,.095,beamTint);
    }
    for(const {side,u,height} of entrances){
        const inside=side*halfSpan;
        const [a,ay,b,by]=side<0?[u,height,inside,deckY]:[inside,deckY,u,height];
        const yAt=t=>ay+(by-ay)*t;
        const uAt=t=>a+(b-a)*t;
        const accessStart=objects.length;
        topBetween(a,ay-.06,b,by-.06,width,.19,beamTint);
        for(let i=0;i<8;i++)
            topBetween(uAt(i/8)+.005,yAt(i/8),uAt((i+1)/8)-.005,yAt((i+1)/8),
                width,.08,plankTint.map(tint=>tint*(.96+.075*Math.sin(i*2.2+side))),0,grainAcross);
        if(boxGeometry){
            const {vertices,indices,stride}=boxGeometry;
            for(let i=accessStart;i<objects.length;i++)accessSurfaces.push(accessSurface(vertices,indices,stride,objects[i].instance));
        }
        // Timber legs join the underside to solid, dry ground wherever the
        // ramp is high enough to span it. Near the landing the beam is buried.
        const normalY=(b-a)/Math.hypot(b-a,by-ay);
        for(const t of [.18,.57]){
            const footing=inside+(u-inside)*t;
            const top=deckY+(height-deckY)*t-.06-.19/normalY+.025;
            for(const v of [-.76,.76]){
                const bottom=surface(footing,v)-.10;
                if(top-bottom>.12)
                    box(footing,(top+bottom)/2,v,.18,top-bottom,.18,beamTint,wood,0,grainVertical);
            }
        }
        for(const v of [-width/2+.065,width/2-.065]){
            const end=inside+(u-inside)*.79;
            const yEnd=deckY+(height-deckY)*.79;
            box(end,yEnd+.41,v,.12,.82,.12,beamTint,wood,0,grainVertical);
            if(side<0)topBetween(end,yEnd+.88,inside,deckY+.96,.14,.092,plankTint,v);
            else topBetween(inside,deckY+.96,end,yEnd+.88,.14,.092,plankTint,v);
        }
    }
    return {objects,accessSurfaces,focus:point(0,deckY+.28),center,axis,span:2*halfSpan,width,deckY,designWater,
        deckProfile:[{u:-halfSpan,top:deckY},{u:halfSpan,top:deckY}],
        clearance:underside-designWater,floodRise,supports,approaches};
}

function createStoneBridge(mode,center,axis,across,point,surface,floodRise,style){
    const gothic=style==='gothic';
    const bond=gothic?2:1;
    const ringThickness=.30;
    const deckWidth=2.96;
    const sideWall=deckWidth/2;
    const lanes=[-sideWall,0,sideWall];
    const footingLanes=[-sideWall,-sideWall/2,0,sideWall/2,sideWall];
    const bankOffset=(u,v)=>{
        const [x,,z]=point(u,0,v);
        return Math.abs(x-channel(z))-channelWaterExtent(z,mode);
    };
    // Fit the inner faces to the local water envelope across the whole bridge
    // width. A round-up to the next 5 cm preserves the bank margin.
    const dryOpening=u=>[-u,u].every(side=>footingLanes.every(v=>bankOffset(side,v)>.14));
    let wet=0,dry=8;
    if(!dryOpening(dry))return null;
    for(let i=0;i<16;i++){
        const middle=(wet+dry)/2;
        if(dryOpening(middle))dry=middle;
        else wet=middle;
    }
    const halfOpening=Math.ceil(dry*20)/20;
    const footEnd=halfOpening+.82;
    const designWater=Math.max(...[-footEnd,footEnd].flatMap(u=>[-sideWall,sideWall].map(v=>
        waterBase(mode,point(u,0,v)[2]))))+crest+floodRise;
    const supports=[-1,1].map(side=>{
        const u=side*(halfOpening+footEnd)/2;
        const samples=Array.from({length:5},(_,i)=>side*(halfOpening+(footEnd-halfOpening)*i/4))
            .flatMap(along=>footingLanes.map(v=>({height:surface(along,v),offset:bankOffset(along,v)})));
        const ground=Math.min(...samples.map(sample=>sample.height));
        return {side,u,ground,bottom:ground-.22,high:Math.max(...samples.map(sample=>sample.height)),
            waterOffset:Math.min(...samples.map(sample=>sample.offset))};
    });
    if(supports.some(support=>support.waterOffset<=.14))return null;

    const bankSpring=Math.max(...supports.map(support=>support.high+.025));
    const floodSpring=designWater+.18;
    const springY=Math.max(bankSpring,floodSpring);
    const archRise=halfOpening*(gothic?.30:.24);
    // Circle centres sit below the springing line. Moving the centres apart
    // for the Gothic arch preserves a pointed crown while keeping a low rise.
    const centerOffset=gothic?halfOpening*1.25:0;
    const centerDepth=(halfOpening**2+2*halfOpening*centerOffset-archRise**2)/(2*archRise);
    const centerY=springY-centerDepth;
    const radius=Math.hypot(halfOpening+centerOffset,centerDepth);
    const springAngle=Math.atan2(centerDepth,halfOpening+centerOffset);
    const deckY=springY+archRise+ringThickness+.16;
    const deckAt=u=>deckY-(gothic?.075:.055)*(Math.hypot(u,.58)-.58);
    const approaches=[];
    const ramps=[];
    const rampGrade=.24-1e-6;
    // A configured flood that lifts the arch can require longer approaches.
    const maximumApproach=floodSpring>bankSpring?44:17;
    for(const side of [-1,1]){
        let chosen;
        const inner=side*footEnd;
        for(let end=footEnd+2.25;end<=maximumApproach;end+=.25){
            const outer=side*end;
            const length=end-footEnd;
            const samples=Math.ceil(length/1.1);
            const sections=Array.from({length:samples+1},(_,i)=>{
                const t=i/samples,u=inner+(outer-inner)*t;
                const ground=lanes.map(v=>surface(u,v));
                return {u,bottom:Math.min(...ground)-.18,ground};
            });
            const entrance=sections[samples];
            const waterOffset=Math.min(...lanes.map(v=>bankOffset(outer,v)));
            if(waterOffset<=.14)continue;
            const innerY=deckAt(inner);
            const heights=entrance.ground.map(y=>y+.025);
            if(heights.some(y=>Math.abs(innerY-y)/length>rampGrade))continue;
            // Profile each side and the centreline into the existing ground.
            // Spreading local high points in both directions limits the grade.
            const step=length/samples,limit=rampGrade*step;
            const tracks=heights.map((height,lane)=>{
                const ys=sections.map((section,i)=>
                    Math.max(innerY+(height-innerY)*i/samples,section.ground[lane]+.025));
                for(let i=1;i<=samples;i++)ys[i]=Math.max(ys[i],ys[i-1]-limit);
                for(let i=samples-1;i>=0;i--)ys[i]=Math.max(ys[i],ys[i+1]-limit);
                return ys;
            });
            if(tracks.some((ys,lane)=>ys[0]!==innerY||ys[samples]>heights[lane]+1e-6))continue;
            let grade=0;
            for(const ys of tracks)for(let i=1;i<=samples;i++)grade=Math.max(grade,Math.abs(ys[i]-ys[i-1])/step);
            for(const [i,section] of sections.entries())section.top=tracks.map(ys=>ys[i]);
            chosen={side,inner:point(inner,innerY),outer:point(outer,entrance.top[1]),grade,
                ground:Math.min(...entrance.ground),waterOffset};
            ramps.push(side<0?sections.reverse():sections);
            break;
        }
        if(!chosen)return null;
        approaches.push(chosen);
    }

    const objects=[],meshes=[],accessSurfaces=[];
    function mesh(id,tint,pattern,draw){
        const positions=[],normals=[],uvs=[],triangles=[],accessIndices=[];
        function face(corners,access=false,uv){
            const [a,b,c]=corners;
            const ab=b.map((value,i)=>value-a[i]),ac=c.map((value,i)=>value-a[i]);
            const n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
            const horizontal=Math.hypot(n[0],n[2]);
            // Paving stays aligned across the lane joins. Wall courses follow
            // the horizontal tangent and share a height datum around corners.
            const mapped=uv??corners.map(([u,y,v])=>Math.abs(n[1])>=horizontal
                ?[u,v]:[(n[2]*u-n[0]*v)/horizontal,y-springY]);
            const start=positions.length;
            positions.push(...corners);uvs.push(...mapped);
            for(let i=0;i<corners.length;i++)normals.push(n);
            triangles.push(start,start+1,start+2);
            if(corners.length===4)triangles.push(start,start+2,start+3);
            if(access)accessIndices.push(start,start+1,start+2,start,start+2,start+3);
        }
        function strip(sections,left,right,isAccess){
            const corners=({u,bottom,top})=>{
                const [topLeft,topRight]=Array.isArray(top)?top:[top,top];
                return [[u,bottom,left],[u,bottom,right],[u,topLeft,left],[u,topRight,right]];
            };
            let [al,ar,at,ap]=corners(sections[0]);
            face([al,ar,ap,at]);
            for(const section of sections.slice(1)){
                const [bl,br,bt,bp]=corners(section);
                face([at,ap,bp,bt],isAccess?.(at[0],bt[0]));face([al,bl,br,ar]);
                face([ar,br,bp,ap]);face([al,at,bt,bl]);
                [al,ar,at,ap]=[bl,br,bt,bp];
            }
            face([ar,al,at,ap]);
        }
        draw(face,strip);
        const low=[0,1,2].map(i=>Math.min(...positions.map(p=>p[i])));
        const high=[0,1,2].map(i=>Math.max(...positions.map(p=>p[i])));
        const middle=low.map((value,i)=>(value+high[i])/2);
        const size=low.map((value,i)=>high[i]-value);
        const [length,height,depth]=size;
        const vertices=new Float32Array(positions.length*8);
        for(const [i,position] of positions.entries()){
            const n=normals[i].map((value,j)=>value*size[j]);
            const magnitude=Math.hypot(...n);
            vertices.set([
                ...position.map((value,j)=>(value-middle[j])/size[j]),
                ...n.map(value=>value/magnitude),...uvs[i],
            ],i*8);
        }
        meshes.push({id,vertices,indices:new Uint32Array(triangles)});
        const instance=[
            axis[0]*length,0,axis[1]*length,0,
            0,height,0,0,
            across[0]*depth,0,across[1]*depth,0,
            ...point(...middle),1,...tint,1,.89,0,pattern,bond,
        ];
        objects.push({mesh:id,instance});
        if(accessIndices.length)accessSurfaces.push(accessSurface(vertices,accessIndices,8,instance));
    }

    function archPoint(angle,radialOffset,v){
        const r=radius+radialOffset;
        const apexAngle=Math.PI/2;
        const side=angle<apexAngle?-1:1;
        const progress=Math.min(angle,Math.PI-angle)/apexAngle;
        if(progress===0&&radialOffset===0)return [side*halfOpening,springY,v];
        const theta=springAngle+progress*(Math.acos(centerOffset/r)-springAngle);
        const u=angle===apexAngle?0:side*(r*Math.cos(theta)-centerOffset);
        return [u,centerY+r*Math.sin(theta),v];
    }

    const barrel=[];
    const slices=40;
    for(let i=0;i<=slices;i++){
        const [u,bottom]=archPoint(i*Math.PI/slices,0,0);
        barrel.push({u,bottom,top:deckAt(u)});
    }
    const body=[{u:-footEnd,bottom:springY,top:deckAt(-footEnd)},...barrel,
        {u:footEnd,bottom:springY,top:deckAt(footEnd)}];
    mesh(70,gothic?[.68,.67,.64]:[.83,.77,.67],stone,(_,strip)=>{
        strip(body,-sideWall,sideWall,(start,end)=>end<=-halfOpening||start>=halfOpening);
        for(const support of supports){
            const a=support.side<0?-footEnd:halfOpening,b=support.side<0?-halfOpening:footEnd;
            support.top=springY;
            support.center=point(support.u,(support.bottom+support.top)/2);
            strip([a,b].map(u=>({u,bottom:support.bottom,top:support.top})),-sideWall,sideWall);
        }
    });
    // The arch barrel remains continuous behind the separate face stones.
    // Small radial joints expose its darker backing across the two façades.
    mesh(71,gothic?[.82,.81,.76]:[.94,.865,.75],31,(face)=>{
        const stones=gothic?23:19,angleStep=Math.PI/stones;
        const arcMetres=radius*(Math.acos(centerOffset/radius)-springAngle)/(Math.PI/2);
        const inner=.024;
        function archFace(corners,uv,reverse){
            face(reverse?corners.reverse():corners,false,reverse?uv.reverse():uv);
        }
        for(const side of [-1,1])for(let i=0;i<stones;i++){
            const start=i*angleStep+.003,end=(i+1)*angleStep-.003;
            const angles=[start,(start+end)/2,end];
            const v=side*(sideWall+.045),back=side*(sideWall-.012);
            const inside=angles.map(angle=>archPoint(angle,inner,v));
            const outside=angles.map(angle=>archPoint(angle,ringThickness,v));
            const depth=Math.abs(v-back);
            for(let j=0;j<2;j++){
                const a=angles[j]*arcMetres,b=angles[j+1]*arcMetres;
                const front=[inside[j],inside[j+1],outside[j+1],outside[j]];
                archFace(front,[[a,inner],[b,inner],[b,ringThickness],[a,ringThickness]],side<0);
                const lip=[inside[j],inside[j+1],[...inside[j+1].slice(0,2),back],[...inside[j].slice(0,2),back]];
                archFace(lip,[[a,0],[b,0],[b,depth],[a,depth]],side>0);
                const shoulder=[outside[j],outside[j+1],[...outside[j+1].slice(0,2),back],[...outside[j].slice(0,2),back]];
                archFace(shoulder,[[a,0],[b,0],[b,depth],[a,depth]],side<0);
            }
            for(const j of [0,2]){
                const edge=[inside[j],outside[j],[...outside[j].slice(0,2),back],[...inside[j].slice(0,2),back]];
                archFace(edge,[[inner,0],[ringThickness,0],[ringThickness,depth],[inner,depth]],
                    side*(j===0?1:-1)<0);
            }
        }
    });
    mesh(72,[.83,.79,.72],stone,(_,strip)=>{
        const parapet=Array.from({length:13},(_,i)=>{
            const u=(i/6-1)*footEnd;
            return {u,bottom:deckAt(u)-.045,top:deckAt(u)+.76};
        });
        for(const side of [-1,1]){
            const edge=side*(sideWall-.11);
            strip(parapet,edge-.105,edge+.105);
            strip(parapet.map(({u,top})=>({u,bottom:top-.035,top:top+.08})),edge-.13,edge+.13);
        }
    });
    ramps.forEach((ramp,i)=>mesh(73+i,[.76,.73,.68],stone,(_,strip)=>{
        const isAccess=()=>true;
        strip(ramp.map(section=>({...section,top:section.top.slice(0,2)})),-sideWall,0,isAccess);
        strip(ramp.map(section=>({...section,top:section.top.slice(1)})),0,sideWall,isAccess);
    }));
    if(gothic)mesh(75,[.70,.69,.65],stone,face=>{
        // Cutwaters grow from the pier outside the arch opening and taper
        // back into the wall above the flow.
        for(const {u,bottom} of supports)for(const side of [-1,1]){
            const wall=side*(sideWall-.065),tip=side*(sideWall+1.12);
            const outline=[[u-.43,wall],[u+.43,wall],[u,tip]];
            if(side<0)outline.reverse();
            const base=Math.min(bottom,...outline.map(([x,z])=>surface(x,z)))-.28;
            const top=outline.map(([x,z])=>[x,z===wall?deckAt(x)-.27:
                springY+(deckAt(x)-springY)*.63,z]);
            const low=outline.map(([x,z])=>[x,base,z]);
            for(let i=0;i<outline.length;i++){
                const next=(i+1)%outline.length;
                face([low[i],top[i],top[next],low[next]]);
            }
            face([...top].reverse());
            face(low);
        }
    });
    const [left,right]=ramps;
    return {objects,meshes,accessSurfaces,style,focus:point(0,springY+archRise*.48),center,axis,span:halfOpening*2,width:deckWidth,
        deckProfile:barrel,
        deckY,designWater,clearance:springY-designWater,floodRise,supports,approaches,
        arch:{radius,springY,centerY,centerOffset,rise:archRise},
        footprint:{minU:left[0].u,maxU:right.at(-1).u,halfWidth:sideWall+.045}};
}
