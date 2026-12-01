"""Low-poly 1.5L Cola PET bottle prop for chicken shops, pubs, and food truck kiosks.

Iconic contoured 1.5L bottle silhouette with dark cola fill, clear neck air-gap,
red wrap-around label with stylized white dynamic ribbon stripe, and red screw cap.
Dimensions: Height 0.38 m, max diameter 0.114 m — proportioned to match the 0.50 m
chicken trays and the 2.23 m bear avatar.
Datum: Centre of the bottle base on the table/counter surface (y = 0.0 in three.js).
Faces: Front of the bottle faces three.js +Z.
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

# Linear RGB palette (calibrated for sRGB display — deep rich cola & classic crimson red)
C_COLA_DARK = (0.016, 0.004, 0.002)    # Deep dark cola liquid (lower body)
C_COLA_MID = (0.028, 0.007, 0.003)     # Rich dark caramel cola near shoulder
C_COLA_BASE = (0.010, 0.003, 0.002)    # Shaded bottle bottom
C_LABEL_RED = (0.50, 0.009, 0.009)     # Vivid deep Coca-Cola crimson red
C_LABEL_RED_DARK = (0.36, 0.006, 0.006)
C_WAVE_WHITE = (0.94, 0.94, 0.93)      # Iconic white wave ribbon on red label
C_PET_AIR = (0.76, 0.84, 0.88)         # Clear PET plastic neck above liquid level
C_PET_NECK = (0.64, 0.72, 0.78)        # Slightly shaded neck collar
C_CAP_RED = (0.56, 0.011, 0.010)       # Deep red screw cap
C_CAP_TOP = (0.62, 0.014, 0.012)       # Top of cap

SEGMENTS = 12  # Crisp low-poly 12-sided cylinder

bm = bmesh.new()
layer_col = bm.loops.layers.float_color.new("Col")


def set_face_color(face, col):
    face.smooth = False
    rgba = (col[0], col[1], col[2], 1.0)
    for loop in face.loops:
        loop[layer_col] = rgba


# Lathe profile: (y_height, radius, band_color_below_this_ring)
# Total height = 0.380 m (38 cm), max diameter = 0.114 m (11.4 cm)
# Classic 1.5L contoured bottle:
#  - Sturdy base with slight 5-lobed feel (subtle foot taper)
#  - Lower fluted bulb (y: 0.02..0.11)
#  - Gently waisted label zone (y: 0.11..0.22)
#  - Rounded upper shoulder filled with cola (y: 0.22..0.295)
#  - Clear PET air-gap neck (y: 0.295..0.345)
#  - Neck collar ring (y: 0.345..0.354)
#  - Red screw cap (y: 0.354..0.380)
PROFILE = [
    (0.000, 0.044, None),            # 0: bottom contact rim
    (0.014, 0.055, C_COLA_BASE),     # 1: foot bevel
    (0.058, 0.057, C_COLA_DARK),     # 2: lower bulb max
    (0.105, 0.051, C_COLA_DARK),     # 3: lower waist pinch (under label)
    (0.112, 0.0518, C_LABEL_RED_DARK),  # 4: label bottom edge
    (0.162, 0.0500, C_LABEL_RED),    # 5: label waist mid
    (0.214, 0.0545, C_LABEL_RED),    # 6: label top edge
    (0.220, 0.0535, C_COLA_MID),     # 7: shoulder transition
    (0.268, 0.0555, C_COLA_MID),     # 8: upper chest curve (iconic contour)
    (0.298, 0.0430, C_COLA_MID),     # 9: liquid fill line
    (0.328, 0.0245, C_PET_AIR),      # 10: clear PET upper shoulder
    (0.345, 0.0185, C_PET_AIR),      # 11: narrow neck
    (0.350, 0.0220, C_PET_NECK),     # 12: plastic tamper collar ring
    (0.354, 0.0195, C_PET_NECK),     # 13: under cap
    (0.355, 0.0215, C_CAP_RED),      # 14: red cap bottom
    (0.376, 0.0212, C_CAP_RED),      # 15: red cap top rim
    (0.380, 0.0180, C_CAP_TOP),      # 16: red cap beveled crown
]

rings = []
for r_idx, (y, rad, _) in enumerate(PROFILE):
    ring = []
    for s in range(SEGMENTS):
        ang = (2.0 * math.pi * s) / SEGMENTS
        # Subtle 6-petal foot dimple on the very bottom rings (r_idx 0, 1)
        r_mod = rad
        if r_idx in (0, 1) and (s % 2 == 1):
            r_mod = rad * 0.94
        x = math.sin(ang) * r_mod
        z = math.cos(ang) * r_mod
        ring.append(bm.verts.new(sv.to_blender((x, y, z))))
    rings.append(ring)

# Build side bands
for r_idx in range(1, len(PROFILE)):
    col = PROFILE[r_idx][2]
    r0 = rings[r_idx - 1]
    r1 = rings[r_idx]
    for s in range(SEGMENTS):
        s_next = (s + 1) % SEGMENTS
        f = bm.faces.new([r0[s], r0[s_next], r1[s_next], r1[s]])
        set_face_color(f, col)

# Top cap lid
top_face = bm.faces.new(rings[-1])
set_face_color(top_face, C_CAP_TOP)

# Bottom base face (so bottle is closed if tilted or inspected)
bot_face = bm.faces.new(list(reversed(rings[0])))
set_face_color(bot_face, C_COLA_BASE)

# Iconic stylized white dynamic wave ribbon wrapping around the red label
# Built as a thin raised ribbon floating 1.4mm outside the label surface so it never z-fights.
WAVE_SEGS = SEGMENTS
wave_bot = []
wave_top = []
for s in range(WAVE_SEGS):
    ang = (2.0 * math.pi * s) / WAVE_SEGS
    # Sinusoidal wave along the label height (center around y = 0.160, amplitude 0.016m)
    y_mid = 0.160 + 0.016 * math.sin(ang * 2.0 + 0.4)
    # Taper ribbon thickness slightly for dynamic swoosh feel
    half_h = 0.0085 + 0.0035 * math.cos(ang * 2.0 - 0.3)

    def label_radius_at(y_val):
        # Interpolate label radius between ring 4 (0.112, 0.0518), 5 (0.162, 0.0500), 6 (0.214, 0.0545)
        if y_val <= 0.162:
            t = (y_val - 0.112) / (0.162 - 0.112)
            return 0.0518 + (0.0500 - 0.0518) * t
        t = (y_val - 0.162) / (0.214 - 0.162)
        return 0.0500 + (0.0545 - 0.0500) * t

    y0 = y_mid - half_h
    y1 = y_mid + half_h
    rad0 = label_radius_at(y0) + 0.0014
    rad1 = label_radius_at(y1) + 0.0014

    wave_bot.append(bm.verts.new(sv.to_blender((math.sin(ang) * rad0, y0, math.cos(ang) * rad0))))
    wave_top.append(bm.verts.new(sv.to_blender((math.sin(ang) * rad1, y1, math.cos(ang) * rad1))))

for s in range(WAVE_SEGS):
    s_next = (s + 1) % WAVE_SEGS
    f = bm.faces.new([wave_bot[s], wave_bot[s_next], wave_top[s_next], wave_top[s]])
    set_face_color(f, C_WAVE_WHITE)

# Subtle thin white top/bottom accent stripes on the red label edge
for y_stripe, thick in ((0.118, 0.0045), (0.207, 0.0045)):
    rad = (0.0518 if y_stripe < 0.15 else 0.0540) + 0.0012
    sb = []
    st = []
    for s in range(SEGMENTS):
        ang = (2.0 * math.pi * s) / SEGMENTS
        sb.append(bm.verts.new(sv.to_blender((math.sin(ang) * rad, y_stripe - thick * 0.5, math.cos(ang) * rad))))
        st.append(bm.verts.new(sv.to_blender((math.sin(ang) * rad, y_stripe + thick * 0.5, math.cos(ang) * rad))))
    for s in range(SEGMENTS):
        s_next = (s + 1) % SEGMENTS
        f = bm.faces.new([sb[s], sb[s_next], st[s_next], st[s]])
        set_face_color(f, C_WAVE_WHITE)

# Canonicalize for deterministic builds
canonical = sv.canonical_copy(bm)
bm.free()

mesh = bpy.data.meshes.new("prop_cola_bottle")
canonical.to_mesh(mesh)
canonical.free()

mesh.color_attributes.active_color = mesh.color_attributes["Col"]
obj = bpy.data.objects.new("prop_cola_bottle", mesh)
bpy.context.scene.collection.objects.link(obj)

sv.export_glb(args.out, [obj])
sv.write_report(args.report, [obj])
