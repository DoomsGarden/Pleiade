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
    return bridgeVerticalLimit(bridge,from,to,clearance,'top',1);
}

export function bridgeAscentCeiling(bridge,from,to,clearance,surfaceAdjustedY=to[1]){
    if(!bridge.arch)return Infinity;
    return -bridgeVerticalLimit(bridge,from,to,clearance,'bottom',-1,surfaceAdjustedY);
}

// Measure height toward the clear side of the surface. Inverting Y for the
// intrados lets both directions share the sweep against the mesh profile.
function bridgeVerticalLimit(bridge,from,to,clearance,surface,sign,surfaceAdjustedY=to[1]){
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
    if(yStart+sign*(to[1]-from[1])*enter<beforeHeight)return -Infinity;
    let limit=-Infinity;
    const visit=(t,height)=>{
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

// The crossing frame uses the local normal of the river centreline. All
// geometry and clearance measurements use the same points in that frame.
export function createRiverBridge(mode,watershed,meshIds,{floodRise=.30,style='timber'}={}){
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
    const objects=[];
    function box(u,y,v,length,height,depth,tint,pattern=wood,pitch=0){
        const c=Math.cos(pitch),s=Math.sin(pitch);
        const [x,,z]=point(u,y,v);
        objects.push({mesh:meshIds.box,instance:[
            axis[0]*length*c,length*s,axis[1]*length*c,0,
            -axis[0]*height*s,height*c,-axis[1]*height*s,0,
            across[0]*depth,0,across[1]*depth,0,
            x,y,z,1,...tint,1,.86,0,pattern,0,
        ]});
    }
    function topBetween(a,ay,b,by,depth,thickness,tint,v=0){
        const pitch=Math.atan2(by-ay,b-a);
        box((a+b)/2+Math.sin(pitch)*thickness/2,(ay+by)/2-Math.cos(pitch)*thickness/2,
            v,Math.hypot(b-a,by-ay),thickness,depth,tint,wood,pitch);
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
        box(u,deckY-decking-.145,0,.20,.19,width+.12,beamTint);
    box(0,deckY-decking+.028,0,2*halfSpan,.056,width,beamTint);
    const boards=28,step=2*halfSpan/boards;
    for(let i=0;i<boards;i++){
        const wear=.93+.12*Math.sin(i*2.37)+.035*Math.cos(i*.93);
        const gap=(i===0||i===boards-1)?.007:.012;
        box(-halfSpan+(i+.5)*step,deckY-.044,0,step-gap,.088,width,
            plankTint.map(tint=>tint*wear));
    }
    for(const v of [-width/2+.065,width/2-.065]){
        for(let i=0;i<6;i++){
            const u=-halfSpan+.15+i*(2*halfSpan-.30)/5;
            box(u,deckY+.45,v,.125,.93,.125,beamTint);
        }
        box(0,deckY+.91,v,2*halfSpan,.10,.16,plankTint);
        box(0,deckY+.49,v,2*halfSpan-.08,.082,.095,beamTint);
    }
    for(const {side,u,height} of entrances){
        const inside=side*halfSpan;
        const [a,ay,b,by]=side<0?[u,height,inside,deckY]:[inside,deckY,u,height];
        const yAt=t=>ay+(by-ay)*t;
        const uAt=t=>a+(b-a)*t;
        topBetween(a,ay-.06,b,by-.06,width,.19,beamTint);
        for(let i=0;i<8;i++)
            topBetween(uAt(i/8)+.005,yAt(i/8),uAt((i+1)/8)-.005,yAt((i+1)/8),
                width,.08,plankTint.map(tint=>tint*(.96+.075*Math.sin(i*2.2+side))));
        // Timber legs join the underside to solid, dry ground wherever the
        // ramp is high enough to span it. Near the landing the beam is buried.
        const normalY=(b-a)/Math.hypot(b-a,by-ay);
        for(const t of [.18,.57]){
            const footing=inside+(u-inside)*t;
            const top=deckY+(height-deckY)*t-.06-.19/normalY+.025;
            for(const v of [-.76,.76]){
                const bottom=surface(footing,v)-.10;
                if(top-bottom>.12)
                    box(footing,(top+bottom)/2,v,.18,top-bottom,.18,beamTint);
            }
        }
        for(const v of [-width/2+.065,width/2-.065]){
            const end=inside+(u-inside)*.79;
            const yEnd=deckY+(height-deckY)*.79;
            box(end,yEnd+.41,v,.12,.82,.12,beamTint);
            if(side<0)topBetween(end,yEnd+.88,inside,deckY+.96,.14,.092,plankTint,v);
            else topBetween(inside,deckY+.96,end,yEnd+.88,.14,.092,plankTint,v);
        }
    }
    return {objects,focus:point(0,deckY+.28),center,axis,span:2*halfSpan,width,deckY,designWater,
        deckProfile:[{u:-halfSpan,top:deckY},{u:halfSpan,top:deckY}],
        clearance:underside-designWater,floodRise,supports,approaches};
}

function createStoneBridge(mode,center,axis,across,point,surface,floodRise,style){
    const halfOpening=5.14;
    const centerOffset=style==='gothic'?halfOpening*.36:0;
    const radius=halfOpening+centerOffset;
    const ringThickness=.43;
    const footEnd=halfOpening+.92;
    const deckWidth=2.96;
    const sideWall=deckWidth/2;
    const designWater=Math.max(...[-footEnd,footEnd].flatMap(u=>[-sideWall,sideWall].map(v=>
        waterBase(mode,point(u,0,v)[2]))))+crest+floodRise;
    const supports=[-1,1].map(side=>{
        const u=side*(halfOpening+footEnd)/2;
        const samples=Array.from({length:5},(_,i)=>side*(halfOpening+(footEnd-halfOpening)*i/4))
            .flatMap(along=>[-sideWall,-sideWall/2,0,sideWall/2,sideWall].map(v=>{
                const [x,,z]=point(along,0,v);
                return {height:surface(along,v),offset:Math.abs(x-channel(z))-channelWaterExtent(z,mode)};
            }));
        const ground=Math.min(...samples.map(sample=>sample.height));
        return {side,u,ground,bottom:ground-.22,high:Math.max(...samples.map(sample=>sample.height)),
            waterOffset:Math.min(...samples.map(sample=>sample.offset))};
    });
    if(supports.some(support=>support.waterOffset<=.14))return null;

    const springY=Math.max(designWater+.18,...supports.map(support=>support.high+.08));
    const archRise=centerOffset?Math.sqrt(radius*radius-centerOffset*centerOffset):radius;
    const deckY=springY+archRise+ringThickness+.38;
    const deckAt=u=>deckY-.115*(Math.hypot(u,.58)-.58);
    const approaches=[];
    const ramps=[];
    const lanes=[-sideWall,0,sideWall];
    const rampGrade=.24-1e-6;
    for(const side of [-1,1]){
        let chosen;
        const inner=side*footEnd;
        for(let end=25;end<=44;end+=.75){
            const outer=side*end;
            const length=end-footEnd;
            const samples=Math.ceil(length/1.1);
            const sections=Array.from({length:samples+1},(_,i)=>{
                const t=i/samples,u=inner+(outer-inner)*t;
                const ground=lanes.map(v=>surface(u,v));
                return {u,bottom:Math.min(...ground)-.18,ground};
            });
            const entrance=sections[samples];
            // A landing is far beyond the modelled flood section. Fit it to
            // the dry bank even when its terrain is lower than the river.
            const waterOffset=Math.min(...lanes.map(v=>{
                const [x,,z]=point(outer,0,v);
                return Math.abs(x-channel(z))-channelWaterExtent(z,mode);
            }));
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

    const objects=[],meshes=[];
    function mesh(id,tint,pattern,draw){
        const positions=[],normals=[],triangles=[];
        function face(a,b,c,d){
            const ab=b.map((value,i)=>value-a[i]),ac=c.map((value,i)=>value-a[i]);
            const n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
            const start=positions.length;
            positions.push(a,b,c,d);normals.push(n,n,n,n);
            triangles.push(start,start+1,start+2,start,start+2,start+3);
        }
        function strip(sections,left,right){
            const corners=({u,bottom,top})=>{
                const [topLeft,topRight]=Array.isArray(top)?top:[top,top];
                return [[u,bottom,left],[u,bottom,right],[u,topLeft,left],[u,topRight,right]];
            };
            let [al,ar,at,ap]=corners(sections[0]);
            face(al,ar,ap,at);
            for(const section of sections.slice(1)){
                const [bl,br,bt,bp]=corners(section);
                face(at,ap,bp,bt);face(al,bl,br,ar);
                face(ar,br,bp,ap);face(al,at,bt,bl);
                [al,ar,at,ap]=[bl,br,bt,bp];
            }
            face(ar,al,at,ap);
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
                ...n.map(value=>value/magnitude),position[0]*.35,position[1]*.35,
            ],i*8);
        }
        meshes.push({id,vertices,indices:new Uint32Array(triangles)});
        objects.push({mesh:id,instance:[
            axis[0]*length,0,axis[1]*length,0,
            0,height,0,0,
            across[0]*depth,0,across[1]*depth,0,
            ...point(...middle),1,...tint,1,.89,0,pattern,0,
        ]});
    }

    function archPoint(angle,radialOffset,v){
        const r=radius+radialOffset;
        if(!centerOffset)return [-r*Math.cos(angle),springY+r*Math.sin(angle),v];
        // The two circular arcs have opposite centres and meet at u=0.
        const apexAngle=Math.PI/2;
        const halfAngle=Math.min(angle,Math.PI-angle)*Math.acos(centerOffset/r)/apexAngle;
        const u=angle===apexAngle?0:(angle<apexAngle?-1:1)*(r*Math.cos(halfAngle)-centerOffset);
        return [u,springY+r*Math.sin(halfAngle),v];
    }

    const barrel=[];
    const slices=40;
    for(let i=0;i<=slices;i++){
        const [u,bottom]=archPoint(i*Math.PI/slices,0,0);
        barrel.push({u,bottom,top:deckAt(u)});
    }
    const body=[{u:-footEnd,bottom:springY,top:deckAt(-footEnd)},...barrel,
        {u:footEnd,bottom:springY,top:deckAt(footEnd)}];
    mesh(70,[.76,.73,.68],stone,(_,strip)=>{
        strip(body,-sideWall,sideWall);
        for(const support of supports){
            const a=support.side<0?-footEnd:halfOpening,b=support.side<0?-halfOpening:footEnd;
            support.top=springY;
            support.center=point(support.u,(support.bottom+support.top)/2);
            strip([a,b].map(u=>({u,bottom:support.bottom,top:support.top})),-sideWall,sideWall);
        }
    });
    // The arch barrel remains continuous behind the separate face stones.
    // Small radial joints expose its darker backing across the two façades.
    mesh(71,[.88,.85,.79],31,(face)=>{
        const stones=19,angleStep=Math.PI/stones;
        for(const side of [-1,1])for(let i=0;i<stones;i++){
            const start=i*angleStep+.003,end=(i+1)*angleStep-.003;
            const angles=[start,(start+end)/2,end];
            const v=side*(sideWall+.045),back=side*(sideWall-.012);
            const inside=angles.map(angle=>archPoint(angle,.024,v));
            const outside=angles.map(angle=>archPoint(angle,ringThickness,v));
            for(let j=0;j<2;j++){
                const front=[inside[j],inside[j+1],outside[j+1],outside[j]];
                face(...(side>0?front:front.reverse()));
                const lip=[inside[j],inside[j+1],[...inside[j+1].slice(0,2),back],[...inside[j].slice(0,2),back]];
                face(...(side>0?lip.reverse():lip));
                const shoulder=[outside[j],outside[j+1],[...outside[j+1].slice(0,2),back],[...outside[j].slice(0,2),back]];
                face(...(side<0?shoulder.reverse():shoulder));
            }
            for(const j of [0,2]){
                const edge=[inside[j],outside[j],[...outside[j].slice(0,2),back],[...inside[j].slice(0,2),back]];
                face(...(side*(j===0?1:-1)>0?edge:edge.reverse()));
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
        strip(ramp.map(section=>({...section,top:section.top.slice(0,2)})),-sideWall,0);
        strip(ramp.map(section=>({...section,top:section.top.slice(1)})),0,sideWall);
    }));
    const [left,right]=ramps;
    return {objects,meshes,style,focus:point(0,springY+archRise*.48),center,axis,span:halfOpening*2,width:deckWidth,
        deckProfile:barrel,
        deckY,designWater,clearance:springY-designWater,floodRise,supports,approaches,arch:{radius,springY},
        footprint:{minU:left[0].u,maxU:right.at(-1).u,halfWidth:sideWall+.045}};
}
