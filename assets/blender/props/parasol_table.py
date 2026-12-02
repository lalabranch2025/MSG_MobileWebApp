"""Low-poly vintage striped cafe parasol & round oak bistro table prop for SportVerse.

Matches the British red double-decker 'KICK-OFF CHICKEN' food truck patio aesthetic:
- Octagonal (8-panel) red & warm-cream concentrically striped canopy with scalloped valance flaps
  and cream piping trim (double-sided for clean appearance from above and seated below)
- Turned honey-oak wooden center pole with brass coupling ferrule, runner hub, 8 diagonal wooden
  struts, 8 canopy ribs, and turned top wooden finial
- Round honey-oak bistro tabletop at exact SportVerse height y = 0.75 m (diameter 1.04 m)
- Ornate cast-iron circular pedestal base with 6 arched spoke ribs & collar sleeve

Datum: Ground contact center at (0, 0, 0) in Three.js space (+Y up).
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


# Linear RGB palette calibrated directly from the vintage market parasol reference photo
C_CANOPY_RED = srgb_to_linear("#9e1724")       # Rich vintage crimson red
C_CANOPY_RED_DARK = srgb_to_linear("#7b101b")  # Shaded underside crimson
C_CANOPY_CREAM = srgb_to_linear("#f2dfb6")     # Warm sunlit cream stripe
C_CANOPY_CREAM_SH = srgb_to_linear("#dec594")  # Warm cream underside
C_PIPING_CREAM = srgb_to_linear("#f7ecd2")     # Crisp light cream valance piping
C_WOOD_OAK = srgb_to_linear("#b66c36")         # Warm honey-oak tabletop & pole
C_WOOD_OAK_TOP = srgb_to_linear("#c57a40")     # Sunlit oak tabletop surface
C_WOOD_DARK = srgb_to_linear("#7f4722")        # Darker varnished wood underside/ribs
C_BRASS = srgb_to_linear("#d2a64c")            # Brass ferrule sleeve & grommet
C_IRON = srgb_to_linear("#26272a")             # Matte charcoal cast-iron pedestal base
C_IRON_DARK = srgb_to_linear("#1a1b1e")        # Shaded cast-iron rim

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
    """Create a face with optional Three.js outward normal hint so winding is 100% guaranteed."""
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


def add_lathe(profile, segs=8, cap_bot=False, cap_top=False, smooth=False):
    """Build a vertical lathe around the Y axis.
    profile: list of (y, r, col_below_this_ring).
    """
    rings = []
    for y, r, _ in profile:
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            ring.append(add_vert(math.sin(ang) * r, y, math.cos(ang) * r))
        rings.append(ring)

    for i in range(1, len(profile)):
        col = profile[i][2]
        r0, r1 = rings[i - 1], rings[i]
        for s in range(segs):
            sn = (s + 1) % segs
            ang_m = 2.0 * math.pi * (s + 0.5) / segs
            add_face([r0[s], r0[sn], r1[sn], r1[s]], col, smooth, hint=(math.sin(ang_m), 0.0, math.cos(ang_m)))

    if cap_top:
        add_face(rings[-1], profile[-1][2], smooth=False, hint=(0.0, 1.0, 0.0))
    if cap_bot:
        add_face(list(reversed(rings[0])), profile[1][2], smooth=False, hint=(0.0, -1.0, 0.0))


def add_strut(p0, p1, radius, col, sides=4):
    """Build a crisp low-poly prism beam connecting Three.js points p0 -> p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    axis = v1 - v0
    length = axis.length
    if length < 1e-5:
        return
    z_dir = axis / length
    up = Vector((0, 1, 0)) if abs(z_dir.y) < 0.9 else Vector((1, 0, 0))
    x_dir = z_dir.cross(up).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    r0, r1, dirs = [], [], []
    for s in range(sides):
        ang = 2.0 * math.pi * s / sides + math.pi / sides
        d = x_dir * math.cos(ang) + y_dir * math.sin(ang)
        dirs.append(d)
        p_a = v0 + d * radius
        p_b = v1 + d * radius
        r0.append(add_vert(p_a.x, p_a.y, p_a.z))
        r1.append(add_vert(p_b.x, p_b.y, p_b.z))
    for s in range(sides):
        sn = (s + 1) % sides
        h = (dirs[s] + dirs[sn]).normalized()
        add_face([r0[s], r0[sn], r1[sn], r1[s]], col, smooth=False, hint=(h.x, h.y, h.z))


# ==============================================================================
# 1. CAST-IRON VINTAGE PEDESTAL BASE (y = 0.00 .. 0.40 m)
# ==============================================================================
# Heavy ornate outer cast-iron base ring (10-sided beveled ring)
BASE_RING_SEGS = 10
r_in, r_out, h_ring = 0.285, 0.335, 0.024
rb_in, rb_out, rt_in, rt_out = [], [], [], []
for s in range(BASE_RING_SEGS):
    ang = 2.0 * math.pi * s / BASE_RING_SEGS
    sa, ca = math.sin(ang), math.cos(ang)
    rb_in.append(add_vert(sa * r_in, 0.0, ca * r_in))
    rb_out.append(add_vert(sa * r_out, 0.0, ca * r_out))
    rt_in.append(add_vert(sa * (r_in + 0.008), h_ring, ca * (r_in + 0.008)))
    rt_out.append(add_vert(sa * (r_out - 0.008), h_ring, ca * (r_out - 0.008)))

for s in range(BASE_RING_SEGS):
    sn = (s + 1) % BASE_RING_SEGS
    am = 2.0 * math.pi * (s + 0.5) / BASE_RING_SEGS
    sa, ca = math.sin(am), math.cos(am)
    add_face([rb_out[s], rb_out[sn], rt_out[sn], rt_out[s]], C_IRON_DARK, hint=(sa, 0.0, ca))
    add_face([rt_out[s], rt_out[sn], rt_in[sn], rt_in[s]], C_IRON, hint=(0.0, 1.0, 0.0))
    add_face([rt_in[s], rt_in[sn], rb_in[sn], rb_in[s]], C_IRON_DARK, hint=(-sa, 0.0, -ca))

# 6 graceful arched cast-iron spoke legs radiating from center collar to outer ring
for i in range(6):
    ang = 2.0 * math.pi * i / 6.0
    sa, ca = math.sin(ang), math.cos(ang)
    p_hub = (sa * 0.042, 0.145, ca * 0.042)
    p_mid = (sa * 0.195, 0.095, ca * 0.195)
    p_rim = (sa * 0.305, 0.018, ca * 0.305)
    add_strut(p_hub, p_mid, 0.017, C_IRON, sides=3)
    add_strut(p_mid, p_rim, 0.016, C_IRON, sides=3)

# Central cast-iron collar tube & flared foot hub
add_lathe([
    (0.000, 0.068, None),
    (0.140, 0.046, C_IRON_DARK),
    (0.395, 0.038, C_IRON),
    (0.415, 0.028, C_IRON_DARK),
], segs=6, cap_bot=False, cap_top=True)


# ==============================================================================
# 2. ROUND HONEY-OAK BISTRO TABLETOP (y = 0.750 m, diameter = 1.04 m)
# ==============================================================================
add_lathe([
    (0.710, 0.455, None),            # recessed dark underside apron
    (0.722, 0.520, C_WOOD_DARK),     # lower bevel rim
    (0.746, 0.520, C_WOOD_OAK),      # outer oak rim
    (0.750, 0.506, C_WOOD_OAK_TOP),  # top surface (exact SportVerse 0.75m!)
], segs=12, cap_bot=True, cap_top=True)

# Brass center grommet ring on tabletop where pole passes through
add_lathe([
    (0.749, 0.044, None),
    (0.758, 0.030, C_BRASS),
], segs=6, cap_bot=False, cap_top=True)


# ==============================================================================
# 3. TURNED WOODEN POLE, BRASS FERRULE, RUNNER HUB & 8 WOODEN STRUTS/RIBS
# ==============================================================================
add_lathe([
    (0.405, 0.024, None),
    (1.120, 0.024, C_WOOD_OAK),      # lower & mid wooden pole
    (1.124, 0.028, C_BRASS),         # brass coupling sleeve
    (1.245, 0.028, C_BRASS),
    (1.249, 0.024, C_WOOD_OAK),
    (1.985, 0.024, C_WOOD_OAK),      # upper wooden pole
    (1.995, 0.046, C_WOOD_DARK),     # wooden runner hub
    (2.055, 0.046, C_WOOD_OAK),
    (2.065, 0.024, C_WOOD_DARK),
    (2.435, 0.024, C_WOOD_OAK),      # top pole inside crown
], segs=6, cap_bot=False, cap_top=True)

# Turned wooden top finial knob crowning the parasol (y = 2.46 .. 2.57 m)
add_lathe([
    (2.462, 0.048, None),
    (2.495, 0.024, C_WOOD_DARK),
    (2.532, 0.040, C_WOOD_OAK_TOP),
    (2.570, 0.010, C_WOOD_OAK_TOP),
], segs=6, cap_bot=False, cap_top=True)

# 8 wooden diagonal support struts + 8 underside canopy ribs
PANELS = 8
for s in range(PANELS):
    ang = 2.0 * math.pi * s / PANELS
    sa, ca = math.sin(ang), math.cos(ang)
    add_strut((sa * 0.040, 2.025, ca * 0.040), (sa * 0.58, 2.295, ca * 0.58), 0.011, C_WOOD_OAK, sides=3)
    add_strut((sa * 0.040, 2.445, ca * 0.040), (sa * 1.24, 2.155, ca * 1.24), 0.010, C_WOOD_DARK, sides=3)


# ==============================================================================
# 4. OCTAGONAL SCALLOPED VINTAGE STRIPED CANOPY (DOUBLE-SIDED)
# ==============================================================================
# Concentric horizontal stripes matching the reference photo:
#   Red crown -> Cream stripe -> Wide Crimson band -> Wide Warm Cream band
#   + Crimson scalloped valance flaps with crisp cream bottom piping!
CANOPY_RINGS = [
    # (radius, y_height, top_color_from_prev, underside_color_from_prev)
    (0.035, 2.470, None, None),
    (0.320, 2.408, C_CANOPY_RED, C_CANOPY_RED_DARK),
    (0.620, 2.338, C_CANOPY_CREAM, C_CANOPY_CREAM_SH),
    (0.940, 2.258, C_CANOPY_RED, C_CANOPY_RED_DARK),
    (1.280, 2.170, C_CANOPY_CREAM, C_CANOPY_CREAM_SH),
]

THICK_Y = 0.006  # subtle thickness separation between top and underside canopy faces
top_rings = []
bot_rings = []
for rad, y_val, _, _ in CANOPY_RINGS:
    tr, br = [], []
    for s in range(PANELS):
        ang = 2.0 * math.pi * s / PANELS
        sa, ca = math.sin(ang), math.cos(ang)
        tr.append(add_vert(sa * rad, y_val + THICK_Y, ca * rad))
        br.append(add_vert(sa * rad, y_val - THICK_Y, ca * rad))
    top_rings.append(tr)
    bot_rings.append(br)

for i in range(1, len(CANOPY_RINGS)):
    col_top = CANOPY_RINGS[i][2]
    col_bot = CANOPY_RINGS[i][3]
    tr0, tr1 = top_rings[i - 1], top_rings[i]
    br0, br1 = bot_rings[i - 1], bot_rings[i]
    for s in range(PANELS):
        sn = (s + 1) % PANELS
        add_face([tr0[s], tr1[s], tr1[sn], tr0[sn]], col_top, smooth=False, hint=(0.0, 1.0, 0.0))
        add_face([br0[s], br0[sn], br1[sn], br1[s]], col_bot, smooth=False, hint=(0.0, -1.0, 0.0))

# Scalloped valance flaps hanging along each of the 8 octagonal eaves (y = 2.17 .. 2.00 m)
# 2-segment arched scallop per panel with crisp cream piping hem (double-sided)
VALANCE_SUBS = 2
VALANCE_DROP_CORNER = 0.105  # notches upward slightly at ribs
VALANCE_DROP_MID = 0.165     # graceful deep scallop belly in middle of each edge
PIPING_H = 0.018
FLAP_OUT_R = 0.008           # tiny thickness separation for double-sided valance

for s in range(PANELS):
    sn = (s + 1) % PANELS
    a0 = 2.0 * math.pi * s / PANELS
    a1 = 2.0 * math.pi * sn / PANELS
    r_eave, y_eave = CANOPY_RINGS[-1][0], CANOPY_RINGS[-1][1]
    p0 = Vector((math.sin(a0) * r_eave, y_eave, math.cos(a0) * r_eave))
    p1 = Vector((math.sin(a1) * r_eave, y_eave, math.cos(a1) * r_eave))
    # Outward edge normal (horizontal)
    edge_mid = ((p0 + p1) * 0.5)
    out_n = Vector((edge_mid.x, 0.0, edge_mid.z)).normalized()

    # Build 4 vertical columns along this edge (for 3 scalloped quads)
    o_top, o_mid, o_bot = [], [], []
    i_top, i_mid, i_bot = [], [], []
    for k in range(VALANCE_SUBS + 1):
        u = k / VALANCE_SUBS
        pt = p0.lerp(p1, u)
        # Smooth arch curve: higher at corners (u=0,1), deeper rounded scallop in middle (u=0.5)
        scallop = math.sin(u * math.pi)
        drop = VALANCE_DROP_CORNER + (VALANCE_DROP_MID - VALANCE_DROP_CORNER) * (scallop ** 0.75)
        y_pip_top = y_eave - (drop - PIPING_H)
        y_pip_bot = y_eave - drop
        # Slight natural outward drape as fabric hangs down
        drape = out_n * 0.012

        po_t = pt + out_n * (FLAP_OUT_R * 0.5)
        po_m = Vector((pt.x, y_pip_top, pt.z)) + drape + out_n * (FLAP_OUT_R * 0.5)
        po_b = Vector((pt.x, y_pip_bot, pt.z)) + drape + out_n * (FLAP_OUT_R * 0.5)

        pi_t = pt - out_n * (FLAP_OUT_R * 0.5)
        pi_m = Vector((pt.x, y_pip_top, pt.z)) + drape - out_n * (FLAP_OUT_R * 0.5)
        pi_b = Vector((pt.x, y_pip_bot, pt.z)) + drape - out_n * (FLAP_OUT_R * 0.5)

        o_top.append(add_vert(po_t.x, po_t.y, po_t.z))
        o_mid.append(add_vert(po_m.x, po_m.y, po_m.z))
        o_bot.append(add_vert(po_b.x, po_b.y, po_b.z))
        i_top.append(add_vert(pi_t.x, pi_t.y, pi_t.z))
        i_mid.append(add_vert(pi_m.x, pi_m.y, pi_m.z))
        i_bot.append(add_vert(pi_b.x, pi_b.y, pi_b.z))

    for k in range(VALANCE_SUBS):
        oh = (out_n.x, 0.0, out_n.z)
        ih = (-out_n.x, 0.0, -out_n.z)
        # Outer crimson valance + cream piping hem
        add_face([o_top[k], o_mid[k], o_mid[k + 1], o_top[k + 1]], C_CANOPY_RED, hint=oh)
        add_face([o_mid[k], o_bot[k], o_bot[k + 1], o_mid[k + 1]], C_PIPING_CREAM, hint=oh)
        # Inner crimson valance + cream piping hem (visible when seated underneath!)
        add_face([i_top[k], i_top[k + 1], i_mid[k + 1], i_mid[k]], C_CANOPY_RED_DARK, hint=ih)
        add_face([i_mid[k], i_mid[k + 1], i_bot[k + 1], i_bot[k]], C_CANOPY_CREAM_SH, hint=ih)

# Canonicalize & export (all face normals explicitly guaranteed via outward hints!)
canonical = sv.canonical_copy(bm)
bm.free()

mesh = bpy.data.meshes.new("prop_parasol_table")
canonical.to_mesh(mesh)
canonical.free()

mesh.color_attributes.active_color = mesh.color_attributes["Col"]
obj = bpy.data.objects.new("prop_parasol_table", mesh)
bpy.context.scene.collection.objects.link(obj)

sv.export_glb(args.out, [obj])
sv.write_report(args.report, [obj])
