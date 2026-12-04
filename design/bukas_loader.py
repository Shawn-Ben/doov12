# Bukas loader: a seamless 2 s loop. A beveled sun "breathes" while its rays pulse outward
# in a staggered wave that travels round the sun.
# Run headless:
#   blender --background --factory-startup --python design/bukas_loader.py -- <mode> <out> [res]
#   mode = stills (check frames) | loopcheck (renders frame 1 and 121) | mp4 | webm
import bpy, math, sys, os

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODE = argv[0] if argv else "stills"
OUT = argv[1] if len(argv) > 1 else "//render/"
RES = int(argv[2]) if len(argv) > 2 else 1080

FPS = 60
LOOP = 120                 # frames per loop (2 s). Frame 121 == frame 1, so we render 1..120.
N_RAYS = 12

def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)

NAVY, CREAM, PEACH, SUN = "#1F2C5B", "#F8F0E3", "#DAA06D", "#F6D08F"

# ---------- 1. clean scene ----------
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
world.node_tree.nodes["Background"].inputs[0].default_value = srgb(NAVY)

# ---------- 2. materials (satin, light clearcoat) ----------
def satin(name, hexcol, rough=0.4, coat=0.25, emit=0.12):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = srgb(hexcol)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = 0.05
    for k in ("Coat Weight", "Clearcoat"):
        if k in p.inputs:
            p.inputs[k].default_value = coat
            break
    # a little self-light keeps the palette true on the dark background
    p.inputs["Emission Color"].default_value = srgb(hexcol)
    p.inputs["Emission Strength"].default_value = emit
    return m

m_sun = satin("Sun", SUN, 0.38, 0.3, 0.22)
m_ray = satin("Ray", CREAM, 0.42, 0.25, 0.18)
m_ring = satin("Ring", PEACH, 0.45, 0.2, 0.12)

def finish(obj, width, segments=4):
    """Bevel + smooth shading + weighted normals."""
    b = obj.modifiers.new("Bevel", "BEVEL")
    b.width, b.segments = width, segments
    b.limit_method = "ANGLE"
    obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL").keep_sharp = True
    for poly in obj.data.polygons:
        poly.use_smooth = True

# ---------- keyframe helpers ----------
def fcurves_of(obj):
    act = obj.animation_data.action
    try:
        return list(act.fcurves)
    except AttributeError:  # layered actions (Blender 4.4+ / 5.x)
        out = []
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    out += list(bag.fcurves)
        return out

def key(obj, path, frame, value):
    setattr(obj, path, value)
    obj.keyframe_insert(path, frame=frame)

def smooth_and_cycle(obj, offset_mode=False):
    """BEZIER keys with ease in/out handles, repeated forever (Cycles modifier)."""
    for fc in fcurves_of(obj):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
        if not any(m.type == "CYCLES" for m in fc.modifiers):
            cyc = fc.modifiers.new("CYCLES")
            if offset_mode:
                cyc.mode_before = cyc.mode_after = "REPEAT_OFFSET"
        fc.update()

# ---------- rig (tilted a touch so bevels catch the light) ----------
rig = bpy.data.objects.new("Rig", None)
sc.collection.objects.link(rig)
rig.rotation_euler = (math.radians(-12), 0, math.radians(10))

# ---------- sun core ----------
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=1.0, depth=0.34)
sun = bpy.context.object
sun.name = "SunCore"
sun.rotation_euler = (math.radians(90), 0, 0)   # face the camera (-Y)
sun.data.materials.append(m_sun)
finish(sun, 0.12)
sun.parent = rig
# breathe: 1 -> 1.05 -> 1 once per loop
key(sun, "scale", 1, (1, 1, 1))
key(sun, "scale", 1 + LOOP // 2, (1.05, 1.05, 1.0))
key(sun, "scale", 1 + LOOP, (1, 1, 1))
smooth_and_cycle(sun)

# ---------- peach ring ----------
bpy.ops.mesh.primitive_torus_add(major_radius=1.38, minor_radius=0.055, major_segments=128, minor_segments=24)
ring = bpy.context.object
ring.name = "Ring"
ring.rotation_euler = (math.radians(90), 0, 0)
ring.data.materials.append(m_ring)
for poly in ring.data.polygons:
    poly.use_smooth = True
ring.parent = rig

# ---------- rays: rounded capsules, staggered radial pulse ----------
ray_ring = bpy.data.objects.new("RayRing", None)
sc.collection.objects.link(ray_ring)
ray_ring.parent = rig
# (no extra spin: the staggered wave already travels round, and turning the ring would put
#  each ray's pulse one slot off at the loop point)

R_IN, R_OUT = 1.85, 2.12          # rest / pulsed distance from the centre
STEP = LOOP // N_RAYS             # 10 frames between neighbouring rays
for i in range(N_RAYS):
    a = 2 * math.pi * i / N_RAYS
    pivot = bpy.data.objects.new(f"RayPivot{i}", None)   # turns the ray to its angle
    sc.collection.objects.link(pivot)
    pivot.parent = ray_ring
    pivot.rotation_euler = (0, -a, 0)

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.13, depth=0.62)
    ray = bpy.context.object
    ray.name = f"Ray{i}"
    ray.data.materials.append(m_ray)
    finish(ray, 0.125, 4)        # bevel ~ radius -> rounded capsule ends
    ray.parent = pivot
    ray.rotation_euler = (0, math.radians(90), 0)   # lie along the pivot's X axis

    # pulse: rest -> out & a bit longer -> rest, then wait for the wave to come round
    f0 = 1 + i * STEP
    key(ray, "location", f0, (R_IN, 0, 0))
    key(ray, "scale", f0, (1, 1, 1))
    key(ray, "location", f0 + 14, (R_OUT, 0, 0))
    key(ray, "scale", f0 + 14, (1.12, 1.12, 1.3))
    key(ray, "location", f0 + 34, (R_IN, 0, 0))
    key(ray, "scale", f0 + 34, (1, 1, 1))
    key(ray, "location", f0 + LOOP, (R_IN, 0, 0))
    key(ray, "scale", f0 + LOOP, (1, 1, 1))
    smooth_and_cycle(ray)

# ---------- 3-point softbox rig ----------
def area(name, loc, energy, size, color=(1, 1, 1)):
    d = bpy.data.lights.new(name, "AREA")
    d.energy, d.size, d.color = energy, size, color
    o = bpy.data.objects.new(name, d)
    o.location = loc
    sc.collection.objects.link(o)
    t = o.constraints.new("TRACK_TO")
    t.target = rig
    t.track_axis, t.up_axis = "TRACK_NEGATIVE_Z", "UP_Y"
    return o

area("Key", (-5, -7, 5), 700, 7, (1.0, 0.95, 0.88))
area("Fill", (6, -6, -1), 260, 8, (0.85, 0.9, 1.0))
area("Rim", (1, 6, 5), 650, 6, (1.0, 0.85, 0.65))

# ---------- 4. orthographic camera ----------
cd = bpy.data.cameras.new("Cam")
cd.type = "ORTHO"
cd.ortho_scale = 6.6
cam = bpy.data.objects.new("Cam", cd)
cam.location = (0, -20, 0)
cam.rotation_euler = (math.radians(90), 0, 0)
sc.collection.objects.link(cam)
sc.camera = cam

# ---------- render ----------
r = sc.render
if MODE in ("stills", "loopcheck"):
    r.image_settings.file_format = "PNG"
    frames = (1, 121) if MODE == "loopcheck" else (1, 16, 31, 61, 91, 120)
    for f in frames:
        sc.frame_set(f)
        r.filepath = os.path.join(OUT, f"loop_{f:03d}.png")
        bpy.ops.render.render(write_still=True)
else:
    try:
        r.image_settings.media_type = "VIDEO"
    except (AttributeError, TypeError):
        pass
    r.image_settings.file_format = "FFMPEG"
    ff = r.ffmpeg
    ff.format, ff.codec = ("MPEG4", "H264") if MODE == "mp4" else ("WEBM", "WEBM")
    ff.constant_rate_factor = "HIGH"
    ff.ffmpeg_preset = "GOOD"
    ff.gopsize = 30
    ff.audio_codec = "NONE"
    r.use_file_extension = False
    r.filepath = OUT
    bpy.ops.render.render(animation=True)
print("DONE", MODE, OUT)
