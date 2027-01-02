"""Product footage from the same physical trajectories as the browser, evaluated at 24 fps."""
import argparse
import json
from math import cos, sin, pi, exp, log
from pathlib import Path
import sys
import time

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Quaternion, Vector

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from scene import setup, color
from render import settings, render
from motion import TRAY, FLOOR, SIDE

ROOT=Path('.work/cinema')
RATE=24
SHOTS={'hero':('baseline',0,168),'air':('open',1,108),
       'landing':('baseline',1,184),'outro':('retrain',1,120),'cover':('baseline',0,1)}
BASE=Path('.work/lab')
X,Y=TRAY


def lerp(a,b,u):
    return a+(b-a)*u


def ease(f):
    u=min(1,max(0,f))
    return u*u*(3-2*u)


def sample(trace,t):
    at=min(t*120,len(trace['poses'])-1)
    idx=int(at)
    a=trace['poses'][idx]
    b=trace['poses'][min(idx+1,len(trace['poses'])-1)]
    u=at-idx
    result={key:tuple(Vector(a[key]).lerp(Vector(b[key]),u)) for key in ('tcp','target')}
    result['q']=tuple(Quaternion(a['q']).slerp(Quaternion(b['q']),u))
    result['opening']=lerp(a['opening'],b['opening'],u)
    return result


def light(sc):
    lamps=[ob for ob in sc.objects if ob.type=='LIGHT']
    for lamp,energy,size,tint,loc in zip(lamps,[30,7,28,1.6],[.74,.55,.46,.6],
                  [(1,.875,.746),(.70,.86,1),(.765,.864,1),(1,.92,.84)],
                  [(-.69,-.45,.94),(.91,-.32,.85),(.29,.54,.83),(.13,-1.13,.44)]):
        lamp.data.energy=energy
        lamp.data.size=size
        lamp.data.color=tint
        lamp.location=loc
        lamp.rotation_euler=(Vector((.075,Y,.136))-lamp.location).to_track_quat('-Z','Y').to_euler()
    # An elongated reflection in the left edges of the fingers.
    strip=lamps[0].copy()
    strip.data=lamps[0].data.copy()
    sc.collection.objects.link(strip)
    strip.location=(-.15,-.42,.48)
    strip.rotation_euler=(Vector((X,Y,.136))-strip.location).to_track_quat('-Z','Y').to_euler()
    strip.data.shape='RECTANGLE'
    strip.data.size=.05
    strip.data.size_y=.44
    strip.data.energy=.62
    sc.world.color=(.085,.095,.115)
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - High Contrast'
    sc.view_settings.exposure=-.55
    for key,albedo,rough,metal,relief,freq in [
        ('Ceramic','777D83',.57,.42,.000037,1450),
        ('Ultramarine','0747BA',.32,.02,.000018,2370),
        ('Tangerine','FF4600',.39,.1,.000055,1190),
        ('Porcelain','E5E6E5',.35,.09,.000024,1900),
        ('Anodized','292929',.34,.48,.000016,2620),
        ('Silicone','121419',.53,.0,.000031,1200)]:
        mat=bpy.data.materials['M_'+key]
        tree=mat.node_tree
        bsdf=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
        bsdf.inputs['Base Color'].default_value=color(albedo)
        bsdf.inputs['Roughness'].default_value=rough
        bsdf.inputs['Metallic'].default_value=metal
        source=tree.nodes.new('ShaderNodeTexCoord')
        noise=tree.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value=freq
        noise.inputs['Detail'].default_value=1.8
        bump=tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value=.52
        bump.inputs['Distance'].default_value=relief
        tree.links.new(source.outputs['Object'],noise.inputs['Vector'])
        tree.links.new(noise.outputs['Fac'],bump.inputs['Height'])
        tree.links.new(bump.outputs['Normal'],bsdf.inputs['Normal'])


def trajectory(shot,u):
    if shot=='hero':
        return min(1.6,.11+u*1.97)
    if shot=='air':
        return min(1.6,1.392+u*.289)
    if shot=='landing':
        # Slow through the flight and let the clock run to the end of the hold.
        q=(max(0,u-.55)/.45)
        return min(1.6,.536+.70*u+.482*q*q)
    return 1.6


def camera(sc,shot,u,p):
    x,y,z=p['target']
    s=ease(u)
    if shot=='hero':
        yaw=lerp(-.245,.31,s)
        angle=lerp(.42,.235,s)
        width=exp(lerp(log(1.33),log(.655),ease((u-.15)/.85)))
        aim=Vector((lerp(.04,.27,s),lerp(.012,Y,s),lerp(.243,.132,s)))
        lens,stop=63,5.1
    elif shot=='air':
        yaw=lerp(.244,-.136,s)
        angle=.208+.025*s
        width=.51-.028*s
        aim=Vector((.244,Y,lerp(.126,.096,s)))
        lens,stop=78,6.8
    elif shot=='landing':
        yaw=lerp(-.29,.295,s)
        angle=lerp(.20,.332,s)
        width=lerp(.68,.63,s)
        aim=Vector((.7*x+.3*X-.096,Y,lerp(.14,.119,s)))
        lens,stop=67,6.7
    elif shot=='outro':
        yaw=lerp(.26,-.204,s)
        angle=lerp(.366,.63,s)
        width=lerp(.628,.76,s)
        aim=Vector((lerp(.115,.012,s),Y,lerp(.095,.132,s)))
        lens,stop=67,8.
    else:
        yaw,angle,width,lens,stop=.265,.223,.69,75,7.
        aim=Vector((.033,Y,.13))
    cam=sc.camera
    distance=width*lens/36.
    cam.location=aim+Vector((cos(angle)*sin(yaw),-cos(angle)*cos(yaw),sin(angle)))*distance
    cam.rotation_euler=(aim-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=lens
    cam.data.dof.aperture_fstop=stop
    cam.data.dof.focus_distance=(cam.location-Vector((x,y-.023,z))).dot((cam.location-aim).normalized())
    bpy.context.view_layer.update()


def projection(sc,p,t):
    def pixel(point):
        point=world_to_camera_view(sc,sc.camera,Vector(point))
        return [round(point.x,6),round(1.-point.y,6)]
    x,y,z=p['target']
    lo,hi=[],[]
    corners=[]
    for i in [-1,1]:
        for j in [-1,1]:
            for k in [-1,1]:
                point=Vector((x,y,z))+Quaternion(p['q']) @ Vector((i*SIDE/2,j*SIDE/2,k*SIDE/2))
                corners.append(pixel(point))
    return dict(t=t,tcp=p['tcp'],pose=p['target'],center=pixel(p['target']),
        edge=pixel((x+SIDE/2,y,z-SIDE/2)),floor=pixel((x+SIDE/2,y,FLOOR)),
        corners=corners,lip=pixel((X-.109,Y-.109,.044)))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('shot',choices=['all',*SHOTS],default='all',nargs='?')
    parser.add_argument('--width',type=int,default=1920)
    parser.add_argument('--samples',type=int,default=40)
    parser.add_argument('--cpu',action='store_true')
    parser.add_argument('--preview',action='store_true')
    parser.add_argument('--threads',type=int,default=12)
    parser.add_argument('--first',type=int,default=0)
    parser.add_argument('--last',type=int)
    args=parser.parse_args()
    sc,update=setup('place',lab=True)
    light(sc)
    settings(sc,args.width,args.samples,args.cpu)
    sc.render.threads_mode='FIXED'
    sc.render.threads=args.threads
    sc.cycles.adaptive_threshold=.026 if not args.preview else .055
    sc.render.image_settings.compression=10
    print('Using',sc.cycles.device,sc.render.threads,'threads',flush=True)
    for shot,(path,arm,n) in SHOTS.items():
        if args.shot not in [shot,'all']:continue
        trace=json.loads((BASE/f'{path}.json').read_text())['pair'][arm]
        directory=ROOT/(('proof-' if args.preview else '')+f'{shot}-{args.width}-{args.samples}')
        directory.mkdir(parents=True,exist_ok=True)
        records=[]
        for i in range(n):
            u=i/max(1,n-1)
            t=trajectory(shot,u)
            p=sample(trace,t)
            update(p)
            camera(sc,shot,u,p)
            records.append(projection(sc,p,t))
            if i<args.first or (args.last is not None and i>args.last):continue
            if args.preview and i not in (0,n//3,2*n//3,n-1):continue
            target=directory/f'{i:04}.png'
            if target.is_file() and target.stat().st_size>1024:continue
            started=time.perf_counter()
            render(sc,target)
            print(shot,i,'of',n,'t=',round(t,4),'took',round(time.perf_counter()-started,2),flush=True)
        (directory/'projection.json').write_text(json.dumps(records))


if __name__=='__main__':
    main()
