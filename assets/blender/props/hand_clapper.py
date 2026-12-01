"""Low-poly 3-Layer Hand Clapper (손바닥 응원도구 / 짝짝이) for SportVerse stadium cheering.

Faithful to the classic stadium plastic clapper toy:
- Bright yellow ergonomic flat-rounded handle with lanyard eyelet and raised wrist collar clip
- Three fanned cartoon 5-finger clapping hands layered at the wrist, built from clean convex
  palm + 5 cleanly separated rounded fingers (zero finger webbing!):
  - Front (+Z): Vivid Red with subtle molded palm smile motif
  - Middle (0): Sunny Yellow peeking between the outer hands
  - Back (-Z): Bright Green
Dimensions: Height ~0.47 m, palm span ~0.23 m — proportioned for the SportVerse Bear avatar.
Datum: Bottom centre of the handle (y = 0.0 in three.js).
Faces: Front red palm faces three.js +Z.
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

# Linear RGB palette (vivid glossy stadium toy plastic)
C_YELLOW = (0.94, 0.72, 0.015)       # Sunny bright yellow handle & middle hand
C_YELLOW_DARK = (0.76, 0.54, 0.010)  # Collar & grip ridge shade
C_RED = (0.64, 0.016, 0.016)         # Vivid red front clapping hand
C_RED_DARK = (0.40, 0.010, 0.010)    # Molded palm face detail & side edge
C_GREEN = (0.030, 0.44, 0.068)       # Bright green back clapping hand
C_GREEN_DARK = (0.018, 0.30, 0.045)  # Back hand edge shade
C_HOLE = (0.36, 0.26, 0.008)         # Recessed hanging hole at bottom of handle

bm = bmesh.new()
layer_col = bm.loops.layers.float_color.new("Col")


def paint(face, col):
    face.smooth = False
    rgba = (col[0], col[1], col[2], 1.0)
    for loop in face.loops:
        loop[layer_col] = rgba


def add_convex_extruded(poly_xy, z_back, z_front, col_face, col_side, transform_fn=None):
    """Extrude a strictly convex CCW 2D polygon in the XY plane with fan triangulation (zero artifacts)."""
    n = len(poly_xy)
    v_front = []
    v_back = []
    for x, y in poly_xy:
        pf = (x, y, z_front)
        pb = (x, y, z_back)
        if transform_fn:
            pf, pb = transform_fn(pf), transform_fn(pb)
        v_front.append(bm.verts.new(sv.to_blender(pf)))
        v_back.append(bm.verts.new(sv.to_blender(pb)))

    # Fan-triangulate convex front (+Z) and back (-Z) faces directly
    for i in range(1, n - 1):
        paint(bm.faces.new([v_front[0], v_front[i], v_front[i + 1]]), col_face)
        paint(bm.faces.new([v_back[0], v_back[i + 1], v_back[i]]), col_face)

    # Extruded side rim quads (outward normals)
    for i in range(n):
        inext = (i + 1) % n
        paint(bm.faces.new([v_front[i], v_back[i], v_back[inext], v_front[inext]]), col_side)


def add_box(center, size, col):
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    pts = [
        (cx - hx, cy - hy, cz - hz), (cx - hx, cy - hy, cz + hz),
        (cx - hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz + hz),
        (cx + hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz + hz),
        (cx + hx, cy + hy, cz - hz), (cx + hx, cy + hy, cz + hz),
    ]
    vs = [bm.verts.new(sv.to_blender(p)) for p in pts]
    for fi in ([0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6], [1, 3, 7, 5], [0, 4, 6, 2]):
        paint(bm.faces.new([vs[i] for i in fi]), col)


def make_finger_poly(bx, by, angle_deg, length, width):
    """Convex 6-point rounded finger polygon extending from (bx, by) at angle_deg from +Y."""
    rad = math.radians(angle_deg)
    # Direction along finger (dx, dy) and perpendicular right (rx, ry)
    dx, dy = math.sin(rad), math.cos(rad)
    rx, ry = math.cos(rad), -math.sin(rad)
    hw = width * 0.5
    hw_tip = width * 0.34
    tip_shoulder = length * 0.80

    # Strictly convex CCW hexagon (base-left -> base-right -> shoulder-right -> tip-right -> tip-left -> shoulder-left)
    local_pts = [
        (-hw * 0.92, 0.0),
        (hw * 0.92, 0.0),
        (hw, tip_shoulder),
        (hw_tip, length),
        (-hw_tip, length),
        (-hw, tip_shoulder),
    ]
    return [(bx + u * rx + v * dx, by + u * ry + v * dy) for u, v in local_pts]


# =====================================================================
# 1. BRIGHT YELLOW HANDLE & WRIST COLLAR CLIP (y: 0.000 -> 0.246 m)
# =====================================================================
HANDLE_XY = [
    (-0.014, 0.000),
    (0.014, 0.000),
    (0.025, 0.012),
    (0.026, 0.032),
    (0.024, 0.222),
    (-0.024, 0.222),
    (-0.026, 0.032),
    (-0.025, 0.012),
]
add_convex_extruded(HANDLE_XY, -0.010, 0.010, C_YELLOW, C_YELLOW_DARK)

# Molded center grip ridges on front & back of handle
add_box((0.0, 0.128, 0.0115), (0.016, 0.140, 0.003), C_YELLOW_DARK)
add_box((0.0, 0.128, -0.0115), (0.016, 0.140, 0.003), C_YELLOW_DARK)

# Hanging hole accent at bottom of handle (front & back hexagons)
for z_side in (-0.0108, 0.0108):
    ring = []
    for k in range(6):
        a = k * math.pi / 3.0
        ring.append(bm.verts.new(sv.to_blender((math.cos(a) * 0.010, 0.025 + math.sin(a) * 0.010, z_side))))
    paint(bm.faces.new(ring if z_side > 0 else list(reversed(ring))), C_HOLE)

# Raised yellow wrist collar clip (y: 0.214 -> 0.244)
add_box((0.0, 0.229, 0.0), (0.068, 0.030, 0.036), C_YELLOW)
add_box((0.0, 0.229, 0.0), (0.071, 0.012, 0.038), C_YELLOW_DARK)

# =====================================================================
# 2. THREE LAYERED 5-FINGER CLAPPING HANDS (Front Red, Mid Yellow, Back Green)
# Each hand = 1 convex wrist+palm + 5 cleanly separated convex rounded fingers!
# =====================================================================
# Strictly convex wrist neck + plump rounded palm (10 vertices, CCW)
PALM_XY = [
    (-0.026, 0.236),
    (0.026, 0.236),
    (0.064, 0.278),
    (0.076, 0.318),
    (0.068, 0.362),
    (0.036, 0.386),
    (-0.032, 0.386),
    (-0.066, 0.360),
    (-0.072, 0.316),
    (-0.056, 0.276),
]

# 5 chunky cartoon fingers cleanly fanned around the palm: (base_x, base_y, angle_deg_from_+Y, length, width)
FINGERS = [
    (-0.050, 0.328, -50.0, 0.088, 0.034),  # Thumb (left, sticking out cheerily!)
    (-0.038, 0.366, -15.0, 0.098, 0.031),  # Index finger
    (0.002,  0.374,   4.0, 0.106, 0.032),  # Middle finger (tallest)
    (0.040,  0.362,  24.0, 0.096, 0.030),  # Ring finger
    (0.064,  0.334,  46.0, 0.082, 0.028),  # Pinky finger (right)
]
FINGER_POLYS = [make_finger_poly(*spec) for spec in FINGERS]


def tilt_hand(angle_deg, z_shift):
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)

    def xform(pt):
        x, y, z = pt
        dy = y - 0.236
        ny = 0.236 + dy * ca - z * sa
        nz = z_shift + dy * sa + z * ca
        return (x, ny, nz)

    return xform


def add_hand_layer(z_thick, angle_deg, z_shift, col_face, col_side):
    xf = tilt_hand(angle_deg, z_shift)
    hz = z_thick * 0.5
    add_convex_extruded(PALM_XY, -hz, hz, col_face, col_side, transform_fn=xf)
    # Slight 0.4mm thinner finger extrusion prevents any coplanar z-fighting where fingers overlap palm
    hf = hz - 0.0004
    for fpoly in FINGER_POLYS:
        add_convex_extruded(fpoly, -hf, hf, col_face, col_side, transform_fn=xf)


# Build the 3 fanned layers: Front Red (+8 deg), Middle Yellow (0 deg), Back Green (-8 deg)
add_hand_layer(0.0064, +8.0, +0.011, C_RED, C_RED_DARK)
add_hand_layer(0.0060,  0.0,  0.000, C_YELLOW, C_YELLOW_DARK)
add_hand_layer(0.0064, -8.0, -0.011, C_GREEN, C_GREEN_DARK)

# Cute molded palm motif on the front red hand (eyes, nose dot, cheerful smile!)
front_xform = tilt_hand(+8.0, +0.011)
for px, py, sx, sy in (
    (-0.022, 0.342, 0.012, 0.010),  # left eye
    (0.022,  0.342, 0.012, 0.010),  # right eye
    (0.000,  0.324, 0.009, 0.009),  # center dot
    (0.000,  0.302, 0.026, 0.008),  # smile bar
):
    hx, hy = sx * 0.5, sy * 0.5
    quad = [
        front_xform((px - hx, py - hy, 0.0042)),
        front_xform((px + hx, py - hy, 0.0042)),
        front_xform((px + hx, py + hy, 0.0042)),
        front_xform((px - hx, py + hy, 0.0042)),
    ]
    paint(bm.faces.new([bm.verts.new(sv.to_blender(p)) for p in quad]), C_RED_DARK)

# Canonicalize for deterministic builds
canonical = sv.canonical_copy(bm)
bm.free()

mesh = bpy.data.meshes.new("prop_hand_clapper")
canonical.to_mesh(mesh)
canonical.free()

mesh.color_attributes.active_color = mesh.color_attributes["Col"]
obj = bpy.data.objects.new("prop_hand_clapper", mesh)
bpy.context.scene.collection.objects.link(obj)

sv.export_glb(args.out, [obj])
sv.write_report(args.report, [obj])
