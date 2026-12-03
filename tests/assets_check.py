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
print('PASS: mesh tiers, building geometry, plant hierarchy and 20 Blender surface layers')
