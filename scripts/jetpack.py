import bpy, math, os
from mathutils import Vector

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

pine=material('Enamelled forest green',(.10,.24,.18),.43,.32)
brass=material('Brushed brass',(.65,.42,.18),.75,.29)
steel=material('Dark steel',(.11,.13,.12),.82,.35)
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
    mod=o.modifiers.new('Soft rim','BEVEL');mod.width=.008;mod.segments=2
    o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return o

cube('Curved frame', (0,0,0),(.35,.41,.105),steel,.035)
cube('Forest enamel shell', (0,-.007,.065),(.29,.34,.13),pine,.055)
for side in [-1,1]:
    x=side*.135
    cylinder('Rocket tank '+str(side),(x,-.005,.135),.087,.34,pine)
    cylinder('Copper tank collar '+str(side),(x,-.005,.015),.093,.025,brass)
    cylinder('Copper tank cap '+str(side),(x,-.005,.27),.086,.025,brass)
    cylinder('Turbine nozzle '+str(side),(x,-.005,-.22),.061,.10,steel)
    cylinder('Nozzle lip '+str(side),(x,-.005,-.275),.068,.018,brass)
    cylinder('Blue combustion core '+str(side),(x,-.005,-.285),.035,.007,glass)
    cube('Leather shoulder strap '+str(side),(side*.115,.072,.085),(.043,.13,.36),leather,.013)
    cube('Strap buckle '+str(side),(side*.115,.143,.13),(.055,.017,.055),brass,.008)
    for i in range(3):
        cube('Tank rib '+str(side)+' '+str(i),(x,.074,-.09+i*.085),(.124,.013,.012),brass,.004)
cylinder('Pressure gauge',(0,.105,.16),.049,.018,brass,32)
cylinder('Pressure gauge glass',(0,.118,.16),.036,.008,glass,32)
cube('Central spine',(0,.09,-.04),(.025,.035,.35),brass,.008)

base=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(base,'blender','Jetpack.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(base,'public','models','jetpack.glb'),export_format='GLB',export_apply=True)
