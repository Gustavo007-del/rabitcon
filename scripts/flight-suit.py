"""Rebuild FlightSuit.blend and flight-suit.glb with Blender in background mode.

The suit uses the rabbit's Y-up rest coordinates, with +Z toward the nose.
Each object origin is a mechanical pivot. Socket metadata keeps these pivots
attached to the same joints in the browser, including during banking.
"""
import math
from pathlib import Path
import bpy
from mathutils import Vector as V
from math import sin, cos, pi

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = 'Rabitcon | Alpine flight equipment'
scene.render.engine = 'CYCLES'
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = .72 / 1.819
scene.world = bpy.data.worlds.new('Meadow workshop')
scene.world.color = (.46, .51, .56)
suit = bpy.data.collections.new('Flight gear • assembled')
scene.collection.children.link(suit)
X,Y,Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
TAU=2*pi
ink,hide,welt='13212a','673829','b57245'
gold,shine,alloy='dfa54a','ffe69c','a2b8b5'
fir,jade,slate='0a4845','16817a','243c45'
stripe,signal,blue='fff0c7','66f9ff','095773'
def linear(h):
    return [((int(h[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)]+[1]
def xyz(p):
    return (p[0],-p[2],p[1])

mat=bpy.data.materials.new('Enamel, leather and brushed alloy')
mat.use_nodes=True
nodes=mat.node_tree.nodes
shader=nodes.get('Principled BSDF')
color=nodes.new('ShaderNodeVertexColor')
color.layer_name='Finish'
mat.node_tree.links.new(color.outputs[0],shader.inputs['Base Color'])
shader.inputs['Metallic'].default_value=.24
shader.inputs['Roughness'].default_value=.31

class Part:
    def __init__(self,name,origin,socket,joint):
        self.name,self.o,self.socket,self.offset=name,V(origin),socket,V(origin)-V(joint)
        self.vertices,self.faces,self.colors,self.flat=[],[],[],[]
    def face(self,indices,flat):
        self.faces.append(indices)
        self.flat.append(flat)
    def loft(self,rows,colors,flat=False,caps=True):
        n=len(rows[0])
        base=len(self.vertices)
        for i,row in enumerate(rows):
            tint=linear(colors if isinstance(colors,str) else colors[i])
            for p in row:
                self.vertices.append(xyz(V(p)-self.o))
                self.colors.append(tint)
            if not i:continue
            for j in range(n):
                a=base+(i-1)*n+j
                b=base+(i-1)*n+(j+1)%n
                self.face((a,b,b+n,a+n),flat)
        if caps:
            self.face(tuple(reversed(range(base,base+n))),True)
            self.face(tuple(range(len(self.vertices)-n,len(self.vertices))),True)
    def dial(self,at,axis,u,profile,col,n=16,aspect=1):
        # Radius/axial offset pairs describe the turned edges and bezels.
        v=axis.cross(u).normalized()
        radial=[cos(j*TAU/n)*u+aspect*sin(j*TAU/n)*v for j in range(n)]
        self.loft([[V(at)+axis*d+r*a for a in radial] for r,d in profile],col)
    def stud(self,at,axis,u,r,col=shine):
        self.dial(at,axis,u,[(r,0),(r*.9,r*.48),(r*.46,r*.7)],col,8)
    def wire(self,path,r,col,n=6):
        path=list(map(V,path))
        rows=[]
        for i,p in enumerate(path):
            t=(path[min(len(path)-1,i+1)]-path[max(0,i-1)]).normalized()
            u=(t.orthogonal() if not i else u-t*u.dot(t)).normalized()
            v=t.cross(u)
            rows.append([p+r*(cos(j*TAU/n)*u+sin(j*TAU/n)*v) for j in range(n)])
        self.loft(rows,col)
    def plate(self,points,normal,d,col):
        points=list(map(V,points))
        if (points[1]-points[0]).cross(points[2]-points[0]).dot(normal)<0:points.reverse()
        mid=sum(points,V((0,0,0)))/len(points)
        self.loft([points,[p+normal*d*.76 for p in points],
                   [p.lerp(mid,.052)+normal*d for p in points]],col,flat=True)
    def finish(self):
        geo=bpy.data.meshes.new(self.name)
        geo.from_pydata(self.vertices,[],self.faces)
        geo.materials.append(mat)
        attr=geo.color_attributes.new(name='Finish',type='BYTE_COLOR',domain='POINT')
        for item,c in zip(attr.data,self.colors):item.color=c
        for f,flat in zip(geo.polygons,self.flat):f.use_smooth=not flat
        geo.update()
        obj=bpy.data.objects.new(self.name,geo)
        obj.location=xyz(self.o)
        obj['socket']=self.socket
        obj['offset']=list(self.offset)
        suit.objects.link(obj)

head=(0,-.11,.39)
pivot=(0,.196,.527)
band=Part('Headband',pivot,'Head',head)
frame=Part('Goggles',pivot,'Head',head)
glass=Part('Lenses',pivot,'Head',head)
# Tapered leather cap band. The arch at the nape leaves both ears free.
def arc(y,r):
    return [V((r*sin(a),y+.025*cos(a),.548+.319*cos(a))) for a in
            [1.30+(TAU-2.60)*k/36 for k in range(37)]]
band.loft([[p-Y*.053,p+Y*.053,p+Y*.054+V((p.x,0,p.z-.548)).normalized()*.022,
            p-Y*.053+V((p.x,0,p.z-.548)).normalized()*.022] for p in arc(.192,.281)],hide)
for y in [.151,.233]:
    band.wire(arc(y,.305),.007,welt)
band.wire(arc(.192,.306),.013,ink)
band.dial((0,.171,.232),-Z,X,[(.064,-.018),(.068,.008),(.061,.018),(.045,.02)], [hide,gold,shine,fir],16)
band.stud((0,.171,.21),-Z,X,.022,signal)
for sign in (-1,1):
    side=X*sign
    # The padded leather seals sit between the fur and brass retaining rings.
    normal=V((sign*.675,0,.738)).normalized()
    u=Y.cross(normal)
    eye=V((sign*.216,.19,.778))
    frame.dial(eye,normal,u,[(.14,-.116),(.176,-.064),(.178,-.035),(.172,-.014),(.156,-.005)],
               [hide,hide,welt,hide,ink],32,.883)
    frame.dial(eye,normal,u,[(.16,-.018),(.167,-.009),(.163,.014),(.153,.024),(.138,.026),(.132,.017)],
               [gold,shine,gold,shine,gold,ink],32,.891)
    glass.dial(eye,normal,u,[(.135,.023),(.125,.038),(.095,.052),(.053,.063),(.012,.067)],
               blue,32,.886)
    for j in range(8):
        a=(j+.5)*pi/4
        frame.stud(eye+normal*.023+u*(.153*cos(a))+Y*(.136*sin(a)),normal,u,.006,shine)
    temple=V((sign*.294,.196,.527))
    frame.wire([temple,temple+Z*.085,eye+u*(sign*.155)-normal*.044],.025,alloy,8)
    band.dial(temple,side,Y,[(.083,-.028),(.088,.012),(.084,.026),(.067,.03),(.057,.038)],
              [hide,ink,gold,gold,jade],20)
    band.stud(temple+side*.039,side,Y,.032,signal)
    for j in range(5):
        a=j*TAU/5
        band.stud(temple+side*.031+Y*(.066*cos(a))+Z*(.066*sin(a)),side,Y,.009,shine)
# Two curved bridge rails, adjuster barrel and a locking screw.
for y,r in [(.206,.019),(.244,.009)]:
    frame.wire([(.135*t,y+.022*(1-t*t),.938-.047*t*t) for t in [-1,-.7,-.4,0,.4,.7,1]],r,gold,8)
frame.dial((0,.229,.938),X,Y,[(.024,-.044),(.027,-.038),(.027,.038),(.024,.044)],
           [gold,slate,slate,gold],12)
frame.stud((0,.229,.962),Z,X,.011,shine)
for piece in [band,frame,glass]:piece.finish()

# Flight vest, double piping, two asymmetric wrist instruments and kick guards.
chest=(0,-.33,-.08)
vest=Part('Gorget',(0,-.245,.2),'Chest',chest)
def collar(y,w,d):
    return [V((sin(a)*w*1.09,y-.062*cos(a),.211+d*cos(a)+.18*max(0,cos(a)))) for a in
            [TAU*(i/32) for i in range(32)]]
vest.loft([collar(*v) for v in [(-.49,.354,.362),(-.424,.39,.404),(-.38,.411,.43),(-.29,.416,.427),
           (-.241,.409,.413),(-.206,.389,.37),(-.177,.36,.334)]],
          [hide,hide,fir,jade,fir,gold,hide])
for y,w,d,r,c in [(-.226,.4,.398,.016,gold),(-.405,.405,.434,.012,shine)]:
    ring=collar(y,w,d)
    vest.wire(ring+[ring[0]],r,c)
clasp=V((0,-.411,.825))
vest.dial(clasp,Z,X,[(.122,-.027),(.128,0),(.124,.017),(.104,.022),(.092,.032)],
          [hide,slate,gold,shine,fir],8)
vest.dial(clasp,Z,X,[(.069,.031),(.061,.043),(.043,.047)], [gold,shine,signal],16)
vest.stud(clasp+Z*.044,Z,X,.036,signal)
for side in [-1,1]:
    for i in range(3):
        x=side*(.14+.036*i)
        vest.wire([(x,-.432,.834-.56*(abs(x)-.1)),(x+side*.022,-.357,.833-.58*(abs(x)-.1))],.01,gold)
vest.finish()
for sign,suffix in [(1,'L'),(-1,'R')]:
    axis=X*sign
    arm=(sign*.165,-.438,.3)
    p=V((sign*.193,-.687,.432))
    cuff=Part('Cuff'+suffix,p,'Arm'+suffix,arm)
    cuff.dial(p,Y,X,[(.117,-.087),(.13,-.08),(.122,-.06),(.128,.033),(.134,.064),(.124,.082)],
              [hide,gold,fir,jade,gold,hide],16,1.19)
    meter=p+axis*.111+Z*.049
    cuff.dial(meter,axis,Y,[(.086,-.047),(.087,.021),(.082,.035),(.069,.042),(.061,.04)],
              [hide,fir,gold,shine,ink],16)
    if sign>0:
        for j in range(7):
            a=j*.69-.36
            cuff.stud(meter+axis*.04+.05*(Y*cos(a)+Z*sin(a)),axis,Y,.007,stripe)
        cuff.wire([meter+axis*.045,meter+axis*.045+Y*.029+Z*.032],.007,signal)
    else:
        for i in [-1,0,1]:
            base=meter+Y*(i*.029)+axis*.045
            cuff.wire([base-Z*.03,base+Z*.03],.008,signal if i<1 else stripe)
    cuff.finish()
    thigh=(sign*.23,-.444,-.403)
    guard=Part('Guard'+suffix,thigh,'Thigh'+suffix,thigh)
    at=V((sign*.431,-.505,-.302))
    guard.dial(at,axis,Y,[(.174,-.047),(.178,-.024),(.159,.026),(.123,.055),(.078,.059)],
               [hide,hide,gold,fir,jade],16,1.19)
    for i in range(3):
        base=at+axis*.06+Y*(i*.044-.045)
        guard.wire([base-Z*.051,base+Z*.051],.011,shine if i==2 else slate)
    guard.finish()

# Back instruments and swept folding fins pivot with the saddle.
S=.72/1.819
saddle=V((0,.32/S-.906,-.125/S))
pod=Part('Manifold',saddle,'Saddle',saddle)
hub=V((0,.061,-.59))
pod.dial(hub,-Z,X,[(.132,-.14),(.146,-.075),(.135,-.022),(.124,.004),(.11,.009),(.091,.018)],
         [hide,fir,jade,gold,shine,slate],12)
pod.dial(hub,-Z,X,[(.078,.018),(.067,.027),(.052,.03)],[alloy,fir,ink],16)
for side in [-1,1]:
    pod.wire([hub+X*side*.098+Z*.09,(side*.244,.11,-.51),(side*.42,.072,-.395)],.023,alloy,8)
    pod.wire([hub+X*side*.107+Z*.072,(side*.24,.073,-.547),(side*.435,.05,-.423)],.011,gold,6)
    pod.wire([(side*.11,.10,-.51),(side*.272,.149,-.38),(side*.453,.112,-.335)],.021,gold,8)
for i in [-1,0,1]:
    w=.047-.009*abs(i)
    pod.wire([(-w,.061+i*.033,-.624),(w,.061+i*.033,-.624)],.009,signal)
for j in range(6):
    a=j*TAU/6
    pod.stud(hub-Z*.012+.098*(X*cos(a)+Y*sin(a)),-Z,X,.01,shine)
pod.finish()
for sign,suffix in [(1,'L'),(-1,'R')]:
    hinge=V((sign*.682,.072,-.316))
    fin=Part('Wing'+suffix,hinge,'Saddle',saddle)
    fin.dial(hinge,X*sign,Y,[(.098,-.05),(.102,.018),(.094,.04),(.07,.045)],
             [ink,gold,gold,jade],16)
    # Cambered wing with brass leading edge, ivory inlay and a tip light.
    def pt(t,chord,y=0):
        return hinge+V((sign*(.015+t*.64),t*.205+.042*sin(t*pi)+y,
                        .153-.338*t-(.354-.225*t)*chord))
    outline=[(0,.12),(.13,0),(.93,0),(1,.1),(1,.77),(.89,1),(.22,1),(0,.81)]
    fin.plate([pt(t,c) for t,c in outline],Y,.056,[fir,gold,jade])
    for a,b,col in [(.07,.12,gold),(.76,.85,stripe),(.87,.92,gold)]:
        fin.plate([pt(a,.035,.056),pt(b,.035,.056),pt(b,.95,.056),pt(a,.95,.056)],Y,.007,col)
    fin.wire([pt(t,0,.048) for t in [.12,.32,.58,.91]],.015,shine)
    fin.wire([pt(t,1,.036) for t in [.21,.42,.7,.89]],.017,gold)
    fin.wire([pt(1,.12,.033),pt(1,.78,.033)],.023,signal,8)
    for t in [.22,.3,.38]:
        fin.wire([pt(t,.24,.061),pt(t+.04,.77,.061)],.013,ink)
    fin.finish()

# Export just the mechanical pieces in their native rest frame. The reference
# rabbit and pack are included only in the editable file to check the fit.
bpy.ops.export_scene.gltf(filepath=str(ROOT/'public/models/flight-suit.glb'),
    export_format='GLB', export_extras=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True)
bpy.context.preferences.filepaths.save_version=0
for name in ['rabbit','jetpack']:
    guide=bpy.data.collections.new('Fit guide | '+name)
    scene.collection.children.link(guide)
    before=set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/('public/models/'+name+'.glb')),import_pack_images=True)
    objects=set(scene.objects)-before
    for ob in objects:
        for collection in list(ob.users_collection):collection.objects.unlink(ob)
        guide.objects.link(ob)
        if not ob.parent and name=='jetpack':
            ob.location=-ob.location.x/S,-ob.location.y/S,ob.location.z/S-.906
            ob.rotation_mode='XYZ'
            ob.rotation_euler.z+=pi
            ob.scale/=S
    guide.hide_select=True
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender/FlightSuit.blend'))
print('Exported',len(suit.objects),'rig attachments')
