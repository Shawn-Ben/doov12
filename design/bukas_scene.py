# Bukas splash scene: pillowed 3D sun, 7 capsule rays on an even -100..+100 deg arc,
# beveled "Bukas" text, smooth light-blue spheres, and a warm light glowing behind the sun.
#
# One 240-frame timeline at 60 fps:
#   frames   1-120  entrance: the sun rises, rays grow out, letters pop in, spheres appear
#   frames 121-240  seamless loop: the sun pulses 1.0 -> 1.04, the rays wave in turn
# The entrance only moves parent "rigs"; the loop motion runs underneath the whole time,
# so the intro's last frame flows straight into the loop's first.
#
# Run headless:
#   blender --background --factory-startup --python design/bukas_scene.py -- <mode> <out> [res]
#   mode = stills (intro check frames) | loopcheck (frames 121 and 241)
#        | intro-mp4 | intro-webm (frames 1-120) | loop-mp4 | loop-webm (frames 121-240)
import bpy, math, sys, os

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODE = argv[0] if argv else "stills"
OUT = argv[1] if len(argv) > 1 else "//render/"
RES = int(argv[2]) if len(argv) > 2 else 1080

FPS, LOOP = 60, 120
INTRO = 120          # entrance length; must be a multiple of LOOP so the loop phase lines up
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
sc.frame_start, sc.frame_end = 1, LOOP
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
    sc.eevee.taa_render_samples = 64
except AttributeError:
    pass

world = bpy.data.worlds.new("W")
sc.world = world
world.use_nodes = True
# Navy for the camera only: the world must not light the scene, or it would lift the backdrop's navy.
wnt = world.node_tree
wbg = wnt.nodes["Background"]
wbg.inputs[0].default_value = srgb(NAVY)
dark = wnt.nodes.new("ShaderNodeBackground")
dark.inputs[0].default_value = (0, 0, 0, 1)
lp = wnt.nodes.new("ShaderNodeLightPath")
mixw = wnt.nodes.new("ShaderNodeMixShader")
wnt.links.new(lp.outputs["Is Camera Ray"], mixw.inputs[0])
wnt.links.new(dark.outputs[0], mixw.inputs[1])
wnt.links.new(wbg.outputs[0], mixw.inputs[2])
wnt.links.new(mixw.outputs[0], wnt.nodes["World Output"].inputs[0])

# ---------- materials ----------
def satin(name, hexcol, rough=0.4, emit=0.35):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = srgb(hexcol)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Emission Color"].default_value = srgb(hexcol)
    p.inputs["Emission Strength"].default_value = emit
    return m

def mat_letter():
    """Cream on faces that look at the camera, peach on the extruded sides."""
    m = bpy.data.materials.new("Letter")
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes["Principled BSDF"]
    p.inputs["Roughness"].default_value = 0.4
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    rmp = nt.nodes.new("ShaderNodeMapRange")
    rmp.inputs["From Min"].default_value = -0.55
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

def mat_backdrop():
    """Exactly NAVY where unlit (emission), plus whatever the warm glow light adds (diffuse)."""
    m = bpy.data.materials.new("Backdrop")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    dif = nt.nodes.new("ShaderNodeBsdfDiffuse")
    dif.inputs["Color"].default_value = (0.6, 0.6, 0.6, 1)
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = srgb(NAVY)
    em.inputs["Strength"].default_value = 1.0
    add = nt.nodes.new("ShaderNodeAddShader")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(dif.outputs[0], add.inputs[0])
    nt.links.new(em.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs[0])
    return m

m_sun = satin("Sun", SUN)
m_ray = satin("Ray", SUN)
m_spark = satin("Spark", SKY, 0.35, 0.5)
m_letter = mat_letter()
m_back = mat_backdrop()

def smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True

# ---------- keyframes: BEZIER, eased, repeated forever ----------
def fcurves_of(idblock):
    act = idblock.animation_data.action
    try:
        return list(act.fcurves)
    except AttributeError:  # layered actions (Blender 4.4+ / 5.x)
        out = []
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    out += list(bag.fcurves)
        return out

def key(idblock, path, frame, value):
    setattr(idblock, path, value)
    idblock.keyframe_insert(path, frame=frame)

def loop_curves(idblock):
    for fc in fcurves_of(idblock):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
        if not any(m.type == "CYCLES" for m in fc.modifiers):
            fc.modifiers.new("CYCLES")
        fc.update()

def entrance(idblock, path, keys):
    """One-shot entrance keys [(frame, value), ...]; the last key lands with a soft overshoot."""
    for f, v in keys:
        key(idblock, path, f, v)
    for fc in fcurves_of(idblock):
        if fc.data_path != path:
            continue
        pts = sorted(fc.keyframe_points, key=lambda k: k.co[0])
        for kp in pts:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
        if len(pts) >= 2:   # landing segment: BACK ease-out (overshoot, then settle)
            pts[-2].interpolation, pts[-2].easing, pts[-2].back = "BACK", "EASE_OUT", 1.4
        fc.update()

def rig(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    sc.collection.objects.link(e)
    e.location = loc
    if parent:
        e.parent = parent
    return e

def attach(child, parent):
    """Parent while keeping the child's world placement (rigs are untransformed at setup time)."""
    bpy.context.view_layer.update()          # make sure matrix_world reflects the latest location/rotation
    mw = child.matrix_world.copy()
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()
    child.matrix_world = mw

# ---------- camera ----------
cd = bpy.data.cameras.new("Cam")
cd.lens = 50
cam = bpy.data.objects.new("Cam", cd)
cam.location = (0, -14, 0.6)
cam.rotation_euler = (math.radians(88), 0, 0)
sc.collection.objects.link(cam)
sc.camera = cam

# ---------- backdrop (catches the warm glow) ----------
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 6, 0), rotation=(math.radians(90), 0, 0))
back = bpy.context.object
back.name = "Backdrop"
back.data.materials.append(m_back)

# ---------- sun: pillowed 3D disc ----------
SUN_C = (0, 2.5, 1.05)
SUN_R = 1.6
bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=SUN_R, location=SUN_C)
sun = bpy.context.object
sun.name = "Sun"
sun.data.materials.append(m_sun)
smooth(sun)
DEPTH = 0.28            # flattened along the view axis -> soft pillow
key(sun, "scale", 1, (1.0, DEPTH, 1.0))
key(sun, "scale", 1 + LOOP // 2, (1.04, DEPTH * 1.04, 1.04))
key(sun, "scale", 1 + LOOP, (1.0, DEPTH, 1.0))
loop_curves(sun)

# entrance rigs (all untransformed at their resting pose)
sun_rig = rig("SunRig")                          # rises from below the frame
rays_rig = rig("RaysRig", SUN_C)                 # rays grow out from the sun's centre
attach(sun, sun_rig)
attach(rays_rig, sun_rig)

# ---------- 7 capsule rays, even arc -100..+100 deg from the top ----------
N_RAYS, ARC = 7, 100.0
R_IN, R_OUT = 2.25, 2.5
STEP, RISE, FALL = 10, 14, 22       # wave timing in frames
for i in range(N_RAYS):
    ang = -ARC + i * (2 * ARC / (N_RAYS - 1))          # -100, -66.7, ..., +100
    a = math.radians(ang)
    pivot = bpy.data.objects.new(f"RayPivot{i}", None)
    sc.collection.objects.link(pivot)
    pivot.location = SUN_C
    pivot.rotation_euler = (0, a, 0)                    # local +Z points along the ray
    attach(pivot, rays_rig)

    # true capsule: a cylinder whose end caps are fully rounded by a bevel
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.15, depth=0.72)
    ray = bpy.context.object
    ray.name = f"Ray{i}"
    ray.data.materials.append(m_ray)
    bev = ray.modifiers.new("Bevel", "BEVEL")
    bev.width, bev.segments, bev.limit_method = 0.145, 6, "ANGLE"
    ray.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL").keep_sharp = True
    smooth(ray)
    ray.parent = pivot
    base_len = 1.0
    f0 = 1 + i * STEP
    key(ray, "location", f0, (0, 0, R_IN))
    key(ray, "scale", f0, (1, 1, base_len))
    key(ray, "location", f0 + RISE, (0, 0, R_OUT))
    key(ray, "scale", f0 + RISE, (1.1, 1.1, base_len * 1.2))
    key(ray, "location", f0 + RISE + FALL, (0, 0, R_IN))
    key(ray, "scale", f0 + RISE + FALL, (1, 1, base_len))
    key(ray, "location", f0 + LOOP, (0, 0, R_IN))
    key(ray, "scale", f0 + LOOP, (1, 1, base_len))
    loop_curves(ray)

# ---------- "Bukas" text, beveled (3 segments) ----------
font = bpy.data.fonts.load(FONT)
letters = []
for ch in WORD:
    cu = bpy.data.curves.new("L_" + ch, "FONT")
    cu.body, cu.font, cu.size = ch, font, 2.0
    cu.extrude = 0.32
    cu.bevel_depth = 0.07
    cu.bevel_resolution = 3
    cu.align_x = "CENTER"
    o = bpy.data.objects.new("L_" + ch, cu)
    sc.collection.objects.link(o)
    o.data.materials.append(m_letter)
    letters.append(o)
bpy.context.view_layer.update()
GAP = 0.06
widths = [o.dimensions.x for o in letters]
x = -(sum(widths) + GAP * (len(letters) - 1)) / 2
for o, w in zip(letters, widths):
    o.rotation_euler = (math.radians(90), 0, 0)
    o.location = (x + w / 2, -0.4, -1.55)
    x += w + GAP

# entrance: letters pop up one by one with a little twist
for i, o in enumerate(letters):
    f0 = 34 + i * 7
    hx, hy, hz = o.location
    entrance(o, "scale", [(1, (0.001,) * 3), (f0, (0.001,) * 3), (f0 + 22, (1, 1, 1))])
    entrance(o, "location", [(1, (hx, hy, hz - 0.9)), (f0, (hx, hy, hz - 0.9)), (f0 + 22, (hx, hy, hz))])
    entrance(o, "rotation_euler", [(1, (math.radians(90), 0, math.radians(-18))),
                                   (f0, (math.radians(90), 0, math.radians(-18))),
                                   (f0 + 24, (math.radians(90), 0, 0))])

# ---------- smooth light-blue spheres, gentle float ----------
sparks = [(-3.9, 1.9, 0.20, 0), (3.8, 2.4, 0.16, 30), (3.2, -2.2, 0.13, 60), (-3.3, -1.7, 0.11, 90)]
for j, (sx, sz, size, ph) in enumerate(sparks):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=size, location=(sx, 0.5, sz))
    s = bpy.context.object
    pop = rig(f"SparkRig{j}", (sx, 0.5, sz))          # pops the sphere in during the entrance
    attach(s, pop)
    fs = 72 + j * 8
    entrance(pop, "scale", [(1, (0.001,) * 3), (fs, (0.001,) * 3), (fs + 16, (1, 1, 1))])
    s.data.materials.append(m_spark)
    smooth(s)
    f0 = 1 + ph
    key(s, "location", f0, (sx, 0.5, sz))
    key(s, "location", f0 + LOOP // 2, (sx, 0.5, sz + 0.12))
    key(s, "location", f0 + LOOP, (sx, 0.5, sz))
    loop_curves(s)

# ---------- lights ----------
def area(name, loc, rot, energy, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, color
    o = bpy.data.objects.new(name, d)
    o.location, o.rotation_euler = loc, rot
    sc.collection.objects.link(o)
    return o

key_l = area("Key", (-4, -8, 6), (math.radians(55), 0, math.radians(-25)), 650, 6, (1.0, 0.95, 0.85))
fill = area("Fill", (5, -6, 1), (math.radians(80), 0, math.radians(35)), 140, 5, (0.8, 0.86, 1.0))
rim = area("Rim", (0, 4, 4), (math.radians(-130), 0, 0), 500, 4, (1.0, 0.8, 0.5))

# warm glow: a point light tucked behind the sun, lighting the backdrop around it
gd = bpy.data.lights.new("Glow", "POINT")
gd.energy, gd.color = 260, (1.0, 0.72, 0.38)
gd.shadow_soft_size = 1.2
if hasattr(gd, "use_custom_distance"):
    gd.use_custom_distance, gd.cutoff_distance = True, 6.0
glow = bpy.data.objects.new("Glow", gd)
glow.location = (SUN_C[0], 4.4, SUN_C[2])
sc.collection.objects.link(glow)
attach(glow, sun_rig)                       # the glow rises with the sun
# fades up during the entrance, then breathes with the sun in the loop (frames 121-241)
for f, v in ((1, 0), (46, 230), (INTRO + 1, 260), (INTRO + 1 + LOOP // 2, 300), (INTRO + 1 + LOOP, 260)):
    key(gd, "energy", f, v)
for fc in fcurves_of(gd):
    for kp in fc.keyframe_points:
        kp.interpolation = "BEZIER"
        kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"

# ---------- entrance timing for the sun and rays ----------
entrance(sun_rig, "location", [(1, (0, 0, -9.5)), (44, (0, 0, 0))])
entrance(rays_rig, "scale", [(1, (0.001,) * 3), (24, (0.001,) * 3), (52, (1, 1, 1))])

# Studio lights shouldn't wash the backdrop (keep it navy); only the glow touches it.
try:
    studio = bpy.data.collections.new("StudioReceivers")
    for ob in sc.objects:
        if ob.type in ("MESH", "FONT") and ob is not back:
            studio.objects.link(ob)
    for L in (key_l, fill, rim):
        L.light_linking.receiver_collection = studio
except AttributeError:
    print("light linking not available")

# Soft front box just for the sun and rays, so their yellow reads bright without blowing out the text.
sunbox = area("SunBox", (1.5, -7, 4.5), (math.radians(62), 0, math.radians(12)), 650, 7, (1.0, 0.96, 0.88))
try:
    sun_rx = bpy.data.collections.new("SunReceivers")
    for ob in sc.objects:
        if ob.name == "Sun" or ob.name.startswith("Ray") and ob.type == "MESH":
            sun_rx.objects.link(ob)
    sunbox.light_linking.receiver_collection = sun_rx
except AttributeError:
    print("light linking not available")

for name in os.environ.get("BUKAS_HIDE", "").split(","):   # diagnostics: hide objects by name
    if name and name in bpy.data.objects:
        bpy.data.objects[name].hide_render = True

# ---------- render ----------
r = sc.render
if MODE in ("stills", "loopcheck"):
    r.image_settings.file_format = "PNG"
    frames = (INTRO + 1, INTRO + 1 + LOOP) if MODE == "loopcheck" else (1, 15, 30, 45, 60, 80, 100, 120)
    for f in frames:
        sc.frame_set(f)
        r.filepath = os.path.join(OUT, f"scene_{f:03d}.png")
        bpy.ops.render.render(write_still=True)
else:
    part, fmt = MODE.split("-")                        # intro-mp4, loop-webm, ...
    sc.frame_start, sc.frame_end = (1, INTRO) if part == "intro" else (INTRO + 1, INTRO + LOOP)
    try:
        r.image_settings.media_type = "VIDEO"
    except (AttributeError, TypeError):
        pass
    r.image_settings.file_format = "FFMPEG"
    ff = r.ffmpeg
    ff.format, ff.codec = ("MPEG4", "H264") if fmt == "mp4" else ("WEBM", "WEBM")
    ff.constant_rate_factor = "HIGH"
    ff.ffmpeg_preset = "GOOD"
    ff.gopsize = 30
    ff.audio_codec = "NONE"
    r.use_file_extension = False
    r.filepath = OUT
    bpy.ops.render.render(animation=True)
print("DONE", MODE, OUT)
