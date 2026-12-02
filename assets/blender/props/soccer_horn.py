"""Low-poly Soccer Ball Double-Horn Cheering Trumpet (축구공 나팔) for SportVerse.

Inspired by the classic stadium twin-horn soccer cheering trumpet (bell-up orientation):
- White mouthpiece at the base (y = 0.0) leading into an exact truncated-icosahedron
  soccer ball (12 black pentagons + 20 white hexagons, 116 triangles, crisp vertex colours)
- White collar wrapped with a bright green coiled lanyard strap + side eyelet
- Twin flared horns flaring upward: long red-and-blue flared bell + shorter angled yellow horn
Dimensions: Height ~0.468 m — proportioned to match the SportVerse Bear avatar's paw.
Datum: Centre of the mouthpiece base (y = 0.0 in three.js).
Faces: Twin horns spread along X, front faces three.js +Z.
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

# Linear RGB palette (calibrated for vivid sRGB stadium cheering plastic)
C_WHITE = (0.93, 0.93, 0.94)         # Soccer ball white panels & mouthpiece
C_WHITE_SHADE = (0.80, 0.81, 0.83)   # Collar & mouthpiece rim shade
C_BLACK = (0.025, 0.025, 0.030)      # Soccer ball black pentagon patches
C_GREEN = (0.025, 0.38, 0.065)       # Bright green wrapped neck cord
C_GREEN_DARK = (0.015, 0.25, 0.042)  # Cord groove shadow
C_RED = (0.58, 0.015, 0.015)         # Vivid red upper main horn
C_RED_DARK = (0.44, 0.010, 0.010)    # Red horn collar shade
C_BLUE = (0.020, 0.070, 0.48)        # Deep royal blue lower horn bell
C_BLUE_DARK = (0.010, 0.035, 0.24)   # Hollow interior of blue bell
C_YELLOW = (0.90, 0.64, 0.015)       # Sunny yellow shorter twin horn
C_YELLOW_DARK = (0.55, 0.36, 0.008)  # Hollow interior of yellow horn

bm = bmesh.new()
layer_col = bm.loops.layers.float_color.new("Col")


def paint(face, col):
    face.smooth = False
    rgba = (col[0], col[1], col[2], 1.0)
    for loop in face.loops:
        loop[layer_col] = rgba


def add_lathe(profile, segments=10, transform_fn=None, cap_bottom=True, cap_top=True):
    """Build a faceted lathe solid around local Y axis, transformed into Three.js space."""
    rings = []
    for y, rad, _ in profile:
        ring = []
        for s in range(segments):
            ang = 2.0 * math.pi * s / segments
            pt = (math.sin(ang) * rad, y, math.cos(ang) * rad)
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


def add_soccer_ball(center, radius):
    """Exact mathematical truncated icosahedron: 12 black pentagons + 20 white hexagons."""
    cx, cy, cz = center
    phi = (1.0 + math.sqrt(5.0)) / 2.0
    raw = [
        (0, 1, phi), (0, -1, phi), (0, 1, -phi), (0, -1, -phi),
        (1, phi, 0), (-1, phi, 0), (1, -phi, 0), (-1, -phi, 0),
        (phi, 0, 1), (-phi, 0, 1), (phi, 0, -1), (-phi, 0, -1),
    ]

    def norm(v):
        l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
        return (v[0] / l, v[1] / l, v[2] / l)

    def dot(a, b):
        return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

    def cross(a, b):
        return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

    def dist2(a, b):
        return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

    # Rotate icosahedron so vertex 0 = (0, 1, phi) points straight along +Y (mouthpiece axis)
    # Vertex 0 lies in the YZ plane at angle atan2(phi, 1) from +Y -> rotate around X by -atan2(phi, 1)
    rot_x = -math.atan2(phi, 1.0)
    cr, sr = math.cos(rot_x), math.sin(rot_x)
    ico = []
    for x, y, z in raw:
        ico.append((x, y * cr - z * sr, y * sr + z * cr))

    # Edge length squared of icosahedron is 4.0
    adj = [[] for _ in range(12)]
    for i in range(12):
        for j in range(12):
            if i != j and abs(dist2(ico[i], ico[j]) - 4.0) < 0.01:
                adj[i].append(j)

    # Create 60 truncated vertices keyed by directed edge (i, j)
    bm_verts = {}
    for i in range(12):
        for j in adj[i]:
            p = norm((2.0 * ico[i][0] + ico[j][0],
                      2.0 * ico[i][1] + ico[j][1],
                      2.0 * ico[i][2] + ico[j][2]))
            world_pt = (cx + p[0] * radius, cy + p[1] * radius, cz + p[2] * radius)
            bm_verts[(i, j)] = bm.verts.new(sv.to_blender(world_pt))

    # 12 Black Pentagons (one around each icosahedron vertex i)
    for i in range(12):
        n = norm(ico[i])
        ref = norm((0, 0, 1)) if abs(n[2]) < 0.9 else norm((1, 0, 0))
        u_ax = norm(cross(ref, n))
        v_ax = norm(cross(n, u_ax))
        nbrs = adj[i]

        def angle_of(j):
            dv = (ico[j][0] - ico[i][0], ico[j][1] - ico[i][1], ico[j][2] - ico[i][2])
            return math.atan2(dot(dv, v_ax), dot(dv, u_ax))

        # Sort CCW around outward normal n
        nbrs_sorted = sorted(nbrs, key=angle_of)
        face_vs = [bm_verts[(i, j)] for j in nbrs_sorted]
        # Verify outward normal
        paint(bm.faces.new(face_vs), C_BLACK)

    # 20 White Hexagons (one for each icosahedron triangle (i, j, k))
    for i in range(12):
        for j in adj[i]:
            if j <= i:
                continue
            for k in adj[i]:
                if k <= j or k not in adj[j]:
                    continue
                # Ensure (i, j, k) is CCW when viewed from outside
                a, b, c = ico[i], ico[j], ico[k]
                ab = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
                ac = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
                cent = (a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2])
                if dot(cross(ab, ac), cent) < 0:
                    j2, k2 = k, j
                else:
                    j2, k2 = j, k
                hex_vs = [
                    bm_verts[(i, j2)], bm_verts[(j2, i)],
                    bm_verts[(j2, k2)], bm_verts[(k2, j2)],
                    bm_verts[(k2, i)], bm_verts[(i, k2)],
                ]
                paint(bm.faces.new(hex_vs), C_WHITE)


# =====================================================================
# 1. MAIN LONG HORN (Blue lower bell + Red upper cone, vertical axis at X = -0.020)
# Resting cleanly on its wide blue flared bell rim at y = 0.000 m!
# =====================================================================
MAIN_X = -0.020


def main_xform(pt):
    return (pt[0] + MAIN_X, pt[1], pt[2])


MAIN_HORN_PROFILE = [
    (0.012, 0.044, None),            # Inner hollow cavity rim (recessed)
    (0.000, 0.068, C_BLUE_DARK),     # Bell outer flare lip (contacts ground y=0)
    (0.014, 0.068, C_BLUE),          # Thick bell rim edge
    (0.024, 0.048, C_BLUE),          # Bell throat curve
    (0.118, 0.036, C_BLUE),          # Blue lower tube
    (0.124, 0.040, C_RED_DARK),      # Red sleeve step ridge (just like reference!)
    (0.285, 0.021, C_RED),           # Long vivid red tapered cone
    (0.305, 0.020, C_RED_DARK),      # Enters white collar
]
add_lathe(MAIN_HORN_PROFILE, segments=10, transform_fn=main_xform, cap_bottom=True, cap_top=False)

# =====================================================================
# 2. SECONDARY SHORTER YELLOW HORN (Beside main horn, tilted gently ~7 deg)
# =====================================================================
YEL_ANGLE = math.radians(6.5)  # Bottom flares slightly toward +X right


def yellow_xform(pt):
    px, py, pz = pt
    # Pivot near the collar (y = 0.305)
    dy = py - 0.305
    ca, sa = math.cos(YEL_ANGLE), math.sin(YEL_ANGLE)
    rx = px * ca - dy * sa
    ry = px * sa + dy * ca
    return (0.020 + rx, 0.305 + ry, pz)


YELLOW_HORN_PROFILE = [
    (0.075, 0.024, None),            # Hollow yellow mouth interior
    (0.064, 0.040, C_YELLOW_DARK),   # Yellow bell bottom lip
    (0.074, 0.041, C_YELLOW),        # Yellow lip bevel
    (0.295, 0.019, C_YELLOW),        # Tapered bright yellow cone
    (0.312, 0.018, C_YELLOW),        # Enters white collar
]
add_lathe(YELLOW_HORN_PROFILE, segments=8, transform_fn=yellow_xform, cap_bottom=True, cap_top=False)

# =====================================================================
# 3. WHITE BASE COLLAR & GREEN COILED LANYARD STRAP (y: 0.285 -> 0.340 m)
# Joins both horns into the soccer ball chamber, slightly oval along X!
# =====================================================================
def collar_xform(pt):
    # Stretch slightly along X (1.22x) to wrap snugly around both twin horn stems
    return (pt[0] * 1.22, pt[1], pt[2] * 0.92)


COLLAR_PROFILE = [
    (0.286, 0.036, None),
    (0.294, 0.043, C_GREEN_DARK),    # Bottom green cord wrap
    (0.304, 0.045, C_GREEN),         # Green cord band 1
    (0.310, 0.042, C_GREEN_DARK),    # Cord ridge groove
    (0.320, 0.046, C_GREEN),         # Green cord band 2
    (0.326, 0.044, C_WHITE_SHADE),   # White socket collar below ball
    (0.344, 0.048, C_WHITE),         # White socket rim meeting ball
]
add_lathe(COLLAR_PROFILE, segments=8, transform_fn=collar_xform, cap_bottom=True, cap_top=False)

# Tiny cute white side lanyard tab sticking out the left side (-X) like in the reference photo!
tab_pts = [
    (-0.072, 0.314, -0.007), (-0.072, 0.314, 0.007),
    (-0.072, 0.326, -0.007), (-0.072, 0.326, 0.007),
    (-0.044, 0.312, -0.008), (-0.044, 0.312, 0.008),
    (-0.044, 0.324, -0.008), (-0.044, 0.324, 0.008),
]
tvs = [bm.verts.new(sv.to_blender(p)) for p in tab_pts]
for fi in ([0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [1, 3, 7, 5], [0, 4, 6, 2]):
    paint(bm.faces.new([tvs[i] for i in fi]), C_WHITE_SHADE)

# =====================================================================
# 4. EXACT SOCCER BALL CHAMBER (y center = 0.382 m, radius = 0.056 m)
# =====================================================================
add_soccer_ball(center=(0.0, 0.382, 0.0), radius=0.056)

# =====================================================================
# 5. WHITE MOUTHPIECE AT TOP (y: 0.428 -> 0.468 m)
# =====================================================================
MOUTHPIECE_PROFILE = [
    (0.428, 0.020, None),
    (0.464, 0.015, C_WHITE),         # Tapered white mouthpiece tube
    (0.468, 0.013, C_WHITE_SHADE),   # Rim bevel
    (0.462, 0.008, C_BLACK),         # Recessed blow hole
]
add_lathe(MOUTHPIECE_PROFILE, segments=8, cap_bottom=False, cap_top=True)

# Flip upside-down (180° around Three.js Z axis -> Blender Y axis) and shift base to y = 0.0
# so mouthpiece & soccer ball are at the bottom grip and the flared twin bells point upward!
TOTAL_H = 0.468
for v in bm.verts:
    # In Blender coords: (bx, by, bz) = (tx, -tz, ty) -> (-tx, -tz, TOTAL_H - ty)
    v.co.x = -v.co.x
    v.co.z = TOTAL_H - v.co.z

# Canonicalize for deterministic builds
canonical = sv.canonical_copy(bm)
bm.free()

mesh = bpy.data.meshes.new("prop_soccer_horn")
canonical.to_mesh(mesh)
canonical.free()

mesh.color_attributes.active_color = mesh.color_attributes["Col"]
obj = bpy.data.objects.new("prop_soccer_horn", mesh)
bpy.context.scene.collection.objects.link(obj)

sv.export_glb(args.out, [obj])
sv.write_report(args.report, [obj])
