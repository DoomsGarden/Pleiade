PBRSurface bridgeTimber(PBRSurface wood,vec3 p,vec3 weights,vec3 n,float seed){
 // X in the rotated cutting frame follows the grain of the board.
 vec2 face=vec2(p.x,mix(p.y,p.z,weights.y/max(weights.y+weights.z,.001)));
 float grain=filteredNoise(face*vec2(.82,14.0)+seed*vec2(5.0,11.0));
 vec3 side=wood.base*mix(vec3(.76,.74,.72),vec3(1.13,1.08,1.04),smoothstep(.14,.86,grain));
 // End grain resolves into rings when close, then averages out.
 float phase=length(p.yz+vec2(.031,.067))*24.0+seed;
 float ring=cos(phase*6.2831853)*(1.0-smoothstep(.22,.80,fwidth(phase)));
 vec3 end=mix(wood.base,vec3(.20,.126,.071),.55)*(1.03+.13*ring);
 wood.base=mix(side,end,weights.x);
 if(uMaterials!=0)wood.normal=normalize(mix(wood.normal,bumpNormal(n,ring*.0006),weights.x*.72));
 wood.rough=mix(clamp(wood.rough+.08*(.5-grain),.54,.95),.83,weights.x);
 return wood;
}

// The bridge mesh supplies a continuous metric UV basis for each face.
PBRSurface bridgeMasonry(vec3 n,bool gothic){
 vec2 size=gothic?vec2(.51,.28):vec2(.76,.38);
 vec2 tile=rasterUV/size;
 tile.x+=.5*mod(floor(tile.y),2.0);
 vec2 inset=min(fract(tile),1.0-fract(tile))*size;
 vec2 footprint=fwidth(rasterUV);
 vec2 fringe=clamp(footprint*.55,vec2(.001),vec2(.04));
 float jointWidth=gothic?.014:.018;
 vec2 joint=1.0-smoothstep(vec2(jointWidth)-fringe,vec2(jointWidth)+fringe,inset);
 vec2 pixel=footprint/size;
 float detail=1.0-smoothstep(.22,.62,max(pixel.x,pixel.y));
 float mortar=detail*max(joint.x,joint.y);
 float stoneTone=.84+.32*hash(vec3(floor(tile),gothic?3.2:1.6));
 // Stone has no baked courses. Add the joints only once.
 PBRSurface stone=bakedSurface(rasterUV/(gothic?.74:.93),11.0,n);
 vec3 tint=gothic?vec3(.94,.99,1.04):vec3(1.09,1.04,.94);
 vec3 block=mix(vec3(.108,.102,.090),stone.base,.63)*tint*mix(1.0,stoneTone,detail);
 stone.base=mix(block,vec3(.045,.042,.038),mortar*.95);
 if(uMaterials!=0)stone.normal=normalize(stone.normal+bumpNormal(n,-mortar*.004)-n);
 stone.rough=mix(clamp(stone.rough,.60,.94),.94,mortar);
 return stone;
}
PBRSurface bridgeVoussoir(vec3 n,bool gothic){
 // The radial joints and their return into the intrados are geometric.
 PBRSurface stone=bakedSurface(rasterUV/(gothic?.55:.69),11.0,n);
 stone.base*=gothic?vec3(.99,1.02,1.05):vec3(1.10,1.04,.95);
 stone.rough=clamp(stone.rough+(gothic?.035:-.035),.58,.95);
 return stone;
}
