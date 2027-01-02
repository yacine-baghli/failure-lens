"""Bake and merge the original laboratory into 12 rigid parts, then export glTF.
Run with the Python dependencies in scripts/requirements.txt.
"""
import json
import math
import struct
from collections import defaultdict
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from scene import setup

LABELS = ('Yaw', 'UpperLink', 'Elbow', 'LowerLink', 'Wrist', 'Gripper', 'LeftJaw', 'RightJaw')
ROOT = Path(__file__).resolve().parent.parent


def joints(parts):
    *arm, fingers = parts['arm']
    return dict(zip([*arm, *fingers], LABELS)) | {parts['objects'][0]: 'Payload'}


def face_atlas(mesh):
    """Independent planar tiles for future printed legends. Unused UVs stay out of the GLB."""
    layer=mesh.uv_layers.new(name="FaceAtlas")
    n=math.ceil(math.sqrt(len(mesh.polygons)))
    for i,poly in enumerate(mesh.polygons):
        local=poly.normal.to_track_quat('Z','Y').inverted()
        coords=[local @ mesh.vertices[j].co for j in poly.vertices]
        axes=[]
        for axis in (0,1):
            values=[p[axis] for p in coords]
            lo,hi=min(values),max(values)
            axes.append([.045+.91*(v-lo)/max(1e-10,hi-lo) for v in values])
        for j,index in enumerate(poly.loop_indices):
            layer.data[index].uv=((i%n+axes[0][j])/n,(i//n+axes[1][j])/n)


def shade(mesh):
    """Short-distance cosine-weighted ambient occlusion within a single rigid part.
    Dynamic cross-part shadows are added during rendering in Three.js.
    """
    tree=BVHTree.FromPolygons([v.co for v in mesh.vertices],[p.vertices[:] for p in mesh.polygons])
    rays=[]
    n=48
    for j in range(n):
        r=math.sqrt((j+.5)/n)
        angle=2.39996323*j
        rays.append(Vector((math.cos(angle)*r,math.sin(angle)*r,math.sqrt(1-r*r))))
    occlusion=mesh.color_attributes.new(name="Occlusion",type='BYTE_COLOR',domain='POINT')
    mesh.color_attributes.active_color=occlusion
    for i,vertex in enumerate(mesh.vertices):
        frame=vertex.normal.to_track_quat('Z','Y')
        start=vertex.co+vertex.normal*.00012
        hits=[tree.ray_cast(start,frame @ ray,.035)[-1] for ray in rays]
        value=1-.70*sum(1-d/.035 for d in hits if d is not None)/n
        occlusion.data[i].color=(value,value,value,1)


def build():
    parts={}
    sc,update=setup('place',lab=True,web=True,parts=parts)
    update('hover',4.9)
    pivots=joints(parts)
    deps=bpy.context.evaluated_depsgraph_get()
    groups=defaultdict(list)
    # Evaluate bevels, tubes and split normals before batching by moving link.
    for ob in list(sc.objects):
        if ob.type not in ('MESH','CURVE'):
            continue
        parent=ob
        while parent and parent not in pivots:
            parent=parent.parent
        role={'ASSET_Workcell':'Bench','ASSET_Task':'Tray','ASSET_Arm':'Mount'}[ob.users_collection[0].name]
        label=pivots.get(parent,role)
        origin=parent.matrix_world if parent else Matrix.Identity(4)
        mesh=bpy.data.meshes.new_from_object(ob.evaluated_get(deps),depsgraph=deps)
        part=bpy.data.objects.new('Source_'+ob.name,mesh)
        sc.collection.objects.link(part)
        part.matrix_world=ob.matrix_world.copy()
        groups[label].append((part,origin.copy()))
    baked=[]
    for label,items in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        pivot=items[0][1]
        # Joining into the first mesh preserves Blender's custom split normals.
        first=items[0][0]
        for obj,_ in items:
            obj.select_set(True)
        bpy.context.view_layer.objects.active=first
        if len(items)>1:
            bpy.ops.object.join()
        first.data.transform(pivot.inverted()@first.matrix_world)
        first.matrix_world=pivot
        first.name=label
        first.data.name='Mesh_'+label
        first.data.update()
        face_atlas(first.data)
        if label not in ('Bench','Payload'):
            shade(first.data)
        baked.append(first)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in baked:
        ob.select_set(True)
    bpy.context.view_layer.objects.active=baked[0]
    bpy.context.view_layer.update()
    return baked


def export():
    objects=build()
    path=ROOT/'public'/'cell.glb'
    result=bpy.ops.export_scene.gltf(
        filepath=str(path),use_selection=True,export_format='GLB',export_yup=True,export_apply=True,
        export_texcoords=False,export_normals=True,export_tangents=False,export_vertex_color='ACTIVE',
        export_materials='EXPORT',export_animations=False,export_skins=False,export_morph=False,
        export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression',
        export_cameras=False,export_lights=False)
    assert 'FINISHED' in result
    data=path.read_bytes()
    magic,version,size,length,name=struct.unpack_from('<4sIIII',data)
    assert (magic,version,size)==(b'glTF',2,len(data))
    gltf=json.loads(data[20:20+length])
    names={n['name'] for n in gltf['nodes']}
    assert all(o.name in names for o in objects)
    meshes={m['name']:sum(gltf['accessors'][p['indices']]['count']//3 for p in m['primitives']) for m in gltf['meshes']}
    print(json.dumps(dict(bytes=size,triangles=sum(meshes.values()),meshes=meshes,
                          materials=len(gltf['materials']),draws=sum(len(m['primitives']) for m in gltf['meshes']),
                          extensions=gltf.get('extensionsRequired',[])),indent=2))


if __name__=='__main__':
    export()
