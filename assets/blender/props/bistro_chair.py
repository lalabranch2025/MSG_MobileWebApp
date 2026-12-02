"""Low-poly French Parisian rattan bistro chair prop for the food truck patio.

Faithful to the vintage cafe reference:
- Splayed golden-bamboo rattan legs with arched under-seat cross-stretchers
- Signature burgundy-red rattan binding wraps at leg, seat, and backrest joints
- Rounded bamboo seat frame at exact SportVerse seat height y = 0.48 m
- Checkerboard woven coral-terracotta & cream rattan seat and arched backrest (vertex-colored,
  zero image textures, double-sided for clean viewing from every angle)
- Iconic double-hoop curved bamboo Parisian backrest (height 0.90 m)

Datum: Ground center at (0, 0, 0) in Three.js space (+Y up, chair faces +Z).
Vertex colours: Linear RGB on attribute 'Col' (docs/ASSET-PIPELINE.md).
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sv_assets as sv  # noqa: E402

args = sv.options()
sv.reset()


def srgb_to_linear(hex_str):
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(lin(int(hex_str[i:i + 2], 16) / 255.0) for i in (1, 3, 5))


# Linear RGB palette calibrated from the Parisian rattan bistro chair reference
C_BAMBOO = srgb_to_linear("#cfa056")          # Warm golden bamboo frame
C_BAMBOO_SH = srgb_to_linear("#a97d3c")       # Slightly shaded bamboo under-bars
C_WRAP_RED = srgb_to_linear("#8f1c2b")        # Burgundy rattan joint bindings
C_WEAVE_CREAM = srgb_to_linear("#f0d7ac")     # Sunlit woven cane cream
C_WEAVE_CORAL = srgb_to_linear("#d4663e")     # Warm coral-terracotta woven cane accent
C_WEAVE_BACK_CREAM = srgb_to_linear("#d8be90")
C_WEAVE_BACK_CORAL = srgb_to_linear("#b25230")
C_FOOT_CAP = srgb_to_linear("#342820")        # Dark rubber/brass foot tips

bm = bmesh.new()
layer_col = bm.loops.layers.float_color.new("Col")


def paint_face(face, col, smooth=False):
    face.smooth = smooth
    rgba = (col[0], col[1], col[2], 1.0)
    for loop in face.loops:
        loop[layer_col] = rgba


def add_vert(x, y, z):
    return bm.verts.new(sv.to_blender((x, y, z)))


def add_face(verts, col, smooth=False, hint=None):
    if hint is not None and len(verts) >= 3:
        h = Vector(sv.to_blender(hint))
        n = (verts[1].co - verts[0].co).cross(verts[2].co - verts[0].co)
        if n.dot(h) < 0:
            verts = list(reversed(verts))
    try:
        f = bm.faces.new(verts)
        paint_face(f, col, smooth)
        return f
    except ValueError:
        return None


def add_tube_path(points, radius, col, sides=4, closed=False, cap_ends=True):
    """Extrude a crisp low-poly tube along a list of Three.js Vector/tuple points."""
    pts = [Vector(p) for p in points]
    n_pts = len(pts)
    if n_pts < 2:
        return

    rings = []
    ring_dirs = []
    prev_x = None
    for i, p in enumerate(pts):
        if closed:
            t_vec = (pts[(i + 1) % n_pts] - pts[(i - 1) % n_pts]).normalized()
        elif i == 0:
            t_vec = (pts[1] - pts[0]).normalized()
        elif i == n_pts - 1:
            t_vec = (pts[-1] - pts[-2]).normalized()
        else:
            t_vec = (pts[i + 1] - pts[i - 1]).normalized()

        if prev_x is None:
            ref = Vector((0, 0, 1)) if abs(t_vec.z) < 0.85 else Vector((0, 1, 0))
            x_dir = t_vec.cross(ref).normalized()
        else:
            # Parallel transport (Bishop frame) — completely eliminates tube twist pinches!
            proj = prev_x - t_vec * prev_x.dot(t_vec)
            if proj.length < 1e-4:
                ref = Vector((0, 0, 1)) if abs(t_vec.z) < 0.85 else Vector((0, 1, 0))
                x_dir = t_vec.cross(ref).normalized()
            else:
                x_dir = proj.normalized()
        prev_x = x_dir
        y_dir = t_vec.cross(x_dir).normalized()

        ring = []
        dirs = []
        for s in range(sides):
            ang = 2.0 * math.pi * s / sides + math.pi / sides
            d = x_dir * math.cos(ang) + y_dir * math.sin(ang)
            dirs.append(d)
            q = p + d * radius
            ring.append(add_vert(q.x, q.y, q.z))
        rings.append(ring)
        ring_dirs.append(dirs)

    seg_count = n_pts if closed else n_pts - 1
    for i in range(seg_count):
        inext = (i + 1) % n_pts
        r0, r1 = rings[i], rings[inext]
        d0 = ring_dirs[i]
        for s in range(sides):
            sn = (s + 1) % sides
            h = (d0[s] + d0[sn]).normalized()
            add_face([r0[s], r0[sn], r1[sn], r1[s]], col, smooth=False, hint=(h.x, h.y, h.z))

    if cap_ends and not closed:
        t0 = (pts[0] - pts[1]).normalized()
        t1 = (pts[-1] - pts[-2]).normalized()
        add_face(list(reversed(rings[0])), col, hint=(t0.x, t0.y, t0.z))
        add_face(rings[-1], col, hint=(t1.x, t1.y, t1.z))


def add_wrap(p0, p1, t_frac, length, radius, col=C_WRAP_RED):
    """Add a neat burgundy rattan binding collar along segment p0->p1 at fraction t_frac."""
    v0, v1 = Vector(p0), Vector(p1)
    d = (v1 - v0).normalized()
    mid = v0.lerp(v1, t_frac)
    add_tube_path([mid - d * (length * 0.5), mid + d * (length * 0.5)], radius, col, sides=4, cap_ends=False)


# ==============================================================================
# 1. FOUR SPLAYED BAMBOO LEGS + ARCHED STRETCHERS + BURGUNDY WRAPS
# ==============================================================================
# Front legs (+Z) & Back legs (-Z)
FL_TOP, FL_BOT = Vector((-0.185, 0.468, 0.175)), Vector((-0.225, 0.000, 0.225))
FR_TOP, FR_BOT = Vector((0.185, 0.468, 0.175)), Vector((0.225, 0.000, 0.225))
BL_TOP, BL_BOT = Vector((-0.180, 0.468, -0.170)), Vector((-0.215, 0.000, -0.225))
BR_TOP, BR_BOT = Vector((0.180, 0.468, -0.170)), Vector((0.215, 0.000, -0.225))

for top, bot in ((FL_TOP, FL_BOT), (FR_TOP, FR_BOT), (BL_TOP, BL_BOT), (BR_TOP, BR_BOT)):
    # Main bamboo leg from foot cap (y=0.025) up to seat corner
    foot_top = bot.lerp(top, 0.06)
    add_tube_path([bot, foot_top], 0.014, C_FOOT_CAP, sides=4, cap_ends=True)
    add_tube_path([foot_top, top], 0.015, C_BAMBOO, sides=4, cap_ends=True)
    # Burgundy rattan binding wraps near top corner and stretcher junction
    add_wrap(top, bot, 0.07, 0.040, 0.0185)
    add_wrap(top, bot, 0.40, 0.036, 0.0185)

# Graceful arched bamboo cross-stretchers under the seat (Parisian bistro style)
# Front arch, back arch, and left/right side arches
for p_a, p_b, y_peak in (
    (FL_TOP.lerp(FL_BOT, 0.40), FR_TOP.lerp(FR_BOT, 0.40), 0.365),
    (BL_TOP.lerp(BL_BOT, 0.40), BR_TOP.lerp(BR_BOT, 0.40), 0.355),
    (FL_TOP.lerp(FL_BOT, 0.40), BL_TOP.lerp(BL_BOT, 0.40), 0.375),
    (FR_TOP.lerp(FR_BOT, 0.40), BR_TOP.lerp(BR_BOT, 0.40), 0.375),
):
    mid = p_a.lerp(p_b, 0.5)
    mid.y = y_peak
    add_tube_path([p_a, mid, p_b], 0.0115, C_BAMBOO_SH, sides=4, cap_ends=False)


# ==============================================================================
# 2. BAMBOO SEAT FRAME + CHECKERBOARD WOVEN RATTAN SEAT (y = 0.480 m)
# ==============================================================================
SEAT_Y = 0.480
SW = 0.215  # half-width (total width 0.43 m)
SD_F = 0.205  # front edge (+Z)
SD_B = -0.185  # back edge (-Z)

# Bamboo perimeter rail around seat (8-point softly rounded rectangle)
seat_rail = [
    (-SW + 0.032, SEAT_Y - 0.008, SD_F),
    (SW - 0.032, SEAT_Y - 0.008, SD_F),
    (SW, SEAT_Y - 0.006, SD_F - 0.032),
    (SW - 0.010, SEAT_Y - 0.006, SD_B + 0.030),
    (SW - 0.038, SEAT_Y - 0.006, SD_B),
    (-SW + 0.038, SEAT_Y - 0.006, SD_B),
    (-SW + 0.010, SEAT_Y - 0.006, SD_B + 0.030),
    (-SW, SEAT_Y - 0.006, SD_F - 0.032),
]
add_tube_path(seat_rail, 0.0155, C_BAMBOO, sides=4, closed=True)

# Woven coral & cream checkerboard rattan seat surface (5 x 5 grid -> 50 tris top, 2 tris underside!)
GX, GZ = 5, 5
seat_grid = []
for iz in range(GZ + 1):
    vz = iz / GZ
    z_val = SD_B + 0.015 + (SD_F - SD_B - 0.030) * vz
    # Slight realistic front waterfall round-down at very front lip
    y_val = SEAT_Y + (0.004 if 0.2 <= vz <= 0.8 else (-0.006 if vz > 0.9 else 0.0))
    # Subtle trapezoid taper toward the backrest
    half_w = (SW - 0.020) + 0.012 * vz
    row = []
    for ix in range(GX + 1):
        ux = ix / GX
        x_val = -half_w + 2.0 * half_w * ux
        row.append(add_vert(x_val, y_val, z_val))
    seat_grid.append(row)

for iz in range(GZ):
    for ix in range(GX):
        col = C_WEAVE_CORAL if (ix + iz) % 2 == 0 else C_WEAVE_CREAM
        add_face([seat_grid[iz][ix], seat_grid[iz + 1][ix], seat_grid[iz + 1][ix + 1], seat_grid[iz][ix + 1]],
                 col, smooth=False, hint=(0.0, 1.0, 0.0))

# Simple clean shaded underside plane under the seat weave (only 2 tris!)
u0 = add_vert(-SW + 0.025, SEAT_Y - 0.016, SD_B + 0.020)
u1 = add_vert(SW - 0.025, SEAT_Y - 0.016, SD_B + 0.020)
u2 = add_vert(SW - 0.018, SEAT_Y - 0.016, SD_F - 0.020)
u3 = add_vert(-SW + 0.018, SEAT_Y - 0.016, SD_F - 0.020)
add_face([u0, u1, u2, u3], C_WEAVE_BACK_CREAM, hint=(0.0, -1.0, 0.0))


# ==============================================================================
# 3. ICONIC PARISIAN ARCHED DOUBLE-HOOP BAMBOO BACKREST + WOVEN CANE PANEL
# ==============================================================================
# Ergonomic 9° backward recline starting from rear seat corners (y=0.47, z=-0.18) up to crown (y=0.90, z=-0.25)
def back_z(y_val):
    return -0.180 - 0.165 * (y_val - 0.470)


def arch_points(width_half, y_base, y_top, segs=10):
    """Build a graceful horseshoe/arch curve from left base -> rounded top crown -> right base."""
    pts = []
    # Left straight-ish upright rising from y_base to arch springline
    y_spring = y_base + (y_top - y_base) * 0.44
    pts.append(Vector((-width_half * 0.94, y_base, back_z(y_base))))
    for k in range(segs + 1):
        ang = math.pi - math.pi * (k / segs)  # pi (left) -> pi/2 (crown) -> 0 (right)
        x = width_half * math.cos(ang)
        y = y_spring + (y_top - y_spring) * math.sin(ang)
        # Subtle lumbar cup curve (center slightly recessed backward by 1.8 cm!)
        z = back_z(y) - 0.018 * (1.0 - (x / max(0.01, width_half)) ** 2)
        pts.append(Vector((x, y, z)))
    pts.append(Vector((width_half * 0.94, y_base, back_z(y_base))))
    return pts


# Outer bamboo arch hoop (main frame, height 0.90 m)
outer_arch = arch_points(0.205, 0.468, 0.900, segs=10)
add_tube_path(outer_arch, 0.0155, C_BAMBOO, sides=4, cap_ends=False)

# Inner concentric bamboo arch hoop (signature double-hoop French bistro detail!)
inner_arch = arch_points(0.168, 0.515, 0.862, segs=8)
add_tube_path(inner_arch, 0.011, C_BAMBOO_SH, sides=4, cap_ends=False)

# Horizontal bamboo crossbar linking bottom of inner arch above the seat
p_bar_l = Vector((-0.175, 0.525, back_z(0.525)))
p_bar_r = Vector((0.175, 0.525, back_z(0.525)))
add_tube_path([p_bar_l, p_bar_r], 0.011, C_BAMBOO_SH, sides=4, cap_ends=False)

# Burgundy rattan binding wraps on both sides of the backrest arch (just like reference photo!)
for side in (-1, 1):
    p_low = Vector((side * 0.195, 0.560, back_z(0.560)))
    p_mid = Vector((side * 0.202, 0.675, back_z(0.675)))
    add_wrap(p_low, p_mid, 0.20, 0.036, 0.019)
    add_wrap(p_low, p_mid, 0.85, 0.036, 0.019)

# Woven coral-terracotta & cream rattan backrest panel (double-sided arched checker grid!)
# Fits cleanly inside the inner bamboo hoop (y = 0.528 .. 0.856 m)
ROWS, COLS = 5, 4
y_min_b, y_max_b = 0.528, 0.856
y_spr_b = 0.515 + (0.862 - 0.515) * 0.44  # matches inner arch springline

front_grid = []
back_grid = []
for ir in range(ROWS + 1):
    v = ir / ROWS
    y_val = y_min_b + (y_max_b - y_min_b) * v
    # Width follows the inner arch boundary smoothly!
    if y_val <= y_spr_b:
        w_half = 0.160
    else:
        sin_a = min(0.995, max(0.0, (y_val - y_spr_b) / (0.862 - y_spr_b)))
        w_half = max(0.030, 0.162 * math.sqrt(max(0.0, 1.0 - sin_a * sin_a)))

    frow, brow = [], []
    for ic in range(COLS + 1):
        u = (ic / COLS) * 2.0 - 1.0  # -1 .. +1
        x_val = u * w_half
        z_mid = back_z(y_val) - 0.016 * (1.0 - (x_val / 0.168) ** 2)
        frow.append(add_vert(x_val, y_val, z_mid + 0.005))
        brow.append(add_vert(x_val, y_val, z_mid - 0.005))
    front_grid.append(frow)
    back_grid.append(brow)

for ir in range(ROWS):
    for ic in range(COLS):
        is_coral = (ir + ic) % 2 == 0
        col_f = C_WEAVE_CORAL if is_coral else C_WEAVE_CREAM
        col_b = C_WEAVE_BACK_CORAL if is_coral else C_WEAVE_BACK_CREAM
        # Front woven cane face (+Z)
        add_face([front_grid[ir][ic], front_grid[ir][ic + 1], front_grid[ir + 1][ic + 1], front_grid[ir + 1][ic]],
                 col_f, smooth=False, hint=(0.0, 0.15, 1.0))
        # Back woven cane face (-Z)
        add_face([back_grid[ir][ic], back_grid[ir + 1][ic], back_grid[ir + 1][ic + 1], back_grid[ir][ic + 1]],
                 col_b, smooth=False, hint=(0.0, -0.15, -1.0))

# Canonicalize & export (all face normals explicitly verified!)
canonical = sv.canonical_copy(bm)
bm.free()

mesh = bpy.data.meshes.new("prop_bistro_chair")
canonical.to_mesh(mesh)
canonical.free()

mesh.color_attributes.active_color = mesh.color_attributes["Col"]
obj = bpy.data.objects.new("prop_bistro_chair", mesh)
bpy.context.scene.collection.objects.link(obj)

sv.export_glb(args.out, [obj])
sv.write_report(args.report, [obj])
