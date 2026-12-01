"""Low-poly South Korean Hand Flag (태극기 응원 깃발) for SportVerse stadium cheering.

Built to the official 3:2 Republic of Korea flag proportions (대한민국 국기법):
- Exact Taegeuk (태극): Red upper / Blue lower with exact R and R/2 S-curve geometry
- Exact 4 Trigrams (건☰ top-left, 이☲ bottom-left, 감☵ top-right, 곤☷ bottom-right on front)
- Gently fluttering double-sided white flag cloth (back side faithfully mirrors through)
- White plastic cheering flagpole topped with a shiny golden finial ball
Dimensions: Pole height ~0.64 m, flag 0.42 m × 0.28 m (3:2) — proportioned for the Bear avatar.
Datum: Bottom centre of the flagpole (y = 0.0 in three.js).
Faces: Front side (hoist on left -X, fly to right +X) faces three.js +Z.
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

# Linear RGB palette (official vivid Taegeukgi colors calibrated for sRGB)
C_WHITE = (0.94, 0.94, 0.95)         # Crisp bright flag cloth & pole
C_WHITE_EDGE = (0.82, 0.83, 0.85)    # Flag edge / sleeve seam shade
C_RED = (0.60, 0.022, 0.038)         # Official Taegeuk Red (#CD2E3A)
C_BLUE = (0.005, 0.058, 0.34)        # Official Taegeuk Blue (#0047A0)
C_BLACK = (0.018, 0.018, 0.020)      # Deep black trigrams (건곤감리)
C_GOLD = (0.92, 0.64, 0.06)          # Shiny golden finial ball on top of pole
C_GOLD_DARK = (0.70, 0.45, 0.03)     # Finial collar shade

bm = bmesh.new()
layer_col = bm.loops.layers.float_color.new("Col")


def paint(face, col):
    face.smooth = False
    rgba = (col[0], col[1], col[2], 1.0)
    for loop in face.loops:
        loop[layer_col] = rgba


# =====================================================================
# 1. WHITE FLAGPOLE & GOLDEN FINIAL BALL (y: 0.000 -> 0.650 m, centered at x = 0)
# =====================================================================
def add_lathe(profile, segments=8, cap_bottom=True, cap_top=True):
    rings = []
    for y, rad, _ in profile:
        ring = []
        for s in range(segments):
            a = 2.0 * math.pi * s / segments
            ring.append(bm.verts.new(sv.to_blender((math.sin(a) * rad, y, math.cos(a) * rad))))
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


POLE_PROFILE = [
    (0.000, 0.010, None),
    (0.012, 0.012, C_WHITE_EDGE),    # Bottom grip endcap
    (0.320, 0.011, C_WHITE),         # Handle shaft
    (0.325, 0.014, C_WHITE_EDGE),    # Flag sleeve lower seam
    (0.610, 0.014, C_WHITE),         # Flag hoist sleeve
    (0.615, 0.011, C_GOLD_DARK),     # Gold finial neck
    (0.624, 0.019, C_GOLD),          # Gold finial lower bulge
    (0.638, 0.022, C_GOLD),          # Gold finial equator
    (0.650, 0.016, C_GOLD),          # Gold finial upper crown
    (0.656, 0.005, C_GOLD),          # Gold finial top
]
add_lathe(POLE_PROFILE, segments=8, cap_bottom=True, cap_top=True)

# =====================================================================
# 2. GENTLY WAVING 3:2 WHITE FLAG CLOTH (x: 0.012 -> 0.432 m, y: 0.328 -> 0.608 m)
# Exact 3:2 ratio -> W = 0.420 m, H = 0.280 m
# =====================================================================
FLAG_X0 = 0.012
FLAG_W = 0.420
FLAG_H = 0.280
FLAG_Y0 = 0.328
FLAG_CX = FLAG_X0 + FLAG_W * 0.5
FLAG_CY = FLAG_Y0 + FLAG_H * 0.5
HALF_THICK = 0.0022


def flag_z(x):
    """Subtle breeze wave along the flag length (0 at pole, gentle S-flutter toward fly)."""
    t = max(0.0, (x - FLAG_X0) / FLAG_W)
    return 0.014 * (t ** 1.2) * math.sin(t * 1.45 * math.pi)


# Build cloth as 8 vertical strips along X so the flutter curve is smooth & crisp
WAVE_STRIPS = 8
f_top, f_bot, b_top, b_bot = [], [], [], []
for i in range(WAVE_STRIPS + 1):
    x = FLAG_X0 + FLAG_W * (i / WAVE_STRIPS)
    zc = flag_z(x)
    f_bot.append(bm.verts.new(sv.to_blender((x, FLAG_Y0, zc + HALF_THICK))))
    f_top.append(bm.verts.new(sv.to_blender((x, FLAG_Y0 + FLAG_H, zc + HALF_THICK))))
    b_bot.append(bm.verts.new(sv.to_blender((x, FLAG_Y0, zc - HALF_THICK))))
    b_top.append(bm.verts.new(sv.to_blender((x, FLAG_Y0 + FLAG_H, zc - HALF_THICK))))

for i in range(WAVE_STRIPS):
    # Front (+Z) white face
    paint(bm.faces.new([f_bot[i], f_bot[i + 1], f_top[i + 1], f_top[i]]), C_WHITE)
    # Back (-Z) white face
    paint(bm.faces.new([b_bot[i + 1], b_bot[i], b_top[i], b_top[i + 1]]), C_WHITE)
    # Top edge (+Y)
    paint(bm.faces.new([f_top[i], f_top[i + 1], b_top[i + 1], b_top[i]]), C_WHITE_EDGE)
    # Bottom edge (-Y)
    paint(bm.faces.new([b_bot[i], b_bot[i + 1], f_bot[i + 1], f_bot[i]]), C_WHITE_EDGE)

# Outer fly edge (+X)
paint(bm.faces.new([f_bot[-1], b_bot[-1], b_top[-1], f_top[-1]]), C_WHITE_EDGE)


def add_flag_poly_both_sides(pts_uv, col, z_lift):
    """Place a convex 2D polygon (in flag-centered u, v coords) on BOTH front (+Z) and back (-Z)
    following the flag's exact wave surface `flag_z(x)`."""
    front_vs = []
    back_vs = []
    for u, v in pts_uv:
        x = FLAG_CX + u
        y = FLAG_CY + v
        zc = flag_z(x)
        front_vs.append(bm.verts.new(sv.to_blender((x, y, zc + HALF_THICK + z_lift))))
        back_vs.append(bm.verts.new(sv.to_blender((x, y, zc - HALF_THICK - z_lift))))
    # Front (+Z): CCW fan
    for i in range(1, len(front_vs) - 1):
        paint(bm.faces.new([front_vs[0], front_vs[i], front_vs[i + 1]]), col)
    # Back (-Z): CW fan
    for i in range(1, len(back_vs) - 1):
        paint(bm.faces.new([back_vs[0], back_vs[i + 1], back_vs[i]]), col)


# =====================================================================
# 3. OFFICIAL TAEGEUK (태극 문양, radius R = H / 4 = 0.070 m)
# Diagonal line runs from top-left (-W/2, +H/2) to bottom-right (+W/2, -H/2)
# at angle -theta = -atan2(2, 3) ≈ -33.69 deg.
# =====================================================================
R = FLAG_H / 4.0  # 0.070 m
THETA = math.atan2(FLAG_H, FLAG_W)  # ~33.69 deg
A_RIGHT = -THETA                    # bottom-right diagonal end
A_LEFT = math.pi - THETA            # top-left diagonal end

# Base upper semicircle (RED): from A_RIGHT counter-clockwise to A_LEFT
SEMI_SEGS = 12
red_base = [(0.0, 0.0)]
for i in range(SEMI_SEGS + 1):
    a = A_RIGHT + (math.pi * i / SEMI_SEGS)
    red_base.append((math.cos(a) * R, math.sin(a) * R))
add_flag_poly_both_sides(red_base, C_RED, z_lift=0.0014)

# Base lower semicircle (BLUE): from A_LEFT counter-clockwise to A_RIGHT + 2*pi
blue_base = [(0.0, 0.0)]
for i in range(SEMI_SEGS + 1):
    a = A_LEFT + (math.pi * i / SEMI_SEGS)
    blue_base.append((math.cos(a) * R, math.sin(a) * R))
add_flag_poly_both_sides(blue_base, C_BLUE, z_lift=0.0014)

# Small RED bulge semicircle (radius R/2, centered at left half-center, bulging DOWN into blue!)
BULGE_SEGS = 8
cx_red = -0.5 * R * math.cos(THETA)
cy_red = +0.5 * R * math.sin(THETA)
red_bulge = [(cx_red, cy_red)]
for i in range(BULGE_SEGS + 1):
    a = A_LEFT + (math.pi * i / BULGE_SEGS)  # spans lower side from A_LEFT CCW to A_RIGHT
    red_bulge.append((cx_red + math.cos(a) * (R * 0.5), cy_red + math.sin(a) * (R * 0.5)))
add_flag_poly_both_sides(red_bulge, C_RED, z_lift=0.0022)

# Small BLUE bulge semicircle (radius R/2, centered at right half-center, bulging UP into red!)
cx_blue = +0.5 * R * math.cos(THETA)
cy_blue = -0.5 * R * math.sin(THETA)
blue_bulge = [(cx_blue, cy_blue)]
for i in range(BULGE_SEGS + 1):
    a = A_RIGHT + (math.pi * i / BULGE_SEGS)  # spans upper side from A_RIGHT CCW to A_LEFT
    blue_bulge.append((cx_blue + math.cos(a) * (R * 0.5), cy_blue + math.sin(a) * (R * 0.5)))
add_flag_poly_both_sides(blue_bulge, C_BLUE, z_lift=0.0022)

# =====================================================================
# 4. OFFICIAL 4 TRIGRAMS (건☰ · 이☲ · 감☵ · 곤☷)
# Official proportions:
#   - Innermost bar starts at distance 1.5 * R from center along each corner diagonal
#   - Bar length = R, bar thickness = R / 6, gap between bars = R / 12, center break = R / 12
# Pattern tuple from INNERMOST bar (closest to Taegeuk) -> OUTERMOST bar (closest to corner):
#   True = solid bar, False = broken bar
#   - Top-Left     (건 ☰, Geon): (True, True, True)
#   - Bottom-Left  (이 ☲, Ri):   (True, False, True)
#   - Top-Right    (감 ☵, Gam):  (False, True, False)
#   - Bottom-Right (곤 ☷, Gon):  (False, False, False)
# =====================================================================
BAR_LEN = R
BAR_THICK = R / 6.0
BAR_GAP = R / 12.0
BREAK_GAP = R / 12.0
START_DIST = 1.5 * R


def add_trigram(dir_x, dir_y, bars_inner_to_outer):
    mag = math.hypot(dir_x, dir_y)
    dx, dy = dir_x / mag, dir_y / mag      # radial outward direction toward corner
    tx, ty = -dy, dx                        # perpendicular tangent along the bar (CCW)

    for idx, is_solid in enumerate(bars_inner_to_outer):
        d0 = START_DIST + idx * (BAR_THICK + BAR_GAP)
        d1 = d0 + BAR_THICK
        if is_solid:
            spans = [(-BAR_LEN * 0.5, BAR_LEN * 0.5)]
        else:
            spans = [(-BAR_LEN * 0.5, -BREAK_GAP * 0.5), (BREAK_GAP * 0.5, BAR_LEN * 0.5)]
        for s0, s1 in spans:
            # CCW quad in (u, v): (d0, s0) -> (d1, s0) -> (d1, s1) -> (d0, s1)
            # Check orientation: (d1-d0) along D, (s1-s0) along T; D x T = +Z (CCW)!
            quad = [
                (dx * d0 + tx * s0, dy * d0 + ty * s0),
                (dx * d1 + tx * s0, dy * d1 + ty * s0),
                (dx * d1 + tx * s1, dy * d1 + ty * s1),
                (dx * d0 + tx * s1, dy * d0 + ty * s1),
            ]
            add_flag_poly_both_sides(quad, C_BLACK, z_lift=0.0018)


# Corner diagonals follow exact 3:2 flag diagonals (±3, ±2)
add_trigram(-3.0, +2.0, (True,  True,  True))   # 건 (☰) Top-Left (near hoist top)
add_trigram(-3.0, -2.0, (True,  False, True))   # 이 (☲) Bottom-Left (near hoist bottom)
add_trigram(+3.0, +2.0, (False, True,  False))  # 감 (☵) Top-Right (fly top)
add_trigram(+3.0, -2.0, (False, False, False))  # 곤 (☷) Bottom-Right (fly bottom)

# Canonicalize for deterministic builds
canonical = sv.canonical_copy(bm)
bm.free()

mesh = bpy.data.meshes.new("prop_taegeukgi")
canonical.to_mesh(mesh)
canonical.free()

mesh.color_attributes.active_color = mesh.color_attributes["Col"]
obj = bpy.data.objects.new("prop_taegeukgi", mesh)
bpy.context.scene.collection.objects.link(obj)

sv.export_glb(args.out, [obj])
sv.write_report(args.report, [obj])
