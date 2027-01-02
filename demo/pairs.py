"""Unmarked final frame pairs for the reward repair experiment."""
import json
import sys
from pathlib import Path
from math import cos, sin
from PIL import Image
from cell import bpy, setup, sample, light, settings, render, Vector, X, Y

base=Path('.work/repair')
directory=Path('public/repair')
directory.mkdir(exist_ok=True)
lower='--lower' in sys.argv
pairs=json.loads((base/('lower.json' if lower else 'board.json')).read_text())['pairs']
sc,update=setup('place',lab=True)
light(sc)
settings(sc,1024,40,False)
sc.render.resolution_y=768
sc.render.threads_mode='FIXED'
sc.render.threads=12
sc.cycles.adaptive_threshold=.022
cam=sc.camera
yaw,angle=-.22,.285
aim=Vector((X-.024,Y,.115))
cam.data.lens=77
cam.data.dof.use_dof=False
cam.location=aim+Vector((cos(angle)*sin(yaw),-cos(angle)*cos(yaw),sin(angle)))*(.403*77/36)
cam.rotation_euler=(aim-cam.location).to_track_quat('-Z','Y').to_euler()
sheet=Image.new('RGB',(1024,384*len(pairs)))
for j,(tag,pair) in enumerate(pairs.items()):
    plate=Image.new('RGB',(1024,384))
    for index,trace in enumerate(pair):
        pose=sample(trace,1.6)
        update(pose)
        bpy.context.view_layer.update()
        target=base/(tag+'-'+str(index)+'.png')
        render(sc,target)
        with Image.open(target) as source:
            assert source.size==(1024,768),source.size
            plate.paste(source.convert('RGB').resize((512,384),Image.Resampling.LANCZOS),(index*512,0))
    plate.save(directory/(tag+'.webp'),quality=94,method=6)
    sheet.paste(plate,(0,j*384))
    print(tag,flush=True)
sheet.save(base/('lower.jpg' if lower else 'pairs.jpg'),quality=92)
