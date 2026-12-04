# Bukas splash animation: the sun rises behind the word while the letters pop in.
# Run headless:
#   blender --background --factory-startup --python design/bukas_splash.py -- <mode> <out>
#   mode = stills (a few PNG frames) | mp4 | webm
import bpy, math, sys, os

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODE = argv[0] if argv else "stills"
OUT = argv[1] if len(argv) > 1 else "//render/"

FPS, END = 30, 75          # 2.5 s
RES = 720
FONT = r"C:\Windows\Fonts\seguibl.ttf"
WORD = "Bukas"

def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)

NAVY, CREAM, PEACH, SUN, SKY = "#1F2C5B", "#F8F0E3", "#DAA06D", "#F6D08F", "#7CCBF6"

# ---------- scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.frame_start, sc.frame_end = 1, END
sc.render.fps = FPS
sc.render.resolution_x = sc.render.resolution_y = RES
sc.render.resolution_percentage = 100
for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
    try:
        sc.render.engine = eng
        break
    except TypeError:
        pass
sc.view_settings.view_transform = "Standard"
sc.view_settings.look = "None"
try:
    sc.eevee.taa_render_samples = 32
except AttributeError:
    pass

world = bpy.data.worlds.new("W")
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs[0].default_value = srgb(NAVY)
bg.inputs[1].default_value = 1.0

def mat_principled(name, hexcol, rough=0.45, emit=None, emit_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = srgb(hexcol)
    p.inputs["Roughness"].default_value = rough
    if emit:
        p.inputs["Emission Color"].default_value = srgb(emit)
        p.inputs["Emission Strength"].default_value = emit_strength
    return m

def mat_emit(name, hexcol, strength=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission")
    e.inputs[0].default_value = srgb(hexcol)
    e.inputs[1].default_value = strength
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(e.outputs[0], o.inputs[0])
    return m

def mat_letter():
    # cream on the faces that look at the camera, peach on the extruded sides
    m = bpy.data.materials.new("Letter")
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = 0.4
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    rmp = nt.nodes.new("ShaderNodeMapRange")
    rmp.inputs["From Min"].default_value = -0.55   # normal.y: -1 = facing camera
    rmp.inputs["From Max"].default_value = -0.85
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = srgb(PEACH)
    mix.inputs["B"].default_value = srgb(CREAM)
    nt.links.new(geo.outputs["Normal"], sep.inputs[0])
    nt.links.new(sep.outputs["Y"], rmp.inputs["Value"])
    nt.links.new(rmp.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], p.inputs["Base Color"])
    nt.links.new(mix.outputs["Result"], p.inputs["Emission Color"])
    p.inputs["Emission Strength"].default_value = 0.6
    return m

m_letter = mat_letter()
m_halo = mat_emit("Halo", "#283A78", 1.0)
m_sun = mat_emit("Sun", SUN, 1.0)
m_ray = mat_emit("Ray", SUN, 1.0)
m_spark = mat_emit("Spark", SKY, 1.0)

def key(obj, path, frame, value, interp="BEZIER", easing="AUTO"):
    setattr(obj, path, value) if not isinstance(value, tuple) else setattr(obj, path, value)
    obj.keyframe_insert(path, frame=frame)
    if obj.animation_data and obj.animation_data.action:
        act = obj.animation_data.action
        curves = []
        try:
            curves = [fc for fc in act.fcurves if fc.data_path == path]
        except AttributeError:  # layered actions (Blender 4.4+/5.x)
            for layer in act.layers:
                for strip in layer.strips:
                    for bag in strip.channelbags:
                        curves += [fc for fc in bag.fcurves if fc.data_path == path]
        for fc in curves:
            for kp in fc.keyframe_points:
                if int(round(kp.co[0])) == frame:
                    kp.interpolation = interp
                    kp.easing = easing

# ---------- camera + lights ----------
cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 50
cam = bpy.data.objects.new("Cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = (0, -14, 0.6)
cam.rotation_euler = (math.radians(88), 0, 0)

def light(name, kind, loc, energy, rot=(0, 0, 0), size=None, color=(1, 1, 1)):
    d = bpy.data.lights.new(name, kind)
    d.energy = energy
    d.color = color
    if size is not None and hasattr(d, "size"):
        d.size = size
    o = bpy.data.objects.new(name, d)
    o.location = loc
    o.rotation_euler = rot
    sc.collection.objects.link(o)
    return o

light("Key", "AREA", (-4, -8, 6), 650, rot=(math.radians(55), 0, math.radians(-25)), size=6, color=(1.0, 0.95, 0.85))
light("Fill", "AREA", (5, -6, 1), 140, rot=(math.radians(80), 0, math.radians(35)), size=5, color=(0.8, 0.86, 1.0))
light("Rim", "AREA", (0, 4, 4), 500, rot=(math.radians(-130), 0, 0), size=4, color=(1.0, 0.8, 0.5))

# ---------- sun (rises behind the word) ----------
SUN_Y, SUN_Z_END = 2.5, 1.05
bpy.ops.mesh.primitive_circle_add(vertices=96, radius=1.75, fill_type="NGON", location=(0, SUN_Y, 0))
sun = bpy.context.object
sun.name = "Sun"
sun.rotation_euler = (math.radians(90), 0, 0)
sun.data.materials.append(m_sun)

bpy.ops.mesh.primitive_circle_add(vertices=96, radius=2.05, fill_type="NGON", location=(0, SUN_Y + 0.1, 0))
halo = bpy.context.object
halo.name = "Halo"
halo.rotation_euler = (math.radians(90), 0, 0)
halo.data.materials.append(m_halo)

sun_rig = bpy.data.objects.new("SunRig", None)
sc.collection.objects.link(sun_rig)
sun.parent = sun_rig
halo.parent = sun_rig
key(sun_rig, "location", 1, (0, 0, -4.2))
key(sun_rig, "location", 26, (0, 0, SUN_Z_END), "BACK", "EASE_OUT")

# rays: rounded bars around the sun, grow in and turn slowly
ray_rig = bpy.data.objects.new("RayRig", None)
sc.collection.objects.link(ray_rig)
ray_rig.parent = sun_rig
ray_rig.location = (0, SUN_Y + 0.05, 0)
N_RAYS = 12
for i in range(N_RAYS):
    a = 2 * math.pi * i / N_RAYS
    if math.sin(a) < -0.4:   # skip the rays that would poke out under the word
        continue
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.11, depth=0.75)
    r = bpy.context.object
    r.data.materials.append(m_ray)
    bev = r.modifiers.new("b", "BEVEL")
    bev.width, bev.segments = 0.1, 4
    r.parent = ray_rig
    rad = 2.35
    r.location = (math.cos(a) * rad, 0, math.sin(a) * rad)
    r.rotation_euler = (0, -a + math.pi / 2, 0)
ray_rig.scale = (0.001, 0.001, 0.001)
key(ray_rig, "scale", 18, (0.001, 0.001, 0.001))
key(ray_rig, "scale", 34, (1, 1, 1), "BACK", "EASE_OUT")
key(ray_rig, "rotation_euler", 18, (0, math.radians(-20), 0), "LINEAR")
key(ray_rig, "rotation_euler", END, (0, math.radians(25), 0), "LINEAR")

# ---------- letters ----------
font = bpy.data.fonts.load(FONT)
letters = []
for ch in WORD:
    cu = bpy.data.curves.new("L_" + ch, "FONT")
    cu.body = ch
    cu.font = font
    cu.size = 2.0
    cu.extrude = 0.32
    cu.bevel_depth = 0.07
    cu.bevel_resolution = 5
    cu.align_x = "CENTER"
    cu.align_y = "BOTTOM_BASELINE" if hasattr(cu, "align_y") else cu.align_y
    o = bpy.data.objects.new("L_" + ch, cu)
    sc.collection.objects.link(o)
    o.data.materials.append(m_letter)
    letters.append(o)

bpy.context.view_layer.update()
GAP = 0.06
widths = [o.dimensions.x for o in letters]
total = sum(widths) + GAP * (len(letters) - 1)
x = -total / 2
BASE_Z = -1.55
for o, w in zip(letters, widths):
    o.rotation_euler = (math.radians(90), 0, 0)
    o.location = (x + w / 2, -0.4, BASE_Z)
    x += w + GAP

for i, o in enumerate(letters):
    f0 = 12 + i * 4
    home = tuple(o.location)
    key(o, "scale", 1, (0.001, 0.001, 0.001))
    key(o, "scale", f0, (0.001, 0.001, 0.001))
    key(o, "scale", f0 + 12, (1, 1, 1), "BACK", "EASE_OUT")
    key(o, "location", f0, (home[0], home[1], home[2] - 0.9))
    key(o, "location", f0 + 12, home, "BACK", "EASE_OUT")
    # little settle wobble, then a gentle bob
    key(o, "rotation_euler", f0, (math.radians(90), 0, math.radians(-18)))
    key(o, "rotation_euler", f0 + 14, (math.radians(90), 0, 0), "BACK", "EASE_OUT")
    key(o, "location", END - 8 + (i % 2) * 2, (home[0], home[1], home[2] + 0.08), "SINE", "EASE_IN_OUT")
    key(o, "location", END, home, "SINE", "EASE_IN_OUT")

# ---------- sparkles ----------
sparks = [(-3.9, 1.9, 0.20, 40), (3.8, 2.4, 0.16, 46), (3.2, -2.2, 0.13, 52), (-3.3, -1.7, 0.11, 56)]
for sx, sz, size, f in sparks:
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=size, location=(sx, 0.5, sz))
    s = bpy.context.object
    s.data.materials.append(m_spark)
    key(s, "scale", 1, (0.001, 0.001, 0.001))
    key(s, "scale", f, (0.001, 0.001, 0.001))
    key(s, "scale", f + 8, (1.3, 1.3, 1.3), "BACK", "EASE_OUT")
    key(s, "scale", END, (0.9, 0.9, 0.9), "SINE", "EASE_IN_OUT")

# ---------- render ----------
r = sc.render
os.makedirs(bpy.path.abspath(os.path.dirname(OUT) or "."), exist_ok=True)
if MODE == "stills":
    r.image_settings.file_format = "PNG"
    for f in (10, 22, 34, 50, END):
        sc.frame_set(f)
        r.filepath = os.path.join(OUT, f"frame_{f:03d}.png")
        bpy.ops.render.render(write_still=True)
else:
    try:
        r.image_settings.media_type = "VIDEO"   # Blender 5.x
    except (AttributeError, TypeError):
        pass
    r.image_settings.file_format = "FFMPEG"
    ff = r.ffmpeg
    if MODE == "mp4":
        ff.format, ff.codec = "MPEG4", "H264"
    else:
        ff.format, ff.codec = "WEBM", "WEBM"
    ff.constant_rate_factor = "HIGH"
    ff.ffmpeg_preset = "GOOD"
    ff.gopsize = 15
    ff.audio_codec = "NONE"
    r.use_file_extension = False
    r.filepath = OUT
    bpy.ops.render.render(animation=True)
print("DONE", MODE, OUT)
