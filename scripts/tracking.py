"""Project simulator bounding volumes, for optional annotations on original clips only."""
import json
import sys
from itertools import product
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from motion import TASKS, FPS, DURATION, pose
from scene import setup

task=sys.argv[1]
scene, _=setup(task)
scene.render.resolution_x=1280
scene.render.resolution_y=720
bpy.context.view_layer.update()


def bbox(p, mode):
    if task=="drawer":
        x,y,z=.066,.123-p["drawer"],.134
        dx,dy,dz=.166,.014,.0715
    else:
        x,y,z=p["distractor" if mode.startswith("wrong") else "target"]
        dx=dy=dz=.039
    points=[world_to_camera_view(scene,scene.camera,Vector((x+i,y+j,z+k)))
            for i,j,k in product([-dx,dx],[-dy,dy],[-dz,dz])]
    left,right=min(pt.x for pt in points),max(pt.x for pt in points)
    top,bottom=1-max(pt.y for pt in points),1-min(pt.y for pt in points)
    assert 0<left<right<1 and 0<top<bottom<1
    return [round(v*100,3) for v in (left,top,right-left,bottom-top)]


coords=[[bbox(pose(task,mode,k/FPS),mode) for k in range(FPS*DURATION)]
        for mode in TASKS[task].policies]
(Path("public/examples")/task/"boxes.json").write_text(json.dumps(coords,separators=(",",":"))+"\n")
print(task,len(coords),coords[0][110])

