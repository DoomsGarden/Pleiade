uniform int uHallLightCount;
uniform vec4 uHallLights[8];  // World-space XYZ and radius, in metres.
uniform vec3 uHallLightColors[8];  // Linear RGB times illuminance at one metre.

vec3 hallLighting(vec3 position,vec3 n,vec3 eyeDir,vec3 base,vec3 f0,float nv,float a2,float k,float metal){
 vec3 lighting=vec3(0.0);
 for(int i=0;i<8;i++){
  if(i>=uHallLightCount)break;
  vec4 light=uHallLights[i];
  vec3 delta=light.xyz-position;
  float radius2=light.w*light.w,d2=dot(delta,delta);
  if(d2>=radius2)continue;
  vec3 l=delta*inversesqrt(max(d2,1e-8));
  float nl=dot(n,l);
  if(nl<=0.0)continue;
  vec3 halfVector=eyeDir+l;
  vec3 h=halfVector*inversesqrt(max(dot(halfVector,halfVector),1e-8));
  float nh=max(dot(n,h),0.0),vh=max(dot(eyeDir,h),0.0);
  vec3 F=f0+(1.0-f0)*pow(1.0-vh,5.0);
  float den=nh*nh*(a2-1.0)+1.0;
  float D=a2/max(PI*den*den,.00001);
  float G=(nv/(nv*(1.0-k)+k))*(nl/(nl*(1.0-k)+k));
  vec3 spec=D*G*F/max(4.0*nv*nl,.001);
  float edge=1.0-d2/radius2;
  // Smooth radius cutoff and a finite near field for the flame assembly.
  float attenuation=edge*edge/max(d2,1.0);
  lighting+=((1.0-F)*(1.0-metal)*base/PI+spec)*uHallLightColors[i]*(nl*attenuation);
 }
 return lighting;
}
