from pathlib import Path
import json,struct,numpy as np
r=Path(__file__).resolve().parents[1]/'dist/assets';data=json.loads((r/'scene.json').read_text());meshes={x['id']:x for x in data['meshes']}
stride=data['vertexStride']//4
assert stride==8
for mesh in meshes.values():
 v=np.fromfile(r/f'mesh-{mesh["id"]}.vbo',dtype='<f4');i=np.fromfile(r/f'mesh-{mesh["id"]}.ibo',dtype='<u4')
 assert len(v)%stride==0 and np.isfinite(v).all() and len(i)==mesh['indices'] and max(i)<len(v)//stride
 if 'far' in mesh: assert meshes[mesh['far']]['indices']<mesh['indices']
 if 'mid' in mesh: assert meshes[mesh['far']]['indices']<meshes[mesh['mid']]['indices']<mesh['indices']
for population in [data['shore'],data['building'],data['snowCabin'],*data['buildingForms'].values(),*data['plants'].values()]:
 for index,obj in enumerate(population):
  assert len(obj['instance'])==24 and np.isfinite(obj['instance']).all() and obj['mesh'] in meshes
  if obj.get('parentDistance'):
   assert obj['parentDistance']<=index and 'section' in population[index-obj['parentDistance']]
for name in ['ground','bark','rock']:
 a=np.fromfile(r/f'{name}.rgba',dtype=np.uint8);assert a.size==2*512*512*4
 normal=a[512*512*4:].reshape(-1,4)[:,:3].astype(float)/127.5-1
 assert np.max(abs(np.linalg.norm(normal,axis=1)-1))<.02
 assert np.std(a.reshape(-1,4)[:,3])>1
surfaces=json.loads((r/'surfaces.json').read_text()); count=len(surfaces['layers']);size=surfaces['size']
assert count==20 and size==256
color=np.fromfile(r/'surfaces-color.rgba',dtype=np.uint8).reshape(count,size,size,4)
detail=np.fromfile(r/'surfaces-normal.rgba',dtype=np.uint8).reshape(count,size,size,4)
assert np.max(np.abs(np.linalg.norm(detail[...,:3].astype(float)/127.5-1,axis=-1)-1))<.009
for layer in (2,3,14,15,18,19): assert np.min(color[layer,:,:,3])==0 and np.max(color[layer,:,:,3])>=230
for scene in (data['building'],data['snowCabin']):
 panes=[obj['instance'] for obj in scene if obj['instance'][22]==18]
 assert len(panes)==8, 'eight separate glass panes'
 wall=[obj['instance'] for obj in scene if abs(obj['instance'][14]-2.45)<.001 and obj['instance'][22]==27]
 assert len(wall)>=20
 for pane in panes:
  for board in wall:
   overlaps_x=abs(pane[12]-board[12])<(pane[0]+board[0])*.5-.001
   overlaps_y=abs(pane[13]-board[13])<(pane[5]+board[5])*.5-.001
   assert not (overlaps_x and overlaps_y), 'each glass pane must have a clear wall opening'
 gable=next(obj for obj in scene if obj['mesh']==data['meshIds']['roof'])['instance']
 deck=[obj['instance'] for obj in scene if obj['mesh']==data['meshIds']['box'] and abs(obj['instance'][10]-6.4)<.001]
 assert len(deck)==2
 tip=gable[13]+gable[5]*.5
 base=gable[13]-gable[5]*.5
 for slope in deck:
  for x in np.linspace(0.0,gable[0]*.5-.02,21):
   signed_x=np.copysign(x,slope[12]); r=slope[1]/slope[0]
   deck_underside=slope[13]+r*(signed_x-slope[12])-(slope[5]-r*slope[4])*.5
   gable_top=tip+(base-tip)*x/(gable[0]*.5)
   assert gable_top>=deck_underside, 'gable and roof deck must overlap across both slopes'
storehouse=data['buildingForms']['storehouse']
boxes=[]
for obj in storehouse:
 if obj['mesh']==data['meshIds']['box']:
  instance=obj['instance']
  model=np.array(instance[:16]).reshape(4,4).T
  assert np.linalg.det(model[:3,:3])>0, 'storehouse boxes preserve face winding'
  boxes.append((instance[22],model,np.linalg.inv(model)))

def storehouse_solid(x,y,z):
 point=np.array([x,y,z,1.])
 return any(np.max(np.abs((inv@point)[:3]))<.4999 for _,_,inv in boxes)

assert {material for material,_,_ in boxes}=={27,28,31}, 'reuse timber, masonry and stone'
for x in np.linspace(-1.39,1.39,9):
 for y in (.60,1.45,2.50,3.25):
  for z in np.linspace(2.5,4.7,12):
   assert not storehouse_solid(x,y,z), 'the cargo opening leads into the interior'
assert storehouse_solid(1.48,1.45,4.2) and storehouse_solid(-1.48,1.45,4.2), 'jambs bound the opening'
assert storehouse_solid(0,3.38,4.2), 'the lintel bounds the opening above'
assert all(storehouse_solid(3.60,1.45,z) for z in np.linspace(-4.18,4.18,40)), 'the side wall closes every bay'
assert all(storehouse_solid(x,1.45,-4.20) for x in np.linspace(-3.58,3.58,40)), 'the back wall remains closed'
for x in (-1.38,0,1.38):
 assert storehouse_solid(x,.48,4.28), 'the ramp overlaps the floor below the sill'
ramp=next(m for layer,m,_ in boxes if layer==31 and m[2,3]>5)
sill=ramp@np.array([-.5,.5,0,1.])
toe=ramp@np.array([.5,.5,0,1.])
assert np.allclose(sill[:3],[0,.50,4.23],atol=1e-5), 'the ramp joins the floor at cargo height'
assert 0<(sill[1]-toe[1])/(toe[2]-sill[2])<.21, 'the ramp slope is below 21 percent'
for z in (-4.65,0,4.65):
 for x in np.linspace(-.11,.11,11):
  assert storehouse_solid(x,5.69,z), 'cap and slopes close the ridge'

hall=data['buildingForms']['hall']
models=np.array([obj['instance'][:16] for obj in hall]).reshape(-1,4,4).transpose(0,2,1)
assert np.all(np.linalg.det(models[:,:3,:3])>0), 'hall parts preserve face winding'
centers=models[:,:3,3]
half=np.abs(models[:,:3,:3]).sum(axis=2)*.5
lo=centers-half
hi=centers+half
clear=(lo[:,0]<11)&(hi[:,0]>-11)&(lo[:,1]<7.5)&(hi[:,1]>.01)&(lo[:,2]<20)&(hi[:,2]>-20)
assert not np.any(clear), 'the central 22 by 40 metre floor admits fully clear movement'
assert 16.9<hi[:,1].max()<17.2, 'the ridge has the intended height'

inverses=np.linalg.inv(models)
def hall_solid(x,y,z):
 point=np.array([x,y,z,1.])
 return np.any(np.max(np.abs((inverses@point)[:,:3]),axis=1)<.4999)

for side in (-1,1):
 for bay in range(6):
  center=-22.5+9*bay
  for y in (7.65,9.1,11.8):
   for z in (center-.45,center,center+.45):
    for x in (16.15,16.55,16.94):
     assert not hall_solid(side*x,y,z), 'each clerestory bay has a through opening'
  assert hall_solid(side*16.55,4,center), 'the lower wall encloses the hall'
 for x in (-2.2,0,2.2):
  for y in (.08,2.4,4.1):
   for z in (26.15,26.55,26.94):
    assert not hall_solid(x,y,side*z), 'the axial door opens from the floor into the hall'
 assert hall_solid(0,7.35,side*26.55), 'the portal arch closes above the entry'

for z in (-25,0,25):
 for x in (-16,-10,-4,0,4,10,16):
  y=16.83-(16.83-13.02)*abs(x)/17.17
  assert hall_solid(x,y-.18,z) and hall_solid(x,y+.18,z), 'the roof has thickness across the span'
for x in (-10.9,0,10.9):
 for z in (-19.9,0,19.9):
  assert hall_solid(x,-.06,z), 'the central floor is continuous underneath the joints'

lights=data['hallLights']
assert len(lights)==8 and len({tuple(light['position']) for light in lights})==8
emissive=np.array([o['instance'][12:15] for o in hall if o['instance'][22]==150 and o['instance'][23]>0])
assert len(emissive)==36, 'each standing lantern and suspended lamp has a luminous core'
for light in lights:
 x,y,z=light['position']
 assert light['color']==[1,.58,.24] and 18<=light['intensity']<=45
 relative=emissive-np.array([x,y,z])
 if y<4:
  assert light['radius']==6.4 and np.min(np.linalg.norm(relative,axis=1))<.001
 else:
  assert light['radius']==16 and np.sum((abs(relative[:,1]-.05)<.001)&
   (abs(np.linalg.norm(relative[:,[0,2]],axis=1)-1.62)<.001))==8
print('PASS: mesh tiers, building geometry, hall openings and lamps, plant hierarchy and 20 Blender surface layers')
