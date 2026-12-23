"""Build the editable shelf and one vertex-coloured mesh per meadow pickup."""
from math import cos, sin, pi, tau
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector as V

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.name = 'Rabitcon | Finds of the valley'
scene.world = bpy.data.worlds.new('Meadow')
scene.world.color = (.36, .42, .49)
mat = bpy.data.materials.new('Enamel')
mat.use_nodes = True
nodes = mat.node_tree.nodes
color = nodes.new('ShaderNodeVertexColor')
color.layer_name = 'Finish'
shader = nodes.get('Principled BSDF')
mat.node_tree.links.new(color.outputs[0], shader.inputs['Base Color'])
shader.inputs['Roughness'].default_value = .28
shader.inputs['Metallic'].default_value = .19
X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
gold = 'ffc044'
light = 'fff0a2'

class Find:
    def __init__(self, name):
        self.name = name
        self.vertices, self.faces, self.colors, self.shading = [], [], [], []

    def surface(self, rows, palette, smooth=True):
        n = len(rows[0])
        base = len(self.vertices)
        for i, row in enumerate(rows):
            tint = palette if isinstance(palette,str) else palette[i]
            self.vertices.extend(row)
            self.colors.extend([tint]*n)
            if i:
                for j in range(n):
                    a = base+(i-1)*n+j
                    b = base+(i-1)*n+(j+1)%n
                    self.faces.append((a,b,b+n,a+n))
                    self.shading.append(smooth)
        self.faces.extend([tuple(reversed(range(base,base+n))),tuple(range(len(self.vertices)-n,len(self.vertices)))])
        self.shading.extend([False,False])

    def turn(self, origin, axis, profile, tint, n=14, smooth=True):
        axis = axis.normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        ring = [cos(j*tau/n)*u+sin(j*tau/n)*v for j in range(n)]
        self.surface([[origin+h*axis+r*p for p in ring] for h,r in profile],tint,smooth)

    def save(self):
        geo = bpy.data.meshes.new(self.name)
        geo.from_pydata(self.vertices,[],self.faces)
        geo.materials.append(mat)
        attr = geo.color_attributes.new(name='Finish',type='BYTE_COLOR',domain='POINT')
        for item,c in zip(attr.data,self.colors):
            item.color_srgb = [int(c[i:i+2],16)/255 for i in (0,2,4)]+[1]
        for face,smooth in zip(geo.polygons,self.shading):
            face.use_smooth = smooth
        bm = bmesh.new()
        bm.from_mesh(geo)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(geo)
        bm.free()
        geo.update()
        obj = bpy.data.objects.new(self.name,geo)
        scene.collection.objects.link(obj)
        obj.location.x = len(scene.objects)*1.25-3.75
        return obj

# Convex bevels around a scalloped ruby, a recessed band and two reflected highlights.
ruby = Find('heart')
a = [tau*i/48 for i in range(48)]
shape = [V((.31*sin(t)**3,0,.324*(.8125*cos(t)-.3125*cos(2*t)-.125*cos(3*t)-.0625*cos(4*t)+.15))) for t in a]
ruby.surface([[s*p+y*Y for p in shape] for y,s in
              [(-.125,.48),(-.108,.76),(-.073,.94),(-.018,1),(.018,1),(.073,.94),(.108,.76),(.125,.48)]],
             ['ff6674','ff2649','f40b3d','ba0029','ba0029','f40b3d','ff2649','ff6674'])
ruby.surface([[s*p+y*Y for p in shape] for y,s in [(-.018,1.002),(-.01,1.017),(.01,1.017),(.018,1.002)]],gold)
for sign in (1,-1):
    ruby.turn(V((-.142,sign*.113,.155)),sign*Y,[(0,.035),(.012,.025)],'fff2e3',10)
    ruby.turn(V((-.192,sign*.104,.105)),sign*Y,[(0,.013),(.012,.009)],'ffbaba',8)
ruby.save()

carrot = Find('carrot')
carrot.turn(-.35*Z,Z,[(0,.011),(.065,.045),(.24,.102),(.37,.14),(.431,.134),(.46,.1),(.472,.04)],
            ['ff6820','eb4809','ff7409','ff8e12','ffb629','ff8f13','e64703'])
for h,r in [(-.207,.073),(-.102,.107),(.014,.141)]:
    carrot.turn(h*Z,Z,[(0,r),(.009,r+.003)],'dc4904')
for i in range(7):
    d = V((.68*cos(i*2.4),.66*sin(i*2.4),1.15 if i%2 else .7))
    carrot.turn(.093*Z,d,[(0,.017),(.103,.025),(.202,.057),(.265,.047),(.31,.004)],
                ['376321','6a9423','75c517','95e623','d5fd47'],6,False)
veg = carrot.save()
veg.rotation_euler.y = .38

coin = Find('coin')
coin.turn(V(),Y,[(-.052,.247),(-.045,.264),(.045,.264),(.052,.247)],['ffe085',gold,'f08a10','ffe085'],36)
for i in range(26):
    d = V((cos(tau*i/26),0,sin(tau*i/26)))
    coin.turn(d*.262,Y,[(-.033,.006),(.033,.006)],'b5661d',5)
for sign in (-1,1):
    axis = sign*Y
    coin.turn(V(),axis,[(.052,.245),(.067,.226),(.068,.201),(.054,.184)],['ffb625',light,'ffec87','c97207'],36)
    pts = [(0,.16),(.05,.054),(.14,0),(.05,-.041),(0,-.16),(-.05,-.041),(-.14,0),(-.05,.054)]
    coin.surface([[V((x*s,sign*h,z*s)) for x,z in pts] for h,s in [(.054,1),(.081,.93),(.094,.61)]],
                 ['a94e00','ffcf46','fff8bf'],False)
coin.save()

crystal = Find('crystal')
crystal.turn(V(),Z,[(-.335,.011),(-.018,.19),(.15,.179),(.338,.047)],
             ['0749ac','09d8ce','76fbfc','e5ffff'],6,False)
crystal.turn(V(),Z,[(-.041,.189),(-.017,.204),(.001,.192)],['c88a16',light,gold],6,False)
for i in range(6):
    d = V((cos(tau*i/6),sin(tau*i/6),0))
    crystal.turn(.17*d-.018*Z,d,[(0,.034),(.03,.024),(.039,.011)],light,7)
crystal.save()

# Low, unmistakably spiky clumps by the rarer crystals.
thorns = Find('briar')
for i in range(12):
    d = V((cos(2.4*i),sin(2.4*i),0))
    start = d*(i%3)*.11-Z*.09
    stem = (d*(.3+.08*(i%4))+Z*(.52+.17*cos(i*3))).normalized()
    thorns.turn(start,stem,[(0,.074),(.29,.074),(.43,.054),(.61,.002)],['291634','54213c','bf4078','ffcecc'],6,False)
    for side in (-1,1):
        thorns.turn(start+.33*stem,side*Z.cross(d)+.64*Z,[(0,.046),(.18,.002)],['931449','ffd0ad'],6,False)
thorns.save()
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender/Collectibles.blend'))
# Each instance in the game gets its world position separately.
for ob in scene.objects:
    ob.location.x = 0
bpy.ops.export_scene.gltf(filepath=str(ROOT/'public/models/collectibles.glb'),export_format='GLB',
                          export_vertex_color='ACTIVE',export_all_vertex_colors=True)
