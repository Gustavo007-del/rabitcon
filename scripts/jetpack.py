import bpy, math, os

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)

def material(name, color, metallic=0, roughness=.5):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Metallic'].default_value=metallic
    bs.inputs['Roughness'].default_value=roughness
    return m

pine=material('Enamelled forest green',(.044,.26,.22),.26,.28)
brass=material('Brushed brass',(.86,.49,.16),.48,.27)
steel=material('Dark steel',(.085,.12,.13),.56,.35)
leather=material('Saddle leather',(.25,.13,.07),.08,.82)
glass=material('Pressure glass',(.22,.55,.64),.24,.16)

def cube(name,loc,scale,mat,bevel=.01):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o=bpy.context.object;o.name=name;o.dimensions=scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    if bevel:
        mod=o.modifiers.new('Hand softened corners','BEVEL');mod.width=bevel;mod.segments=3
        o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return o

def cylinder(name,loc,radius,depth,mat,vertices=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=radius,depth=depth,location=loc)
    o=bpy.context.object;o.name=name;o.data.materials.append(mat)
    mod=o.modifiers.new('Soft rim','BEVEL');mod.width=min(depth*.19,.004);mod.segments=2
    o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return o

def turned(name,x,profile,mat):
    # Radial section of a pressure vessel, in metres from the rabbit's feet.
    vertices=[]
    faces=[]
    n=24
    for j,(z,r) in enumerate(profile):
        for i in range(n):
            angle=i*math.tau/n
            vertices.append((x+r*math.cos(angle),-.125+r*math.sin(angle),z))
            if j:
                a=(j-1)*n+i
                b=(j-1)*n+(i+1)%n
                faces.append((a,b,b+n,a+n))
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    for face in mesh.polygons:face.use_smooth=True

def strap(name,y):
    coords=[(-.218,.32),(-.174,.347),(-.114,.394),(-.06,.418),
            (0,.428),(.06,.418),(.114,.394),(.174,.347),(.218,.32)]
    vertices=[(x,y+offset,z) for x,z in coords for offset in (-.017,.017)]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],[(i,i+2,i+3,i+1) for i in range(0,len(vertices)-2,2)])
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(leather)
    obj.modifiers.new('Padded harness','SOLIDIFY').thickness=.012
    edge=obj.modifiers.new('Rolled edges','BEVEL')
    edge.width=.004
    edge.segments=2

strap('Front saddle band',-.073)
strap('Rear saddle band',-.177)
cube('Saddle pad',(0,-.125,.407),(.19,.154,.05),leather,.024)
cube('Regulator housing',(0,-.125,.443),(.147,.114,.068),pine,.018)
cube('Regulator face',(0,-.186,.443),(.126,.015,.057),brass,.006)
for i in range(-2,3):
    cube('Air intake '+str(i),(i*.02,-.194,.443),(.008,.004,.028),steel,.002)
for side in [-1,1]:
    x=side*.224
    tag=' left' if side<0 else ' right'
    cube('Clamp'+tag,(side*.172,-.125,.334),(.064,.139,.097),steel,.015)
    turned('Enamel tank'+tag,x,[(.21,.03),(.236,.052),(.25,.06),(.407,.06),
        (.431,.058),(.448,.052),(.466,.038),(.477,.021),(.48,.001)],pine)
    turned('Bell nozzle'+tag,x,[(.146,.053),(.154,.053),(.193,.036),
        (.204,.037),(.223,.054),(.243,.055)],steel)
    for n,(z,r,h) in enumerate([(.147,.055,.012),(.202,.042,.009),(.226,.058,.013),
                              (.26,.063,.021),(.389,.063,.017),(.426,.061,.008)]):
        cylinder('Brass collar '+str(n)+tag,(x,-.125,z),r,h,brass)
    cylinder('Ceramic core'+tag,(x,-.125,.14),.04,.005,glass)
    for z in [.303,.324,.345]:
        cube('Vent'+tag,(x,-.184,z),(.047,.007,.011),steel,.003)
    for y in [-.073,-.177]:
        cube('Brass buckle'+tag,(side*.119,y,.399),(.037,.041,.016),brass,.004).rotation_euler.y=side*.56

base=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(base,'blender','Jetpack.blend'))
# Bake only the export copy. The saved Blender file keeps the separate parts.
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.convert(target='MESH')
bpy.ops.object.join()
bpy.context.object.name='Alpine Jetpack'
bpy.ops.export_scene.gltf(filepath=os.path.join(base,'public','models','jetpack.glb'),export_format='GLB',export_apply=True)
