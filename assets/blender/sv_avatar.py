"""Bear avatar building blocks (Blender 5.2, headless). Used by assets/blender/avatars/bear.py.

Shapes are written in one joint's local three.js space (x right, y up, z forward, metres)
and baked into a single mesh with a linear vertex colour per face. Tints are either RGB
tuples (fur, face) or kit region names resolved from shared/teamKits.ts.

The skeleton matches client/src/player/Avatar.tsx: body from the floor, arms pivoting at
the shoulders (+-0.302, 0.99) with a 0.19 rad idle splay, thighs at the hips (+-0.145, 0.47)
and calves 0.205 m below the hips.
"""
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

import sv_assets as sv

SHOULDER, HIP, KNEE_DROP = (0.302, 0.99), (0.145, 0.47), 0.205


def colour(hex_value):
    def linear(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(linear(int(hex_value[i:i + 2], 16) / 255) for i in (1, 3, 5))


FUR, MUZZLE, INK = colour("#c99565"), colour("#f3d2a6"), colour("#373a39")
SHOE, SOLE, WHITE = colour("#485d62"), colour("#e9edf0"), colour("#ffffff")

# Paintable regions in the order of KIT_REGIONS in shared/teamKits.ts. In game files a
# vertex stores 1 + its region index in the _REGION attribute (0 = fixed colour, e.g. eyes)
# and white in COLOR_0; the game paints the region from the player's kit or look.
KIT_REGIONS = ("shirt", "sleeves", "sidePanel", "collar", "collarTrim", "cuff", "cuffTrim",
               "shorts", "shortsTrim", "socks", "sockBand", "number", "cap")
# Regions the player's own look paints (LOOK_REGIONS in shared/avatarLook.ts), numbered
# after the kit regions. Outside game files they keep the default honey bear colours.
LOOK_REGIONS = ("fur", "muzzle")
LOOK_DEFAULTS = {"fur": FUR, "muzzle": MUZZLE}
REGIONS = KIT_REGIONS + LOOK_REGIONS

NEUTRAL_KIT = {"shirt": "#c8323e", "sleeves": "#c8323e", "sidePanel": "#c8323e", "collarStyle": "crew",
               "collar": "#fff6de", "collarTrim": "#fff6de", "cuff": "#c8323e", "cuffTrim": "#fff6de",
               "shorts": "#394955", "shortsTrim": "#394955", "socks": "#fff6de", "sockBand": "#fff6de",
               "number": "#fff6de", "cap": "#c8323e"}


class Shape:
    """Primitives for one rigid part."""

    def __init__(self):
        self.items = []

    def ellipsoid(self, centre, radii, tint, seg=12, rings=8, rot=(0, 0, 0), keep=None):
        """`keep(p)` selects faces by their unit-sphere points (all corners must pass)."""
        self.items.append(("ellipsoid", centre, radii, tint, seg, rings, rot, keep))
        return self

    def box(self, centre, size, tint, rot=(0, 0, 0)):
        self.items.append(("box", centre, size, tint, rot))
        return self

    def torus(self, centre, radii, minor, tint, seg=24, sides=6, rot=(0, 0, 0)):
        """Ring round the vertical axis with an elliptical path (collars, cuffs, bands)."""
        self.items.append(("torus", centre, radii, minor, tint, seg, sides, rot))
        return self

    def slice(self, centre, radii, y_from, y_to, tint, seg=20, steps=2):
        """Band on an ellipsoid between unit heights y_from < y_to (hems, sock bands, soles),
        built at exactly those heights so it never depends on a sphere's ring spacing."""
        self.items.append(("slice", centre, radii, y_from, y_to, tint, seg, steps))
        return self

    def tube(self, path, minor, tint, sides=5):
        """Closed tube through three.js `path` points round the vertical axis (collar seams)."""
        self.items.append(("tube", tuple(path), minor, tint, sides))
        return self

    def number(self, text, centre, size, tint, bold=0.0):
        """Flat number on the back, facing -Z."""
        self.items.append(("number", text, centre, size, tint, bold))
        return self


def local_matrix(centre, scale, rot):
    return Matrix.Translation(centre) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1.0))


def canonical_faces(source, mapping):
    """Faces of `source` in an order fixed by their coordinates, each starting at its
    smallest corner with the winding kept. BMesh primitives (e.g. create_uvsphere) do not
    iterate faces in the same order on every run, which made rebuilt GLBs differ."""
    def key(vert):
        return tuple(round(c, 6) for c in mapping[vert][0])
    faces = []
    for face in source.faces:
        verts = list(face.verts)
        start = min(range(len(verts)), key=lambda i: key(verts[i]))
        verts = verts[start:] + verts[:start]
        faces.append((tuple(key(v) for v in verts), verts))
    faces.sort(key=lambda item: item[0])
    return [verts for _, verts in faces]


class Painter:
    """Collects faces for one avatar mesh with a resolved kit."""

    def __init__(self, kit, tag_regions=False):
        """With `tag_regions`, kit regions are painted white and numbered in _REGION
        instead of taking the kit's colours (game files recolour them per team)."""
        self.kit = kit
        self.tag_regions = tag_regions
        self.bm = bmesh.new()
        self.layer = self.bm.loops.layers.float_color.new("Col")
        self.region = self.bm.verts.layers.float.new("_REGION")

    def tint(self, tint):
        if isinstance(tint, str):
            if self.tag_regions:
                return (1.0, 1.0, 1.0)
            return LOOK_DEFAULTS[tint] if tint in LOOK_DEFAULTS else colour(self.kit[tint])
        return tint

    def copy(self, source, matrix, tint, smooth, raw=False, keep=None):
        mapping = {}
        for vert in source.verts:
            mapping[vert] = [Vector(vert.co) if raw else Vector(sv.to_three(vert.co)), None]
        rgb = self.tint(tint)
        region = float(REGIONS.index(tint) + 1) if isinstance(tint, str) else 0.0
        for face_verts in canonical_faces(source, mapping):
            if keep and not all(keep(mapping[v][0]) for v in face_verts):
                continue
            verts = []
            for vert in face_verts:
                entry = mapping[vert]
                if entry[1] is None:
                    entry[1] = self.bm.verts.new(sv.to_blender(matrix @ entry[0]))
                    entry[1][self.region] = region
                verts.append(entry[1])
            made = self.bm.faces.new(verts)
            made.smooth = smooth
            for loop in made.loops:
                loop[self.layer] = (*rgb, 1.0)

    def emit(self, shape, joint):
        for item in shape.items:
            kind, temp = item[0], bmesh.new()
            if kind == "ellipsoid":
                _, centre, radii, tint, seg, rings, rot, keep = item
                bmesh.ops.create_uvsphere(temp, u_segments=seg, v_segments=rings, radius=1.0)
                self.copy(temp, joint @ local_matrix(centre, radii, rot), tint, True, keep=keep)
            elif kind == "box":
                _, centre, size, tint, rot = item
                bmesh.ops.create_cube(temp, size=1.0)
                self.copy(temp, joint @ local_matrix(centre, size, rot), tint, False)
            elif kind == "torus":
                _, centre, (rx, rz), minor, tint, seg, sides, rot = item
                rings = []
                for i in range(seg):
                    angle = 2 * math.pi * i / seg
                    path = Vector((rx * math.cos(angle), 0.0, rz * math.sin(angle)))
                    outward = Vector((math.cos(angle) / rx, 0.0, math.sin(angle) / rz)).normalized()
                    rings.append([temp.verts.new(path + minor * (math.cos(2 * math.pi * j / sides) * outward
                                                                + Vector((0, math.sin(2 * math.pi * j / sides), 0))))
                                  for j in range(sides)])
                for i in range(seg):
                    a, b = rings[i], rings[(i + 1) % seg]
                    for j in range(sides):
                        temp.faces.new((a[j], a[(j + 1) % sides], b[(j + 1) % sides], b[j]))
                bmesh.ops.recalc_face_normals(temp, faces=temp.faces[:])
                self.copy(temp, joint @ local_matrix(centre, (1, 1, 1), rot), tint, True, raw=True)
            elif kind == "slice":
                _, centre, radii, y_from, y_to, tint, seg, steps = item
                rows = []
                for k in range(steps + 1):
                    y = y_from + (y_to - y_from) * k / steps
                    r = math.sqrt(max(0.0, 1.0 - y * y))
                    rows.append([temp.verts.new((r * math.cos(2 * math.pi * i / seg), y, r * math.sin(2 * math.pi * i / seg)))
                                 for i in range(seg)])
                for k in range(steps):
                    low, high = rows[k], rows[k + 1]
                    for i in range(seg):
                        # Counter-clockwise seen from outside, so normals face away from the centre.
                        temp.faces.new((low[i], high[i], high[(i + 1) % seg], low[(i + 1) % seg]))
                temp.normal_update()
                temp.faces.ensure_lookup_table()
                first = temp.faces[0]
                if first.normal.dot(first.calc_center_median()) < 0:
                    bmesh.ops.reverse_faces(temp, faces=temp.faces[:])
                self.copy(temp, joint @ local_matrix(centre, radii, (0, 0, 0)), tint, True, raw=True)
            elif kind == "tube":
                _, path, minor, tint, sides = item
                centre = sum((Vector(p) for p in path), Vector()) / len(path)
                rings = []
                for point in path:
                    point = Vector(point)
                    outward = Vector((point.x - centre.x, 0.0, point.z - centre.z)).normalized()
                    rings.append([temp.verts.new(point + minor * (math.cos(2 * math.pi * j / sides) * outward
                                                                 + Vector((0, math.sin(2 * math.pi * j / sides), 0))))
                                  for j in range(sides)])
                for i in range(len(rings)):
                    a, b = rings[i], rings[(i + 1) % len(rings)]
                    for j in range(sides):
                        temp.faces.new((a[j], a[(j + 1) % sides], b[(j + 1) % sides], b[j]))
                bmesh.ops.recalc_face_normals(temp, faces=temp.faces[:])
                self.copy(temp, joint, tint, True, raw=True)
            elif kind == "number":
                _, text, centre, size, tint, bold = item
                curve = bpy.data.curves.new("number", "FONT")
                curve.body, curve.align_x, curve.align_y = text, "CENTER", "CENTER"
                curve.extrude, curve.resolution_u, curve.offset = 0.02, 2, bold
                obj = bpy.data.objects.new("number", curve)
                bpy.context.scene.collection.objects.link(obj)
                evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
                temp.from_mesh(evaluated.to_mesh())
                evaluated.to_mesh_clear()
                bpy.data.objects.remove(obj)
                bpy.data.curves.remove(curve)
                # Font space is x right, y up, z out of the glyph; turn it to face the back (-Z).
                turn = Matrix.Rotation(math.pi, 4, "Y")
                self.copy(temp, joint @ Matrix.Translation(centre) @ turn @ Matrix.Diagonal((size, size, size, 1.0)),
                          tint, False, raw=True)
            temp.free()

    def finish(self, name, material=None):
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        mesh.color_attributes.active_color = mesh.color_attributes["Col"]
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        if material:
            obj.data.materials.append(material)
        mesh.calc_loop_triangles()
        return obj, len(mesh.loop_triangles)


def build_avatar(name, parts, kit, material, offset=0.0, yaw=0.0, arm_splay=0.19):
    """Poses body, arms, thighs and calves as the game does at idle and joins them."""
    painter = Painter(kit)
    root = Matrix.Translation((offset, 0, 0)) @ Matrix.Rotation(yaw, 4, "Y")
    painter.emit(parts["body"], root)
    for side in (-1, 1):
        painter.emit(parts["arm"], root @ Matrix.Translation((side * SHOULDER[0], SHOULDER[1], 0))
                     @ Matrix.Rotation(side * arm_splay, 4, "Z"))
        hip = root @ Matrix.Translation((side * HIP[0], HIP[1], 0))
        painter.emit(parts["thigh"], hip)
        painter.emit(parts["calf"], hip @ Matrix.Translation((0, -KNEE_DROP, 0)))
    return painter.finish(name, material)


def vertex_colour_material(name="bear", roughness=0.85):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    attribute = nodes.new("ShaderNodeVertexColor")
    attribute.layer_name = "Col"
    material.node_tree.links.new(attribute.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
    nodes["Principled BSDF"].inputs["Roughness"].default_value = roughness
    return material


def night_stage(width=2000, height=800):
    """Ground, navy world and cool key/rim lights roughly like the stadium at night."""
    scene = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=14, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "stage_ground"
    material = bpy.data.materials.new("ground")
    material.use_nodes = True
    material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*colour("#5b6676"), 1)
    ground.data.materials.append(material)
    world = bpy.data.worlds.new("night")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (*colour("#22385a"), 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.6
    scene.world = world
    for name, energy, tint, rot in (("key", 3.2, (1, 1, 1), (50, 0, -35)), ("rim", 1.4, (0.6, 0.75, 1.0), (60, 0, 150))):
        light = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
        light.data.energy, light.data.color, light.data.angle = energy, tint, 0.15
        light.rotation_euler = Euler(tuple(math.radians(v) for v in rot), "XYZ")
        scene.collection.objects.link(light)
    engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "BLENDER_EEVEE_NEXT"
    try:
        scene.view_settings.view_transform = "Khronos PBR Neutral"
    except TypeError:
        scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x, scene.render.resolution_y = width, height
    return scene


def shoot(scene, path, location, target, lens=50):
    data = bpy.data.cameras.new("camera")
    data.lens = lens
    camera = bpy.data.objects.new("camera", data)
    camera.location = location
    camera.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(camera)
