"""Low-poly Chicken Drumstick Lightstick (치킨 응원봉) for SportVerse stadium cheering.

Stylized K-pop / matchday cheering lightstick featuring:
- Sleek white ergonomic handle with gold base cap and front red power button
- Sporty crimson-red & gold flared lightstick neck collar
- Vertical glowing golden lightstick hoop frame (classic idol lightstick silhouette)
  with a glowing star crest on top
- Unmistakable chunky cartoon crispy chicken drumstick (🍖) mounted inside the hoop:
  deep golden-fried pear-shaped meat + white bone stem with twin cartoon bone knobs!
Dimensions: Height ~0.58 m, hoop width ~0.27 m — proportioned for the Bear avatar's paw.
Datum: Bottom centre of the handle (y = 0.0 in three.js).
Faces: Front (power button & drumstick profile) faces three.js +Z.
Vertex colours: Linear RGB on attribute 'Col' (docs/ASSET-PIPELINE.md).
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sv_assets as sv  # noqa: E402

args = sv.options()
sv.reset()

# Linear RGB palette (calibrated for crisp sRGB display)
C_HANDLE_WHITE = (0.90, 0.90, 0.92)     # Clean K-pop lightstick white grip
C_HANDLE_SHADE = (0.74, 0.76, 0.79)     # Subtle underside grip shading
C_RED_MAIN = (0.56, 0.014, 0.014)       # Sporty crimson red collar & band
C_RED_BRIGHT = (0.78, 0.032, 0.028)     # Lit power button face
C_GOLD_METAL = (0.82, 0.50, 0.04)       # Metallic gold accent rings
C_GLOW_GOLD = (0.98, 0.85, 0.26)        # Luminous golden lightstick hoop & star
C_BONE_CREAM = (0.95, 0.91, 0.80)       # Iconic cartoon white drumstick bone
C_BONE_SHADE = (0.82, 0.77, 0.65)       # Subtle bone underside
C_MEAT_TOP = (0.78, 0.34, 0.04)         # Rich crispy fried-chicken golden-orange
C_MEAT_MID = (0.64, 0.24, 0.025)        # Deep golden-brown crispy batter
C_MEAT_DARK = (0.48, 0.16, 0.018)       # Roasted crispy underside

bm = bmesh.new()
layer_col = bm.loops.layers.float_color.new("Col")


def paint(face, col):
    face.smooth = False
    rgba = (col[0], col[1], col[2], 1.0)
    for loop in face.loops:
        loop[layer_col] = rgba


def add_lathe(profile, segments=10, transform_fn=None, cap_bottom=True, cap_top=True, jitter_fn=None):
    """Build a faceted lathe solid around local Y axis, optionally transformed into Three.js world space."""
    rings = []
    for r_idx, (y, rad, _) in enumerate(profile):
        ring = []
        for s in range(segments):
            ang = 2.0 * math.pi * s / segments
            r_mod, y_mod = rad, y
            if jitter_fn:
                r_mod, y_mod = jitter_fn(r_idx, s, ang, rad, y)
            pt = (math.sin(ang) * r_mod, y_mod, math.cos(ang) * r_mod)
            if transform_fn:
                pt = transform_fn(pt)
            ring.append(bm.verts.new(sv.to_blender(pt)))
        rings.append(ring)

    for r_idx in range(1, len(profile)):
        col = profile[r_idx][2]
        r0, r1 = rings[r_idx - 1], rings[r_idx]
        for s in range(segments):
            sn = (s + 1) % segments
            paint(bm.faces.new([r0[s], r0[sn], r1[sn], r1[s]]), col)

    if cap_top:
        paint(bm.faces.new(rings[-1]), profile[-1][2])
    if cap_bottom:
        paint(bm.faces.new(list(reversed(rings[0]))), profile[1][2])


def add_sphere(center, radii, col, u_segs=6, v_segs=4, transform_fn=None):
    """Low-poly faceted ellipsoid for cartoon bone knobs."""
    cx, cy, cz = center
    rx, ry, rz = radii
    rings = []
    for iv in range(1, v_segs):
        phi = math.pi * iv / v_segs  # 0 (top +Y) -> pi (bottom -Y)
        sp, cp = math.sin(phi), math.cos(phi)
        ring = []
        for iu in range(u_segs):
            th = 2.0 * math.pi * iu / u_segs
            pt = (cx + math.sin(th) * sp * rx, cy + cp * ry, cz + math.cos(th) * sp * rz)
            if transform_fn:
                pt = transform_fn(pt)
            ring.append(bm.verts.new(sv.to_blender(pt)))
        rings.append(ring)

    top_p = (cx, cy + ry, cz)
    bot_p = (cx, cy - ry, cz)
    if transform_fn:
        top_p, bot_p = transform_fn(top_p), transform_fn(bot_p)
    v_top = bm.verts.new(sv.to_blender(top_p))
    v_bot = bm.verts.new(sv.to_blender(bot_p))

    for iu in range(u_segs):
        iun = (iu + 1) % u_segs
        # Top cap
        paint(bm.faces.new([v_top, rings[0][iu], rings[0][iun]]), col)
        # Middle bands
        for iv in range(len(rings) - 1):
            paint(bm.faces.new([rings[iv][iu], rings[iv + 1][iu], rings[iv + 1][iun], rings[iv][iun]]), col)
        # Bottom cap
        paint(bm.faces.new([v_bot, rings[-1][iun], rings[-1][iu]]), col)


# =====================================================================
# 1. HANDLE & LIGHTSTICK COLLAR (y: 0.000 -> 0.275 m)
# =====================================================================
HANDLE_PROFILE = [
    (0.000, 0.022, None),
    (0.014, 0.030, C_GOLD_METAL),    # Gold base cap
    (0.032, 0.032, C_RED_MAIN),      # Sporty red bottom band
    (0.042, 0.029, C_HANDLE_SHADE),  # Grip taper
    (0.180, 0.032, C_HANDLE_WHITE),  # Main ergonomic white grip
    (0.222, 0.036, C_HANDLE_WHITE),  # Upper grip flare
    (0.234, 0.044, C_GOLD_METAL),    # Gold lower collar ring
    (0.260, 0.052, C_RED_MAIN),      # Flared crimson lightstick collar
    (0.272, 0.048, C_GOLD_METAL),    # Gold upper collar rim
    (0.275, 0.024, C_GOLD_METAL),    # Collar top deck
]
add_lathe(HANDLE_PROFILE, segments=8, cap_bottom=True, cap_top=True)

# Front (+Z) red power button on the handle
BTN_Y, BTN_Z = 0.160, 0.031
BTN_SEGS = 6
btn_back, btn_front = [], []
for s in range(BTN_SEGS):
    a = 2.0 * math.pi * s / BTN_SEGS
    bx = math.cos(a) * 0.012
    by = BTN_Y + math.sin(a) * 0.012
    btn_back.append(bm.verts.new(sv.to_blender((bx, by, BTN_Z))))
    btn_front.append(bm.verts.new(sv.to_blender((bx * 0.85, BTN_Y + math.sin(a) * 0.010, BTN_Z + 0.009))))
paint(bm.faces.new(btn_front), C_RED_BRIGHT)
for s in range(BTN_SEGS):
    sn = (s + 1) % BTN_SEGS
    paint(bm.faces.new([btn_front[s], btn_back[s], btn_back[sn], btn_front[sn]]), C_RED_MAIN)

# =====================================================================
# 2. VERTICAL GLOWING LIGHTSTICK HOOP FRAME & TOP STAR (y: 0.27 -> 0.58 m)
# Classic idol lightstick ring in the XY plane facing +Z!
# =====================================================================
HOOP_CY = 0.405
HOOP_R = 0.132
TUBE_R = 0.012
HOOP_SEGS = 12
TUBE_SEGS = 3

hoop_rings = []
for i in range(HOOP_SEGS):
    th = 2.0 * math.pi * i / HOOP_SEGS  # angle in XY plane
    ct, st = math.cos(th), math.sin(th)
    sec = []
    for j in range(TUBE_SEGS):
        phi = 2.0 * math.pi * j / TUBE_SEGS
        r_loc = HOOP_R + TUBE_R * math.cos(phi)
        z_loc = TUBE_R * math.sin(phi)
        pt = (ct * r_loc, HOOP_CY + st * r_loc, z_loc)
        sec.append(bm.verts.new(sv.to_blender(pt)))
    hoop_rings.append(sec)

for i in range(HOOP_SEGS):
    inext = (i + 1) % HOOP_SEGS
    r0, r1 = hoop_rings[i], hoop_rings[inext]
    for j in range(TUBE_SEGS):
        jn = (j + 1) % TUBE_SEGS
        # Check winding: r0->r1 goes CCW in XY (around +Z), j->jn goes around tube
        paint(bm.faces.new([r0[j], r1[j], r1[jn], r0[jn]]), C_GLOW_GOLD)

# Cute glowing 4-point star crest perched on top of the lightstick hoop!
scx, scy, scz = 0.0, HOOP_CY + HOOP_R + 0.022, 0.0
STAR_R_OUT = 0.032
STAR_R_IN = 0.012
STAR_THICK = 0.012
f_tip = bm.verts.new(sv.to_blender((scx, scy, scz + STAR_THICK)))
b_tip = bm.verts.new(sv.to_blender((scx, scy, scz - STAR_THICK)))
s_ring = []
for k in range(8):
    ang = k * math.pi / 4.0
    rad = STAR_R_OUT if (k % 2 == 0) else STAR_R_IN
    s_ring.append(bm.verts.new(sv.to_blender((scx + math.sin(ang) * rad, scy + math.cos(ang) * rad, scz))))
for k in range(8):
    kn = (k + 1) % 8
    paint(bm.faces.new([f_tip, s_ring[kn], s_ring[k]]), C_GLOW_GOLD)
    paint(bm.faces.new([b_tip, s_ring[k], s_ring[kn]]), C_GOLD_METAL)

# =====================================================================
# 3. ICONIC CARTOON CRISPY CHICKEN DRUMSTICK (🍖) INSIDE THE HOOP!
# Mounted at a playful 35-degree diagonal inside the hoop so the iconic
# twin-knob white bone + pear-shaped golden crispy drumstick silhouette reads instantly!
# =====================================================================
DRUM_ANGLE = math.radians(-34.0)  # Bone at bottom-left, plump meat rising up-right!
DRUM_ORIGIN = (-0.010, 0.402, 0.0)


def drum_xform(pt):
    px, py, pz = pt
    ca, sa = math.cos(DRUM_ANGLE), math.sin(DRUM_ANGLE)
    rx = px * ca - py * sa
    ry = px * sa + py * ca
    return (DRUM_ORIGIN[0] + rx, DRUM_ORIGIN[1] + ry, DRUM_ORIGIN[2] + pz)


# A. White cartoon bone shaft (local y: -0.105 -> -0.025)
BONE_SHAFT = [
    (-0.102, 0.015, None),
    (-0.072, 0.013, C_BONE_CREAM),
    (-0.030, 0.018, C_BONE_CREAM),
]
add_lathe(BONE_SHAFT, segments=8, transform_fn=drum_xform, cap_bottom=True, cap_top=False)

# B. Twin adorable cartoon white bone knobs at the end of the bone! (🍖 signature!)
add_sphere((-0.016, -0.106, 0.0), (0.020, 0.020, 0.019), C_BONE_CREAM, u_segs=6, v_segs=4, transform_fn=drum_xform)
add_sphere((0.016, -0.106, 0.0), (0.020, 0.020, 0.019), C_BONE_SHADE, u_segs=6, v_segs=4, transform_fn=drum_xform)


# C. Chunky pear-shaped crispy golden fried drumstick meat (local y: -0.038 -> +0.118)
def crispy_drum_jitter(r_idx, s, ang, rad, y):
    if r_idx in (0, 6):
        return rad, y
    # Crisp low-poly fried batter facets!
    bump = 1.0 + 0.08 * math.sin(ang * 3.0 + r_idx * 1.4) + 0.05 * math.cos(ang * 4.0 - r_idx)
    return rad * bump, y


MEAT_PROFILE = [
    (-0.038, 0.017, None),
    (-0.024, 0.044, C_MEAT_DARK),    # Crisp meat cuff around bone
    (0.008, 0.068, C_MEAT_DARK),     # Lower pear swell
    (0.048, 0.078, C_MEAT_MID),      # Widest plump drumstick belly
    (0.084, 0.064, C_MEAT_TOP),      # Rounded crispy upper dome
    (0.108, 0.036, C_MEAT_TOP),      # Top shoulder
    (0.118, 0.010, C_MEAT_TOP),      # Crisp tip
]
add_lathe(MEAT_PROFILE, segments=8, transform_fn=drum_xform, cap_bottom=True, cap_top=True, jitter_fn=crispy_drum_jitter)

# Canonicalize for deterministic builds
canonical = sv.canonical_copy(bm)
bm.free()

mesh = bpy.data.meshes.new("prop_chicken_lightstick")
canonical.to_mesh(mesh)
canonical.free()

mesh.color_attributes.active_color = mesh.color_attributes["Col"]
obj = bpy.data.objects.new("prop_chicken_lightstick", mesh)
bpy.context.scene.collection.objects.link(obj)

sv.export_glb(args.out, [obj])
sv.write_report(args.report, [obj])
