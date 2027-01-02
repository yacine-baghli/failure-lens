"""Failure Lens cell 01. Original meshes and analytical two-link inverse kinematics."""
import bpy
import bmesh
from math import atan2, cos, sin, sqrt, pi
from mathutils import Matrix, Vector
from motion import CONTACT, SIDE, TRAY, pose

BASE = Vector((-.318,.134,.166))
ARM = (.310,.326)
HINGE = .187
Z = Vector((0,0,1))
Y = Vector((0,1,0))
SIDEWAYS = (pi/2,0,0)
counter = 0
group = None
web_mesh = False


def coll(name):
    global group
    group = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(group)
    return group


def color(hexcode):
    def linear(s):
        x = int(s,16)/255.
        return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
    return (*(linear(hexcode[i:i+2]) for i in (0,2,4)),1)


def mat(name, hexcode, rough=.35, metal=0., light=0.):
    m = bpy.data.materials.new("M_"+name)
    m.diffuse_color=color(hexcode)
    p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value=m.diffuse_color
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    if light:
        p.inputs['Emission Color'].default_value=m.diffuse_color
        p.inputs['Emission Strength'].default_value=light
    return m


def materials():
    global white, black, rubber, steel, aluminum, blue, copper, led, concrete, slate, ivory, caution
    white = mat("Porcelain", "E4E8EC",.26,.12)
    ivory = mat("Cover", "D4DBE3",.26,.34)
    black=mat("Anodized", "252B31",.3,.6)
    rubber=mat("Silicone", "121419",.55)
    steel=mat("Steel","8A929C",.24,.95)
    aluminum=mat("Aluminum","C7CED6",.25,.84)
    blue=mat("Ultramarine","125DE9",.31)
    led=mat("Status","43C1FF",.28,.08,1.6)
    copper=mat("Tangerine","FF590A",.34)
    caution=mat("Signal","F49231",.32,.21)
    concrete=mat("Lab","96A3AD",.68)
    slate=mat("Worktop","626971",.55,.22)


def obj(name, data, pos=(0,0,0), parent=None, rot=None, material=None):
    global counter
    counter+=1
    ob=bpy.data.objects.new(f"{name}_{counter:04d}",data)
    group.objects.link(ob)
    if parent:
        ob.parent=parent
    ob.location=pos
    if rot:
        ob.rotation_euler=rot
    if material:
        data.materials.append(material)
    return ob


def node(name,parent=None, pos=(0,0,0)):
    return obj("RIG_"+name,None,pos,parent)


def mesh(name, verts, faces, pos, material, parent=None, rot=None, smooth=False, bevel=0.,segments=4):
    data=bpy.data.meshes.new("Mesh_"+name)
    data.from_pydata(verts,[],faces)
    data.update()
    ob=obj("SM_"+name,data,pos,parent,rot,material)
    if smooth:
        for f in data.polygons:
            f.use_smooth=len(f.vertices)==4
    if bevel:
        b=ob.modifiers.new("Fillet","BEVEL")
        b.width=bevel
        b.segments=(min(segments,2) if bevel>.001 else 1) if web_mesh else segments
        b.harden_normals=True
        b.use_clamp_overlap=True
        w=ob.modifiers.new("PlateNormals","WEIGHTED_NORMAL")
        w.keep_sharp=True
    return ob


def box(pos,size,material,r=.001,parent=None,rot=None,name="Plate",segments=4):
    x,y,z=(n/2 for n in size)
    verts=[(a*x,b*y,c*z) for c in (-1,1) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    faces=[(0,3,2,1),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
    return mesh(name,verts,faces,pos,material,parent,rot,bevel=r,segments=segments)


def surface(name,rings,pos,material,parent=None,rot=None,smooth=True):
    n=len(rings[0])
    verts=sum(rings,[])
    last=len(verts)-n
    faces=[tuple(reversed(range(n))),tuple(range(last,last+n))]
    for k in range(len(rings)-1):
        a=k*n
        faces.extend((a+i,a+(i+1)%n,a+(i+1)%n+n,a+i+n) for i in range(n))
    return mesh(name,verts,faces,pos,material,parent,rot,smooth)


def turn(pos,profile,material,parent=None,rot=None,n=64,name="Turned"):
    if web_mesh:
        r=max(w for _,w in profile)
        n=min(n,8 if r<.005 else 12 if r<.014 else 24 if r<.042 else 40)
    rings=[[(r*cos(i*2*pi/n),r*sin(i*2*pi/n),h) for i in range(n)] for h,r in profile]
    return surface(name,rings,pos,material,parent,rot)


def cyl(pos,r,h,material,bevel=.001,parent=None,rot=None,n=48,name="Axle"):
    a=h/2
    b=min(a*.48,r*.45,bevel)
    if not b or (web_mesh and r<.008):
        profile=[(-a,r),(a,r)]
    elif web_mesh:
        profile=[(-a,r-b),(-a+b,r),(a-b,r),(a,r-b)]
    else:
        profile=[(-a,r-b),(-a+b*.28,r-b*.28),(-a+b,r),(a-b,r),(a-b*.28,r-b*.28),(a,r-b)]
    return turn(pos,profile,material,parent,rot,n,name)


def pipe(points,r,material,parent=None,name="Hose"):
    data=bpy.data.curves.new(name,'CURVE')
    data.dimensions='3D'
    data.resolution_u=5 if web_mesh else 12
    data.bevel_depth=r
    data.bevel_resolution=1 if web_mesh else 4
    data.use_fill_caps=True
    s=data.splines.new('BEZIER')
    s.bezier_points.add(len(points)-1)
    for b,p in zip(s.bezier_points,points):
        b.co=p
        b.handle_left_type=b.handle_right_type='AUTO'
    return obj("SM_"+name,data,parent=parent,material=material)


def bolts(radius, y, parent, count=6, size=.0038):
    sign=1 if y>0 else -1
    for i in range(count):
        a=(i+.5)*2*pi/count
        x,z=radius*cos(a), radius*sin(a)
        cyl((x,y,z),size,.0015,steel,.0004,parent,SIDEWAYS,20,"Bolt")
        cyl((x,y+sign*.00085,z),size*.57,.0005,rubber,.00008,parent,SIDEWAYS,6,"Hex")


def joint(name,r,t,parent):
    hub=node(name,parent)
    cyl((0,0,0),r,t,white,r*.22,hub,SIDEWAYS,80,"Shoulder")
    for s in [-1,1]:
        face=t/2*s
        for dz,rad,depth,m,b in [
            (.001,.84,.009,black,.002),(.006,.76,.006,rubber,.001),
            (.008,.62,.008,steel,.001),(.011,.56,.006,black,.001),
            (.014,.33,.003,rubber,.0006),(.0155,.26,.003,black,.0006)]:
            cyl((0,face+s*dz,0),r*rad,depth,m,b,hub,SIDEWAYS,64,"Bearing")
        bolts(.474*r,face+s*.01425,hub,count=6,size=r*.051)
        box((0,face+s*.0171,0),(.018,.0009,.003),led,.00035,hub)
    return hub


def assembly():
    coll("ASSET_Arm")
    root=node("Base")
    cyl((BASE.x,BASE.y,.005),.126,.010,black,.003,root,n=80,name="Foot")
    cyl((BASE.x,BASE.y,.015),.114,.012,aluminum,.003,root,n=80,name="Flange")
    for i in range(8):
        a=i*2*pi/8
        x,y=BASE.x+.101*cos(a),BASE.y+.101*sin(a)
        cyl((x,y,.023),.007,.006,black,.001,root,n=20,name="Anchor")
        cyl((x,y,.026),.004,.001,rubber,.0002,root,n=6,name="Socket")
    turn((BASE.x,BASE.y,0),[(.019,.090),(.022,.093),(.04,.092),(.049,.088),(.052,.083)],black,root)
    cyl((BASE.x,BASE.y,.053),.081,.009,steel,.002,root,n=80,name="Base")
    cyl((BASE.x,BASE.y,.057),.080,.004,led,.001,root,n=80,name="Ring")
    turn((BASE.x,BASE.y,0),[(.059,.080),(.063,.083),(.076,.082),(.143,.072),(.164,.066),(.169,.058)],white,root)
    twist=node("Yaw",root,BASE)
    joint("Axis1",.074,.131,twist)
    shoulder=node("UpperLink",root)
    elbow=node("Elbow",root)
    joint("Axis2",.067,.126,elbow)
    lower=node("LowerLink",root)
    wrist=node("Wrist",root)
    joint("Axis3",.049,.097,wrist)
    for part,length,r in [(shoulder,ARM[0],.066),(lower,ARM[1],.056)]:
        a,b=length*.19,length*.81
        turn((0,0,0),[(.010,r*.86),(.029,r*1.02),(.047,r*1.03),(a,r),
                       (a+.024,r*.93),(b-.030,r*.79),(b,r*.78),(length-.022,r*.82),
                       (length-.008,r*.73)],white,part,n=80,name="Link")
        for z,radius in [(a+.009,r*.983),(b-.009,r*.799)]:
            cyl((0,0,z),radius,.0065,ivory,.001,part,n=72,name="Ferrule")
            cyl((0,0,z+.0004),radius+.0005,.0016,black,.0006,part,n=72,name="Seal")
        # Slim service panel, flush with the taper.
        box((0,-r*.888,length/2),(.032,.006,.088),ivory,.0024,part,(-.064,0,0))
        for z in (-.028,.028):
            cyl((0,-r*.888-.0025+.064*z,length/2+z),.0023,.001,steel,.0002,part,SIDEWAYS,12,"Latch")
        if part==lower:
            for j in range(3):
                box((0,-r*.888-.0028+(.064*(j-1)*.006),length/2+(j-1)*.006),
                    (.017,.0007,.0023),black,.00028,part,(-.064,0,0))
            pipe([(-.032,.005,.03),(-.074,.005,.067),(-.076,.005,.148),(-.063,.005,.231),
                  (-.056,.005,.282),(-.03,.005,.305)],.0065,rubber,part)
            for z in (.10,.222):
                box((-.062,.006,z),(.036,.02,.014),black,.004,part)
    grip=node("EndEffector",root)
    for z,r,h,m in [(.15,.043,.022,white),(.136,.041,.011,black),(.128,.038,.008,aluminum),
                     (.123,.034,.006,black),(.116,.039,.010,steel),(.109,.041,.007,black)]:
        cyl((0,0,z),r,h,m,.0015,grip,n=56,name="ToolChanger")
    box((0,0,.087),(.158,.079,.047),black,.009,grip,name="Gripper")
    box((0,-.039,.087),(.103,.004,.030),rubber,.0018,grip)
    box((0,-.041,.087),(.027,.0015,.004),led,.0007,grip)
    box((0,0,.064),(.168,.072,.008),aluminum,.002,grip)
    box((0,0,.059),(.132,.046,.005),rubber,.001,grip)
    for s in (-1,1):
        cyl((s*.064,-.0395,.087),.004,.002,steel,.0007,grip,SIDEWAYS,n=16)
    fingers=[]
    for s in (-1,1):
        fork=node("Finger",grip)
        fingers.append(fork)
        box((s*.007,0,.049),(.027,.06,.019),steel,.003,fork)
        box((s*.010,0,.013),(.016,.040,.079),black,.0035,fork)
        box((s*.0028,0,0),(.0056,.042,.055),rubber,.0015,fork)
        for z in (.015,-.015):
            cyl((s*.010,-.020,z),.003,.002,steel,.0005,fork,SIDEWAYS,16)
        box((s*.017,0,-.011),(.0026,.033,.008),caution,.001,fork)
    return twist,shoulder,elbow,lower,wrist,grip,fingers


def orient(ob,loc,yaxis,zaxis):
    ob.matrix_world = Matrix.Translation(loc) @ Matrix((yaxis.cross(zaxis), yaxis, zaxis)).transposed().to_4x4()


def articulate(arm, p):
    twist,link1,elbow,link2,wrist,grip,fingers=arm
    grip.location=p["tcp"]
    for s,ob in zip((-1,1),fingers):
        ob.location.x=s*p["opening"]/2
    end=Vector(p["tcp"])+Z*HINGE
    reach=end-BASE
    d=reach.length
    u,v=ARM
    assert abs(u-v)<d<u+v, "out of reach"
    # Cosine rule with the elbow above the shoulder-wrist line.
    axis=Z.cross(reach).normalized()
    along=(u*u-v*v+d*d)/(2*d)
    mid=BASE+reach.normalized()*along+reach.normalized().cross(axis)*sqrt(u*u-along*along)
    orient(twist,BASE,axis,Z)
    orient(link1,BASE,axis,(mid-BASE).normalized())
    orient(elbow,mid,axis,Z)
    orient(link2,mid,axis,(end-mid).normalized())
    orient(wrist,end,axis,Z)


def tray(material):
    rings=[]
    # Height, half width, corner radius. Single sealed shell, including the lip.
    for h,w,r in [(0,.103,.015),(.002,.108,.018),(.006,.109,.018),(.040,.112,.020),
                  (.043,.111,.019),(.044,.108,.017),(.043,.105,.015),(.04,.104,.014),
                  (.014,.102,.014),(.010,.100,.013),(.009,.097,.012)]:
        ring=[]
        for j in range(4):
            theta=j*pi/2
            cx=cos(theta+pi/4)*sqrt(2)*(w-r)
            cy=sin(theta+pi/4)*sqrt(2)*(w-r)
            for k in range(10):
                a=theta+pi*k/18
                ring.append((cx+r*cos(a),cy+r*sin(a),h))
        rings.append(ring)
    surface("Tray",rings,(*TRAY,0),material)
    for side in (-1,1):
        for k in range(6):
            # Ribbing molded into the outside wall.
            box((TRAY[0]+side*.110,TRAY[1]+(k-2.5)*.013,.022),(.003,.004,.028),material,.001)


def props(task):
    coll("ASSET_Task")
    if task!="drawer":
        tray(blue if task=="place" else mat("Teal","0BB57B",.32))
        if task=="place":
            return [box((0,0,0),(SIDE,)*3,copper,.006,name="OrangeBlock",segments=6)]
        cylinder=cyl((0,0,0),CONTACT,SIDE,mat("Yellow","FFC109"),.005,n=80,name="YellowCylinder")
        cube=box((0,0,0),(SIDE,)*3,mat("Pink","F8387F"),.006,name="Distractor")
        return [cylinder,cube]
    cabinet=mat("Cabinet","1A536C",.34,.14)
    maple=mat("Drawer","EA9752",.34)
    x=.066
    box((x,.332,.025),(.392,.393,.042),cabinet,.009)
    for side in (-1,1):
        box((x+side*.182,.331,.13),(.028,.39,.20),cabinet,.006)
        box((x+side*.167,.316,.092),(.007,.36,.017),steel,.003)
        for j in (-1,1):
            cyl((x+side*.153,.334+j*.148,.005),.022,.01,rubber)
    box((x,.332,.235),(.396,.398,.026),cabinet,.009)
    box((x,.513,.123),(.34,.026,.218),cabinet,.006)
    box((x,.133,.056),(.339,.015,.020),rubber,.002)
    box((x,.133,.215),(.33,.009,.014),rubber,.002)
    panel=node("Drawer")
    box((0,.123,.134),(.332,.028,.143),maple,.009,panel)
    box((0,.302,.079),(.314,.355,.018),maple,.004,panel)
    for side in [-1,1]:
        box((side*.151,.305,.134),(.017,.355,.12),maple,.004,panel)
        box((side*.161,.305,.104),(.004,.337,.024),steel,.001,panel)
    box((0,.476,.134),(.312,.014,.12),maple,.003,panel)
    box((0,.0965,.125),(.154,.027,.075),black,.008,panel)
    box((0,.083,.125),(.142,.003,.064),rubber,.0012,panel)
    return [panel]


def studio(task):
    coll("ASSET_Workcell")
    table=slate
    if task=="sort":
        table=mat("PaleGrey","9B9A98",.48,.1)
    box((0,.04,-.040),(1.58,1.18,.08),table,.016,name="OpticalBench")
    # Machined work surface with a regular M8 grid and small registration marks.
    for i in range(-7,8):
        for j in range(-5,7):
            x,y=.1*i,.1*j
            cyl((x,y,-.00030),.0049,.00078,steel,0,n=24,name="Rim")
            cyl((x,y,-.00015),.0037,.00061,rubber,0,n=24,name="Bore")
    for i in range(-10,11):
        for j in (-1,1):
            y=j*.317
            box((i*.05,y,.00007),(.0009,.011 if i%2==0 else .005,.00014),ivory,0)
    for s in (-1,1):
        box((s*.551,.0,.00013),(.002,.641,.00025),ivory,0)
        box((0,s*.325,.00010),(1.098,.0009,.00017),ivory,0)
        box((s*.635,.04,.005),(.058,1.12,.012),aluminum,.003)
        for i in (-1,1):
            box((s*.635+i*.011,.04,.011),(.004,1.11,.001),black,.0004)
    box((0,.543,.015),(1.56,.064,.033),aluminum,.005)
    for i in (-1,1):
        box((0,.544+i*.012,.031), (1.56,.004,.002),black,.0005)
    for i in (-.715,.7):
        box((i,.543,.64),(.07,.064,1.28),aluminum,.004)
        box((i,.510,.64),(.008,.005,1.28),rubber,.002)
        box((i,.495,.046),(.084,.04,.093),black,.006)
    # Out-of-focus instrument cabinet and lab wall.
    box((0,1.65,.51),(6,.1,3.8),concrete,.01)
    box((0,1.12,-.21),(4,.63,.60),white,.016)
    box((0,1.12,.09),(4,.63,.024),black,.004)
    for i in range(-5,6):
        box((i*.52,1.595,.40),(.011,.014,2.3),ivory,.003)
    for i in (-.96,-.57,.51,.89):
        box((i,1.10,.29),(.335,.3,.38),white,.014)
        box((i,.943,.28),(.300,.016,.316),black,.006)
        for j in range(6):
            box((i,.933,.16+j*.027),(.237,.004,.005),steel,.001)
        for j in range(3):
            box((i-.07+j*.033,.934,.38),(.014,.004,.008),led,.001)
    for j in range(3):
        pipe([(-.4+j*.012,1.08,.10),(-.43+j*.012,.82,.18),(-.53,.71,.10+j*.012),
              (-.54+j*.01,.38,.025),(-.392,.16,.022)],.007,rubber)
    box((0,1.12,.518),(4,.6,.038),white,.009)
    box((0,.825,.493),(4,.02,.017),mat("Strip","E2F2FF",.35,0,2.),.004)


def lab_studio():
    coll("ASSET_Workcell")
    worktop=mat("Ceramic","C8CBCB",.59,.07)
    mark=mat("Etch","889294",.59,.25)
    dark=mat("Socket","42494F",.5,.1)
    box((0,0,-.04),(9,9,.08),worktop,0,name="Bench")
    for i in range(-6,7):
        for j in range(-4,7):
            x,y=i*.10,j*.10
            if (x+.318)**2+(y-.134)**2<.11**2 or (abs(x-.167)<.106 and abs(y+.045)<.106):
                continue
            cyl((x,y,.00002),.0048,.00016,steel,0,n=24,name="Rim")
            cyl((x,y,.0001),.00335,.00014,dark,0,n=24,name="Bore")
    for i in range(-24,25):
        tick=.007 if i%5 else .016
        box((i*.02,-.2425+tick/2,.00005),(.00065,tick,.0001),mark,0,name="Index")
    for s in (-1,1):
        for t in (-1,1):
            x,y=TRAY[0]+s*.125,TRAY[1]+t*.125
            box((x-s*.014,y,.00005),(.029,.001,.0001),dark,0,name="Register")
            box((x,y-t*.014,.00005),(.001,.027,.0001),dark,0,name="Register")


def setup(task, *, lab=False, web=False, parts=None):
    global web_mesh
    web_mesh=web
    # This script runs inside an isolated bpy Python process, never a user scene.
    assert not bpy.data.filepath
    for ob in list(bpy.context.scene.objects):
        bpy.data.objects.remove(ob,do_unlink=True)
    sc=bpy.context.scene
    sc.name="Cell01"
    sc.unit_settings.system="METRIC"
    sc.unit_settings.scale_length=1
    materials()
    if lab: lab_studio()
    else: studio(task)
    arm=assembly()
    objects=props(task)
    if parts is not None:
        parts.update(arm=arm,objects=objects)
    coll("STAGE_Lighting")
    for pos,aim,power,size,tint in [
        ((-.68,-.65,1.65),(.05,0,.18),55,.89,(1.,.96,.90)),
        ((.73,-.23,1.05),(0,0,.23),14,.82,(.81,.90,1.)),
        ((-.25,.75,.96),(-.13,0,.27),35,.74,(.86,.93,1.)),
        ((.43,-1.24,.68),(.08,0,.19),8,.65,(1.,1.,1.))]:
        light=bpy.data.lights.new("Softbox",'AREA')
        light.energy=power
        light.shape='DISK'
        light.size=size
        light.color=tint
        lamp=obj("Softbox",light,pos)
        lamp.rotation_euler=(Vector(aim)-lamp.location).to_track_quat('-Z','Y').to_euler()
    sc.world=bpy.data.worlds.new("Sky")
    sc.world.color=(.27,.31,.37)
    camdata=bpy.data.cameras.new("Camera")
    cam=obj("Camera",camdata)
    sc.camera=cam
    eye,aim,lens=(.542,-1.32,.776),(-.015,.01,.188),45
    if task=="sort": eye,aim,lens=(.17,-1.075,1.17),(-.012,-.012,.187),43
    if task=="drawer": eye,aim,lens=(.897,-1.24,.832),(-.014,.07,.172),45
    cam.location=eye
    cam.rotation_euler=(Vector(aim)-cam.location).to_track_quat('-Z','Y').to_euler()
    camdata.lens=lens
    camdata.dof.use_dof=True
    camdata.dof.focus_distance=(cam.location-Vector((.015,-.068,.106))).length
    camdata.dof.aperture_fstop=4.5
    camdata.clip_start=.02
    camdata.clip_end=50
    sc.view_settings.view_transform="AgX"
    sc.view_settings.look="AgX - Medium High Contrast"
    frames=[]
    def update(mode,t=0):
        p=mode if isinstance(mode,dict) else pose(task,mode,t)
        articulate(arm,p)
        if task=="drawer":
            objects[0].location=(.066,-p["drawer"],0)
        else:
            for ob,key in zip(objects,("target","distractor")):
                ob.location=p[key]
            if "q" in p:
                objects[0].rotation_mode='QUATERNION'
                objects[0].rotation_quaternion=p["q"]
        bpy.context.view_layer.update()
        return p
    return sc,update

