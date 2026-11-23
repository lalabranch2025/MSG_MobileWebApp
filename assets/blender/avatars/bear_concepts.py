"""Bear avatar concepts: today's bear (rebuilt from client/src/player/avatarGeometry.ts)
and three directions, rendered side by side under the same light. Kept as the record of
the concept choice (A was chosen); new work uses assets/blender/avatars/bear.py.

  blender --background --factory-startup --python assets/blender/avatars/bear_concepts.py -- \
      --outdir .cache/bear-concepts [--blend .cache/bear-concepts/bears.blend] \
      [--kits .cache/kits.json --teams liverpool,tottenham,manchester-united,arsenal]

Kit regions (shirt, sleeves, collar, shorts, socks, number, cap) are painted from
shared/teamKits.ts (exported with `npm run export:kits`). Without --teams every bear wears
the neutral red kit; with --teams each concept is rendered once per team.

Every concept keeps the game's rigid-part skeleton (Avatar.tsx): body from the floor,
arms pivoting at the shoulders (+-0.302, 0.99), thighs at the hips (+-0.145, 0.47) and
calves 0.205 below. A chosen concept can therefore replace the meshes without changing
walking, sitting, cheering or the scarf/flag/snack accessories.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import sv_assets as sv  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument("--outdir", required=True)
parser.add_argument("--blend")
parser.add_argument("--kits", help="JSON from npm run export:kits")
parser.add_argument("--teams", help="comma-separated club ids to render per concept")
args = parser.parse_args(argv)
out = Path(args.outdir)
out.mkdir(parents=True, exist_ok=True)


def colour(hex_value):
    def linear(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(linear(int(hex_value[i:i + 2], 16) / 255) for i in (1, 3, 5))


FUR, MUZZLE, INK = colour("#c99565"), colour("#f3d2a6"), colour("#373a39")
IVORY, SHORTS, SHOE = colour("#fff6de"), colour("#394955"), colour("#485d62")
JERSEY, WHITE, PINK, MOUTH = colour("#c8323e"), colour("#ffffff"), colour("#f2a0a6"), colour("#5b2b30")

SHOULDER, HIP, KNEE_DROP = (0.302, 0.99), (0.145, 0.47), 0.205

# Paintable kit regions; the game recolours the same regions from shared/teamKits.ts.
SHIRT, SLEEVES, COLLAR, SHORTS_R, SOCKS, NUMBER, CAP = "shirt", "sleeves", "collar", "shorts", "socks", "number", "cap"
NEUTRAL_KIT = {"shirt": "#c8323e", "sleeves": "#c8323e", "collar": "#fff6de", "shorts": "#394955",
               "socks": "#fff6de", "number": "#fff6de", "cap": "#c8323e"}
KIT = dict(NEUTRAL_KIT)


def resolve(tint):
    return colour(KIT[tint]) if isinstance(tint, str) else tint


class Shape:
    """Primitives in one joint's local three.js space (x right, y up, z forward)."""

    def __init__(self):
        self.items = []

    def ellipsoid(self, centre, radii, tint, seg=12, rings=8, rot=(0, 0, 0), keep_above=None):
        self.items.append(("ellipsoid", centre, radii, tint, seg, rings, rot, keep_above))
        return self

    def box(self, centre, size, tint, rot=(0, 0, 0)):
        self.items.append(("box", centre, size, tint, rot))
        return self

    def band(self, centre, radii, tint, seg=20, rot=(0, 0, 0)):
        """Open tube around the vertical axis (head band, wrist band)."""
        self.items.append(("band", centre, radii, tint, seg, rot))
        return self

    def number(self, text, centre, size, tint):
        """Flat jersey number on the back, facing -Z."""
        self.items.append(("number", text, centre, size, tint))
        return self


def local_matrix(centre, scale, rot):
    return Matrix.Translation(centre) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1.0))


def copy_into(bm, layer, source, matrix, tint, smooth, raw=False, keep=None):
    """Copies `source` faces into `bm`, mapping vertices through `matrix` in three.js space."""
    mapping = {}
    for vert in source.verts:
        point = Vector(vert.co) if raw else Vector(sv.to_three(vert.co))
        mapping[vert] = (point, None)
    for face in source.faces:
        if keep and not all(keep(mapping[v][0]) for v in face.verts):
            continue
        verts = []
        for vert in face.verts:
            point, made = mapping[vert]
            if made is None:
                made = bm.verts.new(sv.to_blender(matrix @ point))
                mapping[vert] = (point, made)
            verts.append(made)
        new_face = bm.faces.new(verts)
        new_face.smooth = smooth
        rgb = resolve(tint)
        for loop in new_face.loops:
            loop[layer] = (*rgb, 1.0)


def emit(bm, layer, shape, joint):
    for item in shape.items:
        kind = item[0]
        temp = bmesh.new()
        if kind == "ellipsoid":
            _, centre, radii, tint, seg, rings, rot, keep_above = item
            bmesh.ops.create_uvsphere(temp, u_segments=seg, v_segments=rings, radius=1.0)
            keep = (lambda p: p.y >= keep_above - 1e-6) if keep_above is not None else None
            copy_into(bm, layer, temp, joint @ local_matrix(centre, radii, rot), tint, True, keep=keep)
        elif kind == "box":
            _, centre, size, tint, rot = item
            bmesh.ops.create_cube(temp, size=1.0)
            copy_into(bm, layer, temp, joint @ local_matrix(centre, size, rot), tint, False)
        elif kind == "band":
            _, centre, radii, tint, seg, rot = item
            bmesh.ops.create_cone(temp, cap_ends=False, cap_tris=False, segments=seg, radius1=1.0, radius2=1.0, depth=1.0)
            copy_into(bm, layer, temp, joint @ local_matrix(centre, radii, rot), tint, True)
        elif kind == "number":
            _, text, centre, size, tint = item
            curve = bpy.data.curves.new("number", "FONT")
            curve.body, curve.align_x, curve.align_y = text, "CENTER", "CENTER"
            curve.extrude, curve.resolution_u = 0.02, 2
            obj = bpy.data.objects.new("number", curve)
            bpy.context.scene.collection.objects.link(obj)
            evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
            temp.from_mesh(evaluated.to_mesh())
            evaluated.to_mesh_clear()
            bpy.data.objects.remove(obj)
            bpy.data.curves.remove(curve)
            # Font space is x right, y up, z out of the glyph; turn it to face the back (-Z).
            turn = Matrix.Rotation(math.pi, 4, "Y")
            copy_into(bm, layer, temp, joint @ Matrix.Translation(centre) @ turn @ Matrix.Diagonal((size, size, size, 1.0)),
                      tint, False, raw=True)
        temp.free()


def build_avatar(name, parts, offset, yaw=0.0, kit=None):
    """Places body, arms (idle splay 0.19 rad), thighs and calves as one object."""
    KIT.clear()
    KIT.update(kit or NEUTRAL_KIT)
    bm = bmesh.new()
    layer = bm.loops.layers.float_color.new("Col")
    root = Matrix.Translation((offset, 0, 0)) @ Matrix.Rotation(yaw, 4, "Y")
    emit(bm, layer, parts["body"], root)
    for side in (-1, 1):
        emit(bm, layer, parts["arm"], root @ Matrix.Translation((side * SHOULDER[0], SHOULDER[1], 0))
             @ Matrix.Rotation(side * 0.19, 4, "Z"))
        hip = root @ Matrix.Translation((side * HIP[0], HIP[1], 0))
        emit(bm, layer, parts["thigh"], hip)
        emit(bm, layer, parts["calf"], hip @ Matrix.Translation((0, -KNEE_DROP, 0)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.color_attributes.active_color = mesh.color_attributes["Col"]
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(MATERIAL)
    mesh.calc_loop_triangles()
    return obj, len(mesh.loop_triangles)


def current_bear():
    """Exact copy of avatarGeometry.ts: 12x9 spheres sized by radius, boxes by full size."""
    body = Shape()
    for centre, size, tint in [((0, 0.84, 0), (0.356, 0.371, 0.251), SHIRT), ((0, 1.088, 0), (0.24, 0.084, 0.17), COLLAR),
                               ((0, 0.584, 0), (0.307, 0.18, 0.216), SHORTS_R), ((0, 1.39, 0.035), (0.432, 0.39, 0.345), FUR),
                               ((0, 1.3, 0.293), (0.223, 0.148, 0.132), MUZZLE), ((0, 1.352, 0.414), (0.078, 0.048, 0.034), INK)]:
        body.ellipsoid(centre, size, tint, 12, 9)
    body.box((0.08, 0.867, 0.219), (0.048, 0.135, 0.026), NUMBER).box((0.048, 0.927, 0.219), (0.102, 0.035, 0.026), NUMBER)
    for s in (-1, 1):
        body.ellipsoid((s * 0.316, 1.675, 0.01), (0.143, 0.146, 0.111), FUR, 12, 9)
        body.ellipsoid((s * 0.327, 1.686, 0.092), (0.075, 0.073, 0.04), MUZZLE, 12, 9)
        body.ellipsoid((s * 0.165, 1.462, 0.344), (0.039, 0.049, 0.025), INK, 12, 9)
    arm = Shape().ellipsoid((0, -0.07, 0), (0.115, 0.147, 0.13), SLEEVES, 12, 9) \
        .ellipsoid((0, -0.203, 0.007), (0.099, 0.117, 0.102), FUR, 12, 9)
    thigh = Shape().ellipsoid((0, -0.112, 0), (0.093, 0.14, 0.09), FUR, 12, 9)
    calf = Shape().ellipsoid((0, -0.026, 0), (0.101, 0.113, 0.096), SOCKS, 12, 9) \
        .ellipsoid((0, -0.159, 0.048), (0.127, 0.093, 0.182), SHOE, 12, 9)
    return {"body": body, "arm": arm, "thigh": thigh, "calf": calf}


def face(body, eye_y=1.46, eye_r=(0.042, 0.055, 0.028), eye_x=0.165, eye_z=0.345, muzzle_y=1.295, head_z=0.035,
         smile=True):
    """Shared face details: eye shine, rounded nose with highlight, small smile."""
    for s in (-1, 1):
        body.ellipsoid((s * eye_x, eye_y, eye_z), eye_r, INK, 10, 6)
        body.ellipsoid((s * (eye_x - 0.012), eye_y + eye_r[1] * 0.35, eye_z + eye_r[2] * 0.9), (0.014, 0.014, 0.006), WHITE, 6, 4)
    nose_y, nose_z = muzzle_y + 0.06, 0.38 + head_z
    body.ellipsoid((0, nose_y, nose_z), (0.075, 0.046, 0.036), INK, 10, 6)
    body.ellipsoid((0.02, nose_y + 0.016, nose_z + 0.03), (0.02, 0.01, 0.006), WHITE, 6, 4)
    body.box((0, muzzle_y - 0.03, nose_z - 0.008), (0.012, 0.05, 0.012), INK, rot=(0.3, 0, 0))
    if smile:
        for s in (-1, 1):
            body.box((s * 0.034, muzzle_y - 0.058, nose_z - 0.022), (0.062, 0.012, 0.012), INK, rot=(0.3, 0, s * 0.45))


def limbs(paw_drop=0.205, paw=(0.1, 0.115, 0.1), sleeve=(0.115, 0.145, 0.13), sleeve_y=-0.07,
          thigh=(0.093, 0.14, 0.09), shoe=(0.125, 0.09, 0.18)):
    arm = Shape().ellipsoid((0, sleeve_y, 0), sleeve, SLEEVES, 10, 8)         .ellipsoid((0, -paw_drop, 0.007), paw, FUR, 10, 8)         .ellipsoid((0, -paw_drop - 0.03, paw[2] - 0.01), (0.05, 0.05, 0.02), MUZZLE, 6, 4)
    thigh_shape = Shape().ellipsoid((0, -0.11, 0), thigh, FUR, 8, 6)
    calf = Shape().ellipsoid((0, -0.026, 0), (0.1, 0.11, 0.095), SOCKS, 8, 6)         .ellipsoid((0, -0.16, 0.048), shoe, SHOE, 12, 8)
    return {"arm": arm, "thigh": thigh_shape, "calf": calf}


def head_a(body, number=None):
    body.ellipsoid((0, 0.84, 0), (0.345, 0.365, 0.25), SHIRT, 16, 10)
    body.ellipsoid((0, 1.085, 0), (0.235, 0.075, 0.165), COLLAR, 12, 6)
    body.ellipsoid((0, 0.585, 0), (0.305, 0.175, 0.215), SHORTS_R, 14, 8)
    body.ellipsoid((0.12, 0.94, 0.232), (0.045, 0.05, 0.012), NUMBER, 8, 6, rot=(-0.25, 0.35, 0))
    if number:
        body.number(number, (0, 0.84, -0.255), 0.3 if len(number) == 1 else 0.26, NUMBER)
    body.ellipsoid((0, 1.39, 0.035), (0.43, 0.385, 0.345), FUR, 20, 12)
    for s in (-1, 1):
        body.ellipsoid((s * 0.2, 1.285, 0.17), (0.14, 0.115, 0.13), FUR, 10, 6)
        body.ellipsoid((s * 0.315, 1.675, 0.0), (0.145, 0.145, 0.11), FUR, 12, 8)
        body.ellipsoid((s * 0.32, 1.68, 0.085), (0.08, 0.078, 0.04), MUZZLE, 8, 6)
    body.ellipsoid((0, 1.295, 0.3), (0.2, 0.135, 0.125), MUZZLE, 12, 8)
    body.ellipsoid((0, 0.56, -0.215), (0.07, 0.065, 0.06), FUR, 8, 6)


def concept_a():
    """A: today's proportions, smoother and finished: fuller cheeks, eye shine, nose highlight,
    smile, chest crest, paw pads, tail and a back number."""
    body = Shape()
    head_a(body, "7")
    face(body)
    return {"body": body, **limbs()}


def concept_b():
    """B: rounder mascot that reads from far away: bigger, lower head, big shiny eyes, blush,
    round belly, stubby paws and a big tail."""
    body = Shape()
    body.ellipsoid((0, 0.8, 0.02), (0.36, 0.33, 0.28), SHIRT, 16, 10)
    body.ellipsoid((0, 1.02, 0.0), (0.24, 0.07, 0.18), COLLAR, 12, 6)
    body.ellipsoid((0, 0.56, 0), (0.32, 0.16, 0.24), SHORTS_R, 14, 8)
    body.ellipsoid((0, 1.36, 0.03), (0.47, 0.42, 0.38), FUR, 20, 12)
    for s in (-1, 1):
        body.ellipsoid((s * 0.34, 1.66, -0.02), (0.16, 0.16, 0.12), FUR, 12, 8)
        body.ellipsoid((s * 0.345, 1.665, 0.07), (0.095, 0.095, 0.045), MUZZLE, 8, 6)
        body.ellipsoid((s * 0.29, 1.255, 0.27), (0.075, 0.045, 0.03), PINK, 8, 4, rot=(0, s * 0.75, 0))
        body.ellipsoid((s * 0.17, 1.4, 0.36), (0.06, 0.075, 0.035), INK, 10, 6)
        body.ellipsoid((s * 0.155, 1.43, 0.39), (0.022, 0.022, 0.008), WHITE, 6, 4)
        body.ellipsoid((s * 0.185, 1.375, 0.392), (0.01, 0.01, 0.005), WHITE, 6, 4)
        body.box((s * 0.03, 1.205, 0.418), (0.05, 0.012, 0.012), INK, rot=(0.25, 0, s * 0.5))
    body.ellipsoid((0, 1.245, 0.33), (0.17, 0.115, 0.105), MUZZLE, 12, 8)
    body.ellipsoid((0, 1.29, 0.43), (0.068, 0.044, 0.034), INK, 10, 6)
    body.ellipsoid((0.018, 1.305, 0.458), (0.018, 0.009, 0.006), WHITE, 6, 4)
    body.ellipsoid((0, 0.55, -0.25), (0.1, 0.1, 0.09), FUR, 10, 6)
    return {"body": body, **limbs(paw_drop=0.17, paw=(0.115, 0.11, 0.11), sleeve=(0.12, 0.12, 0.13), sleeve_y=-0.06,
                                  thigh=(0.1, 0.13, 0.1), shoe=(0.14, 0.095, 0.19))}


def concept_c():
    """C: A's proportions with fan character: backwards cap with the ears poking out, raised
    brows, open grin, wristbands and number 12 (the fans' shirt)."""
    body = Shape()
    head_a(body, "12")
    face(body, smile=False)
    # Cap crown hugs the head above the brows; the peak points backwards.
    body.ellipsoid((0, 1.39, 0.035), (0.438, 0.393, 0.353), CAP, 20, 12, keep_above=0.42)
    body.ellipsoid((0, 1.57, -0.35), (0.19, 0.028, 0.14), CAP, 12, 6, rot=(-0.2, 0, 0))
    body.ellipsoid((0, 1.783, 0.035), (0.035, 0.018, 0.035), COLLAR, 6, 4)
    for s in (-1, 1):
        body.box((s * 0.165, 1.545, 0.335), (0.085, 0.02, 0.02), INK, rot=(-0.2, 0, 0))
    body.ellipsoid((0, 1.232, 0.39), (0.075, 0.042, 0.03), MOUTH, 10, 6)
    body.ellipsoid((0, 1.215, 0.405), (0.04, 0.02, 0.014), PINK, 8, 4)
    parts = limbs()
    parts["arm"].band((0, -0.16, 0.005), (0.106, 0.05, 0.106), COLLAR, 14)
    return {"body": body, **parts}


# Material: vertex colour into a soft plastic, as in the game's MeshStandardMaterial.
sv.reset()
MATERIAL = bpy.data.materials.new("bear")
MATERIAL.use_nodes = True
nodes = MATERIAL.node_tree.nodes
shader = nodes["Principled BSDF"]
attribute = nodes.new("ShaderNodeVertexColor")
attribute.layer_name = "Col"
MATERIAL.node_tree.links.new(attribute.outputs["Color"], shader.inputs["Base Color"])
shader.inputs["Roughness"].default_value = 0.85

concepts = [("now", current_bear()), ("A", concept_a()), ("B", concept_b()), ("C", concept_c())]
spacing = 1.35

# Ground, world and lights roughly like the stadium at night (navy fill, cool key).
bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
ground = bpy.context.active_object
ground_material = bpy.data.materials.new("ground")
ground_material.use_nodes = True
ground_material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*colour("#5b6676"), 1)
ground.data.materials.append(ground_material)
world = bpy.data.worlds.new("night")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (*colour("#22385a"), 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.6
scene = bpy.context.scene
scene.world = world
key = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
key.data.energy, key.data.angle = 3.2, 0.15
key.rotation_euler = Euler((math.radians(50), 0, math.radians(-35)), "XYZ")
scene.collection.objects.link(key)
rim = bpy.data.objects.new("rim", bpy.data.lights.new("rim", "SUN"))
rim.data.energy, rim.data.color = 1.4, (0.6, 0.75, 1.0)
rim.rotation_euler = Euler((math.radians(60), 0, math.radians(150)), "XYZ")
scene.collection.objects.link(rim)

scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items} else "BLENDER_EEVEE_NEXT"
try:
    scene.view_settings.view_transform = "Khronos PBR Neutral"
except TypeError:
    scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = 2000, 800


def shoot(name, location, target, lens=50, ortho_scale=None):
    data = bpy.data.cameras.new(name)
    if ortho_scale:
        data.type, data.ortho_scale = "ORTHO", ortho_scale
    else:
        data.lens = lens
    camera = bpy.data.objects.new(name, data)
    camera.location = location
    direction = Vector(target) - Vector(location)
    camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.filepath = str(out / (name + ".png"))
    bpy.ops.render.render(write_still=True)


def lineup(entries):
    """entries: (object name, parts, kit). Returns triangle counts by name."""
    for obj in [o for o in scene.objects if o.name.startswith("bear_")]:
        bpy.data.objects.remove(obj)
    counts = {}
    for index, (name, parts, kit) in enumerate(entries):
        offset = (index - (len(entries) - 1) / 2) * spacing
        counts[name] = build_avatar("bear_" + name, parts, offset, kit=kit)[1]
    return counts


# Blender coordinates: the bears face -Y (three.js +Z).
stats = {}
if args.teams:
    with open(args.kits, encoding="utf-8") as handle:
        kits = json.load(handle)
    teams = args.teams.split(",")
    for label, parts in concepts:
        counts = lineup([(f"{label}_{team}", parts, kits[team]) for team in teams])
        stats[label] = next(iter(counts.values()))
        shoot(f"team_{label}_front", (1.2, -8.2, 2.1), (0, 0, 1.0), lens=50)
        shoot(f"team_{label}_back", (-1.2, 8.2, 2.6), (0, 0, 1.0), lens=50)
else:
    stats = lineup([(label, parts, None) for label, parts in concepts])
    shoot("front", (1.2, -8.2, 2.1), (0, 0, 1.0), lens=50)
    shoot("back", (-1.2, 8.2, 2.6), (0, 0, 1.0), lens=50)
    # The follow camera sits behind and above; judge the silhouette at play size.
    shoot("game_back", (0, 14, 7), (0, 0, 0.9), lens=50)

with open(out / "stats.json", "w", encoding="utf-8") as handle:
    json.dump({"triangles": stats, "blender": bpy.app.version_string}, handle, indent=2)
if args.blend:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(args.blend).resolve()))
print("BEAR CONCEPTS", json.dumps(stats))
