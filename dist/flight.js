export const ceiling = 6000;
export const planetaryCeiling = 120000;
export const flightClearance = .65;

export function flightLimits(altitude) {
    return [Math.max(.1, (altitude - 60) * .02), Math.max(250, altitude * 1.6 + 150)];
}

export function fly(eye, yaw, axes, seconds, edge, surfaceAt, descentFloor, ascentCeiling, maxAltitude=ceiling) {
    const [forward, right, vertical] = axes;
    const magnitude = Math.hypot(forward, right, vertical);
    const speed = 8 + Math.min(352, Math.max(0, eye[1]) * .7);
    const distance = magnitude > 0 ? speed * seconds / magnitude : 0;
    const extraVerticalSpeed = maxAltitude > ceiling ? Math.min(6840, Math.max(0, eye[1] - ceiling) * .24) : 0;
    const verticalDistance = distance * (1 + extraVerticalSpeed / speed);
    const dx = (forward * Math.sin(yaw) - right * Math.cos(yaw)) * distance;
    const dz = (forward * Math.cos(yaw) + right * Math.sin(yaw)) * distance;
    const [edgeX,edgeZ]=typeof edge==='number'?[edge,edge]:edge;
    const bound = (value,limit) => Math.min(limit, Math.max(-limit, value));
    const x = bound(eye[0] + dx,edgeX), z = bound(eye[2] + dz,edgeZ);
    const y = Math.min(maxAltitude, eye[1] + vertical * verticalDistance);
    const steps=Math.max(1,Math.ceil(Math.hypot(x-eye[0],z-eye[2])/.6));
    let minimum=surfaceAt(x,z)+flightClearance;
    for(let i=1;i<steps;i++){
        const t=i/steps;
        minimum=Math.max(minimum,surfaceAt(eye[0]+(x-eye[0])*t,eye[2]+(z-eye[2])*t)+flightClearance);
    }
    const nextY=Math.max(y,minimum);
    if(descentFloor&&vertical<0&&nextY<eye[1]){
        return [x,Math.max(nextY,descentFloor(eye,[x,nextY,z])),z];
    }
    if(ascentCeiling&&vertical>0&&y>eye[1]){
        const archCeiling=ascentCeiling(eye,[x,y,z],nextY);
        // Keep the eye out of both water and stone when the gap is too low.
        if(minimum>=archCeiling+flightClearance)return eye;
        return [x,Math.max(minimum,Math.min(nextY,archCeiling)),z];
    }
    return [x,nextY,z];
}
